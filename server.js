// Lokal test serveri: node server.js -> http://localhost:3000
// api/chat.js ni Vercel serverless funksiya sifatida ishlatadi.
// Ishga tushirishdan oldin GEMINI_API_KEY ni .env fayliga yozing (yoki tashqi muhitda o'rnatish mumkin).

const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

// .env yukla (Windows \r belgilarini ham tozalab)
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
  }
}

const handler = require("./api/chat.js");
const healthHandler = require("./api/health.js");
const { createAgent } = require("./agent/agent.js");
const PORT = process.env.PORT || 3000;
const agent = createAgent({ dir: __dirname, port: PORT });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const MAX_BODY_BYTES = 15 * 1024 * 1024; // 15 MB (rasmlar uchun)

const server = http.createServer(async (req, res) => {
  const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (parsed.pathname.startsWith("/agent/")) {
    return agent.handle(req, res, parsed.pathname);
  }

  if (parsed.pathname === "/api/health") {
    const mockRes = {
      code: 200,
      status(c) { this.code = c; return this; },
      json(o) { res.writeHead(this.code, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(o)); },
    };
    return healthHandler({ method: req.method, headers: req.headers }, mockRes);
  }

  if (parsed.pathname === "/api/chat") {
    let chunks = [];
    let totalBytes = 0;

    try {
      for await (const c of req) {
        totalBytes += c.length;
        if (totalBytes > MAX_BODY_BYTES) {
          res.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
          return res.end(JSON.stringify({ error: "So'rov hajmi juda katta (maksimum 15 MB)" }));
        }
        chunks.push(c);
      }

      const raw = Buffer.concat(chunks).toString("utf8");
      let body = {};
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch (_) {
          res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
          return res.end(JSON.stringify({ error: "Noto'g'ri JSON format" }));
        }
      }

      const mockReq = {
        method: req.method,
        headers: req.headers,
        query: Object.fromEntries(parsed.searchParams.entries()),
        body,
      };

      const mockRes = {
        headers: {},
        statusCode: 200,
        status(c) {
          this.statusCode = c;
          return this;
        },
        setHeader(k, v) {
          this.headers[k] = v;
        },
        json(o) {
          if (res.writableEnded) return;
          res.writeHead(this.statusCode, {
            "Content-Type": "application/json; charset=utf-8",
            ...this.headers,
          });
          res.end(JSON.stringify(o));
        },
        send(o) {
          if (res.writableEnded) return;
          if (typeof o === "object") return this.json(o);
          res.writeHead(this.statusCode, {
            "Content-Type": "text/plain; charset=utf-8",
            ...this.headers,
          });
          res.end(String(o));
        },
      };

      await handler(mockReq, mockRes);
    } catch (e) {
      if (!res.writableEnded) {
        res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: e.message || "Server xatosi" }));
      }
    }
    return;
  }

  // Statik fayllar
  const reqPath = parsed.pathname === "/" ? "/index.html" : parsed.pathname;
  const cleanRel = path.normalize(reqPath).replace(/^(\.\.[\/\\])+/, "").replace(/^[/\\]+/, "");
  const fp = path.resolve(__dirname, cleanRel);

  if (!fp.startsWith(path.resolve(__dirname)) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Topilmadi: " + reqPath);
  }

  const ext = path.extname(fp).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(fp).pipe(res);
});

function lanIps() {
  const out = [];
  for (const list of Object.values(require("os").networkInterfaces())) {
    for (const i of list || []) if (i.family === "IPv4" && !i.internal) out.push(i.address);
  }
  return out;
}

// HOST=127.0.0.1 qo'yilsa faqat shu kompyuterning o'zidan kirish mumkin (telefon ulanmaydi).
const HOST = process.env.HOST || "0.0.0.0";
server.listen(PORT, HOST, () => {
  console.log(`Aurius lokal server: http://localhost:${PORT}`);
  if (HOST === "0.0.0.0") for (const ip of lanIps()) console.log(`Telefondan (bir xil Wi-Fi): http://${ip}:${PORT}`);
  console.log(`\nAGENT KALITI (Sozlamalar > Agent kaliti ga kiriting): ${agent.token}\n`);
  if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) {
    console.log("⚠ GEMINI_API_KEY yo'q. Papkada .env fayl yarating:");
    console.log("   GEMINI_API_KEY=sizning_kalitingiz");
  }
});