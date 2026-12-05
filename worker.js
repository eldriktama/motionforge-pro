/**
 * MotionForge image proxy — Cloudflare Workers AI / FLUX.1 Schnell
 * Configure a Workers AI binding named AI in wrangler.toml.
 * Set ALLOWED_ORIGIN to the exact GitHub Pages origin (currently https://eldriktama.github.io).
 */
const MODEL = "@cf/black-forest-labs/flux-1-schnell";

function cors(origin, allowed) {
  const permitted = allowed === "*" || origin === allowed;
  return {
    "Access-Control-Allow-Origin": permitted ? (allowed === "*" ? "*" : allowed) : "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || "*";
    const headers = cors(origin, allowed);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (allowed !== "*" && origin !== allowed) return Response.json({ error: "Origin tidak diizinkan." }, { status: 403, headers });
    if (request.method !== "POST") return Response.json({ error: "Gunakan POST." }, { status: 405, headers });
    if (!env.AI) return Response.json({ error: "Workers AI binding 'AI' belum dikonfigurasi." }, { status: 500, headers });

    try {
      const body = await request.json();
      const prompt = String(body?.prompt || "").trim();
      if (!prompt) return Response.json({ error: "Prompt wajib diisi." }, { status: 400, headers });
      if (prompt.length > 4000) return Response.json({ error: "Prompt terlalu panjang (maksimal 4000 karakter)." }, { status: 413, headers });
      const result = await env.AI.run(MODEL, { prompt, steps: 4 });
      if (!result?.image) throw new Error("Model tidak mengembalikan data gambar.");
      const binary = atob(result.image);
      const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
      return new Response(bytes, { status: 200, headers: {
        ...headers,
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store",
        "X-MotionForge-Model": MODEL
      }});
    } catch (error) {
      return Response.json({ error: error?.message || "Gagal membuat gambar." }, { status: 502, headers });
    }
  }
};
