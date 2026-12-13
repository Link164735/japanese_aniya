/* 轻量服务器：静态站点 + 需求接收 + 在线状态
 *
 * 用法：
 *   node server/server.cjs [端口]
 *   环境变量：
 *     JP_TOKEN   接收需求的令牌（不设则只允许本机提交）
 *     JP_DIR     站点根目录（默认上一级）
 *
 * 接口：
 *   GET  /api/health     → { ok, version, uptime, queue, latest }
 *   POST /api/feedback   → { id, received }   需求落到 data/feedback.jsonl
 *   GET  /api/feedback   → 需要令牌，返回已收需求
 *
 * 注意：这里**不提供**「执行构建」的接口。构建由运营者（或 CI）消费队列后执行，
 *       避免把任意代码执行暴露在网络上。
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const ROOT = process.env.JP_DIR || path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "data");
const FEEDBACK_FILE = path.join(DATA_DIR, "feedback.jsonl");
const PORT = Number(process.argv[2] || process.env.JP_PORT || 8787);
const TOKEN = process.env.JP_TOKEN || "";
const START = Date.now();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > (limit || 64 * 1024)) { reject(new Error("body too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function queueStats() {
  try {
    const lines = fs.readFileSync(FEEDBACK_FILE, "utf8").trim().split("\n").filter(Boolean);
    const pending = lines.filter((l) => {
      try { const j = JSON.parse(l); return j.status !== "done"; } catch (e) { return false; }
    }).length;
    return { total: lines.length, pending: pending };
  } catch (e) {
    return { total: 0, pending: 0 };
  }
}

function currentVersion() {
  try {
    const u = JSON.parse(fs.readFileSync(path.join(ROOT, "updates.json"), "utf8"));
    return u.latest || "";
  } catch (e) { return ""; }
}

function authorized(req, remote) {
  if (!TOKEN) {
    // 没设令牌：只允许本机提交
    return remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1";
  }
  return (req.headers["x-jp-token"] || "") === TOKEN;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;
  const remote = req.socket.remoteAddress;

  // 跨域：允许 PWA / 本地页面调用
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-JP-Token");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204).end(); return; }

  if (p === "/api/health") {
    const q = queueStats();
    json(res, 200, {
      ok: true,
      version: currentVersion(),
      uptime: Math.round((Date.now() - START) / 1000),
      queue: q.pending,
      total: q.total,
      time: new Date().toISOString(),
    });
    return;
  }

  if (p === "/api/feedback" && req.method === "POST") {
    if (!authorized(req, remote)) { json(res, 401, { ok: false, error: "unauthorized" }); return; }
    try {
      const raw = await readBody(req);
      const body = JSON.parse(raw || "{}");
      const text = String(body.text || "").trim();
      if (text.length < 4) { json(res, 400, { ok: false, error: "text too short" }); return; }
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const rec = {
        id: "srv" + Date.now().toString(36),
        at: new Date().toISOString(),
        type: body.type || "feature",
        text: text.slice(0, 2000),
        score: Number(body.score) || 0,
        verdict: body.verdict || "",
        option: body.option || "",
        status: "new",
        from: remote,
      };
      fs.appendFileSync(FEEDBACK_FILE, JSON.stringify(rec) + "\n", "utf8");
      json(res, 200, { ok: true, id: rec.id, received: true });
    } catch (e) {
      json(res, 400, { ok: false, error: String(e.message || e) });
    }
    return;
  }

  if (p === "/api/feedback" && req.method === "GET") {
    if (!authorized(req, remote)) { json(res, 401, { ok: false, error: "unauthorized" }); return; }
    try {
      const lines = fs.readFileSync(FEEDBACK_FILE, "utf8").trim().split("\n").filter(Boolean);
      json(res, 200, { ok: true, items: lines.map((l) => JSON.parse(l)).slice(-50) });
    } catch (e) {
      json(res, 200, { ok: true, items: [] });
    }
    return;
  }

  // 静态文件
  let file = path.join(ROOT, p === "/" ? "index.html" : decodeURIComponent(p));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end("forbidden"); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) file = path.join(ROOT, "index.html");
    fs.readFile(file, (e, buf) => {
      if (e) { res.writeHead(404).end("not found"); return; }
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(buf);
    });
  });
});

server.listen(PORT, "0.0.0.0", () => {
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((n) => n && n.family === "IPv4" && !n.internal).map((n) => n.address);
  console.log("需求服务器已启动");
  console.log("  本机:   http://localhost:" + PORT + "/");
  for (const ip of ips) console.log("  局域网: http://" + ip + ":" + PORT + "/");
  console.log("  健康:   GET /api/health");
  console.log("  需求:   POST /api/feedback" + (TOKEN ? "（需要 X-JP-Token）" : "（仅允许本机，设 JP_TOKEN 才可远程）"));
  console.log("  数据:   " + FEEDBACK_FILE);
});
