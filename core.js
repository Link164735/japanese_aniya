/* 核心逻辑（不依赖 DOM，可在 node 下跑测试）
 * - 假名 / 罗马字归一化
 * - 单词判分：拼写判定、中文语义匹配（本地，可选接 AI）
 * - 间隔重复 SRS
 * - 任意文本的分词（用于点击查词与振假名）
 */
(function (root) {
  "use strict";

  const DAY = 86400000;
  const AGAIN_DELAY = 10 * 60000;

  /* ================= 假名 / 罗马字 ================= */

  function kataToHira(s) {
    let out = "";
    for (const ch of s) {
      const code = ch.codePointAt(0);
      if (code >= 0x30a1 && code <= 0x30f6) out += String.fromCodePoint(code - 0x60);
      else out += ch;
    }
    return out;
  }

  function normalizeKana(s) {
    if (!s) return "";
    let t = kataToHira(String(s)).normalize("NFKC");
    t = t.replace(/[\s\u3000]/g, "");
    t = t.replace(/[。、．，！？!?.,「」『』（）()・…~〜\-]/g, "");
    return t;
  }

  const ROMAJI = [
    ["kya", "きゃ"], ["kyu", "きゅ"], ["kyo", "きょ"], ["sha", "しゃ"], ["shu", "しゅ"], ["sho", "しょ"],
    ["cha", "ちゃ"], ["chu", "ちゅ"], ["cho", "ちょ"], ["nya", "にゃ"], ["nyu", "にゅ"], ["nyo", "にょ"],
    ["hya", "ひゃ"], ["hyu", "ひゅ"], ["hyo", "ひょ"], ["mya", "みゃ"], ["myu", "みゅ"], ["myo", "みょ"],
    ["rya", "りゃ"], ["ryu", "りゅ"], ["ryo", "りょ"], ["gya", "ぎゃ"], ["gyu", "ぎゅ"], ["gyo", "ぎょ"],
    ["ja", "じゃ"], ["ju", "じゅ"], ["jo", "じょ"], ["bya", "びゃ"], ["byu", "びゅ"], ["byo", "びょ"],
    ["pya", "ぴゃ"], ["pyu", "ぴゅ"], ["pyo", "ぴょ"],
    ["ka", "か"], ["ki", "き"], ["ku", "く"], ["ke", "け"], ["ko", "こ"],
    ["sa", "さ"], ["shi", "し"], ["su", "す"], ["se", "せ"], ["so", "そ"],
    ["ta", "た"], ["chi", "ち"], ["tsu", "つ"], ["te", "て"], ["to", "と"],
    ["na", "な"], ["ni", "に"], ["nu", "ぬ"], ["ne", "ね"], ["no", "の"],
    ["ha", "は"], ["hi", "ひ"], ["fu", "ふ"], ["he", "へ"], ["ho", "ほ"],
    ["ma", "ま"], ["mi", "み"], ["mu", "む"], ["me", "め"], ["mo", "も"],
    ["ya", "や"], ["yu", "ゆ"], ["yo", "よ"],
    ["ra", "ら"], ["ri", "り"], ["ru", "る"], ["re", "れ"], ["ro", "ろ"],
    ["wa", "わ"], ["wo", "を"], ["nn", "ん"], ["n", "ん"],
    ["ga", "が"], ["gi", "ぎ"], ["gu", "ぐ"], ["ge", "げ"], ["go", "ご"],
    ["za", "ざ"], ["ji", "じ"], ["zu", "ず"], ["ze", "ぜ"], ["zo", "ぞ"],
    ["da", "だ"], ["di", "ぢ"], ["du", "づ"], ["de", "で"], ["do", "ど"],
    ["ba", "ば"], ["bi", "び"], ["bu", "ぶ"], ["be", "べ"], ["bo", "ぼ"],
    ["pa", "ぱ"], ["pi", "ぴ"], ["pu", "ぷ"], ["pe", "ぺ"], ["po", "ぽ"],
    ["a", "あ"], ["i", "い"], ["u", "う"], ["e", "え"], ["o", "お"],
    ["-", "ー"],
  ];

  // 假名 → 罗马字（搜索用：把词条读音转成罗马字，好容忍拼写误差）
  const KANA2RO = (() => {
    const m = new Map();
    for (const [ro, kana] of ROMAJI) {
      if (ro === "nn") continue; // 「ん」统一用 n
      if (!m.has(kana)) m.set(kana, ro);
    }
    return m;
  })();
  const KANA2RO_KEYS = [...KANA2RO.keys()].sort((a, b) => b.length - a.length);

  function kanaToRomaji(s) {
    const src = kataToHira(String(s || ""));
    let out = "";
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === "っ") {
        const next = kanaToRomaji(src.slice(i + 1)).slice(0, 1);
        out += next || "";
        i += 1;
        continue;
      }
      if (ch === "ー") {
        out += out.slice(-1);
        i += 1;
        continue;
      }
      let hit = null;
      for (const k of KANA2RO_KEYS) {
        if (src.startsWith(k, i)) { hit = k; break; }
      }
      if (hit) { out += KANA2RO.get(hit); i += hit.length; }
      else { out += ch; i += 1; }
    }
    return out;
  }

  function romajiToKana(s) {
    if (!s) return "";
    const src = String(s).toLowerCase().replace(/[\s\-_]/g, "");
    let out = "";
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === "n" && (i + 1 >= src.length || !"aiueoy".includes(src[i + 1]))) {
        out += "ん";
        i += 1;
        continue;
      }
      if (i + 1 < src.length && c === src[i + 1] && !"aiueo".includes(c)) {
        out += "っ";
        i += 1;
        continue;
      }
      let matched = false;
      for (const [ro, kana] of ROMAJI) {
        if (src.startsWith(ro, i)) {
          out += kana;
          i += ro.length;
          matched = true;
          break;
        }
      }
      if (!matched) {
        out += c;
        i += 1;
      }
    }
    return out;
  }

  /* ================= 判分 ================= */

  // 听写：假名 / 片假名 / 罗马字 / 漏长音都算对
  function checkDictation(input, item) {
    const raw = String(input || "").trim();
    if (!raw) return { ok: false, reason: "empty" };
    const userKana = normalizeKana(raw);
    const userFromRomaji = normalizeKana(romajiToKana(raw));
    const answer = normalizeKana(item.answer);
    const answerFromRomaji = normalizeKana(romajiToKana(item.answer));
    const pool = new Set([answer, answerFromRomaji]);
    if (pool.has(userKana) || pool.has(userFromRomaji)) return { ok: true, reason: "exact" };
    const strip = (x) => x.replace(/ー/g, "");
    for (const c of pool) if (strip(c) === strip(userKana)) return { ok: true, reason: "long-vowel" };
    return { ok: false, reason: "mismatch", expected: item.answer };
  }

  // 拼写：看中文写日语（接受汉字写法 / 假名 / 罗马字）
  function checkSpelling(input, word) {
    const raw = String(input || "").trim();
    if (!raw) return { ok: false, reason: "empty" };
    const compact = raw.replace(/[\s\u3000]/g, "");
    if (compact === word.w) return { ok: true, reason: "kanji" };
    const asKana = normalizeKana(compact);
    const expectKana = normalizeKana(word.k);
    if (asKana === expectKana) return { ok: true, reason: "kana" };
    const fromRomaji = normalizeKana(romajiToKana(compact));
    if (fromRomaji === expectKana) return { ok: true, reason: "romaji" };
    const strip = (x) => x.replace(/ー/g, "");
    if (strip(asKana) === strip(expectKana) || strip(fromRomaji) === strip(expectKana)) {
      return { ok: true, reason: "long-vowel" };
    }
    return { ok: false, reason: "mismatch", expected: `${word.w}（${word.k}）` };
  }

  /* ---------- 中文语义匹配 ---------- */
  const SYNONYM_GROUPS = [
    ["我", "本人", "自己"], ["你", "您"], ["他", "她"],
    ["吃", "食用", "进食"], ["喝", "饮用"], ["看", "观看", "瞧"], ["听", "听见", "聆听"],
    ["说", "讲", "说话"], ["读", "阅读", "念"], ["写", "书写"], ["买", "购买"],
    ["做", "制作", "干", "搞"], ["使用", "用", "利用"], ["去", "前往", "到"],
    ["来", "到来", "过来"], ["回", "返回", "回去"], ["见面", "见", "碰面", "会面"],
    ["喜欢", "喜爱", "爱好"], ["擅长", "拿手", "厉害"], ["安静", "宁静", "清静"],
    ["热闹", "繁华", "喧闹"], ["难", "困难", "不容易"], ["简单", "容易", "不难"],
    ["大", "巨大", "宽大"], ["小", "微小"], ["新", "崭新", "全新"], ["旧", "陈旧", "老"],
    ["贵", "昂贵"], ["便宜", "廉价", "实惠"], ["有趣", "好玩", "有意思"],
    ["非常", "很", "特别", "十分"], ["一点", "少量", "稍微"], ["总是", "经常", "一向", "常常"],
    ["偶尔", "有时", "间或"], ["已经", "早已"], ["还", "仍然", "仍旧"],
    ["但是", "可是", "不过", "然而"], ["然后", "接着", "之后"], ["什么", "啥"],
    ["哪里", "哪儿"], ["谁", "何人"], ["多少", "几"],
    ["学生", "学员"], ["老师", "教师"], ["朋友", "友人", "伙伴"], ["公司", "企业"],
    ["家", "房子", "住宅"], ["房间", "屋子"], ["电车", "列车"], ["时间", "时候"],
    ["饭", "米饭", "餐"], ["茶", "茶水"], ["水", "饮用水"], ["书", "书籍"],
    ["日语", "日文"], ["学习", "念书", "用功"], ["明白", "懂", "理解"],
    ["开始", "出发", "起始"], ["结束", "完了", "完成"], ["马上", "立刻", "立即"],
    ["一起", "共同"], ["帮忙", "帮助", "协助"], ["问", "询问", "打听"],
  ];

  const SYNONYM_MAP = (() => {
    const m = new Map();
    for (const group of SYNONYM_GROUPS) {
      const canon = group[0];
      for (const t of group) {
        if (!m.has(t)) m.set(t, canon);
      }
    }
    return m;
  })();

  function normalizeZh(s) {
    if (!s) return "";
    let t = String(s).normalize("NFKC").toLowerCase();
    t = t.replace(/[\s\u3000]/g, "");
    t = t.replace(/[。、．，！？!?.,;；:：""''「」『』（）()【】\[\]…~〜\-—]/g, "");
    t = t.replace(/^(的|了)/, "");
    return t;
  }

  // 按「最长匹配」替换，避免「食用」里的「用」被单独替换成「使用」
  const SYNONYM_KEYS = [...SYNONYM_MAP.keys()].sort((a, b) => b.length - a.length);
  function canonicalZh(s) {
    const n = normalizeZh(s);
    let out = "";
    let i = 0;
    while (i < n.length) {
      let hit = null;
      for (const k of SYNONYM_KEYS) {
        if (n.startsWith(k, i)) { hit = k; break; }
      }
      if (hit) { out += SYNONYM_MAP.get(hit); i += hit.length; }
      else { out += n[i]; i += 1; }
    }
    return out;
  }

  function bigramDice(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const grams = (s) => {
      const set = new Map();
      for (let i = 0; i < s.length - 1; i++) {
        const g = s.slice(i, i + 2);
        set.set(g, (set.get(g) || 0) + 1);
      }
      return set;
    };
    const A = grams(a), B = grams(b);
    let inter = 0, total = 0;
    for (const [g, n] of A) { total += n; inter += Math.min(n, B.get(g) || 0); }
    for (const [, n] of B) total += n;
    return total ? (2 * inter) / total : 0;
  }

  function editDistance(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(
          prev[j] + 1,
          cur[j - 1] + 1,
          prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
        );
      }
      prev = cur;
    }
    return prev[n];
  }

  // 判断用户输入的中文是否算答对；返回 {ok, score, how}
  function matchMeaning(input, zh) {
    const raw = String(input || "").trim();
    if (!raw) return { ok: false, score: 0, how: "empty" };
    const senses = String(zh)
      .split(/[\/｜|、；;，,（）()·]/)
      .map((x) => x.trim())
      .filter(Boolean);
    const candidates = senses.length ? senses : [String(zh)];
    const u = normalizeZh(raw);
    const uc = canonicalZh(raw);
    let best = 0, how = "none";

    for (const sense of candidates) {
      const s = normalizeZh(sense);
      const sc = canonicalZh(sense);
      if (!s) continue;
      if (u === s) return { ok: true, score: 1, how: "exact" };
      if (sc && uc === sc) return { ok: true, score: 0.95, how: "synonym" };
      if (u.length >= 2 && s.length >= 2 && (u.includes(s) || s.includes(u))) {
        return { ok: true, score: 0.9, how: "contains" };
      }
      const dice = Math.max(bigramDice(u, s), uc && sc ? bigramDice(uc, sc) : 0);
      if (dice > best) { best = dice; how = "similar"; }
      const dist = editDistance(u, s);
      const tol = Math.max(1, Math.floor(s.length / 3));
      if (dist <= tol && s.length >= 2) {
        // 短词错一个字也算对，但不能因为短就把分数压到阈值以下
        const score = Math.max(0.7, 1 - dist / Math.max(s.length, 1));
        if (score > best) { best = score; how = "typo"; }
      }
    }
    // 多义项里的单字（如「人」「水」）允许单字完全匹配
    if (candidates.some((s) => normalizeZh(s) === u)) return { ok: true, score: 1, how: "exact" };
    if (best >= 0.66) return { ok: true, score: best, how };
    return { ok: false, score: best, how };
  }

  /* ================= SRS ================= */
  const GRADES = { again: 0, hard: 1, good: 2, easy: 3 };

  function newCardState(id, now) {
    return { id, reps: 0, lapses: 0, ease: 2.5, intervalDays: 0, due: now || Date.now(), lastGrade: null };
  }

  function gradeCard(state, grade, now) {
    const t = now || Date.now();
    const s = Object.assign({}, state);
    const g = typeof grade === "string" ? GRADES[grade] : grade;
    if (g === 0) {
      s.reps = 0;
      s.lapses = (s.lapses || 0) + 1;
      s.ease = Math.max(1.3, (s.ease || 2.5) - 0.2);
      s.intervalDays = 0;
      s.due = t + AGAIN_DELAY;
      s.lastGrade = 0;
      return s;
    }
    if (g === 1) {
      s.ease = Math.max(1.3, (s.ease || 2.5) - 0.15);
      s.intervalDays = Math.max(1, Math.round((s.intervalDays || 0) * 1.2));
    } else if (g === 2) {
      s.reps = (s.reps || 0) + 1;
      if (s.intervalDays === 0) s.intervalDays = 1;
      else if (s.intervalDays <= 1) s.intervalDays = 3;
      else s.intervalDays = Math.round(s.intervalDays * (s.ease || 2.5));
    } else {
      s.reps = (s.reps || 0) + 1;
      s.ease = Math.min(2.8, (s.ease || 2.5) + 0.15);
      if (s.intervalDays === 0) s.intervalDays = 2;
      else s.intervalDays = Math.max(2, Math.round(s.intervalDays * (s.ease || 2.5) * 1.3));
    }
    s.intervalDays = Math.min(365, s.intervalDays);
    s.due = t + s.intervalDays * DAY;
    s.lastGrade = g;
    return s;
  }

  function isDue(state, now) {
    return !!state && state.due <= (now || Date.now());
  }

  /* ================= 分词 / 振假名 ================= */
  // dict: Map<surface, entry>，entry 至少要有 {w, k}


  /* ================= 词库搜索（模糊 + top-k） ================= */
  function normQuery(s) {
    return String(s || "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s\u3000]+/g, "")
      .trim();
  }

  function scoreField(target, q) {
    if (!target) return 0;
    const t = normQuery(target);
    if (!t) return 0;
    if (t === q) return 1;
    if (t.startsWith(q)) return 0.9;
    if (t.includes(q)) return 0.8;
    // 编辑距离
    const d = editDistance(t, q);
    const sim = 1 - d / Math.max(t.length, q.length);
    const dice = bigramDice(t, q);
    const best = Math.max(sim * 0.75, dice * 0.7);
    // 短查询更严格，避免一堆噪声
    const floor = q.length <= 4 ? 0.6 : 0.45;
    return best >= floor ? best : 0;
  }

  /* 搜词：汉字 / 假名 / 中文 / 罗马字都能搜，返回按相关度排序的 top-k
   * 返回 [{ entry, score, field, fuzzy }]
   */
  function searchVocab(bank, query, opts) {
    const o = opts || {};
    const topK = Math.max(1, Math.min(100, o.topK || 20));
    const q = normQuery(query);
    const list = bank || [];
    if (!q) {
      return list.slice(0, topK).map((entry) => ({ entry, score: 1, field: "list", fuzzy: false }));
    }

    // 罗马字 → 假名
    let kanaQuery = "";
    if (/^[a-z'\-]+$/.test(q)) {
      const kana = romajiToKana(q);
      if (kana && !/[a-z]/i.test(kana)) kanaQuery = kana;
      else if (kana) kanaQuery = kana.replace(/[a-z]+$/i, ""); // 半截输入
    }

    const out = [];
    for (const entry of list) {
      const fields = [
        ["w", entry.w, 1.0],
        ["k", entry.k, 0.95],
        ["zh", entry.zh, 0.85],
        ["r", entry.r, 0.9],
      ];
      let best = 0;
      let bestField = "";
      for (const [name, value, weight] of fields) {
        const s = scoreField(value, q) * weight;
        if (s > best) { best = s; bestField = name; }
      }
      // 罗马字查询额外比一次假名
      if (kanaQuery) {
        const s = scoreField(entry.k, kanaQuery) * 0.95;
        if (s > best) { best = s; bestField = "romaji"; }
      }
      // 用词条读音的罗马字做模糊比对（容忍 gakusi / gakusee 这类拼写误差）
      if (/^[a-z'\-]+$/.test(q)) {
        const ro = entry.r || kanaToRomaji(entry.k);
        const s = scoreField(ro, q) * 0.9;
        if (s > best) { best = s; bestField = "romaji"; }
      }
      if (best <= 0) continue;
      out.push({ entry, score: best, field: bestField, fuzzy: bestField !== "w" && best < 0.8 });
    }

    out.sort((a, b) =>
      b.score - a.score ||
      Math.abs(String(a.entry.k || "").length - q.length) - Math.abs(String(b.entry.k || "").length - q.length) ||
      (a.entry.level || 9) - (b.entry.level || 9)
    );
    // 有强命中时过滤掉很弱的模糊项
    const strong = out.length && out[0].score >= 0.8;
    const filtered = strong ? out.filter((x) => x.score >= 0.5) : out;
    return filtered.slice(0, topK);
  }

  /* ================= 活用还原（词形还原） =================
   * 词典只收原形，这里把「あった／食べました／面白かった」这类活用形
   * 还原成原形再查词典。规则是启发式的：按后缀生成候选，取第一个命中的。
   */
  const I2U = { "い": "う", "き": "く", "ぎ": "ぐ", "し": "す", "ち": "つ", "に": "ぬ", "び": "ぶ", "み": "む", "り": "る" };
  const A2U = { "わ": "う", "か": "く", "が": "ぐ", "さ": "す", "た": "つ", "な": "ぬ", "ば": "ぶ", "ま": "む", "ら": "る" };
  // 少数不规则：来る・する・行く
  const IRREGULAR = {
    "きた": "来る", "きて": "来る", "こない": "来る", "きます": "来る", "きました": "来る", "こなかった": "来る",
    "した": "する", "して": "する", "しない": "する", "します": "する", "しました": "する",
    "いった": "行く", "いって": "行く", "いきます": "行く",
    "あった": "ある", "あって": "ある", "あります": "ある",
    "行った": "行く", "行って": "行く", "行きます": "行く", "行かない": "行く", "行きました": "行く",
  };

  function withStem(stem, tail, form) {
    const out = [];
    if (!stem) return out;
    const last = stem.slice(-1);
    const body = stem.slice(0, -1);
    // する动词：勉強し＋ません → 勉強する
    if (last === "し") out.push({ base: body + "する", form });
    if (I2U[last]) out.push({ base: body + I2U[last], form });
    if (A2U[last]) out.push({ base: body + A2U[last], form });
    out.push({ base: stem + tail, form });
    return out;
  }

  function inflCandidates(surface) {
    const s = String(surface || "");
    const out = [];
    const push = (base, form) => { if (base && base.length >= 1 && base !== s) out.push({ base, form }); };
    if (IRREGULAR[s]) push(IRREGULAR[s], "活用形");
    const strip = (suf) => (s.endsWith(suf) ? s.slice(0, -suf.length) : null);

    // ます形
    for (const [suf, form] of [["ませんでした", "ませんでした形"], ["ません", "ません形"], ["ました", "ました形"], ["ましょう", "ましょう形"], ["ます", "ます形"]]) {
      const stem = strip(suf);
      if (stem) withStem(stem, "る", form).forEach((x) => push(x.base, x.form));
    }
    // ない形
    for (const [suf, form] of [["なかった", "なかった形"], ["なくて", "なくて形"], ["ない", "ない形"]]) {
      const stem = strip(suf);
      if (stem) withStem(stem, "る", form).forEach((x) => push(x.base, x.form));
    }
    // 条件形「〜なければ」：行かなければ → 行かない → 行く；高くなければ → 高くない → 高い
    if (s.endsWith("ければ")) {
      for (const c of inflCandidates(s.slice(0, -3) + "い")) push(c.base, "ければ形");
    }
    // れます／せます 系（可能・被动・使役的ます形）：書かれます→書く、話せます→話す
    for (const [suf, form] of [["れませんでした", "れませんでした形"], ["れません", "れません形"], ["れました", "れました形"], ["れます", "れます形"], ["れなかった", "れなかった形"], ["れない", "れない形"], ["れた", "れた形"], ["れて", "れて形"]]) {
      const stem = strip(suf);
      if (stem) withStem(stem, "る", form).forEach((x) => push(x.base, x.form));
    }
    for (const [suf, form] of [["せませんでした", "せませんでした形"], ["せません", "せません形"], ["せました", "せました形"], ["せます", "せます形"], ["せなかった", "せなかった形"], ["せない", "せない形"], ["せた", "せた形"], ["せて", "せて形"]]) {
      const stem = strip(suf);
      if (stem) {
        withStem(stem, "る", form).forEach((x) => push(x.base, x.form));
        push(stem + "す", form); // 五段す動詞的可能形：話せます→話す
      }
    }
    // い形容词
    for (const [suf, form] of [["かった", "かった形"], ["くない", "くない形"]]) {
      const stem = strip(suf);
      if (stem) push(stem + "い", form);
    }
    // て形 / た形（五段音便 + 一段）
    for (const [suf, adds, form] of [
      ["って", ["う", "つ", "る"], "て形"], ["った", ["う", "つ", "る"], "た形"],
      ["いて", ["く"], "て形"], ["いた", ["く"], "た形"],
      ["いで", ["ぐ"], "て形"], ["いだ", ["ぐ"], "た形"],
      ["んで", ["む", "ぶ", "ぬ"], "て形"], ["んだ", ["む", "ぶ", "ぬ"], "た形"],
      ["して", ["す", "する"], "て形"], ["した", ["す", "する"], "た形"],
      ["て", ["る"], "て形"], ["た", ["る"], "た形"], ["で", ["る"], "て形"],
    ]) {
      const stem = strip(suf);
      if (!stem) continue;
      for (const a of adds) push(stem + a, form);
    }
    // ている・ていく 等复合
    for (const [suf, form] of [["ていました", "ていました形"], ["ています", "ています形"], ["ていた", "ていた形"], ["ている", "ている形"], ["てる", "てる形"], ["てた", "てた形"]]) {
      const stem = strip(suf);
      if (!stem) continue;
      for (const c of inflCandidates(stem + "て")) push(c.base, form);
    }
    for (const [suf, form] of [["でいました", "でいました形"], ["でいます", "でいます形"], ["でいた", "でいた形"], ["でいる", "でいる形"]]) {
      const stem = strip(suf);
      if (!stem) continue;
      for (const c of inflCandidates(stem + "で")) push(c.base, form);
    }
    // 可能・被动・使役
    for (const [suf, form] of [["られます", "られます形"], ["られました", "られました形"], ["られる", "られる形"], ["れた", "れた形"], ["れる", "れる形"]]) {
      const stem = strip(suf);
      if (stem) withStem(stem, "る", form).forEach((x) => push(x.base, x.form));
    }
    for (const [suf, form] of [["させます", "させます形"], ["させる", "させる形"], ["せます", "せます形"], ["せる", "せる形"]]) {
      const stem = strip(suf);
      if (stem) withStem(stem, "る", form).forEach((x) => push(x.base, x.form));
    }
    // たい・たがる
    for (const [suf, form] of [["たくない", "たくない形"], ["たい", "たい形"]]) {
      const stem = strip(suf);
      if (stem) withStem(stem, "る", form).forEach((x) => push(x.base, x.form));
    }
    return out;
  }

  // 返回 { base, form, entry } 或 null
  function deinflect(surface, dict) {
    if (!dict) return null;
    const s = String(surface || "");
    if (dict.has(s)) return { base: s, form: "", entry: dict.get(s) };
    for (const c of inflCandidates(s)) {
      if (dict.has(c.base)) return { base: c.base, form: c.form, entry: dict.get(c.base) };
      // サ変動詞：勉強する 未收录时回退到 勉強
      if (c.base.endsWith("する") && c.base.length > 2) {
        const noun = c.base.slice(0, -2);
        if (dict.has(noun)) {
          return { base: noun, form: c.form, entry: dict.get(noun), note: "サ変動詞" };
        }
      }
    }
    return null;
  }

  function segment(text, dict) {
    const n = text.length;
    if (!n) return [];
    const maxLen = 9;
    const UNKNOWN_COST = 2; // 每个未收录字/假名的代价
    const TOKEN_COST = 1;   // 每个已知词的代价（词越少越好）
    // 用 DP 求全局最优切分，而不是“从前往后取最长词”：
    // 「続けていくつもり」若贪心会切成 続けて | いくつ | も | り，
    // 因为词库里有「いくつ」；DP 会选 続けて | いく | つもり（未收录字更少）。
    const cost = new Array(n + 1).fill(Infinity);
    const pick = new Array(n).fill(null);
    cost[n] = 0;
    for (let i = n - 1; i >= 0; i--) {
      cost[i] = UNKNOWN_COST + cost[i + 1];
      for (let len = Math.min(maxLen, n - i); len >= 1; len--) {
        const cand = text.slice(i, i + len);
        let token = null;
        if (dict.has(cand)) {
          token = { text: cand, entry: dict.get(cand), known: true, start: i };
        } else if (len >= 2 && /[\u3040-\u30ff]$/.test(cand)) {
          // 只有以假名结尾的候选才可能是活用形，省掉大量无用的 deinflect
          const inf = deinflect(cand, dict);
          if (inf && inf.form) {
            token = { text: cand, entry: inf.entry, known: true, start: i, base: inf.base, form: inf.form, inflated: true };
          }
        }
        if (!token) continue;
        const c = TOKEN_COST + cost[i + len];
        // 严格小于才替换：len 从大到小遍历，同分时保留更长的词
        if (c < cost[i]) {
          cost[i] = c;
          pick[i] = token;
        }
      }
    }
    const out = [];
    let i = 0;
    while (i < n) {
      const tok = pick[i];
      if (tok) {
        out.push(tok);
        i += tok.text.length;
        continue;
      }
      const ch = text[i];
      const last = out[out.length - 1];
      if (last && !last.known) last.text += ch;
      else out.push({ text: ch, entry: null, known: false, start: i });
      i += 1;
    }
    return out;
  }

  // 给整行文本做振假名（未知词原样输出）
  function toFurigana(text, dict) {
    return segment(text, dict).map((tok) => {
      if (tok.known && tok.entry.k && /[\u4e00-\u9fff]/.test(tok.text)) {
        return { type: "ruby", text: tok.text, reading: tok.entry.k };
      }
      return { type: "plain", text: tok.text };
    });
  }


  /* ================= 逐句语法分析 ================= */

  // 把一段日语切成句子（保留「」内内容，不按句号切开引号里的引用）
  function splitSentences(text) {
    const src = String(text || "").replace(/\r\n?/g, "\n");
    const out = [];
    let buf = "";
    let depth = 0;
    for (const ch of src) {
      if (ch === "「" || ch === "『") depth += 1;
      if (ch === "」" || ch === "』") depth = Math.max(0, depth - 1);
      if (ch === "\n") {
        if (buf.trim()) out.push(buf.trim());
        buf = "";
        depth = 0;
        continue;
      }
      buf += ch;
      if (depth === 0 && "。！？!?".includes(ch)) {
        if (buf.trim()) out.push(buf.trim());
        buf = "";
      }
    }
    if (buf.trim()) out.push(buf.trim());
    return out.map((s) => s.replace(/[ \t\u3000]+/g, " ").trim()).filter(Boolean);
  }

  const PARTICLE_ROLES = {
    "は": "主题（提示「关于……来说」）",
    "が": "主语，或能力/喜好/存在的对象",
    "を": "他动词的宾语",
    "に": "时间点、目的地（到达点）、动作对象，或被动来源",
    "で": "动作发生的场所、手段/工具、材料",
    "へ": "移动的方向",
    "と": "并列（和）、引用（说/想/叫做）",
    "も": "「也」；接在て形后（ても）表示「即使……也」；也可强调数量之多",
    "の": "所属、修饰（「……的」）",
    "や": "部分列举（……啦……啦）",
    "から": "起点（从）、或原因（因为）",
    "まで": "终点（到），「までに」表示期限",
    "より": "比较的基准（比……）",
    "だけ": "限定（只）",
    "しか": "限定（只），必须与否定呼应",
    "ほど": "程度（到……的地步）",
    "くらい": "大约（数量/程度）",
    "ぐらい": "大约（数量/程度）",
    "など": "等等",
    "ね": "确认、寻求同意（语气）",
    "よ": "告知、强调（语气）",
    "か": "疑问，或「或者」",
  };

  // 词典辅助判断：句子里命中的「れ／せ」到底是补助动词（可能・被动・使役），
  // 还是动词词干本身。例：忘れます（← 忘れる，一段）不是「〜れる」；
  // 見せます（← 見せる，一段）不是使役；書かれます（← 書く，五段被动）才是「〜れる」。
  function verbStemBefore(text, idx, dict, opts) {
    // 在 idx（れ/せ 的位置）往前最多 8 字里，找有没有能接成动词原形的词干
    const lexicalTail = opts && opts.lexicalTail;
    const allowRu = !opts || opts.allowRu !== false;
    const allowSuPassive = !opts || opts.allowSuPassive !== false;
    for (let len = 1; len <= 8 && idx - len >= 0; len++) {
      const stem = text.slice(idx - len, idx);
      const last = stem.slice(-1);
      const body = stem.slice(0, -1);
      if (lexicalTail && dict.has(stem + lexicalTail)) continue; // 本身就是该活用形的独立动词，如 見せる／知らせる
      if (A2U[last] && dict.has(body + A2U[last])) return true;   // 五段被动：書かれます ← 書く
      if (allowRu && dict.has(stem + "る")) return true;           // 五段可能：取れます ← 取る
      if (allowSuPassive && last === "さ" && dict.has(body + "する")) return true; // する被动：愛されます ← 愛する
    }
    return false;
  }

  function hasAuxReru(text, dict) {
    if (!dict || !dict.size) return /(られ|れ)(る|ます|た|ません)/.test(text);
    const re = /(られ|れ)(る|ます|た|ません)/g;
    let m;
    while ((m = re.exec(text))) {
      if (m[1] === "られ") return true;
      if (verbStemBefore(text, m.index, dict)) return true;
    }
    return false;
  }

  function hasAuxSeru(text, dict) {
    if (!dict || !dict.size) return /(させ|せ)(る|ます|た|られ)/.test(text);
    const re = /(させ|せ)(る|ます|た|られ)/g;
    let m;
    while ((m = re.exec(text))) {
      if (m[1] === "させ") return true;
      if (verbStemBefore(text, m.index, dict, { lexicalTail: "せる", allowRu: false, allowSuPassive: false })) return true;
    }
    return false;
  }

  // Kuromoji 版可选钩子：注入形态素分析器后，用词性判定部分句型
  let morphTokenizer = null;
  function setMorphTokenizer(fn) {
    morphTokenizer = typeof fn === "function" ? fn : null;
  }

  // 分析一句话：分词 + 助词 + 谓语形态 + 句型
  function analyzeSentence(sentence, dict, patterns) {
    const text = String(sentence || "");
    // 句型匹配用的标点归一化：中文逗号「，」、半角逗号「,」按日语读点「、」处理，
    // 全角句点「．」按「。」处理。避免「〜から，…」「安いし，おいしいし」这类
    // 带中文逗号的短句匹配不到需要读点边界的句型。
    const matchText = text.replace(/[，,]/g, "、").replace(/．/g, "。");
    // Kuromoji 版：加载了 kuromoji.js 时，用它的词性/活用形做几项关键判定
    let morph = null;
    if (morphTokenizer) {
      try { morph = morphTokenizer(text); } catch (e) { morph = null; }
    }
    const toks = segment(text, dict);
    // 助词按字符扫描（分词词表未必收录助词），长助词优先
    const LONG = ["くらい", "ぐらい", "から", "まで", "より", "だけ", "しか", "ほど", "など"];
    const particles = [];
    const starts = new Map();
    toks.forEach((t2) => { if (typeof t2.start === "number") starts.set(t2.start, t2); });
    const endsAt = new Map();
    toks.forEach((t2) => { if (typeof t2.start === "number") endsAt.set(t2.start + t2.text.length, t2); });
    const PUNCT = /[、。！？!?，,.「」『』（）()\s]/;
    // 词表覆盖很差时（生词很多），退化为纯字符扫描，只做同字重复的排除
    const sparse = toks.filter((t2) => t2.known).length < 2;
    for (let i = 0; i < text.length; ) {
      let hit = null;
      for (const p of LONG) { if (text.startsWith(p, i)) { hit = p; break; } }
      if (!hit && PARTICLE_ROLES[text[i]]) hit = text[i];
      if (hit) {
        const prev = endsAt.get(i);
        const nextCh = text[i + hit.length] || "";
        const nextTok = starts.get(i + hit.length);
        // 前一个字必须是一个词的结尾（避免从词中间切出助词）；未收录的片假名词也放行
        const prevOk = sparse ? true : !!prev && (prev.known || /^[\u30a0-\u30ff\u30fc]+$/.test(prev.text));
        // 后面要么接标点，要么接一个已知词的开头
        // 后面接标点、已知词，或任意假名/汉字都算合法（片假名生词多，不能因此丢掉助词）
        const nextOk = !!nextCh && nextCh !== hit && (sparse || PUNCT.test(nextCh) || (nextTok && nextTok.known) || /[\u3040-\u30ff\u4e00-\u9fff]/.test(nextCh));
        if (prevOk && nextOk) {
          const before = prev ? prev.text : "";
          let role = PARTICLE_ROLES[hit];
          if ((hit === "が" || hit === "と") && PUNCT.test(nextCh)) {
            role = hit === "が" ? "逆接（但是）或铺垫，接在句末" : "引用、条件的接续";
          }
          particles.push({ p: hit, role, before });
        }
        i += hit.length;
      } else {
        i += 1;
      }
    }

    const FORM_RULES = [
      [/ませんでした/, "过去否定（礼貌体）"],
      [/ません/, "现在否定（礼貌体）"],
      [/ました/, "过去肯定（礼貌体）"],
      [/ます/, "现在肯定（礼貌体）"],
      [/なかった/, "过去否定（普通体）"],
      [/ない/, "现在否定（普通体）"],
      [/だった/, "过去（名词/な形容词）"],
      [/でした/, "过去（礼貌体）"],
      [/た$/, "过去（普通体）"],
    ];
    const forms = [];
    for (const [re, label] of FORM_RULES) {
      if (re.test(text)) { forms.push(label); break; }
    }

    const hits = [];
    const hasMorph = Array.isArray(morph) && morph.length > 0;
    for (const p of patterns || []) {
      try {
        let matched;
        if (p.id === "p_reru") {
          // Kuromoji：只有「れる／られる」被分析成 動詞・接尾 才算补助动词；
          // 再并上词典判定，保留 取れます（五段可能）这类 IPADIC 视为独立动词的可能形
          matched = hasMorph
            ? morph.some((t) => t.pos === "動詞" && t.pos_detail_1 === "接尾" && (t.basic_form === "れる" || t.basic_form === "られる")) ||
              (dict && dict.size ? hasAuxReru(matchText, dict) : false)
            : hasAuxReru(matchText, dict);
        } else if (p.id === "p_seru") {
          matched = hasMorph
            ? morph.some((t) => t.pos === "動詞" && t.pos_detail_1 === "接尾" && (t.basic_form === "せる" || t.basic_form === "させる")) ||
              (dict && dict.size ? hasAuxSeru(matchText, dict) : false)
            : hasAuxSeru(matchText, dict);
        } else if (p.id === "p_temo" && hasMorph) {
          matched = morph.some((t, i) => t.surface_form === "て" && morph[i + 1] && morph[i + 1].surface_form === "も");
        } else if (p.id === "p_shika" && hasMorph) {
          matched = morph.some((t) => t.surface_form === "しか" && t.pos === "助詞") && p.re.test(matchText);
        } else if (p.id === "p_tara" && hasMorph) {
          matched = morph.some((t) => t.surface_form === "たら" && t.pos === "助動詞");
        } else if (p.id === "p_i_adj" && hasMorph) {
          matched = morph.some((t) => t.pos === "形容詞");
        } else if (p.id === "p_rashii" && hasMorph) {
          matched = morph.some((t) => t.surface_form === "らしい" && t.pos === "助動詞");
        } else if (p.id === "p_tari" && hasMorph) {
          matched = morph.some((t) => (t.surface_form === "たり" || t.surface_form === "だり") && t.pos === "助詞");
        } else if (p.id === "p_souda_you" && hasMorph) {
          // 「そうだ」样态：そう 被分析为 名詞・接尾
          matched = morph.some((t) => t.surface_form === "そう" && t.pos === "名詞" && t.pos_detail_1 === "接尾");
        } else if (p.id === "p_souda_den" && hasMorph) {
          // 「そうだ」传闻：そう 被分析为 名詞・特殊
          matched = morph.some((t) => t.surface_form === "そう" && t.pos === "名詞" && t.pos_detail_1 === "特殊");
        } else {
          matched = p.re.test(matchText);
        }
        if (matched) hits.push({ id: p.id, name: p.name, explain: p.explain, level: p.level });
      } catch (e) { /* 忽略坏正则 */ }
    }
    return { tokens: toks, particles, forms, patterns: hits };
  }
  /* ================= 小工具 ================= */
  function shuffle(list, seed) {
    const a = list.slice();
    let s = seed || 12345;
    const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function todayKey(now) {
    const d = new Date(now || Date.now());
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  const api = {
    DAY, AGAIN_DELAY, GRADES, SYNONYM_GROUPS,
    kataToHira, normalizeKana, romajiToKana, kanaToRomaji,
    checkDictation, checkSpelling, matchMeaning,
    normalizeZh, canonicalZh, bigramDice, editDistance,
    newCardState, gradeCard, isDue,
    segment, toFurigana, splitSentences, analyzeSentence, PARTICLE_ROLES, setMorphTokenizer,
    deinflect, inflCandidates, searchVocab, scoreField,
    shuffle, todayKey,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.JPCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
