import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const C = require("../core.js");
require("../feedback.js");
require("../speech.js");
require("../rhythm.js");
require("../story.js");
const Data = require("../data.js");
require("../data_grammar.js");
require("../data_grammar_extra.js");
require("../data_grammar_patterns.js");

test("片假名 / 空格 / 标点归一化", () => {
  assert.equal(C.normalizeKana("ガクセイ"), "がくせい");
  assert.equal(C.normalizeKana("がくせい。"), "がくせい");
  assert.equal(C.normalizeKana(" が く せい "), "がくせい");
  assert.equal(C.normalizeKana("コーヒー"), "こーひー");
});

test("罗马字转假名（促音・拗音・拨音・长音）", () => {
  const cases = [["gakusei", "がくせい"], ["ryokou", "りょこう"], ["kitte", "きって"],
    ["shinjuku", "しんじゅく"], ["konnichiha", "こんにちは"], ["toukyou", "とうきょう"]];
  for (const [ro, kana] of cases) assert.equal(C.romajiToKana(ro), kana, ro);
});

test("听写判定：假名 / 罗马字 / 漏长音", () => {
  const item = { answer: "がくせい" };
  assert.equal(C.checkDictation("がくせい", item).ok, true);
  assert.equal(C.checkDictation("ガクセイ", item).ok, true);
  assert.equal(C.checkDictation("gakusei", item).ok, true);
  assert.equal(C.checkDictation("がくせ", item).ok, false);
  assert.equal(C.checkDictation("こひ", { answer: "こーひー" }).ok, true);
});

test("拼写判定：汉字 / 假名 / 罗马字都算对", () => {
  const w = { w: "学生", k: "がくせい", zh: "学生" };
  assert.equal(C.checkSpelling("学生", w).ok, true);
  assert.equal(C.checkSpelling("がくせい", w).ok, true);
  assert.equal(C.checkSpelling("ガクセイ", w).ok, true);
  assert.equal(C.checkSpelling("gakusei", w).ok, true);
  assert.equal(C.checkSpelling("せんせい", w).ok, false);
  assert.equal(C.checkSpelling("", w).ok, false);
});

test("中文语义判分：完全一致 / 同义 / 包含 / 错别字 / 明显不同", () => {
  const zh = "学生";
  assert.equal(C.matchMeaning("学生", zh).ok, true);
  assert.equal(C.matchMeaning("学员", zh).ok, true, "同义词表");
  assert.equal(C.matchMeaning("学生（在校的）", zh).ok, true, "包含关系");
  assert.equal(C.matchMeaning("学主", zh).ok, true, "一字之差应容错");
  assert.equal(C.matchMeaning("老师", zh).ok, false);
  // 多义项：只要命中一项即算对
  const multi = "高的；贵的";
  assert.equal(C.matchMeaning("贵", multi).ok, true, "多义项命中");
  assert.equal(C.matchMeaning("便宜的", multi).ok, false);
  // 近义表达
  assert.equal(C.matchMeaning("非常", "很").ok, true);
  assert.equal(C.matchMeaning("喜欢", "喜爱").ok, true);
  assert.equal(C.matchMeaning("", zh).ok, false);
});

test("分词：已知词命中，未知片段聚合成一个 token", () => {
  const dict = new Map([
    ["学生", { w: "学生", k: "がくせい" }],
    ["私", { w: "私", k: "わたし" }],
    ["です", { w: "です", k: "です" }],
  ]);
  const toks = C.segment("私は学生です。", dict);
  assert.equal(toks.map((t) => t.text).join(""), "私は学生です。", "不能丢字");
  assert.ok(toks.some((t) => t.text === "学生" && t.known));
  assert.ok(toks.some((t) => !t.known), "标点/未知字符应保留为未知 token");
});

test("分词：DP 全局最优——「ていくつもり」不拆成「いくつ｜も｜り」", () => {
  const dict = new Map([
    ["続ける", { w: "続ける", k: "つづける" }],
    ["いく", { w: "いく", k: "いく" }],
    ["いくつ", { w: "いくつ", k: "いくつ" }],
    ["つもり", { w: "つもり", k: "つもり" }],
    ["も", { w: "も", k: "も" }],
    ["です", { w: "です", k: "です" }],
  ]);
  const texts = C.segment("続けていくつもりです。", dict).map((t) => t.text);
  assert.deepEqual(texts.slice(0, 4), ["続けて", "いく", "つもり", "です"], texts.join("|"));
  const howMany = C.segment("いくつですか", dict).map((t) => t.text);
  assert.equal(howMany[0], "いくつ", "「いくつ（几个）」本身不应被拆开：" + howMany.join("|"));
});

test("活用还原：書かれます→書く、話せます→話す、行かせます→行く", () => {
  const dict = new Map([
    ["書く", { w: "書く", k: "かく" }],
    ["話す", { w: "話す", k: "はなす" }],
    ["行く", { w: "行く", k: "いく" }],
    ["見せる", { w: "見せる", k: "みせる" }],
  ]);
  assert.equal(C.deinflect("書かれます", dict).base, "書く");
  assert.equal(C.deinflect("話せます", dict).base, "話す");
  assert.equal(C.deinflect("行かせます", dict).base, "行く");
  assert.equal(C.deinflect("見せます", dict).base, "見せる", "一段动词本身应还原成 見せる");
});

test("振假名只给含汉字的已知词加注", () => {
  const dict = new Map([["学生", { w: "学生", k: "がくせい" }]]);
  const toks = C.toFurigana("学生です。", dict);
  assert.deepEqual(toks[0], { type: "ruby", text: "学生", reading: "がくせい" });
  assert.equal(toks.map((t) => t.text).join(""), "学生です。");
});

test("SRS 四档调度与边界", () => {
  const now = 1_000_000;
  let s = C.newCardState("v1", now);
  s = C.gradeCard(s, "good", now);
  assert.equal(s.intervalDays, 1);
  s = C.gradeCard(s, "good", now);
  assert.equal(s.intervalDays, 3);
  s = C.gradeCard(s, "again", now);
  assert.equal(s.intervalDays, 0);
  assert.equal(s.due, now + C.AGAIN_DELAY);
  let e = C.newCardState("v2", now);
  e = C.gradeCard(e, "easy", now);
  assert.equal(e.intervalDays, 2);
  for (let i = 0; i < 30; i++) e = C.gradeCard(e, "easy", now);
  assert.ok(e.ease <= 2.8 && e.intervalDays <= 365);
});

test("内容完整性（内置数据）", () => {
  const ids = new Set();
  for (const v of Data.vocab) {
    assert.ok(v.id && !ids.has(v.id));
    ids.add(v.id);
    assert.ok(/^[ぁ-んーァ-ヶ]+$/.test(v.k), `${v.id} 假名字段含非假名：${v.k}`);
    assert.ok(v.zh && v.w);
  }
  const vid = new Set(Data.vocab.map((v) => v.id));
  for (const r of Data.readings) {
    for (const g of r.glossary || []) assert.ok(vid.has(g), `${r.id} 引用不存在的词 ${g}`);
    if (r.questions) for (const q of r.questions) assert.ok(q.answer >= 0 && q.answer < q.options.length);
  }
  for (const g of Data.grammar) assert.ok(g.pattern && g.explain && g.examples.length >= 2);
  for (const l of Data.listening) {
    assert.ok(/^[ぁ-んー]+$/.test(l.answer), `${l.id} answer 必须纯假名`);
    if (l.type === "word") assert.equal(C.normalizeKana(l.audio), C.normalizeKana(l.answer));
  }
});

test("切句：句号/问号/感叹号切分，引号内不切，换行也切", () => {
  const s = C.splitSentences("今日はいい天気ですね。明日は雨が降るそうです！「本当？」と聞いた。");
  assert.equal(s.length, 3, JSON.stringify(s));
  assert.ok(s[0].startsWith("今日は"));
  assert.ok(s[2].includes("「本当？」"), "引号内的问号不应切句");
  assert.equal(C.splitSentences("一行目\n二行目").length, 2);
  assert.deepEqual(C.splitSentences("   "), []);
});

test("逐句语法：识别句型、助词、谓语时态", () => {
  const pats = globalThis.JPGrammarPatterns;
  const a = C.analyzeSentence("毎日、日本語を勉強しています。", new Map(), pats);
  const ids = a.patterns.map((p) => p.id);
  assert.ok(ids.includes("p_teiru"), "应识别 ている: " + ids.join(","));
  assert.ok(ids.includes("p_desu_masu"), "应识别 です/ます");
  assert.ok(a.particles.some((p) => p.p === "を"), "应识别助词 を");
  assert.ok(a.forms.some((f) => f.includes("礼貌")), "应识别礼貌体时态");

  const b = C.analyzeSentence("少し待ってください。", new Map(), pats);
  assert.ok(b.patterns.some((p) => p.id === "p_tekudasai"));

  const c2 = C.analyzeSentence("毎日続けなければなりません。", new Map(), pats);
  assert.ok(c2.patterns.some((p) => p.id === "p_nakereba"), "应识别 なければならない");

  const d = C.analyzeSentence("友達に本を貸しました。", new Map(), pats);
  assert.ok(d.particles.some((p) => p.p === "に"));
  assert.ok(d.forms.includes("过去肯定（礼貌体）"));
});

test("逐句语法：中文逗号「，」等标点也能识别句型", () => {
  const pats = globalThis.JPGrammarPatterns;
  const ids = (s) => C.analyzeSentence(s, new Map(), pats).patterns.map((p) => p.id);
  assert.ok(ids("風邪を引いたから，学校を休みました。").includes("p_kara"), "「から，」应识别原因");
  assert.ok(ids("この店は安いし，おいしいし，駅に近い。").includes("p_shi"), "「し，」应识别并列");
  assert.ok(ids("彼は来たが，何も言わなかった。").includes("p_ga_gyaku"), "「が，」应识别逆接");
  assert.ok(ids("これを押すと，ドアが開きます。").includes("p_to_jouken"), "「と，」应识别条件");
  assert.ok(ids("明日は忙しいから。").includes("p_kara"), "「から。」应识别原因");
  assert.ok(ids("昨日は雨だった！").includes("p_ta_plain"), "感叹号结尾也应识别过去");
  assert.ok(ids("昨日は雨だった").includes("p_ta_plain"), "无句末标点时也应识别过去");
});

test("句型误判：とても≠ても、しかし/仕方≠しか〜ない、あたらしい≠たら", () => {
  const pats = globalThis.JPGrammarPatterns;
  const ids = (s) => C.analyzeSentence(s, new Map(), pats).patterns.map((p) => p.id);
  assert.ok(!ids("とても寒いです。").includes("p_temo"), "とても 不应识别为 〜ても");
  assert.ok(ids("雨が降っても行きます。").includes("p_temo"), "〜ても 应正常识别");
  assert.ok(!ids("しかし、時間がありません。").includes("p_shika"), "しかし 不应识别为 しか〜ない");
  assert.ok(!ids("仕方がない。").includes("p_shika"), "仕方 不应识别为 しか〜ない");
  assert.ok(ids("百円しかありません。").includes("p_shika"), "しか〜ない 应正常识别");
  assert.ok(ids("彼しかいない。").includes("p_shika"), "彼しかいない 应正常识别");
  assert.ok(!ids("あたらしい本です。").includes("p_tara"), "あたらしい 不应识别为 たら");
  assert.ok(ids("行ったら、教えてください。").includes("p_tara"), "たら 应正常识别");
});

test("kuromoji 钩子：用词性判定 れる/せる/とても/しかし/たら/い形容词", () => {
  const pats = globalThis.JPGrammarPatterns;
  const tok = (surface_form, pos, pos_detail_1, basic_form) => ({ surface_form, pos, pos_detail_1: pos_detail_1 || "*", basic_form: basic_form || surface_form });
  let tokens = [];
  C.setMorphTokenizer(() => tokens);
  const ids = (s) => C.analyzeSentence(s, new Map(), pats).patterns.map((p) => p.id);
  tokens = [tok("忘れ", "動詞", "自立", "忘れる"), tok("ます", "助動詞", "*", "ます")];
  assert.ok(!ids("忘れます。").includes("p_reru"), "忘れます 不应识别为 〜れる");
  tokens = [tok("書か", "動詞", "自立", "書く"), tok("れ", "動詞", "接尾", "れる"), tok("ます", "助動詞", "*", "ます")];
  assert.ok(ids("書かれます。").includes("p_reru"), "書かれます 应识别为 〜れる");
  tokens = [tok("見せ", "動詞", "自立", "見せる"), tok("ます", "助動詞", "*", "ます")];
  assert.ok(!ids("見せます。").includes("p_seru"), "見せます 不应识别为使役");
  tokens = [tok("走ら", "動詞", "自立", "走る"), tok("せ", "動詞", "接尾", "せる"), tok("ます", "助動詞", "*", "ます")];
  assert.ok(ids("走らせます。").includes("p_seru"), "走らせます 应识别为使役");
  tokens = [tok("とても", "副詞", "*", "とても"), tok("寒い", "形容詞", "自立", "寒い")];
  assert.ok(!ids("とても寒いです。").includes("p_temo"), "とても 不应识别为 〜ても");
  tokens = [tok("降っ", "動詞", "自立", "降る"), tok("て", "助詞", "接続助詞", "て"), tok("も", "助詞", "係助詞", "も")];
  assert.ok(ids("降っても行きます。").includes("p_temo"), "て+も 应识别为 〜ても");
  tokens = [tok("しかし", "接続詞", "*", "しかし"), tok("あり", "動詞", "自立", "ある"), tok("ませ", "助動詞", "*", "ます"), tok("ん", "助動詞", "*", "ない")];
  assert.ok(!ids("しかし、時間がありません。").includes("p_shika"), "しかし 不应识别为 しか〜ない");
  tokens = [tok("あたらしい", "形容詞", "自立", "あたらしい"), tok("本", "名詞", "一般", "本")];
  assert.ok(!ids("あたらしい本です。").includes("p_tara"), "あたらしい 不应识别为 たら");
  tokens = [tok("行っ", "動詞", "自立", "行く"), tok("たら", "助動詞", "仮定形", "た")];
  assert.ok(ids("行ったら、教えてください。").includes("p_tara"), "たら 应识别为 〜たら");
  tokens = [tok("待っ", "動詞", "自立", "待つ"), tok("て", "助詞", "接続助詞", "て"), tok("ください", "動詞", "非自立", "くださる")];
  assert.ok(!ids("待ってください。").includes("p_i_adj"), "ください 不应识别为い形容词");
  tokens = [tok("寒い", "形容詞", "自立", "寒い")];
  assert.ok(ids("寒いです。").includes("p_i_adj"), "寒い 应识别为い形容词");
  // らしい：あたらしい(形容詞) 不应识别；らしい(助動詞) 才是
  tokens = [tok("あたらしい", "形容詞", "自立", "あたらしい")];
  assert.ok(!ids("あたらしい本です。").includes("p_rashii"), "あたらしい 不应识别为 〜らしい");
  tokens = [tok("学生", "名詞", "一般", "学生"), tok("らしい", "助動詞", "*", "らしい")];
  assert.ok(ids("学生らしい。").includes("p_rashii"), "らしい 应识别为 〜らしい");
  // たり：助詞の たり／だり 才算
  tokens = [tok("食べ", "動詞", "自立", "食べる"), tok("たり", "助詞", "並立助詞", "たり"), tok("飲ん", "動詞", "自立", "飲む"), tok("だり", "助詞", "並立助詞", "たり")];
  assert.ok(ids("食べたり飲んだりしています。").includes("p_tari"), "たり 应识别为 〜たり");
  // そうだ：接尾=样态，特殊=传闻，互不混淆
  tokens = [tok("おいし", "形容詞", "自立", "おいしい"), tok("そう", "名詞", "接尾", "そう"), tok("です", "助動詞", "*", "です")];
  assert.ok(ids("おいしそうです。").includes("p_souda_you"), "おいしそうです 应是样态");
  assert.ok(!ids("おいしそうです。").includes("p_souda_den"), "おいしそうです 不应是传闻");
  tokens = [tok("降る", "動詞", "自立", "降る"), tok("そう", "名詞", "特殊", "そう"), tok("です", "助動詞", "*", "です")];
  assert.ok(ids("雨が降るそうです。").includes("p_souda_den"), "降るそうです 应是传闻");
  assert.ok(!ids("雨が降るそうです。").includes("p_souda_you"), "降るそうです 不应是样态");
  C.setMorphTokenizer(null);
});

test("句型规则库：正则都能编译且不重复 id", () => {
  const pats = globalThis.JPGrammarPatterns;
  const ids = new Set();
  for (const p of pats) {
    assert.ok(p.id && !ids.has(p.id), "id 唯一: " + p.id);
    ids.add(p.id);
    assert.ok(p.name && p.explain, p.id + " 字段齐全");
    assert.ok(p.re instanceof RegExp, p.id + " re 是正则");
  }
  assert.ok(pats.length >= 30, "规则数量");
});
test("语法库完整性：五级齐全、带讲解与例句", () => {
  const g = globalThis.JPGrammar;
  assert.ok(Array.isArray(g) && g.length > 700, "条数 " + (g && g.length));
  const lv = new Set(g.map((x) => x.lv));
  assert.deepEqual([...lv].sort((a, b) => b - a), [5, 4, 3, 2, 1], "等级齐全");
  const bad = g.filter((x) => !x.p || !x.ex);
  assert.equal(bad.length, 0, "缺句型/讲解的条目：" + bad.slice(0, 3).map((x) => x.id));
  const noEg = g.filter((x) => !(x.eg || []).length);
  assert.ok(noEg.length / g.length < 0.2, "无例句比例应低于 20%，实际 " + noEg.length + "/" + g.length);
  const zhChars = g.filter((x) => /[\u4e00-\u9fff]/.test(x.ex)).length;
  assert.ok(zhChars / g.length > 0.9, "讲解应为中文");
});
test("活用还原：あった→ある 等变化形能查到原形", () => {
  const dict = new Map([["ある", { w: "ある", k: "ある", zh: "有" }],
    ["食べる", { w: "食べる", k: "たべる", zh: "吃" }],
    ["面白い", { w: "面白い", k: "おもしろい", zh: "有趣" }],
    ["行く", { w: "行く", k: "いく", zh: "去" }],
    ["読む", { w: "読む", k: "よむ", zh: "读" }],
    ["勉強", { w: "勉強", k: "べんきょう", zh: "学习" }]]);
  const cases = [
    ["あった", "ある"], ["あって", "ある"],
    ["食べました", "食べる"], ["食べている", "食べる"], ["食べなかった", "食べる"],
    ["面白かった", "面白い"], ["行った", "行く"], ["読んで", "読む"],
  ];
  for (const [form, base] of cases) {
    const r = C.deinflect(form, dict);
    assert.ok(r, form + " 应能还原");
    assert.equal(r.base, base, form + " 应还原为 " + base + "，实际 " + r.base);
  }
});

test("分词不再把 あった 拆成 あ + った", () => {
  const dict = new Map([
    ["降る", { w: "降る", k: "ふる", zh: "下（雨雪）" }],
    ["雨", { w: "雨", k: "あめ", zh: "雨" }],
  ]);
  const toks = C.segment("雨が降った。", dict);
  const texts = toks.map((t) => t.text);
  assert.ok(texts.includes("降った"), "应整词：降った，实际 " + JSON.stringify(texts));
  const t = toks.find((x) => x.text === "降った");
  assert.equal(t.base, "降る", "应还原为 降る");
  assert.ok(t.inflated, "应标记为活用形");
});
test("故事引擎：覆盖全部选词、重点词复现、排除代词", () => {
  const ST = globalThis.JPStory;
  const mk = (i, w, pos, zh) => ({ id: "s" + i, w, k: w, zh: zh || w, pos, level: 5 });
  const bank = [
    mk(1, "私", "名", "我"), mk(2, "こと", "名", "事情"),
    mk(3, "学生", "名", "学生"), mk(4, "先生", "名", "老师"), mk(5, "友達", "名", "朋友"),
    mk(6, "学校", "名", "学校"), mk(7, "会社", "名", "公司"), mk(8, "部屋", "名", "房间"),
    mk(9, "食べる", "他動1", "吃"), mk(10, "行く", "自動1", "去"), mk(11, "読む", "他動1", "读"),
    mk(12, "大きい", "イ形", "大的"), mk(13, "静か", "ナ形", "安静"), mk(14, "きれい", "ナ形", "漂亮"),
  ];
  const cards = {};
  bank.slice(0, 6).forEach((v) => {
    cards[v.id] = { id: v.id, due: Date.now() - 1000, ease: 2.0, reps: 2, interval: 1, lastReview: Date.now() - 3 * 86400000 };
  });
  const story = ST.buildStory(bank, cards, { count: 10, theme: ST.THEMES[2] });
  assert.ok(story, "应能生成");
  const text = story.lines.map((l) => l.ja).join("");
  for (const w of story.words) assert.ok(text.includes(w.w), w.w + " 未出现在正文");
  assert.equal(story.words.some((w) => w.w === "私" || w.w === "こと"), false, "代词/形式名词应被排除");
  for (const f of story.focus) {
    const idx = story.lines.map((l, i) => (l.ja.includes(f) ? i : -1)).filter((i) => i >= 0);
    assert.ok(idx.length >= 2, f + " 应出现两次");
    assert.ok(idx[idx.length - 1] - idx[0] >= 3, f + " 复现间隔应 ≥3 句");
  }
  const due = story.words.filter((w) => w.why === "due").length;
  assert.ok(due >= 4, "到期的词应优先进入故事，实际 " + due);
});
test("发音评分：完全相同满分，缺促音/清浊/つ・す 能识别", () => {
  const S = globalThis.JPSpeech;
  const perfect = S.scorePronunciation("きってをください", "きってをください");
  assert.equal(perfect.score, 100, "同形应 100 分");

  const noSoku = S.scorePronunciation("きってをください", "きてをください");
  assert.ok(noSoku.score < 100, "漏促音应扣分");
  assert.ok(noSoku.issues.some((i) => i.type === "促音"), "应识别促音问题");

  const tsuSu = S.scorePronunciation("つくえ", "すくえ");
  assert.ok(tsuSu.issues.some((i) => i.type === "つ/す"), "应识别 つ/す 混淆");

  const voiced = S.scorePronunciation("かぎ", "かき");
  assert.ok(voiced.issues.some((i) => i.type === "清浊音"), "应识别清浊混淆");

  const empty = S.scorePronunciation("はい", "");
  assert.equal(empty.score, 0);
  assert.ok(empty.comment.includes("没有听到"));
});
test("节奏分析：拍数、语速、停顿、吞音", () => {
  const SR = 16000;
  function pcm(pattern) {
    const arr = [];
    for (const [dur, amp] of pattern) {
      const n = Math.round(SR * dur);
      for (let i = 0; i < n; i++) arr.push(amp === 0 ? 0 : Math.sin((2 * Math.PI * 220 * i) / SR) * amp);
    }
    return { sampleRate: SR, data: Float32Array.from(arr) };
  }
  assert.equal(globalThis.JPSpeech.moraeOf("きってをください"), 8, "きってをください 是 8 拍");
  assert.equal(globalThis.JPSpeech.moraeOf("きょう"), 2, "拗音只算一拍");

  // 8 个 0.15s 的音块 + 0.05s 间隔 ≈ 6.7 拍/秒
  const good = [];
  for (let i = 0; i < 8; i++) { good.push([0.15, 0.5]); good.push([0.05, 0]); }
  const r1 = globalThis.JPSpeech.analyzeRhythm(pcm(good), "きってをください");
  assert.ok(r1.ok, "应分析成功");
  assert.ok(r1.segments.length >= 6, "应切出音块：" + r1.segments.length);
  assert.ok(r1.score >= 70, "正常语速分数应较高：" + r1.score);

  // 每个音块 0.5s → 明显偏慢
  const slow = [];
  for (let i = 0; i < 8; i++) { slow.push([0.5, 0.5]); slow.push([0.05, 0]); }
  const r2 = globalThis.JPSpeech.analyzeRhythm(pcm(slow), "きってをください");
  assert.ok(r2.rate < 4.5, "应判定为慢：" + r2.rate);
  assert.ok(r2.issues.some((i) => i.type === "语速偏慢"));

  // 静音
  const r3 = globalThis.JPSpeech.analyzeRhythm(pcm([[1.0, 0]]), "はい");
  assert.equal(r3.ok, false);
});
test("查词：模糊搜索 + top-k 排序", () => {
  const bank = [
    { id: "1", w: "学生", k: "がくせい", zh: "学生", level: 5 },
    { id: "2", w: "先生", k: "せんせい", zh: "老师", level: 5 },
    { id: "3", w: "学習", k: "がくしゅう", zh: "学习", level: 4 },
    { id: "4", w: "小学生", k: "しょうがくせい", zh: "小学生", level: 4 },
    { id: "5", w: "教室", k: "きょうしつ", zh: "教室", level: 5 },
  ];
  const hits = C.searchVocab(bank, "gakusei", { topK: 3 });
  assert.ok(hits.length >= 1 && hits.length <= 3, "topK 应生效，实际 " + hits.length);
  assert.equal(hits[0].entry.w, "学生", "罗马字应首命中最相关");
  // 分数单调递减
  for (let i = 1; i < hits.length; i++) assert.ok(hits[i - 1].score >= hits[i].score, "应按相关度排序");

  // 拼写错误也能召回
  const typo = C.searchVocab(bank, "gakusi", { topK: 3 });
  assert.ok(typo.some((x) => x.entry.w === "学生"), "gakusi 应召回 学生");
  assert.ok(typo[0].fuzzy, "拼写错误应标记为模糊命中");

  // 空查询给 top-k 候选
  const empty = C.searchVocab(bank, "", { topK: 2 });
  assert.equal(empty.length, 2, "空查询应返回 topK");

  // 中文也能搜
  const zh = C.searchVocab(bank, "学习", { topK: 3 });
  assert.ok(zh.some((x) => x.entry.w === "学習"), "中文按释义应命中");
});
test("需求评估：重复/笼统拒绝，具体需求给两个方案", () => {
  const F = globalThis.JPFeedback;
  // 已实现功能 → 拒绝并说明
  const dup = F.evaluate("希望能加一个听音题开关", { history: [] });
  assert.equal(dup.verdict, "reject");
  assert.match(dup.reason, /已经实现/);

  // 太笼统 → 拒绝
  const vague = F.evaluate("优化一下界面", { history: [] });
  assert.equal(vague.verdict, "reject");

  // 具体需求 → 两个方案
  const good = F.evaluate("速刷模式希望固定从第一个词开始，现在每次跳到上次位置", { history: [] });
  assert.equal(good.verdict, "plan", "应给出方案，实际 " + good.verdict + " / " + good.reason);
  assert.equal(good.options.length, 2, "应给两个方案");
  assert.ok(good.options[0].title && good.options[0].detail);

  // 与历史重复 → 拒绝
  const h = [{ text: "速刷模式希望固定从第一个词开始" }];
  const again = F.evaluate("速刷模式希望固定从第一个词开始", { history: h });
  assert.equal(again.verdict, "reject");
  assert.match(again.reason, /重复/);
});

test("需求单：选定方案后能生成 markdown", () => {
  const F = globalThis.JPFeedback;
  const ev = F.evaluate("背单词想加一个按动词分类的筛选项", { history: [] });
  const spec = F.buildSpec("背单词想加一个按动词分类的筛选项", ev.options[0]);
  assert.match(spec, /# 需求单/);
  assert.match(spec, /已选方案/);
  assert.match(spec, /验收标准/);
});