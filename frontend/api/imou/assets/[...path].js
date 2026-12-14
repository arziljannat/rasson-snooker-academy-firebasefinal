// Same-origin proxy for the public Imou player worker and WebAssembly assets.
// Imou's SDK creates a Web Worker; browsers require the worker script to share
// the page's origin, so these files are fetched server-side from Central Monitor.
module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rawPath = req.query && req.query.path;
  const assetPath = Array.isArray(rawPath) ? rawPath.join("/") : String(rawPath || "");

  // Only expose files beneath the known public WasmLib directory.
  if (
    !assetPath.startsWith("WasmLib/") ||
    assetPath.includes("..") ||
    !/^[A-Za-z0-9_./-]+$/.test(assetPath)
  ) {
    return res.status(400).json({ error: "Invalid Imou asset path" });
  }

  try {
    const upstreamUrl = "https://rasson-central-monitor.vercel.app/" + assetPath;
    const upstream = await fetch(upstreamUrl, { method: req.method });

    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: "Imou asset unavailable" });
    }

    const extension = assetPath.split(".").pop().toLowerCase();
    const contentTypes = {
      js: "application/javascript; charset=utf-8",
      wasm: "application/wasm",
      json: "application/json; charset=utf-8",
      data: "application/octet-stream",
      bin: "application/octet-stream"
    };

    res.setHeader("Content-Type", contentTypes[extension] || "application/octet-stream");
    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (req.method === "HEAD") return res.status(200).end();

    const bytes = Buffer.from(await upstream.arrayBuffer());
    return res.status(200).send(bytes);
  } catch (error) {
    console.error("[Imou asset proxy]", error);
    return res.status(502).json({ error: "Imou asset proxy failed" });
  }
};
