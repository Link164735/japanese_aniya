/* 发音评分与纠音（离线规则引擎）
 * 输入：期望的假名串 vs 识别出来的假名串
 * 输出：分数、逐字差异、典型问题（促音/长音/清浊/つ・す/ら行/ん）
 */
(function (root) {
  "use strict";

  const KANA = /[\u3040-\u309f\u30a0-\u30ffー]/;

  function normalize(s) {
    return String(s || "")
      .normalize("NFKC")
      .replace(/[\s\u3000、。！？!?.,，．「」『』（）()・…~〜]/g, "")
      .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }

  // LCS 对齐，返回操作序列
  function align(a, b) {
    const n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const ops = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { ops.push({ t: "same", e: a[i], a: b[j] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ t: "del", e: a[i], a: "" }); i++; }
      else { ops.push({ t: "ins", e: "", a: b[j] }); j++; }
    }
    while (i < n) { ops.push({ t: "del", e: a[i], a: "" }); i++; }
    while (j < m) { ops.push({ t: "ins", e: "", a: b[j] }); j++; }
    return ops;
  }

  const VOICED = {
    "か": "が", "が": "か", "き": "ぎ", "ぎ": "き", "く": "ぐ", "ぐ": "く", "け": "げ", "げ": "け", "こ": "ご", "ご": "こ",
    "さ": "ざ", "ざ": "さ", "し": "じ", "じ": "し", "す": "ず", "ず": "す", "せ": "ぜ", "ぜ": "せ", "そ": "ぞ", "ぞ": "そ",
    "た": "だ", "だ": "た", "て": "で", "で": "て", "と": "ど", "ど": "と",
    "は": "ば", "ば": "は", "ひ": "び", "び": "ひ", "ふ": "ぶ", "ぶ": "ふ", "へ": "べ", "べ": "へ", "ほ": "ぼ", "ぼ": "ほ",
    "ぱ": "ば", "ば": "ぱ",
  };
  const LONG_MARKS = ["ー", "お", "え", "う", "い"];

  // 典型问题识别
  function detectIssues(expected, actual, ops) {
    const issues = [];
    const has = (ch) => expected.includes(ch);

    // 促音
    const eSoku = (expected.match(/っ/g) || []).length;
    const aSoku = (actual.match(/っ/g) || []).length;
    if (hash(eSoku) && aSoku < eSoku) {
      issues.push({ type: "促音", hint: "「っ」没有停一下。促音要占一拍，像「きって」要在中间顿一下。" });
    } else if (aSoku > eSoku) {
      issues.push({ type: "促音", hint: "多读了「っ」，注意不要在不该顿的地方停。" });
    }

    // 长音
    if (expected.includes("ー") && !actual.includes("ー")) {
      issues.push({ type: "长音", hint: "长音「ー」要拖足一拍，比如「コーヒー」的第二个音要拉长。" });
    }

    // 清浊
    for (const op of ops) {
      if (op.t === "del" && VOICED[op.e]) {
        issues.push({ type: "清浊音", hint: `「${op.e}」可能读成了清音/浊音的另一半，注意声带是否振动。` });
        break;
      }
      if (op.t === "same" && op.e !== op.a && VOICED[op.e] === op.a) {
        issues.push({ type: "清浊音", hint: `「${op.e}」读成了「${op.a}」，注意区分清浊。` });
        break;
      }
    }

    // つ / す
    if (has("つ") && actual.includes("す") && !expected.includes("す")) {
      issues.push({ type: "つ/す", hint: "「つ」不要读成「す」，舌尖要顶住上齿龈再放开。" });
    }

    // ん
    const eN = (expected.match(/ん/g) || []).length;
    const aN = (actual.match(/ん/g) || []).length;
    if (eN > aN) {
      issues.push({ type: "拨音", hint: "「ん」漏了或没读满一拍，注意鼻音收尾。" });
    }

    // ら行
    if (/[らりるれろ]/.test(expected) && !/[らりるれろ]/.test(actual)) {
      issues.push({ type: "ら行", hint: "「ら行」不要读成 l 音，用舌尖轻弹上齿龈，介于 l 和 r 之间。" });
    }

    return issues.slice(0, 4);
  }

  function hash(n) { return n > 0; }

  /* 主入口 */
  function scorePronunciation(expectedText, heardText) {
    const e = normalize(expectedText);
    const a = normalize(heardText);
    if (!e) return { score: 0, expected: e, heard: a, ops: [], issues: [], comment: "没有可比对的内容" };
    if (!a) return { score: 0, expected: e, heard: a, ops: [], issues: [], comment: "没有听到声音，检查麦克风或识别接口" };

    const ops = align(e, a);
    const same = ops.filter((o) => o.t === "same").length;
    const total = Math.max(e.length, a.length);
    let score = Math.round((same / total) * 100);

    const issues = detectIssues(e, a, ops);
    // 每类问题扣 5 分，最多扣 20
    score = Math.max(0, score - Math.min(20, issues.length * 5));

    let comment = "很好，基本对上了。";
    if (score >= 95) comment = "几乎完美，节奏和音都跟上了。";
    else if (score >= 80) comment = "不错，有几处小偏差，再跟读一遍。";
    else if (score >= 60) comment = "能听出来，但有几处音没到位，看下面的提示。";
    else comment = "差别比较大，建议先慢速跟读，一句一句来。";

    return { score, expected: e, heard: a, ops, issues, comment };
  }

  // 把对齐结果渲染成带标记的字符串
  function renderDiff(ops) {
    return ops
      .map((o) => {
        if (o.t === "same") return o.e;
        if (o.t === "del") return "[" + o.e + "]";
        return "{" + o.a + "}";
      })
      .join("");
  }

  /* 跟读素材：按难点分类 */
  const DRILLS = [
    { id: "d1", kana: "きってをください", ja: "切手をください。", zh: "请给我邮票。", focus: "促音" },
    { id: "d2", kana: "がっこうへいきます", ja: "学校へ行きます。", zh: "去学校。", focus: "促音" },
    { id: "d3", kana: "コーヒーをのみます", ja: "コーヒーを飲みます。", zh: "喝咖啡。", focus: "长音" },
    { id: "d4", kana: "おおきいとけい", ja: "大きい時計。", zh: "大钟表。", focus: "长音" },
    { id: "d5", kana: "かぎをかけます", ja: "鍵をかけます。", zh: "锁门。", focus: "清浊音" },
    { id: "d6", kana: "かきをたべます", ja: "柿を食べます。", zh: "吃柿子。", focus: "清浊音" },
    { id: "d7", kana: "つくえのうえ", ja: "机の上。", zh: "桌子上。", focus: "つ/す" },
    { id: "d8", kana: "すしをたべます", ja: "寿司を食べます。", zh: "吃寿司。", focus: "つ/す" },
    { id: "d9", kana: "しんぶんをよみます", ja: "新聞を読みます。", zh: "看报纸。", focus: "拨音" },
    { id: "d10", kana: "らーめんがすきです", ja: "ラーメンが好きです。", zh: "喜欢拉面。", focus: "ら行" },
    { id: "d11", kana: "ろくじにおきます", ja: "六時に起きます。", zh: "六点起床。", focus: "ら行" },
    { id: "d12", kana: "にほんごをべんきょうします", ja: "日本語を勉強します。", zh: "学日语。", focus: "综合" },
  ];

  root.JPSpeech = { normalize, align, scorePronunciation, renderDiff, detectIssues, DRILLS };
})(typeof globalThis !== "undefined" ? globalThis : this);
