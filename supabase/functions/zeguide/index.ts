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
function serverAlive(srv: any): boolean {
  const t = Date.parse(String(srv?.at ?? ""));
  return Number.isFinite(t) && Date.now() - t < 150 * 1000;   // 30 秒ごとに知らせが来る。2 分半来なければ止まっている
}
async function kvGet(key: string): Promise<any> {
  const r = await db("site_kv?select=data&key=eq." + encodeURIComponent(key)).catch(() => []);
  return r?.[0]?.data ?? {};
}
async function kvPut(key: string, data: unknown): Promise<void> {
  await db("site_kv?on_conflict=key", { method: "POST", body: JSON.stringify({ key, data, updated_at: new Date().toISOString() }) }, "resolution=merge-duplicates,return=minimal");
}

// ───────── MVP の曲の管理 (管理人だけ。ZeHud 0.99.84) ─────────
// site_kv "mvp_site" = { tracks: { [id]: 変更 }, buildAt, liveAt }
//   変更: name / artist / price (無い項目は変えない)、image (画像の URL) + imageAt、
//         サイトで足した曲は added: true + audio (-20 LUFS にした mp3 の URL) + audioAt
//   buildAt: ZE.ps1 が HUD を作るときにサイトから曲と画像を取った時刻 (mvpBuild)
//   liveAt : 管理人が「ゲームに反映」を押したときの buildAt。これより前に上げた音・画像は、ワークショップの HUD に入っている
// 曲名・アーティスト・値段はすぐ反映。音と画像は HUD に入れてワークショップを更新しないと、ゲームでは使わない (live だけ)
type SiteTrack = { name?: string; artist?: string; work?: string; price?: number; image?: string; imageAt?: number; audio?: string; audioAt?: number; added?: boolean; createdAt?: number };
type MvpSite = { tracks: Record<string, SiteTrack>; buildAt: number; liveAt: number };
async function mvpSite(): Promise<MvpSite> {
  const s = await kvGet("mvp_site");
  const tracks = s?.tracks && typeof s.tracks === "object" && !Array.isArray(s.tracks) ? s.tracks : {};
  return { tracks, buildAt: Number(s?.buildAt) || 0, liveAt: Number(s?.liveAt) || 0 };
}
async function mvpSitePut(s: MvpSite): Promise<void> {
  await kvPut("mvp_site", s);
}
const isLive = (at: number | undefined, liveAt: number) => !!at && at <= liveAt;
function mediaUrlOk(u: unknown): u is string {
  return typeof u === "string" && u.length < 600 && u.startsWith(`${SB_URL}/storage/v1/object/public/${MEDIA_BUCKET}/`) && !/[\s"'<>]/.test(u);
}
function cleanText(x: unknown, n: number): string {
  // 1 行・制御文字なし。ゲームの HUD の区切りに使う記号 (| ; , / ^ ~) は全角や空白に
  return String(x ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[|;^~]/g, " ").replace(/,/g, "，").replace(/\//g, "・")
    .replace(/["<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
}
function mergeTrack(t: any, s: SiteTrack | undefined, liveAt: number): any {
  const r: any = { ...t };
  if (!s) return r;
  if (typeof s.name === "string" && s.name) r.name = s.name;
  if (typeof s.artist === "string") r.artist = s.artist;
  if (typeof s.work === "string") r.work = s.work;   // 0.99.86: 作品名
  if (typeof s.price === "number" && Number.isFinite(s.price)) r.price = s.price;
  if (s.image) { r.image = s.image; r.imageLive = isLive(s.imageAt, liveAt); }
  if (s.added) { r.added = true; if (s.audio) r.preview = s.audio; r.live = isLive(s.audioAt, liveAt); }
  return r;
}
// 曲の一覧 = ゲームサーバーから届いた一覧 + サイトでの変更。all = true は管理人用 (まだゲームに入っていない曲も出す)
async function mvpCatalog(all = false): Promise<{ tracks: any[]; def: string; site: MvpSite }> {
  const [cat, site] = await Promise.all([kvGet("mvp"), mvpSite()]);
  const base: any[] = (Array.isArray(cat?.tracks) ? cat.tracks : []).filter((t: any) => t && t.id);
  const seen = new Set<string>();
  const tracks: any[] = [];
  for (const t of base) { seen.add(String(t.id)); tracks.push(mergeTrack(t, site.tracks[t.id], site.liveAt)); }
  for (const [id, s] of Object.entries(site.tracks)) {
    if (seen.has(id) || !s?.added) continue;
    if (!all && !isLive(s.audioAt, site.liveAt)) continue;
    tracks.push(mergeTrack({ id, name: id, artist: "", price: 0, preview: "" }, s, site.liveAt));
  }
  return { tracks, def: String(cat?.def ?? ""), site };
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
    case "wsimg": {
      // 画像の無いマップ用: ワークショップの画像の URL を Steam から調べる (1 回 100 個まで。一度調べた物は site_kv に覚える)
      const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(String).filter((x: string) => /^\d{6,12}$/.test(x)))].slice(0, 100) as string[];
      const known: Record<string, string> = ((await db("site_kv?select=data&key=eq.wsimg").catch(() => []))?.[0]?.data) ?? {};
      const need = ids.filter((x) => !(x in known));
      if (need.length) {
        const f = new URLSearchParams({ itemcount: String(need.length) });
        need.forEach((x, i) => f.set(`publishedfileids[${i}]`, x));
        const r = await fetch("https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/", { method: "POST", body: f, signal: AbortSignal.timeout(8000) }).then((x) => x.ok ? x.json() : null).catch(() => null);
        let n = 0;
        // CS2 のアイテム (730) だけ覚える。ほかのゲームの ID で一覧をふくらませられないように
        for (const d of r?.response?.publishedfiledetails ?? []) {
          const u = String(d?.preview_url ?? "");
          if (Number(d?.consumer_app_id) === 730 && /^https:\/\/[\w.-]+\.(steamusercontent\.com|akamaihd\.net)\//.test(u)) { known[String(d.publishedfileid)] = u; n++; }
        }
        if (n && Object.keys(known).length <= 3000) await db("site_kv?on_conflict=key", { method: "POST", body: JSON.stringify({ key: "wsimg", data: known, updated_at: new Date().toISOString() }) }, "resolution=merge-duplicates,return=minimal").catch(() => null);
      }
      return json({ ok: true, images: Object.fromEntries(ids.filter((x) => known[x]).map((x) => [x, known[x]])) });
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
        const cat = await mvpCatalog();
        const tr = cat.tracks.find((t: any) => String(t?.id) === id);
        if (!tr) return fail("その曲はありません", 404);
        const pl = (await db("players?select=profile&steamid=eq." + sid).catch(() => []))?.[0];
        const owned: string[] = Array.isArray(pl?.profile?.mvp?.owned) ? pl.profile.mvp.owned.map(String) : [];
        if (Number(tr.price) > 0 && !owned.includes(id)) return fail("その曲はまだ持っていません。ショップか、ゲーム内の !mvp で買えます", 403);
      }
      const ex = (await db("player_prefs?select=steamid&steamid=eq." + sid).catch(() => []))?.[0];
      const nowIso = new Date().toISOString();
      const row: Record<string, unknown> = { steamid: sid, sel_mvp: id, mvp_at: nowIso, updated_at: nowIso };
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
    case "zekitMvpEdit": {
      // ZeHud → ゲームの中で !mvpname / !mvpartist で変えた (サイトの変更として残す)
      if (!(await zekitOk(body.secret))) return fail("secret", 403);
      const id = String(body.id ?? "").slice(0, 60);
      if (!/^[A-Za-z0-9_\-]{1,60}$/.test(id)) return fail("id");
      const site = await mvpSite();
      const s: SiteTrack = site.tracks[id] ?? {};
      if (typeof body.name === "string") { const v = cleanText(body.name, 40); if (v) s.name = v; }
      if (typeof body.artist === "string") s.artist = cleanText(body.artist, 40);
      site.tracks[id] = s;
      await mvpSitePut(site);
      return json({ ok: true });
    }
    case "mvpAdmin": {
      // 管理人: MVP の曲の一覧 (まだゲームに入っていない曲・画像も) と、HUD を作った時刻 / ゲームに反映した時刻
      const sid = await session(body.token);
      if (!(await isAdmin(sid))) return fail("管理人だけできます", 403);
      const [cat, prev] = await Promise.all([mvpCatalog(true), kvGet("mvp_previews")]);
      const { site } = cat;
      // まだゲームに入っていない物 (HUD を作った後 / 作る前に上げた物)
      let waitBuild = 0, waitLive = 0;
      for (const s of Object.values(site.tracks)) {
        for (const at of [s.added ? s.audioAt : 0, s.image ? s.imageAt : 0]) {
          if (!at || at <= site.liveAt) continue;
          if (at <= site.buildAt) waitLive++; else waitBuild++;
        }
      }
      // 1 曲ごとの状態: kit = キットの曲 / live = ゲームで使える / wait = ワークショップの更新待ち / new = HUD にまだ入っていない
      const state = (at: number | undefined) => !at ? "" : at <= site.liveAt ? "live" : at <= site.buildAt ? "wait" : "new";
      const tracks = cat.tracks.map((t: any) => {
        const s = site.tracks[t.id];
        return { ...t, snd: s?.added ? state(s.audioAt) : "kit", img: s?.image ? state(s.imageAt) : "" };
      });
      return json({ ok: true, tracks, def: cat.def, previews: prev, buildAt: site.buildAt, liveAt: site.liveAt, waitBuild, waitLive });
    }
    case "mvpAdminSave": {
      // 管理人: 曲名・アーティスト・値段・画像を変える / 曲を足す (create: true + audio)
      const sid = await session(body.token);
      if (!(await isAdmin(sid))) return fail("管理人だけできます", 403);
      const site = await mvpSite();
      const now = Date.now();
      let id = String(body.id ?? "");
      if (body.create) {
        if (!mediaUrlOk(body.audio)) return fail("曲の音を先に上げてください");
        id = "site_" + now.toString(36) + randomToken().slice(0, 4);
        site.tracks[id] = { added: true, audio: body.audio, audioAt: now, createdAt: now, price: 2000 };
      } else {
        const cat = await mvpCatalog(true);
        if (!cat.tracks.some((t: any) => String(t.id) === id)) return fail("その曲はありません", 404);
        site.tracks[id] = site.tracks[id] ?? {};
      }
      const s = site.tracks[id];
      if (body.name !== undefined) {
        const v = cleanText(body.name, 40);
        if (!v) return fail("曲名を入れてください");
        s.name = v;
      }
      if (body.artist !== undefined) s.artist = cleanText(body.artist, 40);
      if (body.work !== undefined) s.work = cleanText(body.work, 40);   // 0.99.86: 作品名 (空 = 出さない)
      if (body.price !== undefined) {
        const v = Number(body.price);
        if (!Number.isInteger(v) || v < 0 || v > 1000000) return fail("値段は 0〜1,000,000 の整数にしてください");
        s.price = v;
      }
      if (body.image !== undefined) {
        if (body.image === "") { delete s.image; delete s.imageAt; }
        else if (mediaUrlOk(body.image)) { s.image = body.image; s.imageAt = now; }
        else return fail("画像の URL がおかしいです");
      }
      if (s.added && !s.name) return fail("曲名を入れてください");
      await mvpSitePut(site);
      return json({ ok: true, id });
    }
    case "mvpAdminDelete": {
      // 管理人: サイトで足した曲を消す (キットの曲は消せない)
      const sid = await session(body.token);
      if (!(await isAdmin(sid))) return fail("管理人だけできます", 403);
      const id = String(body.id ?? "");
      const site = await mvpSite();
      if (!site.tracks[id]?.added) return fail("サイトで足した曲だけ消せます", 400);
      delete site.tracks[id];
      await mvpSitePut(site);
      return json({ ok: true });
    }
    case "mvpAdminLive": {
      // 管理人: 「ワークショップを更新した」→ 最後に HUD を作ったときに取った音・画像を、ゲームで使うようにする
      const sid = await session(body.token);
      if (!(await isAdmin(sid))) return fail("管理人だけできます", 403);
      const site = await mvpSite();
      if (!site.buildAt) return fail("まだ ZE.ps1 で HUD を作っていません (ZE.ps1 のサーバーの 7 → 6 → 1)", 409);
      site.liveAt = site.buildAt;
      await mvpSitePut(site);
      return json({ ok: true, liveAt: site.liveAt });
    }
    case "mvpBuild": {
      // ZE.ps1 (HUD を作るとき) → サイトで上げた MVP の曲の音と画像の一覧。取った時刻を buildAt に残す
      const site = await mvpSite();
      const now = Date.now();
      const tracks = Object.entries(site.tracks)
        .filter(([id, s]) => /^[a-z0-9_]{1,40}$/.test(id) && ((s.added && s.audio) || s.image))
        .map(([id, s]) => ({ id, audio: s.added && s.audio ? s.audio : "", image: s.image ?? "" }));
      site.buildAt = now;
      await mvpSitePut(site);
      return json({ ok: true, at: now, tracks });
    }
    case "kitUpdate": {
      // 0.99.87: ZE アプリの自動更新 (管理人だけ)。非公開の GitHub (KIT_REPO) の main の最新を調べる。
      // download: true なら、zip を取る短い時間だけ使える URL を返す (GitHub のトークン KIT_GITHUB_TOKEN はここだけにある)
      const sid = await session(body.token);
      if (!(await isAdmin(sid))) return fail("キットの更新は管理人だけです", 403);
      const tok = Deno.env.get("KIT_GITHUB_TOKEN") ?? "";
      const repo = Deno.env.get("KIT_REPO") ?? "BEGInnerEE/ze-kit";
      if (!tok) return fail("ZE GUIDE に GitHub のトークンがまだ入っていません (Supabase → Edge Functions → Secrets に KIT_GITHUB_TOKEN)", 503);
      if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return fail("KIT_REPO の形がおかしいです (持ち主/名前)", 503);
      const gh = (p: string, init: RequestInit = {}) => fetch("https://api.github.com/repos/" + repo + p, {
        ...init,
        headers: { Authorization: "Bearer " + tok, Accept: "application/vnd.github+json", "User-Agent": "zeguide", "X-GitHub-Api-Version": "2022-11-28" },
      });
      const c = await gh("/commits/main");
      if (!c.ok) return fail("GitHub から最新の版を調べられませんでした (" + c.status + (c.status === 404 ? ": リポジトリの名前かトークンの権限を確かめてください" : "") + ")", 502);
      const cj = await c.json();
      const sha = String(cj?.sha ?? "");
      if (!/^[0-9a-f]{40}$/.test(sha)) return fail("GitHub の答えがおかしいです", 502);
      const date = String(cj?.commit?.committer?.date ?? "");
      const message = String(cj?.commit?.message ?? "").split("\n")[0].slice(0, 200);
      if (!body.download) return json({ ok: true, sha, date, message });
      const z = await gh("/zipball/" + sha, { redirect: "manual" });
      const url = z.headers.get("location") ?? "";
      if (z.status < 300 || z.status >= 400 || !url.startsWith("https://")) return fail("GitHub から zip の URL を受け取れませんでした (" + z.status + ")", 502);
      return json({ ok: true, sha, date, message, url });
    }
    case "zekitMvp": {
      // ZeHud (ゲームサーバー) → MVP 音楽の曲の一覧
      if (!(await zekitOk(body.secret))) return fail("secret", 403);
      const str = (x: unknown, n: number) => String(x ?? "").slice(0, n);
      const tracks = (Array.isArray(body.tracks) ? body.tracks : []).slice(0, 200)
        .map((t: any) => ({ id: str(t?.id, 60), name: str(t?.name, 80), artist: str(t?.artist, 80), work: str(t?.work, 80), price: Math.max(0, Number(t?.price) || 0), preview: /^https:\/\//.test(String(t?.preview ?? "")) ? str(t.preview, 500) : "" }))
        .filter((t: any) => t.id);
      await kvPut("mvp", { tracks, def: str(body.def, 60) });
      return json({ ok: true, tracks: tracks.length });
    }
    case "setSkin": {
      // マイページで人間 / ゾンビのスキンを選ぶ。持っているスキンだけ。ゲームには次の読み込み (1 分ごと) で入る
      const sid = await session(body.token);
      if (!sid) return fail("ログインしてください", 401);
      const side = body.side === "zombie" ? "zombie" : "human";
      const id = String(body.id ?? "").slice(0, 60);
      const cat = await kvGet("skins");
      const list: any[] = Array.isArray(cat?.[side]) ? cat[side] : [];
      if (id) {
        const sk = list.find((x: any) => String(x?.id) === id);
        if (!sk) return fail("そのスキンはありません", 404);
        if (side === "human") {
          const pl = (await db("players?select=profile&steamid=eq." + sid).catch(() => []))?.[0];
          const owned: string[] = Array.isArray(pl?.profile?.inv?.human) ? pl.profile.inv.human.map(String) : [];
          if (Number(sk.price) > 0 && !sk.def && !owned.includes(id)) return fail("そのスキンはまだ持っていません", 403);
        }
      }
      const nowIso = new Date().toISOString();
      const ex = (await db("player_prefs?select=steamid&steamid=eq." + sid).catch(() => []))?.[0];
      const row: Record<string, unknown> = { steamid: sid, skin_at: nowIso, updated_at: nowIso };
      row[side === "human" ? "sel_human" : "sel_zombie"] = id;
      if (!ex) {
        const pl = (await db("players?select=sel_title&steamid=eq." + sid).catch(() => []))?.[0];
        row.sel_title = String(pl?.sel_title ?? "");
      }
      await db("player_prefs?on_conflict=steamid", { method: "POST", body: JSON.stringify(row) }, "resolution=merge-duplicates,return=minimal");
      return json({ ok: true, side, id });
    }
    case "shop": {
      // ショップ: 売っているスキン・MVP の曲と、サーバーが動いているか
      const [skins, cat, srv] = await Promise.all([kvGet("skins"), mvpCatalog(), kvGet("server")]);
      return json({ ok: true, skins, mvp: { tracks: cat.tracks, def: cat.def }, alive: serverAlive(srv), server_at: srv?.at ?? null });
    }
    case "buy": {
      // サイトで買う → 予約 (pending)。ゲームサーバーが受け取って、お金を減らしてインベントリに入れる。
      // クレジットはゲームサーバーが持っているので、サーバーが動いているときだけ受け付ける
      const sid = await session(body.token);
      if (!sid) return fail("ログインしてください", 401);
      const kind = body.kind === "mvp" ? "mvp" : body.kind === "skin" ? "skin" : "";
      const item = String(body.id ?? "").slice(0, 60);
      if (!kind || !item) return fail("kind / id");
      const srv = await kvGet("server");
      if (!serverAlive(srv)) return fail("いまゲームサーバーが動いていないので買えません。サーバーが動いているときにもう一度試してください", 409);
      let price = 0, name = item;
      const pl = (await db("players?select=credits,profile&steamid=eq." + sid).catch(() => []))?.[0];
      if (!pl) return fail("まだゲームの記録がありません。一度ゲームで遊んでから買ってください", 409);
      if (kind === "mvp") {
        const cat = await mvpCatalog();
        const tr = cat.tracks.find((t: any) => String(t?.id) === item);
        if (!tr) return fail("その曲はありません", 404);
        price = Math.max(0, Number(tr.price) || 0); name = String(tr.name ?? item);
        const owned: string[] = Array.isArray(pl.profile?.mvp?.owned) ? pl.profile.mvp.owned.map(String) : [];
        if (price <= 0 || owned.includes(item)) return fail("もう持っています", 409);
      } else {
        const cat = await kvGet("skins");
        const sk = (Array.isArray(cat?.human) ? cat.human : []).find((x: any) => String(x?.id) === item);
        if (!sk) return fail("そのスキンはありません", 404);
        price = Math.max(0, Number(sk.price) || 0); name = String(sk.name ?? item);
        const owned: string[] = Array.isArray(pl.profile?.inv?.human) ? pl.profile.inv.human.map(String) : [];
        if (price <= 0 || sk.def || owned.includes(item)) return fail("もう持っています", 409);
      }
      if (Number(pl.credits) < price) return fail(`クレジットが足りません (${price.toLocaleString()} 必要 / 持っている ${Number(pl.credits).toLocaleString()})`, 409);
      const pend = await db("purchases?select=id,item&status=eq.pending&steamid=eq." + sid).catch(() => []);
      if ((pend ?? []).some((x: any) => x.item === item)) return fail("いま買っている途中です", 409);
      if ((pend ?? []).length >= 5) return fail("買っている途中の物が多すぎます。少し待ってください", 429);
      const ins = await db("purchases", { method: "POST", body: JSON.stringify({ steamid: sid, kind, item, price }) }, "return=representation");
      return json({ ok: true, id: ins?.[0]?.id ?? null, name, price });
    }
    case "purchases": {
      // 自分の買い物の記録 (新しい順 20 件)
      const sid = await session(body.token);
      if (!sid) return fail("ログインしてください", 401);
      const rows = await db("purchases?select=id,kind,item,price,status,msg,created_at,done_at&steamid=eq." + sid + "&order=created_at.desc&limit=20").catch(() => []);
      return json({ ok: true, purchases: rows ?? [] });
    }
    case "zekitPending": {
      // ZeHud (ゲームサーバー) → 動いている知らせ + まだの予約を受け取る (30 秒ごと)
      if (!(await zekitOk(body.secret))) return fail("secret", 403);
      await kvPut("server", { at: new Date().toISOString(), players: Math.max(0, Number(body.players) || 0), map: String(body.map ?? "").slice(0, 80) });
      // 10 分たっても終わらない予約は、失敗にする (サーバーが落ちたときなど)
      const old = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      await db("purchases?status=eq.pending&created_at=lt." + old, { method: "PATCH", body: JSON.stringify({ status: "failed", msg: "サーバーが受け取れませんでした (お金は減っていません)", done_at: new Date().toISOString() }) }, "return=minimal").catch(() => {});
      const rows = await db("purchases?select=id,steamid,kind,item,price&status=eq.pending&order=created_at.asc&limit=50").catch(() => []);
      // 0.99.84: サイトで変えた MVP の曲 (名前・アーティスト・値段・ゲームに入った画像と曲)
      const site = await mvpSite().catch(() => null);
      const mvpSiteList = site ? Object.entries(site.tracks).map(([id, s]) => ({
        id,
        name: typeof s.name === "string" && s.name ? s.name : null,
        artist: typeof s.artist === "string" ? s.artist : null,
        work: typeof s.work === "string" ? s.work : null,
        price: typeof s.price === "number" && Number.isFinite(s.price) ? s.price : null,
        art: isLive(s.imageAt, site.liveAt),
        added: !!s.added,
        sound: !!s.added && isLive(s.audioAt, site.liveAt),
        // 0.99.85: ZE.ps1 で HUD を作ったときに取った物 (「自分だけでテスト」のサーバーは、反映を押さなくてもこちらを使う)
        artBuilt: isLive(s.imageAt, site.buildAt),
        soundBuilt: !!s.added && isLive(s.audioAt, site.buildAt),
        preview: s.added && s.audio ? s.audio : "",
      })) : null;
      return json({ ok: true, pending: rows ?? [], ...(mvpSiteList ? { mvpSite: mvpSiteList } : {}) });
    }
    case "zekitPurchaseDone": {
      // ZeHud → 予約を反映した結果 [{id, ok, msg}]
      if (!(await zekitOk(body.secret))) return fail("secret", 403);
      const res: any[] = Array.isArray(body.results) ? body.results.slice(0, 100) : [];
      for (const r of res) {
        const id = Number(r?.id);
        if (!Number.isFinite(id) || id <= 0) continue;
        await db("purchases?id=eq." + id + "&status=eq.pending", { method: "PATCH", body: JSON.stringify({ status: r.ok ? "done" : "failed", msg: String(r.msg ?? "").slice(0, 200), done_at: new Date().toISOString() }) }, "return=minimal").catch(() => {});
      }
      return json({ ok: true, n: res.length });
    }
    case "zekitSkins": {
      // ZeHud → スキンの一覧 (人間は値段付き・ゾンビは無料)
      if (!(await zekitOk(body.secret))) return fail("secret", 403);
      const str = (x: unknown, n: number) => String(x ?? "").slice(0, n);
      const human = (Array.isArray(body.human) ? body.human : []).slice(0, 200)
        .map((x: any) => ({ id: str(x?.id, 60), name: str(x?.name, 80), price: Math.max(0, Number(x?.price) || 0), def: !!x?.def })).filter((x: any) => x.id);
      const zombie = (Array.isArray(body.zombie) ? body.zombie : []).slice(0, 200)
        .map((x: any) => ({ id: str(x?.id, 60), name: str(x?.name, 80) })).filter((x: any) => x.id);
      await kvPut("skins", { human, zombie });
      return json({ ok: true, human: human.length, zombie: zombie.length });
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
      // プロフィールを送ってこない古い ZeHud のときは、profile の列に触らない (サイトのインベントリを消さないため)
      const hasProfile = players.some((p) => p && typeof p.profile === "object" && p.profile);
      const rows: Record<string, unknown>[] = [];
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
          ...(hasProfile ? { profile: cleanProfile(p.profile) ?? {} } : {}),   // まとめて送るので、全員に同じ列が要る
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
      await fillAvatars(rows.map((r) => String(r.steamid)), 8).catch(() => 0);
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
