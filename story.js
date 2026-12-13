/* 故事生成引擎 v2
 * 规则：
 *  - 选词：到期 > 弱词 > 复习中 > 新词；排除代词/形式名词/上次用过的词
 *  - 覆盖：目标词 100% 出现；重点词 2 次且间隔 ≥3 句
 *  - 安全：只用「对任意名词都成立」的句型，避免「学生を見に行きました」这种荒诞句
 */
(function (root) {
  "use strict";

  const THEMES = [
    { id: "daily", name: "日常生活", time: "週末の午後", place: "家の近くの公園", zhTime: "周末下午", zhPlace: "家附近的公园", close: "今日は、いい一日でした。", zhClose: "今天真是美好的一天。" },
    { id: "travel", name: "旅行", time: "先月のある日", place: "小さな町の駅", zhTime: "上个月的某一天", zhPlace: "小镇的车站", close: "また、この町に来たいです。", zhClose: "还想再来这个小镇。" },
    { id: "study", name: "学习", time: "試験の前の週", place: "図書館の窓側の席", zhTime: "考试前那一周", zhPlace: "图书馆靠窗的座位", close: "少しずつ、分かってきました。", zhClose: "一点一点地，开始明白了。" },
    { id: "work", name: "工作", time: "月曜日の朝", place: "会社の会議室", zhTime: "周一早上", zhPlace: "公司的会议室", close: "明日も、頑張ろうと思います。", zhClose: "明天也要加油。" },
    { id: "food", name: "美食", time: "金曜日の夜", place: "駅前の小さな店", zhTime: "周五晚上", zhPlace: "站前的小店", close: "ごちそうさまでした。", zhClose: "多谢款待。" },
  ];

  const CONNECTORS = ["まず、", "それから、", "そして、", "でも、", "だから、", "最後に、"];

  // 这些词做故事主语会很怪（人称、指示、形式名词），默认不进故事
  const STOP = new Set([
    "私", "僕", "俺", "あなた", "君", "彼", "彼女", "誰", "何", "どれ", "これ", "それ", "あれ",
    "ここ", "そこ", "あそこ", "どこ", "こちら", "そちら", "あちら", "どちら",
    "人", "方", "もの", "物", "こと", "事", "ところ", "所", "ため", "為", "よう", "はず", "つもり",
    "わけ", "うち", "ほか", "まま", "とおり", "せい", "おかげ", "気", "気持ち", "感じ",
  ]);

  // 对任意名词都成立的句式（避免语义荒诞）
  const FRAMES = {
    noun: [
      ["{W}という言葉を覚えました。", "我记住了「{ZH}」这个词。"],
      ["{W}について、少し書いてみました。", "我试着写了点关于{ZH}的内容。"],
      ["{W}が出てくる話を読みました。", "我读了一篇出现{ZH}的文章。"],
      ["{W}について、友達に聞きました。", "我向朋友打听了{ZH}。"],
      ["{W}のことを思い出しました。", "我想起了{ZH}。"],
    ],
    verb: [
      ["{W}ことにしました。", "我决定{ZH}。"],
      ["{W}のは、思ったより大変でした。", "{ZH}比想象中辛苦。"],
      ["{W}ことができて、うれしかったです。", "能够{ZH}，我很高兴。"],
      ["{W}ようにしています。", "我尽量{ZH}。"],
      ["{W}のが好きです。", "我喜欢{ZH}。"],
    ],
    iadj: [
      ["{W}と思います。", "我觉得{ZH}。"],
      ["とても{W}かったです。", "非常{ZH}。"],
      ["{W}のは、いいことです。", "{ZH}是件好事。"],
    ],
    naadj: [
      ["{W}だと思います。", "我觉得{ZH}。"],
      ["とても{W}でした。", "非常{ZH}。"],
      ["{W}な町でした。", "是个{ZH}的小镇。"],
    ],
    adv: [
      ["{W}、そう思いました。", "我{ZH}这么想。"],
    ],
  };

  function kindOf(pos) {
    const p = String(pos || "");
    if (/代/.test(p)) return "skip";
    if (/動|动/.test(p)) return "verb";
    if (/イ形|い形/.test(p)) return "iadj";
    if (/ナ形|な形/.test(p)) return "naadj";
    if (/形/.test(p)) return /い$/.test(p) ? "iadj" : "naadj";
    if (/副/.test(p)) return "adv";
    if (/助|接/.test(p)) return "skip";
    return "noun";
  }

  function adjKind(word) {
    const k = String(word.k || word.w || "");
    return /い$/.test(k) ? "iadj" : "naadj";
  }

  function usable(v) {
    if (!v || !v.w) return false;
    if (STOP.has(v.w)) return false;
    const k = kindOf(v.pos);
    if (k === "skip") return false;
    // 单个假名、单个汉字的词做故事太含糊
    if (String(v.w).length < 2 && k !== "adv") return false;
    return true;
  }

  /* 选词：记忆曲线优先级 */
  function selectWords(bank, cards, opts) {
    const o = opts || {};
    const now = o.now || Date.now();
    const count = Math.max(6, Math.min(24, o.count || 10));
    const exclude = new Set(o.exclude || []);
    const scored = [];
    for (const v of bank) {
      if (!usable(v) || exclude.has(v.id)) continue;
      const c = cards[v.id];
      if (!c) { scored.push({ v, rank: 3, why: "new" }); continue; }
      const dueIn = c.due - now;
      const last = c.lastReview || c.lastGradeAt || 0;
      const fresh = now - last < 20 * 3600 * 1000;
      if (dueIn <= 0) scored.push({ v, rank: 0, why: "due" });
      else if (c.ease < 2.3) scored.push({ v, rank: 1, why: "weak" });
      else if (fresh) scored.push({ v, rank: 5, why: "fresh" });
      else scored.push({ v, rank: 2, why: "review" });
    }
    scored.sort((a, b) => a.rank - b.rank || a.v.level - b.v.level);
    const picked = scored.slice(0, count);
    // 保证结构：≥3 名词、≥2 动词、≥2 形容词
    const need = { noun: 3, verb: 2, iadj: 0, naadj: 2, adv: 0 };
    const have = {};
    for (const p of picked) have[kindOf(p.v.pos)] = (have[kindOf(p.v.pos)] || 0) + 1;
    for (const [kind, n] of Object.entries(need)) {
      let missing = n - (have[kind] || 0);
      if (missing <= 0) continue;
      for (const p of scored.slice(count)) {
        if (missing <= 0) break;
        if (picked.includes(p)) continue;
        if (kindOf(p.v.pos) !== kind) continue;
        picked.push(p);
        missing -= 1;
      }
    }
    return picked.slice(0, count);
  }

  function orderForStory(picked) {
    const order = { due: 0, weak: 1, review: 2, new: 3, fresh: 4 };
    return picked.slice().sort((a, b) => order[a.why] - order[b.why] || a.v.level - b.v.level);
  }

  function pickTheme(prefs, rnd) {
    const rand = rnd || Math.random;
    const likes = (prefs && prefs.likes) || {};
    const dislikes = (prefs && prefs.dislikes) || {};
    const blocked = new Set((prefs && prefs.blocked) || []);
    const pool = THEMES.filter((t) => !blocked.has(t.id));
    const use = pool.length ? pool : THEMES;
    const weights = use.map((t) => Math.max(0.15, 1 + (likes[t.id] || 0) * 1.5 - (dislikes[t.id] || 0) * 1.2));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rand() * total;
    for (let i = 0; i < use.length; i++) {
      r -= weights[i];
      if (r <= 0) return use[i];
    }
    return use[use.length - 1];
  }

  function fill(tpl, word) {
    const zh = String(word.zh || "").split(/[；;、,，\/]/)[0].trim();
    return { ja: tpl[0].replace("{W}", word.w), zh: tpl[1].replace("{ZH}", zh) };
  }

  function buildStory(bank, cards, opts) {
    const o = opts || {};
    const picked = orderForStory(selectWords(bank, cards, o));
    if (picked.length < 4) return null;
    const theme = o.theme || pickTheme(o.prefs, o.rand);
    const offset = o.frameOffset == null ? 0 : o.frameOffset;
    const lines = [];
    const push = (ja, zh, words) => lines.push({ ja, zh, words: words || [] });

    push(`${theme.time}、私は${theme.place}にいました。`, `${theme.zhTime}，我在${theme.zhPlace}。`, []);

    const topic = picked.find((p) => kindOf(p.v.pos) === "noun");
    if (topic) {
      push(`今日のテーマは「${topic.v.w}」です。`, `今天的主题是「${String(topic.v.zh || "").split(/[；;、,，\/]/)[0]}」。`, [topic.v.w]);
    }

    const rotate = { noun: offset, verb: offset, iadj: offset, naadj: offset, adv: offset };
    let n = 0;
    for (const { v } of picked) {
      if (topic && topic.v === v) continue;
      let kind = kindOf(v.pos);
      if (kind === "iadj" || kind === "naadj") kind = adjKind(v);
      const pool = FRAMES[kind] || FRAMES.noun;
      const t = fill(pool[rotate[kind] % pool.length], v);
      rotate[kind] += 1;
      const lead = n > 0 && n % 3 === 0 ? CONNECTORS[(Math.floor(n / 3) + offset) % CONNECTORS.length] : "";
      push(lead + t.ja, t.zh, [v.w]);
      n += 1;
    }

    push(theme.close, theme.zhClose, []);

    // 重点词再出现一次（与首次间隔 ≥3 句）
    const focus = picked.slice(0, 2);
    for (const { v } of focus) {
      let kind = kindOf(v.pos);
      if (kind === "iadj" || kind === "naadj") kind = adjKind(v);
      const rep = {
        noun: ["もう一度、「{W}」の話を思い出しました。", "我又想起了关于{ZH}的事。"],
        verb: ["それから、もう一度{ W }ことにしました。", "后来，我又决定了一次{ZH}。"],
        iadj: ["やはり、{W}と思います。", "果然，我还是觉得{ZH}。"],
        naadj: ["やはり、{W}だと思います。", "果然，我还是觉得{ZH}。"],
        adv: ["もう一度、{W}そう思いました。", "我又一次{ZH}这么想。"],
      }[kind] || ["もう一度、「{W}」のことを思い出しました。", "我又想起了{ZH}。"];
      const ja = rep[0].replace("{ W }", "{W}").replace("{W}", v.w);
      const zh = rep[1].replace("{ZH}", String(v.zh || "").split(/[；;、,，\/]/)[0]);
      push(ja, zh, [v.w]);
    }

    const firstNoun = picked.find((p) => kindOf(p.v.pos) === "noun");
    const title = `【故事】${theme.name}：${firstNoun ? firstNoun.v.w : theme.name}`;

    return {
      title,
      theme: theme.id,
      themeName: theme.name,
      lines,
      words: picked.map((p) => ({ id: p.v.id, w: p.v.w, k: p.v.k, zh: p.v.zh, why: p.why })),
      focus: focus.map((f) => f.v.w),
      source: "template",
    };
  }

  root.JPStory = { THEMES, buildStory, selectWords, pickTheme, kindOf, adjKind, usable, STOP };
})(typeof globalThis !== "undefined" ? globalThis : this);
