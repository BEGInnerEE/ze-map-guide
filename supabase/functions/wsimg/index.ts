// COCO'S SERVER サイト: ワークショップの画像の URL を Steam から調べるだけの関数。
// 公開情報を読むだけで、データベースにも秘密の値にも触らない。GET ?ids=123,456 (1 回 100 個まで)
const H = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
  if (req.method !== "GET") return new Response('{"error":"method"}', { status: 405, headers: H });
  const ids = [...new Set((new URL(req.url).searchParams.get("ids") ?? "").split(",").filter((x) => /^\d{6,12}$/.test(x)))].slice(0, 100);
  const images: Record<string, string> = {};
  if (ids.length) {
    const f = new URLSearchParams({ itemcount: String(ids.length) });
    ids.forEach((x, i) => f.set(`publishedfileids[${i}]`, x));
    const r = await fetch("https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/", { method: "POST", body: f, signal: AbortSignal.timeout(8000) })
      .then((x) => x.ok ? x.json() : null).catch(() => null);
    if (!r) return new Response('{"error":"steam"}', { status: 502, headers: H });
    for (const d of r?.response?.publishedfiledetails ?? []) {
      const u = String(d?.preview_url ?? "");
      if (Number(d?.consumer_app_id) === 730 && /^https:\/\/[\w.-]+\.(steamusercontent\.com|akamaihd\.net)\//.test(u)) images[String(d.publishedfileid)] = u;
    }
  }
  return new Response(JSON.stringify({ images }), { headers: { ...H, "Cache-Control": "public, max-age=86400" } });
});

