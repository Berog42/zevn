// ZEVN Edge TTS - Cloudflare Worker (resmi olmayan yontem)
const TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const VER = "1-143.0.3650.75";
const VOICE = "tr-TR-AhmetNeural";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };

async function gec() {
  let t = Math.floor(Date.now() / 1000) + 11644473600;
  t -= t % 300;
  const data = new TextEncoder().encode(String(t * 1e7) + TOKEN);
  const h = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export default {
  async fetch(req) {
    const u = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (u.pathname !== "/tts") return new Response("ZEVN ses sunucusu calisiyor", { headers: CORS });
    const text = (u.searchParams.get("t") || "").slice(0, 400);
    if (!text) return new Response("metin yok", { status: 400, headers: CORS });
    const pitch = u.searchParams.get("p") || "-18Hz";
    const rate = u.searchParams.get("r") || "-8%";
    try {
      const url = "https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1" +
        "?TrustedClientToken=" + TOKEN + "&Sec-MS-GEC=" + (await gec()) +
        "&Sec-MS-GEC-Version=" + VER + "&ConnectionId=" + crypto.randomUUID().replace(/-/g, "");
      const resp = await fetch(url, { headers: {
        Upgrade: "websocket",
        Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
        Pragma: "no-cache", "Cache-Control": "no-cache",
        "Accept-Language": "en-US,en;q=0.9",
        Cookie: "muid=" + [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("").toUpperCase() + ";" } });
      const ws = resp.webSocket;
      if (!ws) return new Response("Microsoft baglantiyi reddetti (" + resp.status + ")", { status: 502, headers: CORS });
      ws.accept();
      const chunks = [];
      const done = new Promise((res, rej) => {
        const to = setTimeout(() => rej(new Error("zaman asimi")), 15000);
        ws.addEventListener("message", e => {
          if (typeof e.data === "string") {
            if (e.data.includes("Path:turn.end")) { clearTimeout(to); res(); }
          } else {
            const d = new Uint8Array(e.data);
            const hl = (d[0] << 8) | d[1];
            const head = new TextDecoder().decode(d.slice(2, 2 + hl));
            if (head.includes("Path:audio")) chunks.push(d.slice(2 + hl));
          }
        });
        ws.addEventListener("error", () => { clearTimeout(to); rej(new Error("ws hata")); });
        ws.addEventListener("close", () => { clearTimeout(to); res(); });
      });
      const ts = new Date().toISOString();
      ws.send("X-Timestamp:" + ts + "\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n" +
        '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}');
      ws.send("X-RequestId:" + crypto.randomUUID().replace(/-/g, "") + "\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:" + ts + "Z\r\nPath:ssml\r\n\r\n" +
        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='tr-TR'><voice name='" + VOICE +
        "'><prosody pitch='" + pitch + "' rate='" + rate + "'>" + esc(text) + "</prosody></voice></speak>");
      await done;
      try { ws.close(); } catch (_) {}
      const total = chunks.reduce((a, c) => a + c.length, 0);
      if (!total) return new Response("ses gelmedi", { status: 502, headers: CORS });
      const out = new Uint8Array(total); let o = 0;
      for (const c of chunks) { out.set(c, o); o += c.length; }
      return new Response(out, { headers: { ...CORS, "Content-Type": "audio/mpeg" } });
    } catch (e) {
      return new Response("hata: " + (e && e.message || e), { status: 500, headers: CORS });
    }
  }
};
