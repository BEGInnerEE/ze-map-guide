// ZE GUIDE Edge Function "zeguide"
// - Steam ログイン (OpenID 2.0)
// - 管理者 (ADMIN_STEAMIDS / site_admins 表) だけがマップを保存 / 削除できる。ほかの人は「申請 (pending)」だけ
// - ZeHud (ゲームサーバー) から戦績を受け取る (ZEKIT_SECRET)
// - 称号の付け替え (サイト側)
// - プレイヤーのアイコン (Steam) を埋める
// - マイページ: プロフィール (ゲームから) / MVP 音楽 (曲の一覧・試聴・選ぶ)
// - 画像 / 動画のアップロード (ログインした人だけ。Storage の zeguide-media に直接上げる)
//
// Secrets (Supabase ダッシュボード → Edge Functions → Secrets):
//   (どれも任意。無ければ下の既定値)
//   ADMIN_STEAMIDS   管理者の SteamID64 (カンマ区切り)。site_admins 表に入っている人も管理者
//   ALLOWED_ORIGINS  ログイン後に戻ってよいサイト (例: https://name.github.io,http://localhost:8000)
//   ZEKIT_SECRET     ZeHud の GuideSecret (無ければ下の SHA-256 と比べる)
//   STEAM_API_KEY    (任意) Steam の名前とアイコンを取るため
// deploy: verify_jwt = false

const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const FN_URL = SB_URL.replace(/\/$/, "") + "/functions/v1/zeguide";
const ADMINS = (Deno.env.get("ADMIN_STEAMIDS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const DEFAULT_ORIGINS = "https://beginneree.github.io,https://delicate-paletas-a2ecf9.netlify.app,http://localhost:8000";
const ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? DEFAULT_ORIGINS).split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
const ZEKIT_SECRET = Deno.env.get("ZEKIT_SECRET") ?? "";
const ZEKIT_SECRET_SHA256 = "09fe8c491ce950da707ab2c6c745227162837eeaa850fc9ada5431d282addab7";

async function sha256hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, "0")).join("");
}
async function zekitOk(secret: unknown): Promise<boolean> {
  if (typeof secret !== "string" || secret.length < 16) return false;
  if (ZEKIT_SECRET) return secret === ZEKIT_SECRET;
  return (await sha256hex(secret)) === ZEKIT_SECRET_SHA256;
}
const STEAM_API_KEY = Deno.env.get("STEAM_API_KEY") ?? "";
const SESSION_DAYS = 30;

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });
}
function fail(msg: string, status = 400): Response {
  return json({ error: msg }, status);
}

async function db(path: string, init: RequestInit = {}, prefer?: string): Promise<any> {
  const headers: Record<string, string> = {
    apikey: SB_KEY,
    Authorization: "Bearer " + SB_KEY,
    "Content-Type": "application/json",
  };
  if (prefer) headers["Prefer"] = prefer;
  const r = await fetch(SB_URL + "/rest/v1/" + path, { ...init, headers: { ...headers, ...(init.headers as any ?? {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error("db " + r.status + ": " + t.slice(0, 300));
  return t ? JSON.parse(t) : null;
}

function originAllowed(u: string): boolean {
  try {
    const o = new URL(u).origin;
    return ORIGINS.includes(o);
  } catch {
    return false;
  }
}

async function session(token: unknown): Promise<string | null> {
  if (typeof token !== "string" || token.length < 20 || token.length > 200) return null;
  const rows = await db("sessions?select=steamid,expires_at&token=eq." + encodeURIComponent(token));
  if (!rows?.length) return null;
  if (new Date(rows[0].expires_at).getTime() < Date.now()) return null;
  return rows[0].steamid as string;
}

async function isAdmin(sid: string | null): Promise<boolean> {
  if (!sid) return false;
  if (ADMINS.includes(sid)) return true;
  try {
    const r = await db("site_admins?select=steamid&steamid=eq." + sid);
    return Array.isArray(r) && r.length > 0;
  } catch {
    return false;
  }
}

function randomToken(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

async function steamProfile(steamid: string): Promise<{ name: string; avatar: string } | null> {
  if (!STEAM_API_KEY) {
    // API キーなし: 公開プロフィールの XML から名前とアイコンを取る
    try {
      const r = await fetch(`https://steamcommunity.com/profiles/${steamid}/?xml=1`);
      const t = await r.text();
      const pick = (tag: string) => {
        const m = new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`).exec(t);
        return m ? m[1].trim() : "";
      };
      const name = pick("steamID"), avatar = pick("avatarFull");
      return name ? { name: name.slice(0, 64), avatar: /^https:\/\//.test(avatar) ? avatar : "" } : null;
    } catch {
      return null;
    }
  }
  try {
    const r = await fetch(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${STEAM_API_KEY}&steamids=${steamid}`);
    const j = await r.json();
    const p = j?.response?.players?.[0];
    return p ? { name: String(p.personaname ?? ""), avatar: String(p.avatarfull ?? "") } : null;
  } catch {
    return null;
  }
}

// ───────── アイコンの無いプレイヤーに Steam のアイコンと名前を入れる ─────────
// ゲームサーバー (ZeHud) から来た人はサイトにログインしていないので、アイコンが空のまま。1 回に少しずつ埋める
async function fillAvatars(ids: string[], max = 10): Promise<number> {
  const want = ids.filter((x) => /^\d{17}$/.test(x)).slice(0, 100);
  if (!want.length) return 0;
  const rows = await db("players?select=steamid,avatar&steamid=in.(" + want.join(",") + ")").catch(() => []);
  const empty = (rows ?? []).filter((r: any) => !r.avatar).map((r: any) => String(r.steamid)).slice(0, max);
  let n = 0;
  await Promise.all(empty.map(async (sid: string) => {
    const prof = await steamProfile(sid);
    if (!prof?.avatar) return;
    await db("players?steamid=eq." + sid, { method: "PATCH", body: JSON.stringify({ avatar: prof.avatar }) }, "return=minimal").catch(() => {});
    n++;
  }));
  return n;
}

// ───────── マイページ / MVP 音楽 ─────────
// ゲームサーバーから来るプロフィール (レベル・スキン・最近のマップなど)。大きすぎるものは捨てる
function cleanProfile(x: unknown): Record<string, unknown> | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const t = JSON.stringify(x);
  return t.length <= 30000 ? JSON.parse(t) : null;
}
async function kvGet(key: string): Promise<any> {
  const r = await db("site_kv?select=data&key=eq." + encodeURIComponent(key)).catch(() => []);
  return r?.[0]?.data ?? {};
}
async function kvPut(key: string, data: unknown): Promise<void> {
  await db("site_kv?on_conflict=key", { method: "POST", body: JSON.stringify({ key, data, updated_at: new Date().toISOString() }) }, "resolution=merge-duplicates,return=minimal");
}

// ───────── 画像 / 動画のアップロード (Storage: zeguide-media) ─────────
const MEDIA_BUCKET = "zeguide-media";
const MEDIA_MAX_VIDEO = 50 * 1048576;      // 無料プランの 1 ファイルの上限
const MEDIA_MAX_IMAGE = 10 * 1048576;
const MEDIA_PER_USER = 200 * 1048576;      // 1 人が上げられる合計
async function mediaUsed(sid: string): Promise<number> {
  let total = 0;
  try {
    // sid/年月/ファイル なので、年月のフォルダを見て合計する
    const list = async (prefix: string) => {
      const r = await fetch(`${SB_URL}/storage/v1/object/list/${MEDIA_BUCKET}`, {
        method: "POST",
        headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ prefix, limit: 1000, offset: 0 }),
      });
      return r.ok ? ((await r.json()) as any[]) : [];
    };
    for (const dir of await list(sid + "/")) {
      if (dir?.id) { total += Number(dir?.metadata?.size) || 0; continue; }
      for (const f of await list(`${sid}/${dir.name}/`)) total += Number(f?.metadata?.size) || 0;
    }
  } catch { /* 数えられないときは 0 */ }
  return total;
}

// ───────── Steam ログイン ─────────
function loginRedirect(ret: string): Response {
  if (!originAllowed(ret)) return fail("このサイトからはログインできません (ALLOWED_ORIGINS)", 403);
  const returnTo = FN_URL + "?a=cb&r=" + encodeURIComponent(ret);
  const p = new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "checkid_setup",
    "openid.return_to": returnTo,
    "openid.realm": new URL(FN_URL).origin + "/",
    "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
  });
  return new Response(null, { status: 302, headers: { ...CORS, Location: "https://steamcommunity.com/openid/login?" + p.toString() } });
}

// Steam に「本当にこの人か」を確かめて、セッションを作る (成功ならトークン、だめなら null)
async function verifyAndIssue(params: Record<string, string>): Promise<{ token?: string; err?: string }> {
  const claimed = params["openid.claimed_id"] ?? "";
  const m = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(claimed);
  if (!m) return { err: "steam" };
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (k.startsWith("openid.")) form.set(k, String(v));
  form.set("openid.mode", "check_authentication");
  let vt = "";
  try {
    const vr = await fetch("https://steamcommunity.com/openid/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    vt = await vr.text();
  } catch {
    return { err: "steam_down" };
  }
  if (!/is_valid\s*:\s*true/.test(vt)) return { err: "verify" };
  const steamid = m[1];
  const token = randomToken();
  const exp = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  await db("sessions", { method: "POST", body: JSON.stringify({ token, steamid, expires_at: exp }) }, "return=minimal");
  try { await db("sessions?expires_at=lt." + encodeURIComponent(new Date().toISOString()), { method: "DELETE" }); } catch { /* */ }
  const prof = await steamProfile(steamid);
  if (prof) {
    await db("players?on_conflict=steamid", {
      method: "POST",
      body: JSON.stringify({ steamid, name: prof.name, avatar: prof.avatar }),
    }, "resolution=merge-duplicates,return=minimal").catch(() => {});
  }
  return { token };
}

async function loginCallback(url: URL): Promise<Response> {
  const ret = url.searchParams.get("r") ?? "";
  if (!originAllowed(ret)) return fail("戻り先が許可されていません", 403);
  const back = (frag: string) => new Response(null, { status: 302, headers: { ...CORS, Location: ret.split("#")[0] + "#" + frag } });
  if (!(url.searchParams.get("openid.return_to") ?? "").startsWith(FN_URL + "?a=cb")) return back("zg_err=return");
  const params: Record<string, string> = {};
  for (const [k, v] of url.searchParams.entries()) if (k.startsWith("openid.")) params[k] = v;
  const r = await verifyAndIssue(params);
  return back(r.token ? "zg_token=" + r.token : "zg_err=" + r.err);
}

// ───────── 本体 ─────────
async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method === "GET") {
    const a = url.searchParams.get("a");
    if (a === "login") return loginRedirect(url.searchParams.get("r") ?? "");
    if (a === "cb") return await loginCallback(url);
    return json({ ok: true, service: "zeguide" });
  }
  if (req.method !== "POST") return fail("method", 405);

  let body: any;
  try { body = await req.json(); } catch { return fail("json"); }
  const action = String(body?.action ?? "");

  switch (action) {
    case "me": {
      const sid = await session(body.token);
      if (!sid) return json({ steamid: null });
      let p = await db("players?select=*&steamid=eq." + sid);
      if (!p?.length || !p[0].name) {
        const prof = await steamProfile(sid);
        if (prof) {
          await db("players?on_conflict=steamid", { method: "POST", body: JSON.stringify({ steamid: sid, name: prof.name, avatar: prof.avatar }) }, "resolution=merge-duplicates,return=minimal").catch(() => {});
          p = await db("players?select=*&steamid=eq." + sid);
        }
      }
      const pref = await db("player_prefs?select=*&steamid=eq." + sid);
      return json({ steamid: sid, admin: await isAdmin(sid), player: p?.[0] ?? null, prefs: pref?.[0] ?? null });
    }
    case "steamVerify": {
      // サイト側に戻ってきた Steam の返事 (openid.*) を確かめる。戻り先はサイト (Steam の画面にサイトの名前が出る)
      const params = body.params;
      if (!params || typeof params !== "object") return fail("params");
      const rt = String(params["openid.return_to"] ?? "");
      if (!originAllowed(rt)) return fail("戻り先が許可されていません", 403);
      const r = await verifyAndIssue(params as Record<string, string>);
      if (!r.token) return fail("Steam ログインを確かめられませんでした (" + r.err + ")", 403);
      return json({ token: r.token });
    }
    case "logout": {
      if (typeof body.token === "string") await db("sessions?token=eq." + encodeURIComponent(body.token), { method: "DELETE" }).catch(() => {});
      return json({ ok: true });
    }
    case "setTitle": {
      const sid = await session(body.token);
      if (!sid) return fail("ログインしてください", 401);
      const title = String(body.title ?? "");
      const p = (await db("players?select=titles&steamid=eq." + sid))?.[0];
      const owned: string[] = Array.isArray(p?.titles) ? p.titles : [];
      if (title !== "" && !owned.includes(title)) return fail("その称号は持っていません", 403);
      const now = new Date().toISOString();
      await db("player_prefs?on_conflict=steamid", { method: "POST", body: JSON.stringify({ steamid: sid, sel_title: title, updated_at: now }) }, "resolution=merge-duplicates,return=minimal");
      if (p) await db("players?steamid=eq." + sid, { method: "PATCH", body: JSON.stringify({ sel_title: title }) }, "return=minimal");
      return json({ ok: true, sel_title: title });
    }
    case "saveMap": {
      // 管理者: 何でも保存 / それ以外 (ログインなしも可): 新しい申請 (status=pending) だけ
      const row = body.row;
      if (!row || typeof row.id !== "string" || !row.id || typeof row.data !== "object") return fail("row");
      if (row.id.length > 200) return fail("id");
      const sid = await session(body.token);
      const admin = await isAdmin(sid);
      const data = row.data;
      data.id = row.id;
      if (!admin) {
        if (data.status !== "pending" || row.id.startsWith("__")) return fail("申請だけできます", 403);
        const ex = await db("maps?select=id&id=eq." + encodeURIComponent(row.id));
        if (ex?.length) return fail("同じ id があります", 409);
        if (sid) data.submitterSteam = sid;
      }
      await db("maps?on_conflict=id", {
        method: "POST",
        body: JSON.stringify({ id: row.id, data, updated_at: new Date().toISOString() }),
      }, "resolution=merge-duplicates,return=minimal");
      return json({ ok: true });
    }
    case "mediaUpload": {
      // 画像 / 動画をストレージ (zeguide-media) に上げるための「1 回だけ使える URL」を渡す。Steam でログインした人だけ
      const sid = await session(body.token);
      if (!sid) return fail("ファイルを上げるには Steam でログインしてください", 401);
      const type = String(body.type ?? "").toLowerCase();
      const size = Number(body.size) || 0;
      const EXT: Record<string, string> = {
        "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
        "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp",
      };
      // 音 (MVP 音楽の試聴) は管理人だけ
      const AUDIO: Record<string, string> = { "audio/mpeg": "mp3", "audio/ogg": "ogg", "audio/wav": "wav", "audio/x-wav": "wav", "audio/mp4": "m4a", "audio/aac": "aac" };
      if (AUDIO[type] && await isAdmin(sid)) EXT[type] = AUDIO[type];
      const ext = EXT[type];
      if (!ext) return fail("この形式は上げられません (mp4 / webm / mov / png / jpg / gif / webp)");
      const max = type.startsWith("video/") ? MEDIA_MAX_VIDEO : MEDIA_MAX_IMAGE;   // 音は画像と同じ 10MB
      if (size <= 0 || size > max) return fail(`ファイルが大きすぎます (${Math.round(max / 1048576)}MB まで)`);
      // 1 人あたりの合計 (荒らし対策)
      const used = await mediaUsed(sid);
      if (used + size > MEDIA_PER_USER) return fail(`上げられる合計 (${Math.round(MEDIA_PER_USER / 1048576)}MB) を超えます。YouTube / Streamable の URL を使ってください`, 413);
      const d = new Date();
      const path = `${sid}/${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}/${randomToken().slice(0, 20)}.${ext}`;
      const r = await fetch(`${SB_URL}/storage/v1/object/upload/sign/${MEDIA_BUCKET}/${path}`, {
        method: "POST",
        headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" },
        body: "{}",
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.url) return fail("アップロードの準備ができませんでした: " + String(j?.message ?? j?.error ?? r.status), 500);
      return json({
        uploadUrl: SB_URL + "/storage/v1" + String(j.url),
        publicUrl: `${SB_URL}/storage/v1/object/public/${MEDIA_BUCKET}/${path}`,
      });
    }
    case "avatars": {
      // ランキング / プレイヤーのページから: アイコンが空の人だけ Steam から取ってくる (1 回 20 人まで)
      const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 20) : [];
      const n = await fillAvatars(ids, 20);
      const got = ids.length ? await db("players?select=steamid,avatar&steamid=in.(" + ids.filter((x: string) => /^\d{17}$/.test(x)).join(",") + ")").catch(() => []) : [];
      return json({ ok: true, filled: n, avatars: Object.fromEntries((got ?? []).filter((r: any) => r.avatar).map((r: any) => [r.steamid, r.avatar])) });
    }
    case "setMvp": {
      // マイページで MVP 曲を選ぶ。持っている曲 (ゲームから届いた記録) か、無料の曲だけ。ゲームには次の読み込みで入る
      const sid = await session(body.token);
      if (!sid) return fail("ログインしてください", 401);
      const id = String(body.id ?? "").slice(0, 60);
      if (id) {
        const cat = await kvGet("mvp");
        const tr = (Array.isArray(cat?.tracks) ? cat.tracks : []).find((t: any) => String(t?.id) === id);
        if (!tr) return fail("その曲はありません", 404);
        const pl = (await db("players?select=profile&steamid=eq." + sid).catch(() => []))?.[0];
        const owned: string[] = Array.isArray(pl?.profile?.mvp?.owned) ? pl.profile.mvp.owned.map(String) : [];
        if (Number(tr.price) > 0 && !owned.includes(id)) return fail("その曲はまだ持っていません。ゲーム内の !mvp で買えます", 403);
      }
      const ex = (await db("player_prefs?select=steamid&steamid=eq." + sid).catch(() => []))?.[0];
      const row: Record<string, unknown> = { steamid: sid, sel_mvp: id, updated_at: new Date().toISOString() };
      if (!ex) {
        // 初めての行: 称号はゲームで選んでいるものを入れておく (空にするとゲームの称号が外れるため)
        const pl = (await db("players?select=sel_title&steamid=eq." + sid).catch(() => []))?.[0];
        row.sel_title = String(pl?.sel_title ?? "");
      }
      await db("player_prefs?on_conflict=steamid", { method: "POST", body: JSON.stringify(row) }, "resolution=merge-duplicates,return=minimal");
      return json({ ok: true, sel_mvp: id });
    }
    case "mvpPreview": {
      // 管理人: MVP 曲の試聴の URL を登録 (空で消す)
      const sid = await session(body.token);
      if (!(await isAdmin(sid))) return fail("管理人だけできます", 403);
      const id = String(body.id ?? "").slice(0, 60), url = String(body.url ?? "");
      if (!id) return fail("id");
      if (url && !/^https:\/\/[^\s"<>]{5,500}$/.test(url)) return fail("url");
      const cur = await kvGet("mvp_previews");
      if (url) cur[id] = url; else delete cur[id];
      await kvPut("mvp_previews", cur);
      return json({ ok: true });
    }
    case "zekitMvp": {
      // ZeHud (ゲームサーバー) → MVP 音楽の曲の一覧
      if (!(await zekitOk(body.secret))) return fail("secret", 403);
      const str = (x: unknown, n: number) => String(x ?? "").slice(0, n);
      const tracks = (Array.isArray(body.tracks) ? body.tracks : []).slice(0, 200)
        .map((t: any) => ({ id: str(t?.id, 60), name: str(t?.name, 80), artist: str(t?.artist, 80), price: Math.max(0, Number(t?.price) || 0), preview: /^https:\/\//.test(String(t?.preview ?? "")) ? str(t.preview, 500) : "" }))
        .filter((t: any) => t.id);
      await kvPut("mvp", { tracks, def: str(body.def, 60) });
      return json({ ok: true, tracks: tracks.length });
    }
    case "deleteMap": {
      const sid = await session(body.token);
      if (!(await isAdmin(sid))) return fail("管理者だけ削除できます", 403);
      if (typeof body.id !== "string" || !body.id) return fail("id");
      await db("maps?id=eq." + encodeURIComponent(body.id), { method: "DELETE" });
      return json({ ok: true });
    }
    case "zekit": {
      // ZeHud (ゲームサーバー) → 戦績
      if (!(await zekitOk(body.secret))) return fail("secret", 403);
      const players: any[] = Array.isArray(body.players) ? body.players.slice(0, 500) : [];
      const rows = [];
      for (const p of players) {
        if (!/^\d{17}$/.test(String(p.steamid ?? ""))) continue;
        rows.push({
          steamid: String(p.steamid),
          name: String(p.name ?? "").slice(0, 64),
          rounds: Math.max(0, p.rounds | 0),
          wins: Math.max(0, p.wins | 0),
          playtime_min: Math.max(0, p.playtime_min | 0),
          credits: Math.max(0, Number(p.credits) || 0),
          titles: Array.isArray(p.titles) ? p.titles.map(String).slice(0, 100) : [],
          sel_title: String(p.sel_title ?? ""),
          stats: typeof p.stats === "object" && p.stats ? p.stats : {},
          profile: cleanProfile(p.profile) ?? {},   // まとめて送るので、全員に同じ列が要る
          updated_at: new Date().toISOString(),
        });
        // ゲームの中で称号を変えた (sel_at がサイトの設定より新しい) → サイトの設定も合わせる
        const selAt = Number(p.sel_at) || 0;
        if (selAt > 0) {
          const pref = (await db("player_prefs?select=updated_at&steamid=eq." + p.steamid))?.[0];
          if (!pref || new Date(pref.updated_at).getTime() < selAt) {
            await db("player_prefs?on_conflict=steamid", {
              method: "POST",
              body: JSON.stringify({ steamid: String(p.steamid), sel_title: String(p.sel_title ?? ""), updated_at: new Date(selAt).toISOString() }),
            }, "resolution=merge-duplicates,return=minimal");
          }
        }
      }
      if (rows.length) await db("players?on_conflict=steamid", { method: "POST", body: JSON.stringify(rows) }, "resolution=merge-duplicates,return=minimal");
      await fillAvatars(rows.map((r) => r.steamid), 8).catch(() => 0);
      return json({ ok: true, players: rows.length });
    }
    case "zekitMap": {
      // ZeHud (ゲームサーバー) → マップの記録 (ステージのクリア率 / ボス / EntWatch のアイテム)
      if (!(await zekitOk(body.secret))) return fail("secret", 403);
      const map = String(body.map ?? "").trim();
      if (!/^[\w\-.]{3,80}$/.test(map)) return fail("map");
      const key = map.toLowerCase();
      const arr = (x: unknown): any[] => (Array.isArray(x) ? x : []);
      const str = (x: unknown, n: number) => String(x ?? "").slice(0, n);
      const num = (x: unknown) => Math.max(0, Number(x) | 0);
      const auto = {
        map,
        workshop: /^\d{6,12}$/.test(String(body.workshop ?? "")) ? String(body.workshop) : "",
        rounds: num(body.rounds),
        wins: num(body.wins),
        stages: arr(body.stages).slice(0, 50).map((x) => ({ key: str(x.key, 60), name: str(x.name, 80), plays: num(x.plays), wins: num(x.wins), firstClear: Number(x.firstClear) || 0, firstBy: arr(x.firstBy).slice(0, 10).map((y) => str(y, 64)) })),
        bosses: arr(body.bosses).slice(0, 50).map((x) => ({ name: str(x.name, 80), hp: num(x.hp), fights: num(x.fights), kills: num(x.kills), stage: str(x.stage, 80) })),
        items: arr(body.items).slice(0, 120).map((x) => ({ name: str(x.name, 80), shortname: str(x.shortname, 80), team: x.team === "zombie" || x.team === "human" ? x.team : "", effects: arr(x.effects).slice(0, 10).map((y) => str(y, 120)) })),
      };
      const now = new Date().toISOString();
      await db("map_auto?on_conflict=name", { method: "POST", body: JSON.stringify({ name: key, data: auto, updated_at: now }) }, "resolution=merge-duplicates,return=minimal");

      // マップの一覧: 無ければ作って公開 / ZE Kit が作った「承認待ち」なら公開にする
      const found = (await db("maps?select=id,name:data->>name,status:data->>status,source:data->>source&data->>name=ilike." + encodeURIComponent(map)) ?? [])
        .filter((r: any) => String(r.name ?? "").toLowerCase() === key && !String(r.id ?? "").startsWith("__"));
      // カテゴリをマップの名前から決める (ze_ffxii_... → FF など)。サイトで決めたものがあればそちらを使う
      const guessCats: string[] = [];
      if (/(^|_)ff(\d+|x?i{1,3}v?|v?i{0,3}|x|xiv|xv|xvi)?(_|$)/.test(key)) guessCats.push("FF");
      if (key.startsWith("mg_") || key.includes("minigame")) guessCats.push("MG");
      if (/(^|_)(obj|obf)(_|$)/.test(key)) guessCats.push("OBJ/OBF");
      if (key.includes("laser")) guessCats.push("レーザー");
      const autoItems = auto.items.map((it) => ({ name: it.name, cat: "その他", team: it.team || "human", desc: it.effects.join("\n"), duration: "", cooldown: "", imageUrl: "", images: [] }));
      const autoStages = auto.stages.filter((x) => x.key !== "?").map((x) => ({ name: x.name, caption: "", imageUrl: "" }));
      if (!found.length) {
        const id = key.replace(/[^a-z0-9_]/g, "_") + "_" + Date.now();
        const data = {
          id, name: map, difficulty: "normal", theme: "—", length: "—", author: "", desc: "", imageUrl: "", videoUrl: "", videoThumbUrl: "",
          bgms: [], cats: ["追尾型", "設置型", "サポート", "キーアイテム", "その他"], stages: autoStages, items: autoItems, tips: [], categories: guessCats,
          workshopId: auto.workshop, stars: 3, addedAt: now, status: "approved", source: "zekit", submitter: "ZE Kit (サーバーの記録)",
        };
        await db("maps", { method: "POST", body: JSON.stringify({ id, data, updated_at: now }) }, "return=minimal");
      } else {
        for (const r of found) {
          if (r.source !== "zekit") continue;
          const full = (await db("maps?select=data&id=eq." + encodeURIComponent(r.id)))?.[0]?.data;
          if (!full) continue;
          let changed = false;
          if (full.status === "pending") { full.status = "approved"; changed = true; }
          if ((!Array.isArray(full.items) || !full.items.length) && autoItems.length) { full.items = autoItems; changed = true; }
          if ((!Array.isArray(full.stages) || !full.stages.length) && autoStages.length) { full.stages = autoStages; changed = true; }
          if (!full.workshopId && auto.workshop) { full.workshopId = auto.workshop; changed = true; }
          if ((!Array.isArray(full.categories) || !full.categories.length) && guessCats.length) { full.categories = guessCats; changed = true; }
          if (changed) await db("maps?id=eq." + encodeURIComponent(r.id), { method: "PATCH", body: JSON.stringify({ data: full, updated_at: now }) }, "return=minimal");
        }
      }
      return json({ ok: true });
    }
    default:
      return fail("action");
  }
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (e) {
    return fail(String((e as Error)?.message ?? e), 500);
  }
});
