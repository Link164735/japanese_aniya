/* 极简静态服务器：本机/局域网测试用
 * 用法：node tools/serve.cjs [端口]
 * 注意：http://<局域网IP> 不是安全上下文，Service Worker 和麦克风会被浏览器限制；
 *       要完整体验请用 HTTPS（如 tailscale serve / GitHub Pages）。
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const root = path.resolve(__dirname, "..");
const port = Number(process.argv[2] || 8080);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

http
  .createServer((req, res) => {
    const urlPath = decodeURIComponent(req.url.split("?")[0]);
    let file = path.join(root, urlPath === "/" ? "index.html" : urlPath);
    if (!file.startsWith(root)) {
      res.writeHead(403).end("forbidden");
      return;
    }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        // SPA 回退
        file = path.join(root, "index.html");
      }
      fs.readFile(file, (e, buf) => {
        if (e) { res.writeHead(404).end("not found"); return; }
        res.writeHead(200, {
          "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
          "Cache-Control": "no-cache",
        });
        res.end(buf);
      });
    });
  })
  .listen(port, "0.0.0.0", () => {
    const ips = Object.values(os.networkInterfaces())
      .flat()
      .filter((n) => n && n.family === "IPv4" && !n.internal)
      .map((n) => n.address);
    console.log("本地:  http://localhost:" + port + "/");
    for (const ip of ips) console.log("局域网: http://" + ip + ":" + port + "/");
    console.log("（iPhone 与电脑同一 Wi-Fi 时可访问；要装到主屏幕请用 HTTPS）");
  });
