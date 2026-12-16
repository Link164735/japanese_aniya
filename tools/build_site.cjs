/* 构建两个可部署目录：
 *   dist-site/  —— 通用版（桌面 + 手机自适应）
 *   dist-ios/   —— iOS 特供版（同代码，加 iOS 清单、安装引导页、Netlify/CF 头文件）
 *
 * 用法：node tools/build_site.cjs
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(ROOT, "..");

const SITE_FILES = [
  "index.html", "styles.css", "ios.css", "manifest.webmanifest", "sw.js",
  "updates.json", "version.js", "app.js", "core.js", "store.js",
  "speech.js", "rhythm.js", "story.js", "feedback.js", "ios.js", "kuromoji-bridge.js",
  "data.js", "data_jlpt.js", "data_grammar.js", "data_grammar_extra.js",
  "data_grammar_related.js", "data_grammar_patterns.js", "data_katakana.js", "data_docs.js",
  "data_docwords.js", "data_listening_words.js", "data_chars.js",
  "README.md",
];

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function buildBase(target) {
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(target, { recursive: true });
  let missing = [];
  for (const f of SITE_FILES) {
    const src = path.join(ROOT, f);
    if (!fs.existsSync(src)) { missing.push(f); continue; }
    fs.copyFileSync(src, path.join(target, f));
  }
  copyDir(path.join(ROOT, "assets"), path.join(target, "assets"));
  copyDir(path.join(ROOT, "vendor"), path.join(target, "vendor"));
  return missing;
}

// ---------- 通用版 ----------
const siteDir = path.join(OUT, "dist-site");
const miss1 = buildBase(siteDir);

// ---------- iOS 特供版 ----------
const iosDir = path.join(OUT, "dist-ios");
const miss2 = buildBase(iosDir);

// iOS 专用清单：竖屏、全屏、启动地址带标记
const manifest = {
  name: "日语学习 · 陪学版",
  short_name: "日语学习",
  description: "N5–N1 词汇 / 语法 / 阅读 / 听力 / 口语跟读，带记忆曲线与陪学角色",
  lang: "zh-CN",
  start_url: "./index.html?ios=1",
  scope: "./",
  display: "standalone",
  orientation: "portrait",
  background_color: "#150f1a",
  theme_color: "#ff5fa2",
  icons: [
    { src: "assets/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" },
    { src: "assets/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
  ],
};
fs.writeFileSync(path.join(iosDir, "manifest.webmanifest"), JSON.stringify(manifest, null, 2), "utf8");

// iOS 安装引导页
const guide = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>安装到 iPhone</title>
<link rel="stylesheet" href="styles.css" />
<link rel="stylesheet" href="ios.css" />
</head>
<body class="ios">
<div id="app" style="max-width:560px">
  <h1 style="font-size:22px">把「日语学习」装到 iPhone</h1>
  <p class="muted">本页面只在 iOS 上显示引导。整个应用离线可用，学习记录存在本机。</p>

  <div class="panel-card">
    <h3 style="margin-top:0">① 用 Safari 打开这个网址</h3>
    <p class="muted small">必须是 Safari。微信 / QQ 里打开的不行，要点右上角「在浏览器中打开」。</p>

    <h3>② 点底部的分享按钮</h3>
    <p class="muted small">就是方框 + 向上箭头 <b>⬆️</b> 那个图标。</p>

    <h3>③ 选「添加到主屏幕」</h3>
    <p class="muted small">在分享面板里往下滑，找不到就点「编辑操作…」把它打开。名称填「日语学习」。</p>

    <h3>④ 从主屏幕图标打开</h3>
    <p class="muted small">全屏、没有地址栏。第一次打开会缓存全部资源，之后断网也能背单词。</p>
  </div>

  <div class="row gap wrap" style="margin-top:16px">
    <a class="btn primary" href="index.html">开始使用</a>
  </div>

  <p class="muted small" style="margin-top:18px">
    提示：口语跟读需要麦克风，Safari 会弹一次授权；点「允许」即可。<br>
    换了网址学习记录不会跟过去，换之前先在「设置 → 导出」备份。
  </p>
</div>
<script src="ios.js"></script>
</body>
</html>`;
fs.writeFileSync(path.join(iosDir, "install.html"), guide, "utf8");

// Netlify / Cloudflare 的缓存与头设置
const headers = `/*
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin

/sw.js
  Cache-Control: no-cache

/index.html
  Cache-Control: no-cache

/assets/*
  Cache-Control: public, max-age=604800
`;
fs.writeFileSync(path.join(iosDir, "_headers"), headers, "utf8");

console.log("dist-site:", fs.readdirSync(siteDir).length, "项", miss1.length ? "缺 " + miss1.join(",") : "");
console.log("dist-ios :", fs.readdirSync(iosDir).length, "项", miss2.length ? "缺 " + miss2.join(",") : "");
