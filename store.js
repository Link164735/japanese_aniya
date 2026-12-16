/* 数据层：状态、词库合并（内置分级 + 文档注音 + 自建）、课文、持久化 */
(function (root) {
  "use strict";
  const C = root.JPCore;
  const Data = root.JPData;
  const KEY = "jp-tutor-v3";
  const OLD_KEYS = ["jp-tutor-v2", "jp-tutor-v1"];

  function blank() {
    return {
      version: 3,
      cards: {},
      log: {},
      introduced: {},
      grammarIntroduced: {},
      story: { feedback: [], likes: {}, dislikes: {}, blocked: [], exclude: [] },
      chara: {},
      feedback: [],
      readingsDone: [],
      grammarDone: [],
      userWords: [],
      userReadings: [],
      hiddenReadings: [],
      settings: {
        newPerDay: 20,
        batchSize: 40,
        levels: [5, 4, 3, 2, 1],
        grammarLevels: [5, 4, 3, 2, 1],
        grammarPerDay: 5,
        grammarBatch: 20,
        storyCount: 10,
        storyTheme: "auto",
        storyAI: false,
        storyZh: true,
        serverUrl: "",
        serverToken: "",
        rate: 0.9,
        voiceURI: "",
        furigana: true,
        ai: { enabled: false, endpoint: "", key: "", model: "" },
      },
    };
  }

  function merge(raw) {
    const base = blank();
    if (!raw || typeof raw !== "object") return base;
    const s = {
      version: 3,
      cards: raw.cards && typeof raw.cards === "object" ? raw.cards : {},
      log: raw.log && typeof raw.log === "object" ? raw.log : {},
      introduced: raw.introduced && typeof raw.introduced === "object" ? raw.introduced : {},
      grammarIntroduced: raw.grammarIntroduced && typeof raw.grammarIntroduced === "object" ? raw.grammarIntroduced : {},
      story: Object.assign({ feedback: [], likes: {}, dislikes: {}, blocked: [], exclude: [] }, raw.story || {}),
      chara: raw.chara && typeof raw.chara === "object" ? raw.chara : {},
      feedback: Array.isArray(raw.feedback) ? raw.feedback : [],
      readingsDone: Array.isArray(raw.readingsDone) ? raw.readingsDone : [],
      grammarDone: Array.isArray(raw.grammarDone) ? raw.grammarDone : [],
      userWords: Array.isArray(raw.userWords) ? raw.userWords : [],
      userReadings: Array.isArray(raw.userReadings) ? raw.userReadings : [],
      hiddenReadings: Array.isArray(raw.hiddenReadings) ? raw.hiddenReadings : [],
      settings: Object.assign(base.settings, raw.settings || {}),
    };
    if (!Array.isArray(s.settings.levels) || !s.settings.levels.length) s.settings.levels = [5, 4, 3, 2, 1];
    s.settings.ai = Object.assign(blank().settings.ai, (raw.settings && raw.settings.ai) || {});
    return s;
  }

  let state = blank();

  function load() {
    let raw = null;
    for (const k of [KEY, ...OLD_KEYS]) {
      try {
        const v = JSON.parse(localStorage.getItem(k) || "null");
        if (v) { raw = v; break; }
      } catch (e) { /* ignore */ }
    }
    state = merge(raw);
    invalidateBank();
    return state;
  }

  let timer = null;
  function save() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(state)); }
      catch (e) { if (root.__toast) root.__toast("保存失败：" + e.message); }
    }, 100);
  }

  /* ---------- 词库 ---------- */
  // 内置分级词库：core（data.js，带例句）+ JPWords（data_n*.js，分级）
  let _bank = null;
  function invalidateBank() { _bank = null; }

  function wordBank() {
    if (_bank) return _bank;
    const out = [];
    const seen = new Set();
    const add = (e) => {
      if (!e || !e.w) return;
      const key = e.w + "|" + (e.k || "");
      if (seen.has(key)) return;
      seen.add(key);
      out.push(e);
    };
    for (const v of Data.vocab) add(Object.assign({ level: 5, id: v.id }, v));
    for (const group of root.JPWords || []) {
      for (const row of group.list || []) {
        const [w, k, zh, pos, ex, exZh] = row;
        add({
          id: "lv" + group.level + "_" + w + "_" + k,
          w, k, zh,
          pos: pos || "",
          ex: ex || "",
          exZh: exZh || "",
          level: group.level,
        });
      }
    }
    for (const w of state.userWords) add(Object.assign({ custom: true, level: w.level || 0, id: w.id }, w));
    _bank = out;
    return out;
  }

  function vocabInLevels(levels) {
    const set = new Set((levels || []).map(Number));
    return wordBank().filter((v) => set.has(Number(v.level)));
  }

  function byId() {
    const m = new Map();
    for (const v of wordBank()) m.set(v.id, v);
    return m;
  }

  // 词典：优先自建 → 内置词库 → 文档里的注音（只有读音）
  function dict() {
    const m = new Map();
    for (const v of state.userWords) if (v.w) m.set(v.w, Object.assign({ custom: true, level: v.level || 0 }, v));
    for (const v of wordBank()) if (v.w && !m.has(v.w)) m.set(v.w, v);
    // 助词也放进词典：点「の」「は」时能直接看到作用，也避免和后面的词粘成一块
    for (const [p, role] of Object.entries(C.PARTICLE_ROLES || {})) {
      if (!m.has(p)) {
        m.set(p, { id: "pt_" + p, w: p, k: p, zh: role, pos: "助词", level: 5, particle: true, ex: "", exZh: "" });
      }
    }
    // 断定助动词：だった/です 这类最常见的形态也给解释，避免点出一片"未收录"
    const COPULA = {
      "だ": "断定（普通体）：「是」。接名词、な形容词后。",
      "だった": "「だ」的过去形：过去断定「是……（了）」。",
      "です": "断定（礼貌体）：「是」。",
      "でした": "「です」的过去形。",
      "ではない": "否定断定：「不是」。口语「じゃない」。",
      "じゃない": "「ではない」的口语形：「不是」。",
      "ではありません": "「ではない」的礼貌形：「不是」。",
      "だろう": "「だ」的推测形：「大概是……吧」。",
      "でしょう": "「です」的推测形：「大概是……吧」。",
    };
    for (const [w, zh] of Object.entries(COPULA)) {
      if (!m.has(w)) m.set(w, { id: "cp_" + w, w, k: w, zh, pos: "助动词", level: 5, particle: true, ex: "", exZh: "" });
    }

    // 复合助词 / 接续：不收录的话会被拆成单字（ので → の + で）
    const COMPOUND = {
      "ので": "接续助词：表示原因、理由（比「から」客观委婉）。",
      "のに": "① 逆接「明明……却……」；② 也可看作「の」+「に」（所属/修饰 + 地点·时间）。",
      "のは": "「の」+「は」：把前面的从句名词化并提为话题（……的是……）。",
      "のが": "「の」+「が」：名词化后作主语（……这件事）。",
      "のを": "「の」+「を」：名词化后作宾语（把……这件事）。",
      "のも": "「の」+「も」：名词化后表示「……也」。",
      "のなら": "「の」+「なら」：承接对方所说的事提出条件。",
      "なので": "「な」+「ので」：名词/な形容词的原因句（因为……）。",
      "なのに": "「な」+「のに」：逆接（明明是……却……）。",
      "でも": "① 转折「但是」；② 「で」+「も」表示「即使……也」。",
      "ても": "「て」+「も」：让步（即使……也……）。",
      "では": "① 「那么」（转换话题）；② 「で」+「は」表示场所/手段 + 主题。",
      "には": "「に」+「は」：提示时间、地点、对象的主题。",
      "とは": "「と」+「は」：提示引用或定义（所谓……）。",
      "にも": "「に」+「も」：表示「在……也」「对……也」。",
      "とも": "「と」+「も」：表示「都、也」或引用 + 强调。",
      "からは": "「から」+「は」：提示起点为主题（从……开始）。",
      "までは": "「まで」+「は」：提示终点为主题（到……为止）。",
      "までに": "表示期限：在……之前完成。",
      "けど": "接续助词：转折或铺垫（口语，比「が」随意）。",
      "けれど": "接续助词：转折（比「けど」稍正式）。",
      "けれども": "接续助词：转折（书面、郑重）。",
      "ながら": "接续助词：两个动作同时进行（一边……一边……）。",
      "たり": "「た」+「り」：列举若干代表性动作。",
      "って": "口语的引用/主题提示，相当于「と」「というのは」。",
      "という": "表示称谓、引用或「所谓……」。",
      "として": "表示身份、资格（作为……）。",
      "について": "① 表示「关于……」；② 也可能是「に」+「ついて」（跟随、附着）。",
      "によって": "表示手段、原因或被动的主体（通过……／由于……）。",
      "にとって": "表示「对……来说」。",
      "に対して": "表示「对于……」（对象或对比）。",
      "に関して": "表示「关于……」（比「について」正式）。",
      "ために": "表示目的（为了……）或原因（因为……）。",
      "ように": "表示目的、比喻或要求（为了能……／像……一样）。",
      "ような": "「ようだ」的连体形：像……一样的。",
      "そうに": "「そうだ」（样态）的连用形：看起来……地。",
      "そうな": "「そうだ」（样态）的连体形：看起来……的。",
      "ばかり": "表示「光是、净是」或「刚刚」。",
      "ところ": "形式名词：表示地点、场面或「正要……」。",
      "ところで": "转换话题（对了……）。",
      "そして": "接续词：然后、而且。",
      "それで": "接续词：因此、所以。",
      "それに": "接续词：而且。",
      "しかし": "接续词：然而、但是。",
      "つまり": "接续词：也就是说。",
      "ただし": "接续词：但是、不过（补充条件）。",
      "なお": "接续词：另外、此外。",
      "また": "副词/接续：又、再；另外。",
    };
    for (const [w, zh] of Object.entries(COMPOUND)) {
      if (!m.has(w)) m.set(w, { id: "cpd_" + w, w, k: w, zh, pos: "助词/接续", level: 4, particle: true, ex: "", exZh: "" });
    }
    // 补助动词 / 形式名词的假名写法：正文里常以假名出现，不收录会被拆成单字
    // （例：続けていくつもり → 続けて + いくつ + も + り，而不是 続けて + いく + つもり）
    const AUX = {
      "いく": "去；（〜ていく）…下去，表示动作或变化继续、远离说话人",
      "くる": "来；（〜てくる）…过来，表示动作或变化持续到现在、靠近说话人",
      "みる": "看；（〜てみる）试着做某事",
      "おく": "放；（〜ておく）预先做好某事",
      "ちゃう": "「てしまう」的口语缩约：（做）完了；不小心…了",
      "じゃう": "「でしまう」的口语缩约：（做）完了；不小心…了",
      "なきゃ": "「なければ」的口语缩约：必须…；不…的话",
      "なくちゃ": "「なくては」的口语缩约：必须…",
      "こと": "事情；（形式名词）把从句或动词变成名词",
      "もの": "东西；（形式名词）……的东西；也用于感叹、常理",
      "わけ": "理由；「わけだ」当然…；「わけにはいかない」不能…",
      "よう": "样子；（形式名词）……的样态、目的",
      "とき": "时候；……的时候",
      "ほう": "方；（比较）……的一方；「ほうがいい」最好…",
      "ください": "请……（接在て形后表示请求）",
      "ましょう": "……吧（「〜ましょう」表示提议、邀请）",
      "わたし": "我（「私」的假名写法）",
      "ぼく": "我（男性自称，僕）",
      "さん": "接在人名后表示尊敬（～先生／～女士）",
      "たち": "接在人称后表示复数（……们）",
      "なに": "什么（何）",
      "なん": "什么（何的口语形，也用于数量）",
      "なんで": "为什么（口语）；用什么",
      "なければ": "「ない」的假定形：如果不……（「〜なければならない」必须……）",
      "なくて": "「ない」的て形：不……（「〜なくてもいい」不做也可以）",
      "かもしれない": "也许……（表示不确定的推测）",
      "かもしれません": "也许……（「かもしれない」的礼貌形）",
      "んです": "「のです」的口语形：说明原因、加强语气",
      "んだ": "「のだ」的口语形：说明原因、加强语气",
      "なら": "如果……的话（承接话题提出条件）",
      "ころ": "时候、时期（頃）",
      "ごろ": "大约……的时候（接在时间词后）",
      "あいだ": "之间、期间（間）",
      "まえ": "前、之前（前）",
      "あたらしい": "新的（新しい的假名写法）",
      "らしい": "好像……、像……一样（表示推测或典型性）",
    };
    for (const [w, zh] of Object.entries(AUX)) {
      if (!m.has(w)) m.set(w, { id: "aux_" + w, w, k: w, zh, pos: "补助/形式", level: 4, ex: "", exZh: "" });
    }
    const furi = root.JPDocFurigana || {};
    for (const [w, k] of Object.entries(furi)) {
      if (!m.has(w)) m.set(w, { w, k, zh: "", pos: "", level: 0, readingOnly: true });
    }
    return m;
  }

  function allReadings() {
    return Data.readings
      .concat(root.JPDocReadings || [])
      .concat(state.userReadings.map((r) => Object.assign({ custom: true }, r)));
  }

  function isHidden(id) {
    return (state.hiddenReadings || []).indexOf(id) >= 0;
  }

  // 列表用：过滤掉被隐藏的
  function readingsAll() {
    return allReadings().filter((r) => !isHidden(r.id));
  }

  // 隐藏 / 恢复内置文章（自建文章直接删除即可）
  function hideReading(id) {
    if (!Array.isArray(state.hiddenReadings)) state.hiddenReadings = [];
    if (!isHidden(id)) state.hiddenReadings.push(id);
    save();
  }

  function unhideReading(id) {
    state.hiddenReadings = (state.hiddenReadings || []).filter((x) => x !== id);
    save();
  }

  function hiddenReadings() {
    const set = new Set(state.hiddenReadings || []);
    return allReadings().filter((r) => set.has(r.id));
  }

  /* ---------- 自建内容 ---------- */
  function addWord(fields) {
    const w0 = (fields.w || "").trim();
    const exist = state.userWords.find((x) => x.w === w0);
    if (exist) {
      Object.assign(exist, {
        k: (fields.k || exist.k).trim(),
        zh: (fields.zh || exist.zh).trim(),
        pos: (fields.pos || exist.pos || "自建").trim(),
        ex: (fields.ex || exist.ex || "").trim(),
        exZh: (fields.exZh || exist.exZh || "").trim(),
        level: Number(fields.level) || exist.level || 0,
      });
      invalidateBank();
      save();
      return exist;
    }
    const id = "u" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
    const w = {
      id,
      w: (fields.w || "").trim(),
      k: (fields.k || "").trim(),
      r: (fields.r || "").trim(),
      zh: (fields.zh || "").trim(),
      pos: (fields.pos || "自建").trim(),
      ex: (fields.ex || "").trim(),
      exZh: (fields.exZh || "").trim(),
      level: Number(fields.level) || 0,
      custom: true,
      createdAt: Date.now(),
    };
    if (!w.w || !w.k || !w.zh) throw new Error("词形、假名、释义都不能为空");
    state.userWords.push(w);
    invalidateBank();
    save();
    return w;
  }

  function removeWord(id) {
    state.userWords = state.userWords.filter((w) => w.id !== id);
    invalidateBank();
    delete state.cards[id];
    save();
  }

  function addReading(fields) {
    const id = "ur" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
    const r = {
      id,
      title: (fields.title || "未命名").trim(),
      level: fields.level || "自建",
      lines: (fields.lines || []).map((x) => String(x).trim()).filter(Boolean),
      zh: (fields.zh || "").trim(),
      questions: fields.questions || [],
      custom: true,
      createdAt: Date.now(),
    };
    if (!r.lines.length) throw new Error("至少写一行日文");
    state.userReadings.push(r);
    save();
    return r;
  }

  function updateReading(id, fields) {
    const i = state.userReadings.findIndex((r) => r.id === id);
    if (i < 0) throw new Error("只能编辑自己创建的课文");
    const cur = state.userReadings[i];
    state.userReadings[i] = Object.assign({}, cur, {
      title: (fields.title || cur.title).trim(),
      lines: (fields.lines || cur.lines).map((x) => String(x).trim()).filter(Boolean),
      zh: (fields.zh !== undefined ? fields.zh : cur.zh).trim(),
    });
    save();
    return state.userReadings[i];
  }

  function removeReading(id) {
    state.userReadings = state.userReadings.filter((r) => r.id !== id);
    state.readingsDone = state.readingsDone.filter((x) => x !== id);
    save();
  }

  /* ---------- 语法 ---------- */
  const normPattern = (s) => String(s || "").replace(/[～〜~\s]/g, "");

  function grammarAll() {
    const base = (root.JPGrammar || []).map((g) => ({
      id: g.id,
      level: g.lv,
      pattern: g.p,
      explain: g.ex,
      examples: (g.eg || []).map(([ja, zh]) => ({ ja, zh })),
      notes: g.nt || [],
      similar: g.sim || [],
    }));
    const extra = (root.JPGrammarExtra || []).map((g) => ({
      id: g.id,
      level: g.lv,
      pattern: g.p,
      explain: g.ex,
      examples: (g.eg || []).map(([ja, zh]) => ({ ja, zh })),
      notes: g.nt || [],
      similar: g.sim || [],
      extra: true,
    }));
    const seen = new Set();
    const out = [];
    for (const g of base.concat(extra)) {
      const k = normPattern(g.pattern) + "|" + g.level;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(g);
    }
    out.sort((a, b) => b.level - a.level || String(a.id).localeCompare(String(b.id)));
    return out;
  }

  function grammarInLevels(levels) {
    const set = new Set((levels || []).map(Number));
    return grammarAll().filter((g) => set.has(Number(g.level)));
  }

  function grammarSummary() {
    const sel = grammarInLevels(state.settings.grammarLevels);
    const selIds = new Set(sel.map((g) => "g:" + g.id));
    const now = Date.now();
    const cards = Object.entries(state.cards)
      .filter(([k]) => selIds.has(k))
      .map(([, v]) => v);
    const tk = C.todayKey();
    const intro = state.grammarIntroduced[tk] || 0;
    const fresh = sel.filter((g) => !state.cards["g:" + g.id]).length;
    return {
      due: cards.filter((c) => C.isDue(c, now)).length,
      learned: cards.length,
      fresh,
      newLeft: Math.min(Math.max(0, (state.settings.grammarPerDay || 0) - intro), fresh),
      total: sel.length,
    };
  }

  function gradeGrammar(id, grade) {
    const key = "g:" + id;
    const prev = state.cards[key] || C.newCardState(key);
    state.cards[key] = C.gradeCard(prev, grade);
    if (!prev.reps) {
      const tk = C.todayKey();
      state.grammarIntroduced[tk] = (state.grammarIntroduced[tk] || 0) + 1;
    }
    save();
    return state.cards[key];
  }

  // 相关 / 易混语法：关联组 + 自带的 similar + 同前缀
  function grammarRelated(g) {
    if (!g) return [];
    const norm = (x) => String(x || "").replace(/[～〜~\s]/g, "");
    const all = grammarAll();
    const me = norm(g.pattern);
    const out = [];
    const seen = new Set([g.id]);

    const push = (item) => {
      if (!item || seen.has(item.id)) return;
      seen.add(item.id);
      out.push(item);
    };

    // 1) 关联组：查到包含任一 key 的同组语法
    const groups = root.JPGrammarGroups || [];
    for (const grp of groups) {
      const hitKeys = (grp.keys || []).filter((k) => me.includes(norm(k)));
      if (!hitKeys.length) continue;
      for (const other of all) {
        const no = norm(other.pattern);
        if ((grp.keys || []).some((k) => no.includes(norm(k)))) push(other);
      }
    }

    // 2) 源数据自带的 similar（能按句型/标题匹配上就用）
    for (const term of g.similar || []) {
      const t = norm(term);
      if (!t) continue;
      for (const other of all) {
        if (norm(other.pattern).includes(t)) { push(other); break; }
      }
    }

    // 3) 同前缀（如 ～にとって／～にとっては）
    const head = me.slice(0, 4);
    if (head.length >= 3) {
      for (const other of all) {
        const no = norm(other.pattern);
        if (no !== me && no.startsWith(head)) push(other);
      }
    }

    return out.slice(0, 6);
  }

  function grammarLevelCounts() {
    const m = new Map();
    for (const g of grammarAll()) m.set(g.level, (m.get(g.level) || 0) + 1);
    return m;
  }

  /* ---------- 反馈 ---------- */
  function addFeedback(item) {
    if (!Array.isArray(state.feedback)) state.feedback = [];
    const rec = Object.assign({ id: "fb" + Date.now().toString(36), at: Date.now() }, item);
    state.feedback.unshift(rec);
    if (state.feedback.length > 100) state.feedback.pop();
    save();
    return rec;
  }

  function listFeedback() {
    return Array.isArray(state.feedback) ? state.feedback : [];
  }

  /* ---------- 陪学角色：好感度 ---------- */
  function charaState(id) {
    if (!state.chara) state.chara = {};
    if (!state.chara[id]) state.chara[id] = { aff: 0, streak: 0, tier: 1 };
    return state.chara[id];
  }

  // ok=true 时加好感（连续答对更快），ok=false 时掉一点
  function charaBump(id, ok) {
    const c = charaState(id);
    if (ok) {
      c.streak = (c.streak || 0) + 1;
      c.aff = Math.min(100, (c.aff || 0) + (c.streak >= 5 ? 3 : 2));
    } else {
      c.streak = 0;
      c.aff = Math.max(0, (c.aff || 0) - 1);
    }
    const tier = c.aff >= 80 ? 4 : c.aff >= 50 ? 3 : c.aff >= 20 ? 2 : 1;
    const upgraded = tier > (c.tier || 1);
    c.tier = tier;
    save();
    return { aff: c.aff, streak: c.streak, tier: tier, upgraded: upgraded };
  }

  function charaReset(id) {
    if (!state.chara) return;
    if (id) delete state.chara[id];
    else state.chara = {};
    save();
  }

  /* ---------- 故事：偏好与保存 ---------- */
  function storyPrefs() {
    const st = state.story || (state.story = { feedback: [], likes: {}, dislikes: {}, blocked: [] });
    if (!Array.isArray(st.feedback)) st.feedback = [];
    if (!st.likes) st.likes = {};
    if (!st.dislikes) st.dislikes = {};
    if (!Array.isArray(st.blocked)) st.blocked = [];
    return st;
  }

  // thumb: 1 赞 / -1 踩；reason 可选（主题不感兴趣/太难/太简单/词没用到…）
  function rateStory(themeId, thumb, reason) {
    const st = storyPrefs();
    const key = themeId || "unknown";
    st.feedback.push({ theme: key, thumb: thumb > 0 ? 1 : -1, reason: reason || "", at: Date.now() });
    if (st.feedback.length > 200) st.feedback = st.feedback.slice(-200);
    if (thumb > 0) st.likes[key] = (st.likes[key] || 0) + 1;
    else st.dislikes[key] = (st.dislikes[key] || 0) + 1;
    save();
    return st;
  }

  function blockTheme(themeId) {
    const st = storyPrefs();
    if (themeId && !st.blocked.includes(themeId)) {
      st.blocked.push(themeId);
      save();
    }
    return st.blocked;
  }

  function unblockTheme(themeId) {
    const st = storyPrefs();
    st.blocked = st.blocked.filter((x) => x !== themeId);
    save();
    return st.blocked;
  }

  // 记住这篇用过的词，下一篇尽量避开（避免连续生成同一批词）
  function rememberStoryWords(ids) {
    const st = storyPrefs();
    if (!Array.isArray(st.exclude)) st.exclude = [];
    for (const id of ids || []) if (!st.exclude.includes(id)) st.exclude.push(id);
    while (st.exclude.length > 20) st.exclude.shift();
    save();
    return st.exclude;
  }

  // 读完故事后记为一次复习：只给「今天还没复习过」的词记 good
  function gradeStoryWords(ids, grade) {
    const tk = C.todayKey();
    if (!state.storyGraded) state.storyGraded = {};
    const done = state.storyGraded[tk] || (state.storyGraded[tk] = []);
    let n = 0;
    for (const id of ids || []) {
      if (done.includes(id)) continue;
      gradeWord(id, grade || "good");
      done.push(id);
      n += 1;
    }
    save();
    return n;
  }

  // 主题统计（给设置页用）
  function storyThemeStats() {
    const st = storyPrefs();
    return (root.JPStory ? root.JPStory.THEMES : []).map((t) => ({
      id: t.id,
      name: t.name,
      like: st.likes[t.id] || 0,
      dislike: st.dislikes[t.id] || 0,
      blocked: st.blocked.includes(t.id),
      last: (st.feedback.filter((f) => f.theme === t.id).slice(-1)[0] || {}).at || 0,
    }));
  }

  // 后台：重置故事记忆（清空赞踩与黑名单）
  function resetStoryMemory() {
    state.story = { feedback: [], likes: {}, dislikes: {}, blocked: [], exclude: [] };
    save();
    return state.story;
  }

  // 把生成的故事存成课文（带逐句中文、主题、用词）
  function saveStory(story) {
    if (!story || !story.lines || !story.lines.length) throw new Error("没有可保存的内容");
    const r = addReading({
      title: story.title,
      lines: story.lines.map((l) => l.ja),
      zh: "",
      questions: [],
    });
    const target = state.userReadings.find((x) => x.id === r.id);
    if (target) {
      target.lineZh = story.lines.map((l) => l.zh || "");
      target.story = {
        theme: story.theme,
        themeName: story.themeName,
        words: (story.words || []).map((w) => w.w),
        wordIds: (story.words || []).map((w) => w.id),
        focus: story.focus || [],
        source: story.source || "template",
        at: Date.now(),
      };
      save();
    }
    return r;
  }

  /* ---------- 学习进度 ---------- */
  function gradeWord(id, grade) {
    const prev = state.cards[id] || C.newCardState(id);
    state.cards[id] = C.gradeCard(prev, grade);
    if (prev.lastGrade === null && !prev.reps) {
      const tk = C.todayKey();
      state.introduced[tk] = (state.introduced[tk] || 0) + 1;
    }
    save();
    return state.cards[id];
  }

  function logReview(ok) {
    const tk = C.todayKey();
    const row = state.log[tk] || { reviews: 0, correct: 0 };
    row.reviews += 1;
    if (ok) row.correct += 1;
    state.log[tk] = row;
    save();
  }

  function markReadingDone(id) {
    if (!state.readingsDone.includes(id)) { state.readingsDone.push(id); save(); }
  }

  function summary() {
    const now = Date.now();
    const levels = state.settings.levels;
    const sel = vocabInLevels(levels);
    const selIds = new Set(sel.map((v) => v.id));
    const cards = Object.values(state.cards).filter((c) => selIds.has(c.id));
    const due = cards.filter((c) => C.isDue(c, now)).length;
    const tk = C.todayKey();
    const intro = state.introduced[tk] || 0;
    const fresh = sel.filter((v) => !state.cards[v.id]).length;
    return {
      due,
      learned: cards.length,
      fresh,
      learnedTotal: Object.keys(state.cards).length,
      newLeft: Math.min(Math.max(0, (state.settings.newPerDay || 0) - intro), fresh),
    };
  }

  function levelCounts() {
    const m = new Map();
    for (const v of wordBank()) {
      if (v.custom) continue;
      m.set(v.level, (m.get(v.level) || 0) + 1);
    }
    return m;
  }

  // 导入词表：每行「词形,假名,中文[,N5/N4/N3/N2/N1 或 5-1]」，逗号或 Tab 分隔
  function importWordList(text) {
    const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let added = 0, skipped = 0;
    for (const line of lines) {
      const cols = line.split(/\t|,|\uFF0C/).map((c) => c.trim());
      if (cols.length < 3) { skipped += 1; continue; }
      const [w, k, zh, lvRaw] = cols;
      if (!/[\u3040-\u30ff\u4e00-\u9fff]/.test(w) || !/[\u3040-\u309f\u30a0-\u30ff]/.test(k)) { skipped += 1; continue; }
      let lv = 0;
      if (lvRaw) {
        const m = /^(?:N|n)?([1-5])$/.exec(lvRaw.trim());
        if (m) lv = Number(m[1]);
      }
      const dup = state.userWords.some((x) => x.w === w) || wordBank().some((x) => x.w === w);
      if (dup) { skipped += 1; continue; }
      state.userWords.push({
        id: "u" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36) + added,
        w, k, zh, r: "", pos: "导入", ex: "", exZh: "", level: lv, custom: true, createdAt: Date.now(),
      });
      added += 1;
    }
    if (added && state.userWords.some((x) => x.level === 0) && !state.settings.levels.includes(0)) {
      state.settings.levels.push(0); // 未分级词默认也参与学习
    }
    invalidateBank();
    save();
    return { added, skipped };
  }

  // 清空学习进度（可选连自建内容一起清）
  function resetProgress(opts) {
    state.cards = {};
    state.log = {};
    state.introduced = {};
    state.grammarIntroduced = {};
    state.readingsDone = [];
    state.grammarDone = [];
    state.storyGraded = {};
    if (opts && opts.withUserContent) {
      state.userWords = [];
      state.userReadings = [];
      invalidateBank();
    }
    save();
    return state;
  }

  function exportJson() {
    // 导出不携带 API key，避免误分享
    const copy = JSON.parse(JSON.stringify(state));
    if (copy.settings && copy.settings.ai) copy.settings.ai.key = "";
    return JSON.stringify(copy, null, 2);
  }
  function importJson(text) {
    state = merge(JSON.parse(text));
    localStorage.setItem(KEY, JSON.stringify(state));
    return state;
  }

  root.JPStore = {
    load, save,
    get state() { return state; },
    set state(v) { state = merge(v); },
    wordBank, vocabInLevels, byId, dict, readingsAll, allReadings, hideReading, unhideReading, hiddenReadings, isHidden, levelCounts,
    grammarAll, grammarInLevels, grammarSummary, gradeGrammar, grammarLevelCounts, grammarRelated,
    charaState, charaBump, charaReset,
    addFeedback, listFeedback,
    storyPrefs, rateStory, blockTheme, unblockTheme, resetStoryMemory, saveStory,
    rememberStoryWords, gradeStoryWords, storyThemeStats,
    addWord, removeWord, addReading, updateReading, removeReading,
    gradeWord, logReview, markReadingDone,
    summary, exportJson, importJson, importWordList, resetProgress,
    KEY,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
