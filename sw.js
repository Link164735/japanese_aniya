/* 离线缓存：装到主屏幕后断网也能用 */
const VERSION = "jp-tutor-kuro-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./ios.css",
  "./ios.js",
  "./core.js",
  "./store.js",
  "./app.js",
  "./speech.js",
  "./rhythm.js",
  "./story.js",
  "./data.js",
  "./data_jlpt.js",
  "./data_grammar.js",
  "./data_grammar_extra.js",
  "./data_grammar_related.js",
  "./data_grammar_patterns.js",
  "./data_katakana.js",
  "./data_docs.js",
  "./data_docwords.js",
  "./data_listening_words.js",
  "./data_chars.js",
  "./kuromoji-bridge.js",
  "./vendor/kuromoji/kuromoji.js",
  "./vendor/kuromoji/dict/base.dat.gz",
  "./vendor/kuromoji/dict/cc.dat.gz",
  "./vendor/kuromoji/dict/check.dat.gz",
  "./vendor/kuromoji/dict/tid.dat.gz",
  "./vendor/kuromoji/dict/tid_map.dat.gz",
  "./vendor/kuromoji/dict/tid_pos.dat.gz",
  "./vendor/kuromoji/dict/unk.dat.gz",
  "./vendor/kuromoji/dict/unk_char.dat.gz",
  "./vendor/kuromoji/dict/unk_compat.dat.gz",
  "./vendor/kuromoji/dict/unk_invoke.dat.gz",
  "./vendor/kuromoji/dict/unk_map.dat.gz",
  "./vendor/kuromoji/dict/unk_pos.dat.gz",
  "./manifest.webmanifest",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-180.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 外部接口（识别/AI）不缓存

  // 角色图较大，缓存优先；其余缓存优先、失败回落到网络
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      }).catch(() => caches.match("./index.html"));
    })
  );
});
