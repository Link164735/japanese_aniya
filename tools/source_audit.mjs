import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ["data", "data_jlpt", "data_docs", "data_docwords", "data_grammar_patterns", "core", "store"]) require("../" + f + ".js");

const C = globalThis.JPCore;
const S = globalThis.JPStore;
S.load();
const dict = S.dict();

const dir = path.resolve(import.meta.dirname, "../extract");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".txt"));

const seen = new Set();      // 词库里出现过的词
const unknown = new Map();   // 文档里出现但词库没收的含汉字片段
let totalTok = 0, knownTok = 0;

for (const f of files) {
  const text = fs.readFileSync(path.join(dir, f), "utf8");
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    // 只分析日文行（含假名、无大量中文标点）
    if (!/[\u3040-\u30ff]/.test(line)) continue;
    if (/[\u4e00-\u9fff].{20,}/.test(line) && !/。/.test(line)) continue;
    for (const tok of C.segment(line, dict)) {
      totalTok += 1;
      if (tok.known) {
        knownTok += 1;
        seen.add(tok.text);
      } else if (/[\u4e00-\u9fff]/.test(tok.text)) {
        unknown.set(tok.text, (unknown.get(tok.text) || 0) + 1);
      }
    }
  }
}

const bank = S.wordBank();
console.log("词库总量:", bank.length, "（其中 data.js 核心词带例句 70 个）");
console.log("文件夹里出现、且词库已收录的不同词:", seen.size);
console.log("词库词条中出现在这 20 个文件里的比例:", ((seen.size / bank.length) * 100).toFixed(1) + "%");
console.log("文件分词 token:", totalTok, " 命中词典:", knownTok, `(${((knownTok / totalTok) * 100).toFixed(0)}%)`);
const top = [...unknown.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
console.log("文件里高频但词库没有的含汉字片段（前 30）:", top.map((x) => x[0]).join(" "));
console.log("这类未知片段总数:", unknown.size);
