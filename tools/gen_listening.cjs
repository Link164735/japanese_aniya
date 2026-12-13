const fs = require("fs");
const path = require("path");

globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ["data", "data_jlpt", "data_grammar", "data_grammar_extra", "data_docs", "data_docwords", "data_grammar_patterns", "core", "speech", "rhythm", "data_chars", "story", "store"]) {
  require(path.join(__dirname, "..", f + ".js"));
}
const S = globalThis.JPStore;
S.load();

// 假名 → 罗马字（够用即可）
const R = {
  あ: "a", い: "i", う: "u", え: "e", お: "o",
  か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko", が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so", ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to", だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no", は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo", ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo", や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro", わ: "wa", を: "o", ん: "n",
  きゃ: "kya", きゅ: "kyu", きょ: "kyo", しゃ: "sha", しゅ: "shu", しょ: "sho",
  ちゃ: "cha", ちゅ: "chu", ちょ: "cho", にゃ: "nya", にゅ: "nyu", にょ: "nyo",
  ひゃ: "hya", ひゅ: "hyu", ひょ: "hyo", みゃ: "mya", みゅ: "myu", みょ: "myo",
  りゃ: "rya", りゅ: "ryu", りょ: "ryo", ぎゃ: "gya", ぎゅ: "gyu", ぎょ: "gyo",
  じゃ: "ja", じゅ: "ju", じょ: "jo", びゃ: "bya", びゅ: "byu", びょ: "byo",
  ぴゃ: "pya", ぴゅ: "pyu", ぴょ: "pyo",
};
function kanaToRomaji(s) {
  let out = "";
  let i = 0;
  while (i < s.length) {
    const two = s.slice(i, i + 2);
    if (R[two]) { out += R[two]; i += 2; continue; }
    const ch = s[i];
    if (ch === "っ") {
      const next = s[i + 1];
      const nx = R[s.slice(i + 1, i + 3)] || R[next] || "";
      out += nx ? nx[0] : "";
      i += 1;
      continue;
    }
    if (ch === "ー") { out += out.slice(-1); i += 1; continue; }
    out += R[ch] || ch;
    i += 1;
  }
  return out;
}

const bank = S.wordBank().filter((v) => {
  if (!v.w || !v.k || !v.zh) return false;
  if (!v.level || v.level < 1 || v.level > 5) return false;
  if (!/^[\u3040-\u309f\u30a0-\u30ffー]+$/.test(v.k)) return false; // 假名必须纯假名
  if (v.w.length > 8) return false;
  if (v.zh.length > 12) return false;
  return true;
});

const quota = { 5: 70, 4: 60, 3: 55, 2: 45, 1: 40 };
const used = new Set();
const out = [];
for (const lv of [5, 4, 3, 2, 1]) {
  const pool = bank.filter((v) => v.level === lv);
  // 均匀取样，优先短词
  pool.sort((a, b) => a.k.length - b.k.length);
  const step = Math.max(1, Math.floor(pool.length / quota[lv]));
  let n = 0;
  for (let i = 0; i < pool.length && n < quota[lv]; i += step) {
    const v = pool[i];
    if (used.has(v.k)) continue;
    used.add(v.k);
    out.push({
      id: "lw" + lv + "_" + n,
      type: "word",
      level: lv,
      audio: v.w,
      answer: v.k,
      zh: v.zh,
      hint: kanaToRomaji(v.k),
    });
    n += 1;
  }
}

const lines = [];
lines.push("/* 听力词条：从 9720 词库按等级生成（tools/gen_listening.cjs） */");
lines.push("(function (root) {");
lines.push("  root.JPListeningWords = " + JSON.stringify(out) + ";");
lines.push("})(typeof globalThis !== 'undefined' ? globalThis : this);");
fs.writeFileSync(path.join(__dirname, "..", "data_listening_words.js"), lines.join("\n"), "utf8");

const byLevel = {};
for (const x of out) byLevel[x.level] = (byLevel[x.level] || 0) + 1;
console.log("生成", out.length, "条听力词：", JSON.stringify(byLevel));
console.log("样例:", JSON.stringify(out.slice(0, 3), null, 0));
console.log("文件大小:", Math.round(fs.statSync("data_listening_words.js").size / 1024), "KB");
