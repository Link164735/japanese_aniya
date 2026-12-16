/* 用最小 DOM 桩跑 app.js：初始化 + 各背诵模式 + 阅读点词 + 自建课文 + 听力 */
import test from "node:test";
import assert from "node:assert/strict";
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
const referenced = new Set([...appSrc.matchAll(/\$\("#([A-Za-z0-9_-]+)"\)/g)].map((m) => m[1]));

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
    this.className = "";
    this.dataset = {};
    this.style = {};
    this.options = [];
    this.files = [];
    this.classList = {
      _s: this._cls || new Set(),
      add: (...c) => c.forEach((x) => this.classList._s.add(x)),
      remove: (...c) => c.forEach((x) => this.classList._s.delete(x)),
      toggle: (c, on) => {
        if (on === undefined) {
          if (this.classList._s.has(c)) this.classList._s.delete(c);
          else this.classList._s.add(c);
        } else if (on) this.classList._s.add(c);
        else this.classList._s.delete(c);
      },
      contains: (c) => this.classList._s.has(c),
    };
  }
  get className() { return [...this.classList._s].join(" "); }
  set className(v) {
    const set = new Set(String(v || "").split(/\s+/).filter(Boolean));
    if (this.classList) this.classList._s = set; else this._cls = set;
  }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  insertBefore(node, ref) {
    node.parentNode = this;
    const i = this.children.indexOf(ref);
    if (i < 0) this.children.push(node); else this.children.splice(i, 0, node);
    return node;
  }
  remove() {
    if (!this.parentNode) return;
    const i = this.parentNode.children.indexOf(this);
    if (i >= 0) this.parentNode.children.splice(i, 1);
    this.parentNode = null;
  }
  get nextSibling() { return this.nextElementSibling; }
  get nextElementSibling() {
    if (!this.parentNode) return null;
    const i = this.parentNode.children.indexOf(this);
    return this.parentNode.children[i + 1] || null;
  }
  // 真 DOM 里 innerHTML="" 会清空子节点，桩里也照做，否则重复渲染会累积
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = v; if (!v) this.children = []; }
  setAttribute(name, value) { this['attr_' + name] = String(value); }
  getAttribute(name) { return this['attr_' + name] || null; }
  addEventListener() {}
  focus() {}
  click() { this.onclick && this.onclick(); }
  querySelectorAll(sel) {
    const cls = String(sel || "").replace(/^\./, "");
    return this.children.filter((c) => c.classList && c.classList.contains(cls));
  }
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
const missing = new Set();

function el(sel) {
  let e = registry.get(sel);
  if (!e) { e = new El("div"); registry.set(sel, e); }
  return e;
}

const documentStub = {
  querySelector(sel) {
    if (sel.startsWith("#")) {
      const id = sel.slice(1);
      if (!htmlIds.has(id)) missing.add(id);
    }
    return el(sel);
  },
  querySelectorAll(sel) {
    if (!collections.has(sel)) {
      let list = [];
      if (sel === "#fpGradeRow .grade") {
        list = ["again", "hard", "good", "easy"].map((g) => {
          const e = new El("button");
          e.dataset.grade = g;
          return e;
        });
      } else if (sel === "#gStudyGrades .grade") {
        list = ["again", "hard", "good", "easy"].map((g) => {
          const e = new El("button");
          e.dataset.grade = g;
          return e;
        });
      } else if (sel === ".tab") {
        list = ["vocab", "reading", "grammar", "listening", "speaking", "stats"].map((t) => {
          const e = new El("button");
          e.dataset.tab = t;
          e.onclick = null;
          return e;
        });
      } else if (sel === ".pane") {
        list = ["vocab", "reading", "grammar", "listening", "speaking", "stats"].map((t) => {
          const e = new El("section");
          e.id = "pane-" + t;
          e.classList.add(t === "vocab" ? "active" : "hidden");
          return e;
        });
      }
      collections.set(sel, list);
    }
    return collections.get(sel);
  },
  createElement(tag) { return new El(tag); },
  addEventListener(evt, fn) { if (evt === "DOMContentLoaded") documentStub._ready = fn; },
};

const store = new Map();
globalThis.window = globalThis;
globalThis.document = documentStub;
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.speechSynthesis = {
  getVoices: () => [{ name: "Haruka", lang: "ja-JP", voiceURI: "haruka" }],
  speak: () => {},
  cancel: () => {},
  onvoiceschanged: null,
};
globalThis.SpeechSynthesisUtterance = class {
  constructor(t) {
    this.text = t;
    this.pitch = 1;
    this.rate = 1;
    (globalThis.__spoken = globalThis.__spoken || []).push(this);
  }
};
globalThis.confirm = () => true;
globalThis.prompt = () => null;
globalThis.Blob = class {};
globalThis.URL.createObjectURL = () => "blob:x";
globalThis.URL.revokeObjectURL = () => {};
globalThis.FileReader = class { readAsText() {} };
globalThis.scrollX = 0; globalThis.scrollY = 0;
globalThis.innerWidth = 1200; globalThis.innerHeight = 800;
globalThis.fetch = () => Promise.reject(new Error("no network in test"));

require("../data.js");
require("../data_jlpt.js");
require("../data_docs.js");
require("../data_docwords.js");
require("../data_listening_words.js");
require("../data_grammar.js");
require("../data_grammar_extra.js");
require("../data_grammar_related.js");
require("../data_grammar_patterns.js");
require("../data_chars.js");
require("../version.js");
require("../feedback.js");
require("../speech.js");
require("../story.js");
require("../core.js");
require("../store.js");

const S = globalThis.JPStore;
const C = globalThis.JPCore;
const Data = globalThis.JPData;
const $id = (id) => documentStub.querySelector("#" + id);

let booted = false;
function boot() {
  if (booted) return;
  (0, eval)(appSrc);
  documentStub._ready();
  booted = true;
}

function resetProgress() {
  S.state.cards = {};
  S.state.log = {};
  S.state.introduced = {};
  S.save();
}

function startWith(mode) {
  resetProgress();
  $id("vMode").value = mode;
  $id("btnStart").onclick();
}

test("app.js 引用的 #id 全部存在于 index.html", () => {
  // 这些是运行时动态生成的（先 innerHTML 再绑定）
  const dynamic = new Set(["fbConfirm", "fbDownload", "fbSpec", "charaInitial", "charaImg"]);
  const absent = [...referenced].filter((id) => !htmlIds.has(id) && !dynamic.has(id));
  assert.deepEqual(absent, [], `缺少 id：${absent.join(", ")}`);
});

test("初始化：不抛异常，列表与统计渲染", () => {
  boot();
  assert.equal(missing.size, 0, `运行期找不到：${[...missing].join(", ")}`);
  assert.match($id("brandSub").textContent, /词库 \d+ 词/, "brandSub");
  assert.equal($id("readingList").children.length, Data.readings.length + (globalThis.JPDocReadings || []).length + S.state.userReadings.length);
  assert.ok(S.grammarAll().length > 700, "语法库应有 700+ 条，实际 " + S.grammarAll().length);
  assert.match($id("contentSummary").textContent, /词库 N5/);
});

test("模式一：见日语选中文（含干扰项）", () => {
  boot();
  startWith("jp2zh_choice");
  assert.equal($id("choicePanel").classList.contains("hidden"), false, "选择题面板应显示");
  const opts = $id("cpOptions").children;
  assert.equal(opts.length, 4, "应有 4 个选项");
  const first = Data.vocab[0];
  assert.equal($id("cpPrompt").textContent, first.w, "首题应是第一个词");
  const right = opts.find((o) => o.dataset.id === first.id);
  assert.ok(right, "正确项应在选项里");
  right.onclick();
  assert.match($id("cpFeedback").textContent, /正确/);
  assert.equal($id("cpNext").disabled, false, "答完可进入下一题");
});

test("模式二：见日语写中文，近义表达判对", () => {
  boot();
  startWith("jp2zh_type");
  assert.equal($id("typePanel").classList.contains("hidden"), false);
  const first = Data.vocab[0]; // 私 / 我
  assert.equal($id("tpPrompt").textContent, first.w);
  $id("tpInput").value = "本人"; // 同义词
  return $id("tpCheck").onclick().then(() => {
    assert.match($id("tpFeedback").textContent, /正确/);
    assert.match($id("tpFeedback").textContent, /同义/);
  });
});

test("模式三：见中文拼写日语，罗马字判对", () => {
  boot();
  startWith("zh2jp_type");
  const first = Data.vocab[0];
  assert.equal($id("tpPrompt").textContent, first.zh);
  $id("tpInput").value = first.r.toUpperCase();
  return $id("tpCheck").onclick().then(() => {
    assert.match($id("tpFeedback").textContent, /正确/);
  });
});

test("模式四：见中文选日语", () => {
  boot();
  startWith("zh2jp_choice");
  const first = Data.vocab[0];
  assert.equal($id("cpPrompt").textContent, first.zh);
  const opts = $id("cpOptions").children;
  assert.equal(opts.length, 4);
  const right = opts.find((o) => o.dataset.id === first.id);
  right.onclick();
  assert.match($id("cpFeedback").textContent, /正确/);
});

test("模式五：翻面自评 + 撤销", () => {
  boot();
  startWith("flip");
  assert.equal($id("flipPanel").classList.contains("hidden"), false);
  const first = Data.vocab[0];
  assert.equal($id("fpFront").textContent, first.w);
  $id("fpReveal").onclick();
  assert.equal($id("fpBack").classList.contains("hidden"), false, "翻面后显示释义");
  const good = collections.get("#fpGradeRow .grade").find((b) => b.dataset.grade === "good");
  good.onclick();
  assert.ok(S.state.cards[first.id], "评分应写入 SRS");

  $id("btnUndo").onclick();
  assert.equal(S.state.cards[first.id], undefined, "撤销应回滚卡片状态");
  assert.equal($id("fpFront").textContent, first.w, "撤销后回到同一题");
});

test("阅读：点词弹出释义与相关语法", () => {
  boot();
  const tab = collections.get(".tab").find((t) => t.dataset.tab === "reading");
  tab.onclick();
  $id("readingList").children[0].onclick();
  assert.equal($id("reader").classList.contains("hidden"), false);
  assert.ok($id("rBody").children.length > 0, "正文应渲染");

  const row = $id("rBody").children[0];
  const fakeTok = {
    dataset: { s: "学生" },
    closest: (sel) => (sel === ".tok" ? fakeTok : null),
    getBoundingClientRect: () => ({ left: 40, top: 120, right: 90, bottom: 140, width: 50, height: 20 }),
  };
  row.onclick({ target: fakeTok, stopPropagation() {} });
  assert.equal($id("wordPop").classList.contains("hidden"), false, "弹层应打开");
  assert.equal($id("wpWord").textContent, "学生");
  assert.equal($id("wpKana").textContent, "がくせい");
  assert.equal($id("wpZh").textContent, "学生");
});

test("自建课文：新建后进入列表并可打开", () => {
  boot();
  $id("btnNewReading").onclick();
  assert.equal($id("editorModal").classList.contains("hidden"), false);
  $id("edName").value = "私の部屋";
  $id("edLines").value = "私の部屋は静かです。\nここで本を読みます。";
  $id("edZh").value = "我的房间很安静。在这里读书。";
  $id("edSave").onclick();
  assert.equal(S.state.userReadings.length, 1, "应写入一条自建课文");
  assert.equal($id("readingList").children.length, Data.readings.length + (globalThis.JPDocReadings || []).length + 1);
  assert.equal($id("rTitle").textContent, "私の部屋");
  assert.ok($id("rBody").children.length === 2, "两行都渲染");
});

test("等级筛选：取消 N4 后设置里不再包含它", () => {
  boot();
  resetProgress();
  assert.deepEqual(S.state.settings.levels.slice().sort((a, b) => b - a), [5, 4, 3, 2, 1]);
  const chips = $id("levelChips").children;
  const n4 = chips.find((c) => c.dataset.level === "4");
  assert.ok(n4, "应有 N4 芯片");
  n4.onclick();
  assert.equal(S.state.settings.levels.includes(4), false, "N4 应被取消");
  assert.equal(S.state.settings.levels.includes(5), true, "N5 仍在");
  n4.onclick();
  assert.equal(S.state.settings.levels.includes(4), true, "再点回来");
});

test("复习 / 学新词 分流", () => {
  boot();
  resetProgress();
  $id("btnNew").onclick();
  assert.match($id("vProgressText").textContent, /^0 \/ \d+/, "应有新词队列");
  const m = $id("vProgressText").textContent.match(/0 \/ (\d+)/);
  const newCount = m ? Number(m[1]) : 0;
  assert.ok(newCount > 0 && newCount <= 40, "队列受每次数量上限约束，实际 " + newCount);

  resetProgress();
  S.state.cards = { v001: Object.assign(C.newCardState("v001", Date.now()), { due: Date.now() - 1000 }) };
  $id("btnReview").onclick();
  assert.equal(
    $id("vProgressText").textContent.startsWith("0 / 1"),
    true,
    "复习队列只应包含 1 张到期卡"
  );
});

test("粘贴导入：自动切句、保存成课文、逐句语法面板", () => {
  boot();
  $id("btnPasteImport").onclick();
  assert.equal($id("importModal").classList.contains("hidden"), false, "导入弹窗应打开");

  $id("imText").value = "今日はいい天気ですね。明日は雨が降るそうです。「本当？」と聞いた。";
  $id("imText").oninput();
  assert.match($id("imPreview").textContent, /已切出 3 句/);

  $id("imName").value = "天気の話";
  const before = S.state.userReadings.length;
  $id("imSave").onclick();
  assert.equal(S.state.userReadings.length, before + 1, "应写入一篇课文");
  const saved = S.state.userReadings[S.state.userReadings.length - 1];
  assert.equal(saved.lines.length, 3, "应保存 3 句");
  assert.equal($id("rTitle").textContent, "天気の話");

  const row = $id("rBody").children[0];
  const gramBtn = row.children[row.children.length - 1];
  assert.ok(gramBtn && gramBtn.textContent === "文", "每句应有语法按钮");
  gramBtn.onclick({ stopPropagation() {} });
  const panel = row.nextElementSibling;
  assert.ok(panel && panel.classList.contains("gram-panel"), "语法面板应插在句子后面");
  assert.match(panel.innerHTML, /句型/);
  assert.match(panel.innerHTML, /助词/);
  assert.match(panel.innerHTML, /谓语形态/);
  assert.match(panel.innerHTML, /整句翻译/, "面板应带整句翻译");
  assert.match(panel.innerHTML, /天気/, "译文应包含原文关键词对应的中文");
});

test("语法面板：内置文章也能取到逐句译文", () => {
  boot();
  collections.get(".tab").find((t) => t.dataset.tab === "reading").onclick();
  $id("readingList").children[0].onclick();
  const row = $id("rBody").children[0];
  const gramBtn = row.children.find((c) => c.textContent === "文");
  gramBtn.onclick({ stopPropagation() {} });
  const panel = row.nextElementSibling;
  assert.ok(panel && panel.classList.contains("gram-panel"), "应插入语法面板");
  assert.match(panel.innerHTML, /整句翻译/);
  // 译文是中文，且不能是「这篇没有配译文」
  assert.doesNotMatch(panel.innerHTML, /这篇没有配译文/);
  assert.match(panel.innerHTML, /[\u4e00-\u9fff]{4,}/, "应有一段中文译文");
});

test("语法模块：按等级筛选 + 复习出卡 + SRS 记录", () => {
  boot();
  S.state.cards = {};
  S.state.grammarIntroduced = {};
  collections.get(".tab").find((x) => x.dataset.tab === "grammar").onclick();
  const all = S.grammarAll();
  assert.ok(all.length > 700, "语法库条数 " + all.length);
  const lvSet = new Set(all.map((g) => g.level));
  assert.deepEqual([...lvSet].sort((a, b) => b - a), [5, 4, 3, 2, 1], "五个等级都要有");

  // 只留 N5：列表条数应等于 N5 数量
  const n5 = all.filter((g) => g.level === 5).length;
  for (const lv of [4, 3, 2, 1]) {
    const chip = $id("gLevelChips").children.find((c) => c.dataset.level === String(lv));
    chip.onclick();
  }
  assert.equal(S.state.settings.grammarLevels.length, 1, "只剩 N5");
  assert.equal($id("grammarList").children.length, n5 + 1, "N5 条数 + 头部提示");

  // 学一条新语法
  $id("btnGNew").onclick();
  assert.equal($id("gStudy").classList.contains("hidden"), false, "复习面板应出现");
  const pattern = $id("gStudyPattern").textContent;
  assert.ok(pattern && pattern.length > 0, "应显示句型");
  $id("gStudyReveal").onclick();
  assert.equal($id("gStudyGrades").classList.contains("hidden"), false, "评分按钮应出现");
  const good = collections.get("#gStudyGrades .grade").find((b) => b.dataset.grade === "good");
  good.onclick();
  const keys = Object.keys(S.state.cards).filter((k) => k.startsWith("g:"));
  assert.equal(keys.length, 1, "应写入一条语法卡片");
  assert.ok(S.state.cards[keys[0]].reps >= 1, "SRS 记录已更新");

  // 恢复全部等级
  for (const lv of [4, 3, 2, 1]) {
    $id("gLevelChips").children.find((c) => c.dataset.level === String(lv)).onclick();
  }
  assert.equal(S.state.settings.grammarLevels.length, 5);
});

test("点「の」「は」这样的助词也有解释和语法", () => {
  boot();
  const dict = S.dict();
  for (const p of ["の", "は", "が", "を", "に", "で"]) {
    assert.ok(dict.get(p), "助词应在词典里：" + p);
    assert.ok(dict.get(p).zh.length > 2, "助词应有解释：" + p);
  }
  // 点「の」：弹层给出助词作用 + 对应语法
  const tok = {
    dataset: { s: "の" },
    closest: (sel) => (sel === ".tok" ? tok : null),
    getBoundingClientRect: () => ({ left: 40, top: 120, right: 60, bottom: 140 }),
  };
  $id("rBody").children[0].onclick({ target: tok, stopPropagation() {} });
  assert.equal($id("wordPop").classList.contains("hidden"), false);
  assert.equal($id("wpWord").textContent, "の");
  assert.match($id("wpZh").textContent, /所属|修饰/);
});

test("语法搜索能命中「のは」这类补录点", () => {
  boot();
  collections.get(".tab").find((t) => t.dataset.tab === "grammar").onclick();
  $id("gSearch").value = "のは";
  $id("gSearch").oninput({ target: { value: "のは" } });
  // 去抖 120ms，直接调一次列表渲染（同步路径）
  const hits = S.grammarAll().filter((g) => g.pattern.replace(/[～〜~\s]/g, "").includes("のは"));
  assert.ok(hits.length >= 1, "语法库应有「のは」相关点");
  assert.ok(hits.some((g) => g.level === 4), "のは（强调）应是 N4");
  const hasNominal = S.grammarAll().some((g) => g.pattern.includes("名词化"));
  assert.ok(hasNominal, "应有名词化语法点");
});

test("点活用形（あった）会显示原形和释义", () => {
  boot();
  collections.get(".tab").find((t) => t.dataset.tab === "reading").onclick();
  $id("readingList").children[0].onclick();
  const tok = {
    dataset: { s: "あった" },
    closest: (sel) => (sel === ".tok" ? tok : null),
    getBoundingClientRect: () => ({ left: 40, top: 120, right: 80, bottom: 140 }),
  };
  $id("rBody").children[0].onclick({ target: tok, stopPropagation() {} });
  assert.equal($id("wordPop").classList.contains("hidden"), false);
  assert.equal($id("wpWord").textContent, "あった");
  assert.match($id("wpPos").textContent, /原形：ある/, "应显示原形：实际 " + $id("wpPos").textContent);
  assert.ok($id("wpZh").textContent.length > 0, "应显示释义");
  assert.ok($id("wpKana").textContent.length > 0, "应显示读音");
});

test("句型判定：忘れます/見せます不是 れる/使役，書かれます/走らせます才是", () => {
  boot();
  const dict = S.dict();
  const ids = (s) => C.analyzeSentence(s, dict, globalThis.JPGrammarPatterns).patterns.map((p) => p.id);
  assert.ok(!ids("財布を忘れます。").includes("p_reru"), "忘れます 不应识别为 〜れる");
  assert.ok(!ids("写真を見せます。").includes("p_seru"), "見せます 不应识别为 使役");
  assert.ok(!ids("友達に知らせます。").includes("p_seru"), "知らせます 不应识别为使役");
  assert.ok(ids("手紙が書かれます。").includes("p_reru"), "書かれます 应识别为被动");
  assert.ok(ids("先生は学生を走らせます。").includes("p_seru"), "走らせます 应识别为使役");
  assert.ok(ids("先生に食べさせます。").includes("p_seru"), "食べさせます 应识别为使役");
});

test("分词与活用：ください / ければ / かもしれません", () => {
  boot();
  const dict = S.dict();
  const seg = (s) => C.segment(s, dict).map((t) => t.text);
  assert.deepEqual(seg("ちょっと待ってください。"), ["ちょっと", "待って", "ください", "。"]);
  assert.deepEqual(seg("行かなければなりません。"), ["行かなければ", "なりません", "。"]);
  assert.deepEqual(seg("雨が降るかもしれません。"), ["雨", "が", "降る", "かもしれません", "。"]);
});

test("补助动词不被拆开：続けていくつもり", () => {
  boot();
  const dict = S.dict();
  const seg = (s) => C.segment(s, dict).map((t) => t.text);
  assert.ok(dict.has("いく") && dict.has("つもり"), "词库应有 いく / つもり");
  assert.deepEqual(seg("日本語を続けていくつもりです。"), ["日本語", "を", "続けて", "いく", "つもり", "です", "。"]);
  assert.ok(seg("本を読んでおくつもりです。").includes("おく"), "ておく 的 おく 应整词");
});

test("复合助词不被拆开：ので/のに/のは/のが", () => {
  boot();
  const dict = S.dict();
  const seg = (s) => C.segment(s, dict).map((t) => t.text);
  assert.ok(seg("雨が降るので、行きません。").includes("ので"), "ので 应整词");
  assert.ok(seg("忙しいのに、休まない。").includes("のに"), "のに 应整词");
  assert.ok(seg("走るのが好きです。").includes("のが"), "のが 应整词");
  assert.ok(seg("勉強するのは楽しい。").includes("のは"), "のは 应整词");
  assert.ok(!seg("雨が降るので、行きません。").includes("の"), "不应再拆出单独的 の");

  // 点「ので」看解释
  collections.get(".tab").find((t) => t.dataset.tab === "reading").onclick();
  $id("readingList").children[0].onclick();
  const tok = {
    dataset: { s: "ので" },
    closest: (sel) => (sel === ".tok" ? tok : null),
    getBoundingClientRect: () => ({ left: 40, top: 120, right: 70, bottom: 140 }),
  };
  $id("rBody").children[0].onclick({ target: tok, stopPropagation() {} });
  assert.equal($id("wpWord").textContent, "ので");
  assert.match($id("wpZh").textContent, /原因|理由/);
});

test("故事：生成→预览→点赞→保存为课文", async () => {
  boot();
  S.resetStoryMemory();
  S.state.userReadings = [];
  await $id("btnStory").onclick();

  assert.equal($id("storyModal").classList.contains("hidden"), false, "故事弹窗应打开");
  assert.equal($id("stPreview").classList.contains("hidden"), false, "应生成预览");
  const text = $id("stText").value;
  assert.ok(text.split("\n").length >= 6, "至少 6 句，实际 " + text.split("\n").length);
  assert.match($id("stCoverage").textContent, /词 ·/);

  // 点赞
  $id("stLike").onclick();
  const theme = Object.keys(S.storyPrefs().likes)[0];
  assert.ok(theme, "应记录赞的主题");

  // 保存
  const before = S.state.userReadings.length;
  $id("stSave").onclick();
  assert.equal(S.state.userReadings.length, before + 1, "应保存为课文");
  const saved = S.state.userReadings[S.state.userReadings.length - 1];
  assert.ok(saved.lineZh && saved.lineZh.length === saved.lines.length, "应有逐句中文");
  assert.ok(saved.story && saved.story.theme, "应记录主题");
});

test("故事偏好：拉黑主题后不再被选中，重置后清空", () => {
  boot();
  S.resetStoryMemory();
  S.rateStory("daily", 1);
  S.rateStory("travel", -1, "太难");
  S.blockTheme("food");
  const picked = new Set();
  for (let i = 0; i < 120; i++) picked.add(globalThis.JPStory.pickTheme(S.storyPrefs()).id);
  assert.equal(picked.has("food"), false, "拉黑主题不应出现");
  assert.ok(picked.has("daily"), "被赞主题应更常出现");

  S.resetStoryMemory();
  const st = S.storyPrefs();
  assert.deepEqual(st.blocked, [], "重置应清空黑名单");
  assert.deepEqual(st.likes, {}, "重置应清空赞");
});

test("动漫风陪学：默认角色、切换、答题后说话", () => {
  boot();
  assert.equal($id("charaName").textContent, "後藤ひとり");
  assert.ok($id("charaLine").textContent.length > 0, "应有开场台词");

  const before = $id("charaName").textContent;
  $id("charaSwitch").onclick();
  assert.notEqual($id("charaName").textContent, before, "应切换到下一个角色");
  assert.ok(S.state.settings.charId, "应记住所选角色");

  // 答题后角色会有反馈（台词必须来自角色库）
  resetProgress();
  startWith("jp2zh_choice");
  const first = Data.vocab[0];
  const right = $id("cpOptions").children.find((o) => o.dataset.id === first.id);
  right.onclick();
  const pool = globalThis.JPChars.reduce((acc, c) => acc.concat(Object.values(c.lines).flat()), []);
  assert.ok(pool.includes($id("charaLine").textContent), "台词应来自角色库：" + $id("charaLine").textContent);
});

test("好感度：累积、升级、掉好感、重置", () => {
  boot();
  S.charaReset();
  for (let i = 0; i < 10; i++) S.charaBump("bocchi", true);
  const a = S.charaState("bocchi");
  assert.ok(a.aff >= 20, "10 次答对应到 20+，实际 " + a.aff);
  assert.equal(a.tier, 2, "20 应升到第 2 级");
  const beforeWrong = a.aff;
  S.charaBump("bocchi", false);
  assert.ok(S.charaState("bocchi").aff < beforeWrong, "答错应掉好感");
  S.charaReset();
  assert.equal(S.charaState("bocchi").aff, 0, "重置应归零");
});

test("好感度：答题后羁绊条与等级刷新", () => {
  boot();
  S.charaReset();
  resetProgress();
  startWith("jp2zh_choice");
  const first = Data.vocab[0];
  $id("cpOptions").children.find((o) => o.dataset.id === first.id).onclick();
  assert.match($id("charaTier").textContent, /初対面|顔知り|仲間|相棒/);
  const id = S.state.settings.charId || globalThis.JPChars[0].id;
  assert.ok(S.charaState(id).aff > 0, "答对后当前角色应加好感");
});

test("故事生成后角色会点评一句", async () => {
  boot();
  await $id("btnStory").onclick();
  const line = $id("charaLine").textContent;
  assert.ok(line && line.length > 3, "应有台词：" + line);
  assert.match(line, /語|お話|話/, "点评应提到词数或故事：" + line);
});

test("口语：句库加载、文字兜底评分、老师提问", () => {
  boot();
  collections.get(".tab").find((t) => t.dataset.tab === "speaking").onclick();
  assert.ok($id("spDrill").children.length >= 10, "跟读句库应有 10+ 条");
  assert.ok($id("spJa").textContent.length > 0, "应显示当前句");

  // 文字兜底：故意漏促音
  $id("spText").value = "きてをください";
  $id("spCheck").onclick();
  assert.equal($id("spResult").classList.contains("hidden"), false, "应显示评分结果");
  const score = Number($id("spScore").textContent);
  assert.ok(score > 0 && score < 100, "漏促音应扣分，实际 " + score);
  assert.match($id("spIssues").children.map((c) => c.innerHTML || c.textContent).join(""), /促音/);

  // 正确朗读应接近满分
  $id("spText").value = "きってをください";
  $id("spCheck").onclick();
  assert.ok(Number($id("spScore").textContent) >= 95, "正确应近满分");

  // 老师提问
  $id("spAsk").onclick();
  assert.ok($id("spChat").children.length >= 1, "应出现老师消息");
});

test("口语搭子：默认山田リョウ，音色参数生效", async () => {
  boot();
  collections.get(".tab").find((t) => t.dataset.tab === "speaking").onclick();
  assert.equal($id("spCoachName").textContent, "山田リョウ", "默认搭子应是リョウ");
  assert.match(String($id("spCoachImg").src || ""), /ryo_avatar/, "头像应是 ryo");
  assert.ok($id("spCoach").children.length >= 4, "搭子可切换");

  // 系统 TTS 走角色音色：リョウ 音高 0.82、语速 ×0.92
  globalThis.__spoken = [];
  $id("spListen").onclick();
  await new Promise((r) => setTimeout(r, 0));
  const u = globalThis.__spoken[globalThis.__spoken.length - 1];
  assert.ok(u, "应发出语音");
  assert.ok(u.pitch < 0.9, "リョウ 音高应偏低，实际 " + u.pitch);
  assert.ok(u.rate < (S.state.settings.rate || 0.9), "リョウ 语速应偏慢，实际 " + u.rate);

  // 换人后音色跟着变
  $id("spCoach").value = "bocchi";
  $id("spCoach").onchange();
  globalThis.__spoken = [];
  $id("spListen").onclick();
  await new Promise((r) => setTimeout(r, 0));
  const b = globalThis.__spoken[globalThis.__spoken.length - 1];
  assert.ok(b.pitch > 1.2, "ぼっち 音高应偏高，实际 " + b.pitch);
});

test("听力：词库扩容到 250+，等级筛选生效", () => {
  boot();
  collections.get(".tab").find((t) => t.dataset.tab === "listening").onclick();
  $id("lFilter").value = "word";
  $id("lLevel").value = "all";
  $id("lFilter").onchange();
  const allWords = listenCount();
  assert.ok(allWords >= 250, "听力单词应 ≥250，实际 " + allWords);

  $id("lLevel").value = "5";
  $id("lFilter").onchange();
  const n5 = listenCount();
  assert.ok(n5 > 40 && n5 < allWords, "N5 单词数应在 40 与总数之间，实际 " + n5);

  $id("lLevel").value = "all";
  $id("lFilter").value = "all";
  $id("lFilter").onchange();
});

function listenCount() {
  const m = String($id("lIndex").textContent || "").match(/\/\s*(\d+)/);
  return m ? Number(m[1]) : 0;
}

test("口语对话：打字回答后老师自动接话并追问", async () => {
  boot();
  collections.get(".tab").find((t) => t.dataset.tab === "speaking").onclick();
  $id("spAuto").checked = true;
  $id("spAsk").onclick();
  const before = $id("spChat").children.length;
  assert.ok(before >= 1, "应先有老师提问");

  $id("spType").value = "私は学生です";
  $id("spSend").onclick();
  await new Promise((r) => setTimeout(r, 30));
  const msgs = () => $id("spChat").children;
  const teacherMsgs = () => msgs().filter((m) => m.classList.contains("teacher"));
  assert.ok(msgs().length >= before + 2, "应有「我」和老师的回应");
  // 老师的回应里直接带上下一问（一条消息，不再拆两句）
  const t1 = teacherMsgs()[teacherMsgs().length - 1].textContent;
  assert.match(t1, /\n/, "回应里应带下一问");
  assert.match(t1, /（.+）/, "下一问应带中文");

  // 再答一次：问题不能和上一句重复
  const q1 = t1.split("\n")[1];
  $id("spType").value = "発音が難しいです";
  $id("spSend").onclick();
  await new Promise((r) => setTimeout(r, 30));
  const t2 = teacherMsgs()[teacherMsgs().length - 1].textContent;
  const q2 = t2.split("\n")[1];
  assert.ok(q2 && q1 !== q2, "连续两次不应问同一句：" + q1 + " / " + q2);

  // 回答太短时不追问
  $id("spType").value = "はい";
  $id("spSend").onclick();
  await new Promise((r) => setTimeout(r, 30));
  const t3 = teacherMsgs()[teacherMsgs().length - 1].textContent;
  assert.doesNotMatch(t3, /——|次。|次。 /, "太短的回答不该马上换话题");
});

test("听力：输入正确答案判对并计数", () => {
  boot();
  const tab = collections.get(".tab").find((t) => t.dataset.tab === "listening");
  tab.onclick();
  $id("lFilter").value = "all";
  $id("lRate").value = "0.9";
  $id("lFilter").onchange(); // 重新按「全部」装载题目
  const item = Data.listening[0];
  $id("lInput").value = item.answer;
  $id("btnListenCheck").onclick();
  assert.match($id("lFeedback").textContent, /正确/);
  assert.equal($id("lScore").textContent, 1);
});

test("切换模式后可以「从头开始」重新背", () => {
  boot();
  resetProgress();
  $id("vMode").value = "jp2zh_choice";
  $id("btnStart").onclick();
  assert.match($id("vProgressText").textContent, /^0 \/ \d+/, "应从第 0 题开始");

  // 答一题推进
  const first = Data.vocab[0];
  $id("cpOptions").children.find((o) => o.dataset.id === first.id).onclick();
  $id("cpNext").onclick();
  assert.match($id("vProgressText").textContent, /^1 \//, "答完应前进到第 1 题");

  // 换模式 → 点「从头开始」
  $id("vMode").value = "zh2jp_type";
  $id("vMode").onchange();
  $id("btnRestart").onclick();
  assert.match($id("vProgressText").textContent, /^0 \//, "应从第 0 题重新开始");
  assert.equal($id("typePanel").classList.contains("hidden"), false, "新模式（拼写）应生效");
});

test("背诵单词：可关闭听音题（混合模式不再出听音）", () => {
  boot();
  // 关掉听音
  $id("vAudio").checked = false;
  $id("vAudio").onchange();
  assert.equal(S.state.settings.audioMix, false, "设置应记住");

  let sawAudio = false;
  for (let i = 0; i < 40; i++) {
    resetProgress();
    startWith("mixed");
    if (String($id("tpTip").textContent).includes("听音写假名")) sawAudio = true;
  }
  assert.equal(sawAudio, false, "关闭后混合模式不应出现听音题");

  // 打开听音后应能抽到
  $id("vAudio").checked = true;
  $id("vAudio").onchange();
  let sawAgain = false;
  for (let i = 0; i < 60; i++) {
    resetProgress();
    startWith("mixed");
    if (String($id("tpTip").textContent).includes("听音写假名")) { sawAgain = true; break; }
  }
  assert.equal(sawAgain, true, "开启后应能抽到听音题");
});

test("查词：按汉字/假名/中文搜索，点结果看详情", () => {
  boot();
  $id("btnDict").onclick();
  assert.equal($id("dictModal").classList.contains("hidden"), false, "应打开查词弹窗");

  $id("dictInput").value = "学生";
  $id("dictInput").oninput({ target: { value: "学生" } });
  const rows = $id("dictResults").children.filter((c) => c.classList.contains("dict-item"));
  assert.ok(rows.length >= 1, "应搜到学生，实际 " + rows.length);

  rows[0].onclick();
  assert.equal($id("dictDetail").classList.contains("hidden"), false, "应显示详情");
  assert.match($id("dictDetail").innerHTML, /学生/);
  assert.match($id("dictDetail").innerHTML, /N\d/);

  // 假名 & 中文也能搜
  $id("dictInput").oninput({ target: { value: "がくせい" } });
  assert.ok($id("dictResults").children.filter((c) => c.classList.contains("dict-item")).length >= 1, "假名可搜");
  $id("dictInput").oninput({ target: { value: "学习" } });
  assert.ok($id("dictResults").children.filter((c) => c.classList.contains("dict-item")).length >= 1, "中文可搜");

  // 罗马字
  $id("dictInput").oninput({ target: { value: "gakusei" } });
  const romajiRows = $id("dictResults").children.filter((c) => c.classList.contains("dict-item"));
  assert.ok(romajiRows.length >= 1, "罗马字 gakusei 应能搜到");
  assert.ok(romajiRows.some((r) => r.innerHTML.includes("学生")), "应搜到 学生");

  // 半截罗马字（没打完）也应能搜
  $id("dictInput").oninput({ target: { value: "gak" } });
  assert.ok($id("dictResults").children.filter((c) => c.classList.contains("dict-item")).length >= 1, "gak 应能搜到部分结果");
});

test("速刷：日中同时显示，可上一个/下一个", () => {
  boot();
  resetProgress();
  $id("vMode").value = "browse";
  $id("btnStart").onclick();
  assert.equal($id("browsePanel").classList.contains("hidden"), false, "速刷面板应显示");
  const w1 = $id("brWord").textContent;
  const z1 = $id("brZh").textContent;
  assert.ok(w1.length > 0, "应显示日文");
  assert.ok(z1.length > 0, "应显示中文");
  assert.match($id("brIndex").textContent, /^1 \//, "应显示进度");

  $id("brNext").onclick();
  assert.match($id("brIndex").textContent, /^2 \//, "下一个应前进");
  const w2 = $id("brWord").textContent;
  assert.notEqual(w2, w1, "应换成另一个词");

  $id("brPrev").onclick();
  assert.match($id("brIndex").textContent, /^1 \//, "上一个应回退");
  assert.equal($id("brWord").textContent, w1, "应回到第一个词");

  $id("brKnown").onclick();
  assert.match($id("brIndex").textContent, /^2 \//, "「认识」应推进一题");
});

test("反馈：具体需求 → 两个方案 → 选方案出需求单", () => {
  boot();
  $id("btnFeedback").onclick();
  assert.equal($id("fbModal").classList.contains("hidden"), false, "应打开反馈窗口");
  $id("fbType").value = "feature";
  $id("fbText").value = "背单词想加一个按动词分类的筛选项，现在只能按等级筛";
  $id("fbSubmit").onclick();

  assert.equal($id("fbResult").classList.contains("hidden"), false, "应给出评估结果");
  assert.match($id("fbResult").innerHTML, /两种实现路线/);
  const opts = $id("fbResult").children.filter ? [] : [];
  assert.match($id("fbResult").innerHTML, /fb-opt/, "应渲染方案卡片");
  assert.ok(S.listFeedback().length >= 1, "需求应入库");
});

test("更新：检测到新版本会出现「立即更新」", async () => {
  boot();
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ latest: "9.9.9", released: "2026-12-20", notes: ["测试更新说明"] }),
  });
  $id("btnCheckUpdate").onclick();
  await new Promise((r) => setTimeout(r, 30));
  globalThis.fetch = oldFetch;
  assert.equal($id("btnApplyUpdate").classList.contains("hidden"), false, "应显示立即更新");
  assert.match($id("updHint").textContent, /9\.9\.9/);
  assert.ok($id("updNotes").children.length >= 1, "应渲染更新说明");
});

test("阅读：内置课文也能管理（隐藏 / 恢复）", () => {
  boot();
  const builtin = S.allReadings().find((r) => !r.custom);
  assert.ok(builtin, "应有内置课文");
  const countBefore = S.readingsAll().length;

  collections.get(".tab").find((t) => t.dataset.tab === "reading").onclick();
  $id("btnManageReading").onclick();

  const row = $id("manageList").children.find((c) => String(c.innerHTML).includes(builtin.title));
  assert.ok(row, "管理列表应包含内置课文：" + builtin.title);
  const hideBtn = row.children.find((c) => c.textContent === "隐藏");
  assert.ok(hideBtn, "内置课文应有「隐藏」按钮");

  hideBtn.onclick({ stopPropagation() {} });
  assert.equal(S.readingsAll().length, countBefore - 1, "隐藏后列表应少一篇");
  assert.equal(S.isHidden(builtin.id), true);

  // 管理弹窗里应出现「已隐藏」分组和恢复按钮
  const restoreRow = $id("manageList").children.find(
    (c) => String(c.innerHTML).includes(builtin.title) && c.children.some((x) => x.textContent === "恢复")
  );
  assert.ok(restoreRow, "应能找回已隐藏的课文");
  const restoreBtn = restoreRow.children.find((c) => c.textContent === "恢复");
  restoreBtn.onclick({ stopPropagation() {} });
  assert.equal(S.readingsAll().length, countBefore, "恢复后列表应还原");
  assert.equal(S.isHidden(builtin.id), false);
});

test("阅读：工具栏「管理课文」能列出自建文章并删除", () => {
  boot();
  const r = S.addReading({ title: "要删的文章", lines: ["テストです。"] });
  collections.get(".tab").find((t) => t.dataset.tab === "reading").onclick();
  assert.ok($id("btnManageReading"), "阅读工具栏应有「管理课文」");

  $id("btnManageReading").onclick();
  assert.equal($id("manageModal").classList.contains("hidden"), false, "应打开管理弹窗");
  const rows = $id("manageList").children;
  assert.ok(rows.length >= 1, "应列出至少一篇");
  const row = rows.find((c) => String(c.innerHTML).includes("要删的文章"));
  assert.ok(row, "应列出标题");

  const del = row.children.find((c) => c.textContent === "删除");
  assert.ok(del, "每行应有删除按钮");
  del.onclick({ stopPropagation() {} });
  assert.equal(S.state.userReadings.some((x) => x.id === r.id), false, "应已删除");
  assert.equal(
    $id("manageList").children.some((c) => String(c.innerHTML).includes("要删的文章")),
    false,
    "管理列表应刷新"
  );
});

test("朗读：同一段再按一次是停止（不是重播）", () => {
  const calls = { speak: 0, cancel: 0 };
  globalThis.SpeechSynthesisUtterance = function (t) {
    this.text = t;
    this.onend = null;
    this.onerror = null;
  };
  globalThis.speechSynthesis = {
    speaking: false,
    cancel() { calls.cancel += 1; this.speaking = false; },
    speak(u) { calls.speak += 1; this.speaking = true; this.last = u; },
  };
  boot();
  collections.get(".tab").find((t) => t.dataset.tab === "reading").onclick();
  $id("readingList").children[0].onclick();
  const row = $id("rBody").children[0];
  const play = row.children.find((c) => c.textContent === "🔊");
  assert.ok(play, "句子应有朗读按钮");

  play.onclick({ stopPropagation() {} });
  assert.equal(calls.speak, 1, "第一次应开始朗读");
  assert.equal(play.textContent, "⏸", "播放中按钮应变成停止");
  assert.equal(globalThis.speechSynthesis.speaking, true);

  play.onclick({ stopPropagation() {} });
  assert.equal(globalThis.speechSynthesis.speaking, false, "第二次应停止");
  assert.equal(calls.speak, 1, "不应该再放一次");
  assert.equal(play.textContent, "🔊", "按钮应恢复");

  delete globalThis.speechSynthesis;
  delete globalThis.SpeechSynthesisUtterance;
});

test("阅读：自建文章可以删除", () => {
  boot();
  const r = S.addReading({ title: "临时测试文章", lines: ["これはテストです。"] });
  collections.get(".tab").find((t) => t.dataset.tab === "reading").onclick();
  const item = $id("readingList").children.find((c) => String(c.innerHTML).includes("临时测试文章"));
  assert.ok(item, "列表里应有这篇文章");
  const del = item.children.find((c) => c.textContent === "删除");
  assert.ok(del, "自建文章应有删除按钮");

  // 阅读页里也有「删除这篇」
  item.onclick();
  assert.equal($id("rDelete").classList.contains("hidden"), false, "自建文章阅读页应显示删除按钮");

  del.onclick({ stopPropagation() {} });
  assert.equal(S.state.userReadings.some((x) => x.id === r.id), false, "应已从存储中删除");
  assert.equal(String($id("readingList").innerHTML).includes("临时测试文章"), false, "列表应刷新");
});

test("iOS 触屏：点例句里的词直接显示释义（无 hover）", () => {
  boot();
  resetProgress();
  globalThis.__JP_IOS__ = { isTouch: true, isIOS: true };
  $id("vMode").value = "flip";
  $id("btnStart").onclick();
  const fake = {
    dataset: { s: "学生" },
    closest: (sel) => (sel === ".tok" ? fake : null),
    getBoundingClientRect: () => ({ left: 30, top: 200, right: 70, bottom: 220 }),
  };
  $id("hoverTip").classList.add("hidden");
  $id("wordPop").classList.add("hidden");
  $id("fpExample").onclick({ target: fake, stopPropagation() {} });
  assert.equal($id("hoverTip").classList.contains("hidden"), false, "触屏点按应显示释义");
  assert.equal($id("wordPop").classList.contains("hidden"), true, "已知词不该弹窗");
  delete globalThis.__JP_IOS__;
});

test("例句：鼠标悬停即显示释义，移开隐藏", async () => {
  boot();
  resetProgress();
  $id("vMode").value = "flip";
  $id("btnStart").onclick();

  const fake = {
    dataset: { s: "学生" },
    closest: (sel) => (sel === ".tok" ? fake : null),
    getBoundingClientRect: () => ({ left: 30, top: 200, right: 70, bottom: 220 }),
  };
  assert.equal(typeof $id("fpExample").onmouseover, "function", "例句应绑定悬停");
  $id("fpExample").onmouseover({ target: fake });
  assert.equal($id("hoverTip").classList.contains("hidden"), false, "悬停应显示提示");
  assert.match($id("hoverTip").innerHTML, /学生/);
  assert.match($id("hoverTip").innerHTML, /がくせい/);

  $id("fpExample").onmouseout({ target: fake });
  await new Promise((r) => setTimeout(r, 130));
  assert.equal($id("hoverTip").classList.contains("hidden"), true, "移开应收起");
});

test("例句：已知词点击不再弹层，未收录词才弹补录", () => {
  boot();
  resetProgress();
  $id("vMode").value = "flip";
  $id("btnStart").onclick();
  const html = $id("fpExample").innerHTML;
  assert.match(html, /class="tok"/, "翻面卡片的例句应拆成可点 token");

  const mk = (s) => ({ dataset: { s }, closest: (sel) => (sel === ".tok" ? mk(s) : null), getBoundingClientRect: () => ({ left: 20, top: 100, right: 60, bottom: 120 }) });
  $id("wordPop").classList.add("hidden");
  $id("fpExample").onclick({ target: mk("学生"), stopPropagation() {} });
  assert.equal($id("wordPop").classList.contains("hidden"), true, "已知词点击不应弹层（改用悬停）");

  $id("fpExample").onclick({ target: mk("ヸヹヺ"), stopPropagation() {} });
  assert.equal($id("wordPop").classList.contains("hidden"), false, "未收录词应弹层补录");
});

test("语法关联：にとって 链到 として/について/に対して，并显示辨析", () => {
  boot();
  const g = S.grammarAll().find((x) => x.pattern.includes("にとって"));
  assert.ok(g, "库里应有 ～にとって");
  const pats = S.grammarRelated(g).map((r) => r.pattern).join(" ");
  assert.match(pats, /として/, "应关联 ～として");
  assert.match(pats, /について/, "应关联 ～について");
  assert.match(pats, /に対して/, "应关联 ～に対して");

  // 详情页的辨析：从列表点进去
  collections.get(".tab").find((t) => t.dataset.tab === "grammar").onclick();
  $id("gSearch").value = "にとって";
  $id("gSearch").oninput({ target: { value: "にとって" } });
  const item = $id("grammarList").children.find((c) => c.onclick && String(c.innerHTML).includes("にとって"));
  assert.ok(item, "列表里应有 にとって");
  item.onclick();
  assert.equal($id("gContrast").classList.contains("hidden"), false, "应显示辨析");
  assert.match($id("gContrast").textContent, /として/);
});

test("语法关联：别名「にとして」映射到 として", () => {
  boot();
  assert.equal(globalThis.JPGrammarAlias["にとして"], "として");
  const hit = S.grammarAll().find((x) => x.pattern.includes("として"));
  assert.ok(hit, "库里应有 ～として");
});

test("语法辨析：条件四兄弟（ば/たら/なら/と）有组辨析", () => {
  boot();
  const g = S.grammarAll().find((x) => /～たら/.test(x.pattern));
  assert.ok(g, "应有 ～たら");
  const grp = (globalThis.JPGrammarGroups || []).find((x) => x.id === "condition");
  assert.ok(grp && grp.contrast && grp.contrast.length > 10, "条件组应有辨析文案");
});
