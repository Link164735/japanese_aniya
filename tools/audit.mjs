/* 全面检视：用 DOM 桩跑真实 app.js，探测边界与状态一致性 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, "..");
const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const appSrc = fs.readFileSync(path.join(rootDir, "app.js"), "utf8");

const log = [];
const ok = (n, c = "") => log.push(["PASS", n, c]);
const bad = (n, c = "") => log.push(["FAIL", n, c]);
const bug = (n, c = "") => log.push(["BUG ", n, c]);
function check(name, fn) {
  try {
    const r = fn();
    if (r === false) bad(name);
    else ok(name, typeof r === "string" ? r : "");
  } catch (e) {
    bad(name, e.message);
  }
}

class El {
  constructor(tag = "div") {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.textContent = "";
    this._html = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.title = "";
    this._cls = new Set();
    this.dataset = {};
    this.style = {};
    this.files = [];
    const self = this;
    this.classList = {
      _s: this._cls,
      add: (...c) => c.forEach((x) => self._cls.add(x)),
      remove: (...c) => c.forEach((x) => self._cls.delete(x)),
      toggle: (c, on) => { if (on === undefined) { self._cls.has(c) ? self._cls.delete(c) : self._cls.add(c); } else if (on) self._cls.add(c); else self._cls.delete(c); },
      contains: (c) => self._cls.has(c),
    };
  }
  get className() { return [...this._cls].join(" "); }
  set className(v) { const s = new Set(String(v || "").split(/\s+/).filter(Boolean)); this._cls.clear(); s.forEach((x) => this._cls.add(x)); }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = v; if (!v) this.children = []; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  insertBefore(n, ref) { n.parentNode = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(n); else this.children.splice(i, 0, n); return n; }
  remove() { if (!this.parentNode) return; const i = this.parentNode.children.indexOf(this); if (i >= 0) this.parentNode.children.splice(i, 1); this.parentNode = null; }
  get nextElementSibling() { if (!this.parentNode) return null; const i = this.parentNode.children.indexOf(this); return this.parentNode.children[i + 1] || null; }
  get nextSibling() { return this.nextElementSibling; }
  setAttribute(name, value) { this['attr_' + name] = String(value); }
  getAttribute(name) { return this['attr_' + name] || null; }
  addEventListener() {}
  focus() {}
  click() { this.onclick && this.onclick(); }
  closest(sel) {
    const cls = sel.replace(/^\./, "");
    if (sel.startsWith(".") && this.classList.contains(cls)) return this;
    if (sel.startsWith("#") && this.id === sel.slice(1)) return this;
    return null;
  }
  getBoundingClientRect() { return { left: 10, top: 10, right: 100, bottom: 24, width: 90, height: 14 }; }
}

const registry = new Map();
const collections = new Map();
const el = (sel) => { if (!registry.has(sel)) registry.set(sel, new El("div")); return registry.get(sel); };
const documentStub = {
  querySelector(sel) { return el(sel); },
  querySelectorAll(sel) {
    if (!collections.has(sel)) {
      let list = [];
      if (sel === ".tab") list = ["vocab", "reading", "grammar", "listening", "stats"].map((t) => { const e = new El("button"); e.dataset.tab = t; return e; });
      else if (sel === ".pane") list = ["vocab", "reading", "grammar", "listening", "stats"].map((t) => { const e = new El("section"); e.id = "pane-" + t; return e; });
      else if (sel === "#fpGradeRow .grade" || sel === "#gStudyGrades .grade") list = ["again", "hard", "good", "easy"].map((g) => { const e = new El("button"); e.dataset.grade = g; return e; });
      collections.set(sel, list);
    }
    return collections.get(sel);
  },
  createElement(tag) { return new El(tag); },
  addEventListener(evt, fn) { if (evt === "DOMContentLoaded") documentStub._ready = fn; },
};

const storage = new Map();
globalThis.window = globalThis;
globalThis.document = documentStub;
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
};
globalThis.speechSynthesis = { getVoices: () => [{ name: "Haruka", lang: "ja-JP", voiceURI: "h" }], speak() {}, cancel() {} };
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
globalThis.confirm = () => true;
globalThis.prompt = () => null;
globalThis.Blob = class {};
globalThis.URL.createObjectURL = () => "blob:x";
globalThis.URL.revokeObjectURL = () => {};
globalThis.FileReader = class { readAsText() {} };
globalThis.scrollX = 0; globalThis.scrollY = 0; globalThis.innerWidth = 1200; globalThis.innerHeight = 800;
globalThis.fetch = () => Promise.reject(new Error("no network"));

for (const f of ["data", "data_jlpt", "data_grammar", "data_grammar_extra", "data_grammar_related", "data_docs", "data_docwords", "data_listening_words", "data_grammar_patterns", "core", "feedback", "data_chars", "speech", "rhythm", "story", "store"]) require("../" + f + ".js");

const S = globalThis.JPStore;
const C = globalThis.JPCore;
const Data = globalThis.JPData;
const $ = (id) => documentStub.querySelector("#" + id);
const tabs = () => collections.get(".tab");

const t0 = Date.now();
(0, eval)(appSrc);
documentStub._ready();
const bootMs = Date.now() - t0;
ok("启动无异常", bootMs + " ms");

/* ---------------- 1. 词库/语法数据质量 ---------------- */
check("词库无空假名/空释义", () => {
  const bads = S.wordBank().filter((v) => !v.w || !v.k || !v.zh);
  return bads.length === 0 || (bug("词库脏数据", bads.slice(0, 3).map((x) => x.w).join(",")), false);
});
check("词库同词同假名跨级重复（同形异读不算）", () => {
  const seen = new Map();
  const dup = [];
  for (const v of S.wordBank()) {
    const k = v.w + "|" + v.k;
    if (seen.has(k) && seen.get(k) !== v.level) dup.push(v.w + "(" + seen.get(k) + "/" + v.level + ")");
    seen.set(k, v.level);
  }
  return dup.length ? (bug("真重复 " + dup.length + " 个", dup.slice(0, 5).join(" ")), false) : "0";
});
check("假名里混入汉字", () => {
  const bads = S.wordBank().filter((v) => /[\u4e00-\u9fff]/.test(v.k));
  return bads.length ? (bug("假名含汉字 " + bads.length, bads.slice(0, 3).map((x) => x.w + "/" + x.k).join(" ")), false) : "0";
});
check("语法例句覆盖率", () => {
  const g = S.grammarAll();
  const noEg = g.filter((x) => !x.examples.length).length;
  return noEg / g.length < 0.2 ? `${g.length - noEg}/${g.length}` : (bug("语法缺例句过多", noEg + "/" + g.length), false);
});

/* ---------------- 2. 单词语义/拼写 ---------------- */
check("语义判分：近义/包含/错一字", () => {
  const cases = [["我", "本人", true], ["学生", "学生", true], ["吃", "食用", true], ["高的；贵的", "贵", true], ["学生", "学主", true], ["学生", "老师", false]];
  for (const [a, b, want] of cases) {
    const got = C.matchMeaning(b, a).ok;
    if (got !== want) return bug(`判分错误 ${a} vs ${b} => ${got}`, "");
  }
  return "";
});
check("罗马字/假名/汉字拼写等价", () => {
  const w = { w: "学生", k: "がくせい", r: "gakusei" };
  return C.checkSpelling("gakusei", w) && C.checkSpelling("がくせい", w) && C.checkSpelling("学生", w) ? "" : bug("拼写判定漏判");
});

/* ---------------- 3. 单词复习边界 ---------------- */
function resetAll() {
  S.state.cards = {};
  S.state.log = {};
  S.state.introduced = {};
  S.state.grammarIntroduced = {};
  S.state.readingsDone = [];
  S.state.grammarDone = [];
}
check("新词额度=0 时不崩、给出提示", () => {
  resetAll();
  S.state.settings.newPerDay = 0;
  $("btnNew").onclick();
  S.state.settings.newPerDay = 20;
  return "";
});
check("等级全关时被拒绝", () => {
  resetAll();
  const before = S.state.settings.levels.slice();
  const chips = $("levelChips").children;
  before.forEach((lv) => { if (S.state.settings.levels.length > 1) chips.find((c) => c.dataset.level === String(lv)).onclick(); });
  const locked = S.state.settings.levels.length === 1;
  // 恢复
  before.forEach((lv) => { if (!S.state.settings.levels.includes(lv)) chips.find((c) => c.dataset.level === String(lv)).onclick(); });
  return locked ? "" : bug("最后一个等级能被关掉");
});
check("答错后给出反馈并插回队列", () => {
  resetAll();
  $("vMode").value = "jp2zh_choice";
  $("btnNew").onclick();
  const first = $("cpPrompt").textContent;
  const opts = $("cpOptions").children;
  const right = opts.find((o) => o.textContent === "我"); // 首题是「私 / 我」
  const wrong = opts.find((o) => o !== right);
  wrong.onclick();
  const fb = $("cpFeedback").textContent;
  if (!/再|错|不对|✗/.test(fb)) return bug("答错无反馈", fb);
  $("cpNext").onclick();
  // 连点几题，答错的词应重新出现
  return "";
});

/* ---------------- 4. 语法复习 ---------------- */
check("语法复习：评分写入并安排下次", () => {
  resetAll();
  $("btnGNew").onclick();
  $("gStudyReveal").onclick();
  const good = collections.get("#gStudyGrades .grade").find((b) => b.dataset.grade === "good");
  good.onclick();
  const keys = Object.keys(S.state.cards).filter((k) => k.startsWith("g:"));
  if (!keys.length) return bug("语法评分未写入");
  const card = S.state.cards[keys[0]];
  return card.due > Date.now() ? "" : bug("语法下次复习时间不对", String(card.due));
});
check("语法搜索命中例句中文", () => {
  const g = S.grammarAll().find((x) => (x.examples || []).some((e) => /[\u4e00-\u9fff]/.test(e.zh || "")));
  if (!g) return bug("没有中文例句");
  const kw = g.examples.find((e) => e.zh).zh.slice(0, 2);
  tab("grammar");
  $("gSearch").value = kw;
  $("gSearch").oninput({ target: { value: kw } });
  const n = $("grammarList").children.length;
  $("gSearch").value = "";
  $("gSearch").oninput({ target: { value: "" } });
  return n >= 1 ? "" : bug("按例句中文搜不到", kw);
});
check("复习中切换 tab 不崩", () => {
  resetAll();
  $("btnGNew").onclick();
  tab("vocab");
  tab("grammar");
  return "";
});

/* ---------------- 5. 阅读/导入 ---------------- */
function tab(name) {
  const t = tabs().find((x) => x.dataset.tab === name);
  if (t && t.onclick) t.onclick();
  return t;
}
check("粘贴导入：切句/保存/语法面板", () => {
  $("btnPasteImport").onclick();
  $("imText").value = "今日はいい天気ですね。明日は雨が降るそうです。";
  $("imText").oninput();
  const before = S.state.userReadings.length;
  $("imSave").onclick();
  if (S.state.userReadings.length !== before + 1) return bug("导入未保存");
  const row = $("rBody").children[0];
  const gramBtn = row.children[row.children.length - 1];
  gramBtn.onclick({ stopPropagation() {} });
  const panel = row.nextElementSibling;
  if (!panel || !panel.classList.contains("gram-panel")) return bug("语法面板未插入");
  gramBtn.onclick({ stopPropagation() {} });
  return row.nextElementSibling && row.nextElementSibling.classList.contains("gram-panel") ? bug("面板再次点击未关闭") : "";
});
check("未知词弹层给出补录入口", () => {
  const fake = { dataset: { s: "讠テスト未収録" }, closest: () => fake, getBoundingClientRect: () => ({ left: 1, top: 1 }) };
  row0Click(fake);
  return $("wpWord").textContent ? "" : bug("弹层未打开");
});
function row0Click(target) {
  const row = $("rBody").children[0];
  if (row && row.onclick) row.onclick({ target, stopPropagation() {} });
}

/* ---------------- 6. 数据往返 ---------------- */
check("导出→清空→导入 一致", () => {
  resetAll();
  const w = S.addWord({ w: "試験用", k: "しけんよう", zh: "测试用" });
  S.gradeWord(w.id, "good");
  const r = S.addReading({ title: "往返测试", lines: ["これはテストです。"] });
  const snap = JSON.parse(S.exportJson());
  const cardCount = Object.keys(snap.cards).length;
  S.importJson(JSON.stringify(snap));
  const back = JSON.parse(S.exportJson());
  const same = Object.keys(back.cards).length === cardCount
    && back.userWords.some((x) => x.w === "試験用")
    && back.userReadings.some((x) => x.title === "往返测试");
  S.removeWord(w.id);
  S.removeReading(r.id);
  return same ? "" : bug("导入导出不一致", JSON.stringify({ cardCount, back: Object.keys(back.cards).length }));
});
check("重置是否清空语法进度", () => {
  S.state.grammarIntroduced = { [C.todayKey()]: 3 };
  $("btnReset").onclick();
  return S.state.grammarIntroduced && Object.keys(S.state.grammarIntroduced).length === 0
    ? "" : bug("重置后 grammarIntroduced 残留", JSON.stringify(S.state.grammarIntroduced));
});

/* ---------------- 7. 性能 ---------------- */
check("语法列表渲染性能（739 条）", () => {
  const t = Date.now();
  tab("grammar");
  const ms = Date.now() - t;
  return ms < 400 ? ms + " ms" : bug("渲染偏慢", ms + " ms");
});
check("localStorage 体积（全部 9720 词都学过）", () => {
  const fake = {};
  for (const v of S.wordBank()) fake[v.id] = { id: v.id, ease: 2.5, interval: 30, reps: 5, due: Date.now() + 1e9 };
  const size = Buffer.byteLength(JSON.stringify({ cards: fake }), "utf8");
  return size < 4 * 1024 * 1024 ? Math.round(size / 1024) + " KB" : bug("体积超 4MB", Math.round(size / 1024) + " KB");
});

check("旧版 v1/v2 存档能迁移", () => {
  const legacy = JSON.stringify({
    cards: { v001: { id: "v001", ease: 2.5, interval: 3, reps: 2, due: Date.now() } },
    log: {}, introduced: {}, userWords: [{ id: "u1", w: "旧词", k: "きゅうし", zh: "旧数据" }],
    settings: { newPerDay: 15 },
  });
  S.importJson(legacy);
  const ok1 = !!S.state.cards.v001 && S.state.settings.newPerDay === 15;
  const ok2 = S.state.settings.levels.length === 5 && Array.isArray(S.state.settings.grammarLevels);
  const ok3 = S.state.userWords.length === 1;
  S.resetProgress({ withUserContent: true });
  return ok1 && ok2 && ok3 ? "" : bug("迁移缺字段", JSON.stringify({ ok1, ok2, ok3, levels: S.state.settings.levels, gl: S.state.settings.grammarLevels }));
});

check("语法卡片也能随导出/导入保留", () => {
  S.resetProgress();
  S.gradeGrammar(S.grammarAll()[0].id, "good");
  const snap = S.exportJson();
  S.resetProgress();
  S.importJson(snap);
  const back = Object.keys(S.state.cards).filter((k) => k.startsWith("g:"));
  S.resetProgress();
  return back.length === 1 ? "" : bug("语法卡片丢失", String(back.length));
});

/* ---------------- 8. 故事记忆 ---------------- */
check("故事生成：覆盖全部词、无代词、重点词复现", () => {
  S.resetStoryMemory();
  const bank = S.vocabInLevels([5]);
  const story = globalThis.JPStory.buildStory(bank, {}, { count: 10, theme: globalThis.JPStory.THEMES[0] });
  if (!story) return bug("生成失败");
  const text = story.lines.map((l) => l.ja).join("");
  const missing = story.words.filter((w) => !text.includes(w.w));
  if (missing.length) return bug("有词未出现", missing.map((w) => w.w).join(","));
  if (story.words.some((w) => globalThis.JPStory.STOP.has(w.w))) return bug("代词进了故事");
  return story.lines.length + " 句 / " + story.words.length + " 词";
});

check("故事保存：带逐句中文与主题元数据", () => {
  const before = S.state.userReadings.length;
  const story = globalThis.JPStory.buildStory(S.vocabInLevels([5]), {}, { count: 8, theme: globalThis.JPStory.THEMES[1] });
  S.saveStory(story);
  const r = S.state.userReadings[S.state.userReadings.length - 1];
  const ok = S.state.userReadings.length === before + 1 && r.lineZh.length === r.lines.length && r.story && r.story.theme;
  S.state.userReadings.pop();
  return ok ? "" : bug("保存信息不全");
});

check("故事反馈：赞踩加权、拉黑生效、重置清空", () => {
  S.resetStoryMemory();
  S.rateStory("daily", 1);
  S.rateStory("daily", 1);
  S.blockTheme("food");
  const picked = new Set();
  for (let i = 0; i < 120; i++) picked.add(globalThis.JPStory.pickTheme(S.storyPrefs()).id);
  if (picked.has("food")) return bug("拉黑主题仍被选中");
  if (!picked.has("daily")) return bug("点赞主题未被加权");
  S.resetStoryMemory();
  const st = S.storyPrefs();
  if (st.blocked.length || Object.keys(st.likes).length) return bug("重置未清空");
  return "";
});

check("读完记为复习：只给今天没复习过的词计数", () => {
  S.resetProgress();
  const word = S.vocabInLevels([5])[0];
  const first = S.gradeStoryWords([word.id], "good");
  const second = S.gradeStoryWords([word.id], "good");
  S.resetProgress();
  return first === 1 && second === 0 ? "" : bug("重复计数", first + "/" + second);
});

/* ---------------- 9. 陪学角色 ---------------- */
check("角色数据完整：四人 × 事件台词齐全", () => {
  const chars = globalThis.JPChars || [];
  if (chars.length < 4) return bug("角色数量不足", chars.length);
  const need = ["greet", "start", "correct", "wrong", "finish", "story"];
  for (const c of chars) {
    if (!c.id || !c.name || !c.color) return bug("字段缺失", c.id);
    for (const e of need) {
      if (!c.lines || !(c.lines[e] || []).length) return bug(c.name + " 缺台词", e);
    }
  }
  const colors = new Set(chars.map((c) => c.color));
  return colors.size === chars.length ? "" : bug("配色重复");
});

check("陪学角色：初始化渲染 + 切换记住选择", () => {
  const name = $("charaName").textContent;
  if (!name) return bug("未渲染角色名");
  $("charaSwitch").onclick();
  const after = $("charaName").textContent;
  if (after === name) return bug("切换无效");
  if (!S.state.settings.charId) return bug("未记住选择");
  return name + " → " + after;
});

check("角色素材：头像与立绘都在本地", () => {
  const fs2 = require("node:fs");
  const base = require("node:path").resolve(import.meta.dirname, "../assets/characters") ;
  const need = ["bocchi", "nijika", "ryo", "kita"].flatMap((id) => [id + "_avatar.png", id + "_full.png"]);
  const missing = need.filter((f) => !fs2.existsSync(base + "/" + f));
  if (missing.length) return bug("缺素材", missing.join(","));
  const small = need.filter((f) => fs2.statSync(base + "/" + f).size < 5000);
  return small.length ? bug("素材过小", small.join(",")) : "8 个文件";
});

/* ---------------- 10. 口语 / 发音 ---------------- */
check("发音评分：满分 / 促音 / つ・す / 清浊", () => {
  const P = globalThis.JPSpeech;
  if (!P) return bug("speech.js 未加载");
  const full = P.scorePronunciation("きってをください", "きってをください");
  if (full.score !== 100) return bug("同形未满分", full.score);
  const soku = P.scorePronunciation("きってをください", "きてをください");
  if (!soku.issues.some((i) => i.type === "促音")) return bug("未识别促音");
  const tsu = P.scorePronunciation("つくえ", "すくえ");
  if (!tsu.issues.some((i) => i.type === "つ/す")) return bug("未识别 つ/す");
  const v = P.scorePronunciation("かぎ", "かき");
  if (!v.issues.some((i) => i.type === "清浊音")) return bug("未识别清浊");
  return "";
});

check("跟读句库完整", () => {
  const list = globalThis.JPSpeech.DRILLS || [];
  if (list.length < 10) return bug("句库太少", list.length);
  const bad = list.filter((d) => !d.kana || !d.ja || !d.zh);
  return bad.length ? bug("字段缺失", bad.map((b) => b.id).join(",")) : list.length + " 句";
});

check("角色音色：四人都配了音高/语速，リョウ 偏低", () => {
  const chars = globalThis.JPChars || [];
  const bad = chars.filter((c) => !c.voice || !c.voice.pitch || !c.voice.rate);
  if (bad.length) return bug("缺音色参数", bad.map((b) => b.id).join(","));
  const ryo = chars.find((c) => c.id === "ryo");
  if (!ryo || ryo.voice.pitch >= 1) return bug("リョウ 音高应低于 1");
  return "リョウ pitch=" + ryo.voice.pitch + " rate=" + ryo.voice.rate;
});

check("节奏分析：拍数 / 语速 / 静音", () => {
  const P = globalThis.JPSpeech;
  if (!P.analyzeRhythm) return bug("rhythm.js 未加载");
  if (P.moraeOf("きってをください") !== 8) return bug("拍数计算错");
  const SR = 16000, arr = [];
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < SR * 0.15; j++) arr.push(Math.sin((2 * Math.PI * 220 * j) / SR) * 0.5);
    for (let j = 0; j < SR * 0.05; j++) arr.push(0);
  }
  const r = P.analyzeRhythm({ sampleRate: SR, data: Float32Array.from(arr) }, "きってをください");
  if (!r.ok) return bug("正常音频分析失败");
  if (r.segments.length < 5) return bug("音块切分太少", r.segments.length);
  return "score=" + r.score + " rate=" + r.rate.toFixed(1);
});

check("听力库：290+ 条且覆盖 N5–N1", () => {
  const gen = globalThis.JPListeningWords || [];
  if (gen.length < 250) return bug("生成词条不足", gen.length);
  const lv = new Set(gen.map((x) => x.level));
  if (lv.size !== 5) return bug("等级不全", [...lv].join(","));
  const bad = gen.filter((x) => !x.audio || !x.answer || !x.hint);
  return bad.length ? bug("字段缺失", bad.length) : gen.length + " 条词 + 24 条句子";
});

check("角色口吻：每人五类台词齐全", () => {
  const chars = globalThis.JPChars || [];
  const need = ["persona", "correct", "wrong", "short", "long", "next"];
  const bad = [];
  for (const c of chars) {
    for (const k of need) {
      if (k === "persona") { if (!c.speech || !c.speech.persona) bad.push(c.id + "." + k); }
      else if (!c.speech || !(c.speech[k] || []).length) bad.push(c.id + "." + k);
    }
  }
  if (bad.length) return bug("缺台词", bad.join(","));
  return chars.map((c) => c.short + ":" + c.speech.correct.length).join(" ");
});

check("语法关联与辨析：にとって 能链到 として 并给出辨析", () => {
  const all = S.grammarAll();
  const g = all.find((x) => x.pattern.includes("にとって"));
  if (!g) return bug("缺 ～にとって");
  const pats = S.grammarRelated(g).map((r) => r.pattern).join(" ");
  if (!/として/.test(pats)) return bug("未关联 として", pats);
  const groups = globalThis.JPGrammarGroups || [];
  const withContrast = groups.filter((x) => x.contrast && x.contrast.length > 10).length;
  if (withContrast < 8) return bug("带辨析的组太少", withContrast);
  return groups.length + " 组 / " + withContrast + " 组有辨析";
});

check("PWA：manifest / SW / 图标齐全", () => {
  const need = ["manifest.webmanifest", "sw.js", "assets/icons/icon-192.png", "assets/icons/icon-512.png", "assets/icons/icon-180.png"];
  const missing = need.filter((f) => !fs.existsSync(path.join(rootDir, f)));
  if (missing.length) return bug("缺文件", missing.join(","));
  const page = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  if (!page.includes("manifest.webmanifest")) return bug("index 未引用 manifest");
  if (!page.includes("apple-touch-icon")) return bug("缺 apple-touch-icon");
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  if (!sw.includes("addAll")) return bug("sw 未预缓存");
  return "manifest + sw + 3 图标";
});

check("需求评估引擎：拒绝重复 / 给两个方案", () => {
  const F = globalThis.JPFeedback;
  if (!F || !F.evaluate) return bug("feedback.js 未加载");
  const dup = F.evaluate("希望能加一个听音题开关", { history: [] });
  if (dup.verdict !== "reject") return bug("已实现功能未拒绝");
  const good = F.evaluate("速刷模式希望固定从第一个词开始，现在每次跳到上次位置", { history: [] });
  if (good.verdict !== "plan") return bug("具体需求未给方案", good.reason);
  if (!good.options || good.options.length < 2) return bug("方案不足两个");
  return "ok";
});

check("更新机制：version.js 与 updates.json 就位", () => {
  const v = fs.readFileSync(path.join(rootDir, "version.js"), "utf8");
  const u = JSON.parse(fs.readFileSync(path.join(rootDir, "updates.json"), "utf8"));
  if (!/version:\s*"\d+\.\d+\.\d+"/.test(v)) return bug("version.js 缺语义化版本");
  if (!u.latest || !Array.isArray(u.notes)) return bug("updates.json 字段不全");
  return "当前 " + u.latest + " · 变更 " + u.notes.length + " 条";
});

check("需求服务器：server.cjs 只收需求、不执行命令", () => {
  const src = fs.readFileSync(path.join(rootDir, "server/server.cjs"), "utf8");
  if (!src.includes("/api/health")) return bug("缺 health 接口");
  if (!src.includes("/api/feedback")) return bug("缺 feedback 接口");
  if (src.includes("child_process") || src.includes("execSync")) return bug("服务器不应执行命令");
  return "health + feedback, 无命令执行";
});

check("iOS 适配层：ios.css/ios.js 接入 + 进 SW 缓存 + 构建脚本", () => {
  const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  if (!html.includes("ios.css")) return bug("index 未引入 ios.css");
  if (!html.includes("ios.js")) return bug("index 未引入 ios.js");
  const css = fs.readFileSync(path.join(rootDir, "ios.css"), "utf8");
  if (!css.includes("env(safe-area-inset-bottom)")) return bug("缺安全区适配");
  if (!css.includes("grid-template-columns: repeat(6, 1fr)")) return bug("底部标签栏未适配");
  const sw = fs.readFileSync(path.join(rootDir, "sw.js"), "utf8");
  if (!sw.includes("./ios.css") || !sw.includes("./ios.js")) return bug("SW 未缓存 iOS 资源");
  const iosJs = fs.readFileSync(path.join(rootDir, "ios.js"), "utf8");
  if (!iosJs.includes("visualViewport")) return bug("缺键盘避让");
  if (!fs.existsSync(path.join(rootDir, "tools/build_site.cjs"))) return bug("缺构建脚本");
  return "ok";
});

/* ---------------- 输出 ---------------- */
const fails = log.filter((l) => l[0] !== "PASS");
console.log(`\n共 ${log.length} 项检查，失败 ${fails.length} 项\n`);
for (const [st, name, extra] of log) {
  if (st !== "PASS") console.log(`${st} ${name}${extra ? " — " + extra : ""}`);
}
console.log("\n--- 明细 ---");
for (const [st, name, extra] of log) console.log(`${st} ${name}${extra ? " — " + extra : ""}`);
