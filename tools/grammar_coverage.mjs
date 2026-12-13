import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ["data", "data_jlpt", "data_docs", "data_docwords", "data_grammar_patterns", "core", "store"]) require("../" + f + ".js");

const C = globalThis.JPCore;
const S = globalThis.JPStore;
const P = globalThis.JPGrammarPatterns;
S.load();
const dict = S.dict();

const text = `先月、私は小さな町へ引っ越してきた。実は、この町に来るのは初めてだった。駅を出ると、なんと、目の前に大きな朝市があった。通りはやや狭いが、人は多かった。正直、少し驚いた。毎朝、私は七時までに家を出る。天気が気になるので、起きてすぐ窓を開けて空を見る。今日は雨が降りそうだ。天気予報によると、午後は晴れるそうだ。傘を持っていくかどうか、少し迷う。忙しいし、覚えることも多いし、大変だが、忙しくても休むわけにはいかない。`;

const lines = C.splitSentences(text);
let withPattern = 0, totalPats = 0;
const uncovered = [];
for (const s of lines) {
  const r = C.analyzeSentence(s, dict, P);
  if (r.patterns.length) withPattern += 1;
  else uncovered.push(s);
  totalPats += r.patterns.length;
}
console.log("句子数:", lines.length);
console.log("能匹配到句型的句子:", withPattern, `(${((withPattern / lines.length) * 100).toFixed(0)}%)`);
console.log("平均每句命中句型数:", (totalPats / lines.length).toFixed(2));
if (uncovered.length) console.log("未匹配句型的句子:\n  " + uncovered.join("\n  "));
