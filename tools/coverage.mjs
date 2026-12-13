import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
require("../data.js");
require("../data_jlpt.js");
require("../data_docs.js");
require("../data_docwords.js");
require("../core.js");
require("../store.js");

const C = globalThis.JPCore;
const S = globalThis.JPStore;
S.load();

const dict = S.dict();
const withZh = [...dict.values()].filter((e) => e.zh).length;
const readingOnly = [...dict.values()].filter((e) => !e.zh).length;
console.log("词典条目:", dict.size, " 有释义:", withZh, " 仅读音:", readingOnly);
console.log("词库:", S.wordBank().length, " 分级:", [...S.levelCounts().entries()].sort((a, b) => b[0] - a[0]));

let total = 0, known = 0, glossed = 0;
const missing = new Map();
for (const r of S.readingsAll()) {
  for (const line of r.lines) {
    for (const tok of C.segment(line, dict)) {
      if (!tok.known) continue;
      if (!/[\u4e00-\u9fff]/.test(tok.text)) continue; // 只统计含汉字的词
      total += 1;
      known += 1;
      if (tok.entry.zh) glossed += 1;
      else missing.set(tok.text, (missing.get(tok.text) || 0) + 1);
    }
  }
}
console.log(`文章含汉字词 token: ${total}，命中词典: ${known}（${((known / total) * 100).toFixed(1)}%），其中有释义: ${glossed}`);
console.log("只有读音、没释义的高频词（前 25）:", [...missing.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25));
