/* 界面层 */
(function () {
  "use strict";

  const Data = window.JPData;
  const C = window.JPCore;
  const S = window.JPStore;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  S.load();
  const st = () => S.state;

  /* ================= 通用 ================= */
  let toastTimer = null;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2400);
  }
  window.__toast = toast;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* ================= 朗读 ================= */
  const tts = { voices: [], ja: [] };
  function loadVoices() {
    if (!("speechSynthesis" in window)) return;
    tts.voices = window.speechSynthesis.getVoices() || [];
    tts.ja = tts.voices.filter((v) => /^ja/i.test(v.lang));
    const sel = $("#setVoice");
    if (!sel) return;
    sel.innerHTML = "";
    const list = tts.ja.length ? tts.ja : tts.voices;
    if (!list.length) { sel.innerHTML = '<option value="">（无可用语音）</option>'; return; }
    list.forEach((v) => {
      const o = document.createElement("option");
      o.value = v.voiceURI;
      o.textContent = `${v.name} (${v.lang})`;
      sel.appendChild(o);
    });
    const saved = st().settings.voiceURI;
    if (saved && list.some((v) => v.voiceURI === saved)) sel.value = saved;
  }
  function charById(id) {
    return (window.JPChars || []).find((c) => c.id === id) || null;
  }

  // AI 音色（OpenAI 兼容 /audio/speech），失败返回 false 交给系统 TTS
  async function speakAI(text, char) {
    const ai = st().settings.ai || {};
    if (!(ai.ttsEndpoint && ai.key)) return false;
    try {
      const res = await fetch(ai.ttsEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + ai.key },
        body: JSON.stringify({
          model: ai.ttsModel || "tts-1",
          input: String(text),
          voice: (char && char.voice && char.voice.tts) || "nova",
          response_format: "mp3",
        }),
      });
      if (!res.ok) return false;
      const buf = await res.arrayBuffer();
      const url = URL.createObjectURL(new Blob([buf], { type: "audio/mpeg" }));
      const audio = new Audio(url);
      speechState.audio = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        if (speechState.audio === audio) speechState.audio = null;
        speechState.key = null;
        clearSpeechBtn();
      };
      await audio.play();
      speak._last = { text: String(text), ai: true, voice: (char && char.voice && char.voice.tts) || "nova" };
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---- 朗读状态：再点一次就是停止 ---- */
  const speechState = { key: null, audio: null, btn: null };

  function speechKey(text, charId) {
    return (charId || "sys") + "|" + String(text || "").slice(0, 120);
  }

  function clearSpeechBtn() {
    const b = speechState.btn;
    if (b) {
      b.classList.remove("playing");
      if (b.dataset.speakLabel != null) b.textContent = b.dataset.speakLabel;
    }
    speechState.btn = null;
  }

  function stopSpeech(silent) {
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    if (speechState.audio) {
      try {
        speechState.audio.pause();
        speechState.audio.currentTime = 0;
      } catch (e) { /* ignore */ }
      speechState.audio = null;
    }
    speechState.key = null;
    clearSpeechBtn();
    if (!silent) toast("已停止");
  }

  function isSpeakingNow() {
    if (speechState.audio && !speechState.audio.paused) return true;
    try {
      return !!(window.speechSynthesis && window.speechSynthesis.speaking);
    } catch (e) { return false; }
  }

  function markSpeechBtn(btn, playing) {
    if (!btn || !btn.dataset) return;
    if (btn.dataset.speakLabel == null) btn.dataset.speakLabel = btn.textContent;
    speechState.btn = btn;
    if (playing) {
      btn.classList.add("playing");
      btn.textContent = "⏸";
    } else {
      clearSpeechBtn();
    }
  }

  function speak(text, rate, charId, btn) {
    if (!text) return;
    const key = speechKey(text, charId);
    // 同一段正在播：再点一次 = 停止
    if (speechState.key === key && isSpeakingNow()) {
      stopSpeech();
      return;
    }
    stopSpeech(true);
    speechState.key = key;
    if (btn) markSpeechBtn(btn, true);

    const char = charId ? charById(charId) : null;
    if (char && char.voice) {
      // 优先用 AI 音色；没有配置就退回系统 TTS，用音高/语速模拟角色
      speakAI(text, char).then((ok) => {
        if (!ok) speakSystem(text, rate, char);
      });
      return;
    }
    speakSystem(text, rate, null);
  }

  function speakSystem(text, rate, char) {
    if (!("speechSynthesis" in window)) { toast("浏览器不支持语音"); return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text));
    const want = st().settings.voiceURI;
    const v = (want && tts.voices.find((x) => x.voiceURI === want)) || tts.ja[0];
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "ja-JP";
    const base = rate || st().settings.rate || 0.9;
    u.rate = Math.max(0.6, Math.min(1.6, base * ((char && char.voice && char.voice.rate) || 1)));
    u.pitch = (char && char.voice && char.voice.pitch) || 1;
    speak._last = { text: String(text), rate: u.rate, pitch: u.pitch, voice: v ? v.name : "" };
    u.onend = () => { speechState.key = null; clearSpeechBtn(); };
    u.onerror = () => { speechState.key = null; clearSpeechBtn(); };
    window.speechSynthesis.speak(u);
    if (!v) toast("没找到日语语音，装一个日语语音包会更准");
  }
  if ("speechSynthesis" in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  /* ================= Tab ================= */
  function switchTab(name) {
    $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
    $$(".pane").forEach((p) => p.classList.toggle("active", p.id === "pane-" + name));
    if (name === "reading") renderReadingList();
    if (name === "grammar") renderGrammarList();
    if (name === "listening") renderListening();
    if (name === "speaking") initSpeaking();
    if (name === "stats") renderStats();
  }

  /* ================= 单词：会话引擎 ================= */
  const study = {
    queue: [], idx: 0, mode: "mixed", kind: "mixed", active: false,
    item: null, cardMode: null, answered: false, revealed: false,
    ok: 0, total: 0, undo: null,
  };

  const TYPE_MODES = ["jp2zh_type", "zh2jp_type", "audio2kana"];
  const CHOICE_MODES = ["jp2zh_choice", "zh2jp_choice"];
  const ALL_MODES = ["jp2zh_choice", "jp2zh_type", "zh2jp_type", "zh2jp_choice", "audio2kana", "flip"];

  const LEVELS = [5, 4, 3, 2, 1];

  function renderLevelChips() {
    const box = $("#levelChips");
    if (!box) return;
    const counts = S.levelCounts();
    box.innerHTML = "";
    const levels = LEVELS.slice();
    if (counts.get(0)) levels.push(0);
    levels.forEach((lv) => {
      const on = st().settings.levels.includes(lv);
      const b = document.createElement("button");
      b.className = "chip-level" + (on ? " on" : "");
      b.textContent = lv === 0 ? "未分级 " + (counts.get(0) || 0) : "N" + lv + (counts.get(lv) ? " " + counts.get(lv) : "");
      b.dataset.level = String(lv);
      b.onclick = () => toggleLevel(lv);
      box.appendChild(b);
    });
  }

  function toggleLevel(lv) {
    const s = st().settings;
    const i = s.levels.indexOf(lv);
    if (i >= 0) {
      if (s.levels.length === 1) { toast("至少保留一个等级"); return; }
      s.levels.splice(i, 1);
    } else {
      s.levels.push(lv);
    }
    s.levels.sort((a, b) => b - a);
    S.save();
    renderLevelChips();
    refreshVocabStats();
    renderGrammarChips();
    refreshGrammarStats();
    renderCompanion();
    initUpdateCheck();
  }

  function refreshVocabStats() {
    const sum = S.summary();
    $("#vDue").textContent = sum.due;
    $("#vNew").textContent = sum.newLeft;
    $("#vTotal").textContent = sum.learned;
    $("#dueBadge").textContent = sum.due;
    const rn = $("#btnReviewN");
    const nn = $("#btnNewN");
    if (rn) rn.textContent = sum.due;
    if (nn) nn.textContent = sum.newLeft;
    const tk = C.todayKey();
    const row = st().log[tk];
    $("#vAcc").textContent = row && row.reviews ? Math.round((row.correct / row.reviews) * 100) + "%" : "—";
    const prog = study.active ? study.idx / Math.max(study.queue.length, 1) : 0;
    $("#vProgressBar").style.width = Math.round(prog * 100) + "%";
    $("#vProgressText").textContent = study.active ? `${study.idx} / ${study.queue.length} · 答对 ${study.ok}` : "";
  }

  function buildQueue(kind) {
    const now = Date.now();
    const sel = S.vocabInLevels(st().settings.levels);
    const selIds = new Set(sel.map((v) => v.id));
    const batch = Math.max(1, st().settings.batchSize || 40);

    const due = Object.values(st().cards)
      .filter((c) => selIds.has(c.id) && C.isDue(c, now))
      .sort((a, b) => a.due - b.due)
      .map((c) => ({ id: c.id }));
    const sum = S.summary();
    const fresh = sel.filter((v) => !st().cards[v.id]).slice(0, sum.newLeft).map((v) => ({ id: v.id }));

    if (kind === "review") return due.slice(0, batch);
    if (kind === "new") return fresh.slice(0, batch);

    const out = [];
    let i = 0, j = 0;
    while ((i < due.length || j < fresh.length) && out.length < batch) {
      if (i < due.length) out.push(due[i++]);
      if (j < fresh.length && (out.length % 3 === 0 || i >= due.length)) out.push(fresh[j++]);
    }
    return out;
  }

  function startStudy(kind) {
    const q = buildQueue(kind || "mixed");
    if (!q.length) {
      if (kind === "review") toast("没有到期的词。可以去「学新词」，或先休息。");
      else if (kind === "new") toast("今天的新词额度用完了（设置里可改），或换个等级。");
      else toast("当前等级下没有可学的词，检查等级筛选或新词上限。");
      return;
    }
    study.queue = q;
    study.idx = 0;
    study.mode = $("#vMode").value;
    study.kind = kind || "mixed";
    study.active = true;
    study.ok = 0;
    study.total = 0;
    study.undo = null;
    $("#vocabEmpty").classList.add("hidden");
    charaSay("start");
    showNext();
  }

  function showNext() {
    if (study.idx >= study.queue.length) return finish();
    const entry = study.queue[study.idx];
    const word = S.byId().get(entry.id);
    if (!word) { study.idx += 1; return showNext(); }
    study.item = word;
    study.answered = false;
    study.revealed = false;
    if (study.mode === "mixed") {
      // 关掉「含听音题」时，混合模式不再抽到听音题；其它模式显式选择时仍然可用
      const allowAudio = st().settings.audioMix !== false;
      const pool = allowAudio ? ALL_MODES : ALL_MODES.filter((m) => m !== "audio2kana");
      study.cardMode = pool[Math.floor(Math.random() * pool.length)];
    } else {
      study.cardMode = study.mode;
    }
    renderCard();
    refreshVocabStats();
  }

  function hidePanels() {
    ["#flipPanel", "#choicePanel", "#typePanel", "#browsePanel"].forEach((id) => $(id).classList.add("hidden"));
  }

  function renderCard() {
    hidePanels();
    const m = study.cardMode;
    if (m === "browse") return renderBrowse();
    if (m === "flip") return renderFlip();
    if (CHOICE_MODES.includes(m)) return renderChoice(m);
    return renderType(m);
  }

  /* ---- 速刷（日中对照，上一张/下一张） ---- */
  function renderBrowse() {
    const w = study.item;
    $("#browsePanel").classList.remove("hidden");
    $("#brIndex").textContent = `${study.idx + 1} / ${study.queue.length}`;
    $("#brLevel").textContent = w.level ? "N" + w.level : "";
    $("#brWord").textContent = w.w;
    $("#brKana").textContent = w.k;
    $("#brZh").textContent = w.zh;
    $("#brExample").innerHTML = w.ex ? tokenHtml(w.ex) : "";
    $("#brExampleZh").textContent = w.exZh || "";
    bindExampleTokens($("#brExample"));
    $("#brPrev").disabled = study.idx <= 0;
  }

  function browseStep(delta) {
    const next = study.idx + delta;
    if (next < 0) return;
    if (next >= study.queue.length) { finish(); return; }
    study.idx = next;
    showNext();
  }

  /* ---- 翻面自评 ---- */
  function renderFlip() {
    const w = study.item;
    $("#flipPanel").classList.remove("hidden");
    $("#fpTip").textContent = `翻面自评 · ${study.idx + 1}/${study.queue.length}`;
    $("#fpFront").textContent = w.w;
    $("#fpKana").textContent = w.k;
    $("#fpRomaji").textContent = w.r || "";
    $("#fpMeaning").textContent = w.zh;
    $("#fpExample").innerHTML = w.ex ? tokenHtml(w.ex) : "";
    bindExampleTokens($("#fpExample"));
    $("#fpExampleZh").textContent = w.exZh || "";
    $("#fpBack").classList.add("hidden");
    $("#fpRevealRow").classList.remove("hidden");
    $("#fpGradeRow").classList.add("hidden");
  }

  function revealFlip() {
    if (study.revealed) return;
    study.revealed = true;
    $("#fpBack").classList.remove("hidden");
    $("#fpRevealRow").classList.add("hidden");
    $("#fpGradeRow").classList.remove("hidden");
    speak(study.item.k);
  }

  /* ---- 选择题 ---- */
  function distractors(correct, pool, pick, n = 3) {
    const seen = new Set([pick(correct)]);
    const out = [];
    for (const item of C.shuffle(pool, Date.now() % 100000)) {
      const key = pick(item);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      if (out.length >= n) break;
    }
    return out;
  }

  function renderChoice(mode) {
    const w = study.item;
    const pool = S.vocabInLevels(st().settings.levels);
    const toJa = mode === "zh2jp_choice";
    $("#choicePanel").classList.remove("hidden");
    $("#cpTip").textContent = `${toJa ? "见中文选日语" : "见日语选中文"} · ${study.idx + 1}/${study.queue.length}`;
    $("#cpPrompt").textContent = toJa ? w.zh : w.w;
    $("#cpFeedback").textContent = "";
    $("#cpFeedback").className = "quiz-feedback";
    $("#cpNext").disabled = true;

    const opts = toJa
      ? C.shuffle([w, ...distractors(w, pool, (x) => x.w)].slice(0, 4), 7)
      : C.shuffle([w, ...distractors(w, pool, (x) => x.zh)].slice(0, 4), 13);

    const box = $("#cpOptions");
    box.innerHTML = "";
    opts.forEach((opt) => {
      const b = document.createElement("button");
      b.className = "opt";
      b.textContent = toJa ? opt.w : opt.zh;
      b.dataset.id = opt.id;
      b.onclick = () => {
        if (study.answered) return;
        study.answered = true;
        const right = opt.id === w.id;
        Array.from(box.children).forEach((x) => {
          x.disabled = true;
          if (x.dataset.id === w.id) x.classList.add("correct");
        });
        if (!right) b.classList.add("wrong");
        const fb = $("#cpFeedback");
        fb.textContent = right ? "✓ 正确" : `✗ 正确答案：${toJa ? w.w : w.zh}（${w.k}）`;
        fb.className = "quiz-feedback " + (right ? "ok" : "no");
        if (right) speak(w.k);
        $("#cpNext").disabled = false;
        finishAnswer(right, right ? 600 : 0);
      };
      box.appendChild(b);
    });
  }

  /* ---- 输入题 ---- */
  function renderType(mode) {
    const w = study.item;
    $("#typePanel").classList.remove("hidden");
    $("#tpFeedback").textContent = "";
    $("#tpFeedback").className = "quiz-feedback";
    $("#tpNext").disabled = true;
    $("#tpInput").disabled = false;
    $("#tpInput").value = "";
    $("#tpCheck").disabled = false;

    if (mode === "jp2zh_type") {
      $("#tpTip").textContent = `见日语写中文 · ${study.idx + 1}/${study.queue.length}`;
      $("#tpPrompt").textContent = w.w;
      $("#tpHint").textContent = `假名：${w.k} · 写中文意思，近义也算对`;
      $("#tpInput").placeholder = "写中文意思，回车提交";
    } else if (mode === "zh2jp_type") {
      $("#tpTip").textContent = `见中文拼写日语 · ${study.idx + 1}/${study.queue.length}`;
      $("#tpPrompt").textContent = w.zh;
      $("#tpHint").textContent = "汉字、假名、罗马字都算对（例：がくせい / gakusei / 学生）";
      $("#tpInput").placeholder = "拼写日语，回车提交";
    } else {
      $("#tpTip").textContent = `听音写假名 · ${study.idx + 1}/${study.queue.length}`;
      $("#tpPrompt").textContent = "🔊 听发音，写出假名";
      $("#tpHint").textContent = "假名 / 罗马字都行，漏长音也算对";
      $("#tpInput").placeholder = "听到什么写什么";
      setTimeout(() => speak(w.k), 150);
    }
    $("#tpInput").focus();
  }

  async function checkType() {
    if (study.answered) return;
    const w = study.item;
    const val = $("#tpInput").value;
    const mode = study.cardMode;
    let res;
    if (mode === "jp2zh_type") {
      res = C.matchMeaning(val, w.zh);
      if (!res.ok) {
        const ai = await aiVerdict(val, w.zh);
        if (ai === true) res = { ok: true, score: 0.8, how: "ai" };
      }
    } else if (mode === "zh2jp_type") {
      res = C.checkSpelling(val, w);
    } else {
      res = C.checkDictation(val, { answer: w.k });
    }
    study.answered = true;
    $("#tpInput").disabled = true;
    $("#tpCheck").disabled = true;
    $("#tpNext").disabled = false;
    const fb = $("#tpFeedback");
    if (res.ok) {
      fb.textContent = `✓ 正确${res.how && res.how !== "exact" ? `（${labelHow(res.how)}）` : ""}：${w.w} ${w.k} — ${w.zh}`;
      fb.className = "quiz-feedback ok";
    } else {
      fb.textContent = `✗ 正确答案：${w.w}（${w.k}）— ${w.zh}`;
      fb.className = "quiz-feedback no";
    }
    speak(w.k);
    finishAnswer(res.ok, res.ok ? 700 : 0);
  }

  function labelHow(how) {
    return { synonym: "同义", contains: "包含", similar: "近似", typo: "容错", ai: "AI 判定" }[how] || how;
  }

  /* ---- 判分写回 ---- */
  function finishAnswer(ok, autoNextMs) {
    const id = study.item.id;
    study.undo = { id, prev: st().cards[id] ? Object.assign({}, st().cards[id]) : null, idx: study.idx, ok: study.ok, total: study.total };
    S.gradeWord(id, ok ? "good" : "again");
    S.logReview(ok);
    charaSay(ok ? "correct" : "wrong");
    bumpChara(ok);
    study.total += 1;
    if (ok) study.ok += 1;
    if (!ok) {
      // 答错的词插到队尾前 3 个，稍后再来一次
      const at = Math.min(study.queue.length, study.idx + 3);
      study.queue.splice(at, 0, { id, retry: true });
    }
    refreshVocabStats();
    if (autoNextMs) setTimeout(advance, autoNextMs);
  }

  function advance() {
    if (!study.active) return;
    study.idx += 1;
    showNext();
  }

  function gradeFlip(grade) {
    if (!study.revealed) return;
    const id = study.item.id;
    study.undo = { id, prev: st().cards[id] ? Object.assign({}, st().cards[id]) : null, idx: study.idx, ok: study.ok, total: study.total };
    S.gradeWord(id, grade);
    S.logReview(grade !== "again");
    charaSay(grade !== "again" ? "correct" : "wrong");
    bumpChara(grade !== "again");
    study.total += 1;
    if (grade !== "again") study.ok += 1;
    else study.queue.splice(Math.min(study.queue.length, study.idx + 3), 0, { id, retry: true });
    refreshVocabStats();
    advance();
  }

  function undo() {
    const u = study.undo;
    if (!u || !study.active) { toast("没有可撤销的题"); return; }
    if (u.prev) st().cards[u.id] = u.prev;
    else delete st().cards[u.id];
    study.idx = u.idx;
    study.ok = u.ok;
    study.total = u.total;
    study.undo = null;
    S.save();
    showNext();
    toast("已撤销");
  }

  function finish() {
    study.active = false;
    charaSay("finish", true);
    hidePanels();
    const sum = S.summary();
    $("#vocabEmpty").classList.remove("hidden");
    $("#vocabEmpty").innerHTML = `<p>这一轮结束 🎉 答对 <b>${study.ok}</b> / ${study.total}</p>
      <p class="muted">剩余到期 <b>${sum.due}</b> 个，今日新词还剩 <b>${sum.newLeft}</b> 个。</p>
      <p class="muted">「复习」只刷到期卡，「学新词」按每天上限引入新词；答错的词会在 10 分钟后重新到期。</p>`;
    refreshVocabStats();
  }

  /* ================= AI 语义判分 ================= */
  async function aiVerdict(answer, standard) {
    const ai = st().settings.ai;
    if (!ai || !ai.enabled || !ai.endpoint) return null;
    try {
      const res = await fetch(ai.endpoint, {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, ai.key ? { Authorization: "Bearer " + ai.key } : {}),
        body: JSON.stringify({
          model: ai.model || "gpt-4o-mini",
          temperature: 0,
          messages: [
            { role: "system", content: "你是日语学习助教。判断学生写的中文释义与标准释义是否等价（近义、口语化、略不严谨都算对）。只输出 YES 或 NO。" },
            { role: "user", content: `标准释义：${standard}\n学生答案：${answer}` },
          ],
        }),
      });
      const data = await res.json();
      const txt = (((data.choices || [])[0] || {}).message || {}).content || "";
      return /YES|对|正确/i.test(txt);
    } catch (e) {
      return null; // 跨域/网络失败就静默回退到本地判定
    }
  }

  /* ================= 阅读 ================= */
  let currentReading = null;

  function renderReadingList() {
    const list = $("#readingList");
    list.innerHTML = "";
    list.classList.remove("hidden");
    $("#reader").classList.add("hidden");
    S.readingsAll().forEach((r) => {
      const done = st().readingsDone.includes(r.id);
      const el = document.createElement("div");
      el.className = "item";
      el.innerHTML = `<h4>${esc(r.title)} ${done ? '<span class="done">✓</span>' : ""}${r.custom ? '<span class="tag">我的</span>' : ""}</h4>
        <div class="meta">${r.level || "自建"} · ${r.lines.length} 句${r.questions && r.questions.length ? ` · ${r.questions.length} 题` : ""}</div>`;
      el.onclick = () => openReading(r);
      el.style.position = "relative";
      if (r.custom) {
        const del = document.createElement("button");
        del.className = "btn ghost danger small del-reading";
        del.textContent = "删除";
        del.title = "删除这篇文章";
        del.setAttribute("aria-label", "删除这篇文章");
        del.onclick = (e) => {
          e.stopPropagation();
          deleteReadingById(r.id, r.title);
        };
        el.appendChild(del);
      }
      list.appendChild(el);
    });
  }

  function tokenHtml(text) {
    const dict = S.dict();
    const toks = C.segment(text, dict);
    return toks
      .map((t) => {
        if (/^[、。！？!?「」『』（）()\s・…ー〜]+$/.test(t.text)) {
          return `<span class="punct">${esc(t.text)}</span>`;
        }
        const cls = "tok" + (t.known ? "" : " unknown");
        if (t.known && !t.inflated && t.entry.k && /[\u4e00-\u9fff]/.test(t.text) && $("#rFurigana").checked) {
          return `<span class="${cls}" data-s="${esc(t.text)}"><ruby>${esc(t.text)}<rt>${esc(t.entry.k)}</rt></ruby></span>`;
        }
        return `<span class="${cls}" data-s="${esc(t.text)}">${esc(t.text)}</span>`;
      })
      .join("");
  }

  function openReading(r) {
    currentReading = r;
    $("#readingList").classList.add("hidden");
    $("#reader").classList.remove("hidden");
    $("#rTitle").textContent = r.title;
    const rv = $("#rStoryReview");
    if (rv) rv.hidden = !r.story;
    const rd = $("#rDelete");
    if (rd) {
      rd.classList.remove("hidden");
      rd.textContent = r.custom ? "删除这篇" : "隐藏这篇";
      rd.classList.toggle("danger", !!r.custom);
    }
    $("#rMeta").textContent = `${r.level || "自建"} · ${r.lines.length} 句${r.custom ? " · 我的课文" : ""}`;
    $("#rFurigana").checked = !!st().settings.furigana;
    $("#rRecite").checked = false;
    $("#rEdit").classList.toggle("hidden", !r.custom);
    $("#rZhBody").textContent = r.zh || "（这篇没有中文翻译）";
    $("#rZhBody").classList.toggle("hidden", !$("#rZh").checked);
    renderBody();
    renderQuestions(r);
  }

  function renderBody() {
    const r = currentReading;
    const body = $("#rBody");
    body.innerHTML = "";
    const recite = $("#rRecite").checked;
    r.lines.forEach((line, i) => {
      const row = document.createElement("div");
      row.className = "line" + (recite ? " recite" : "");
      const jp = document.createElement("div");
      jp.className = "jp";
      if (recite) {
        // 背诵模式：先只给首字和长度，点一下显示整句
        jp.innerHTML = `<span class="recite-hint">${esc(line.slice(0, 1))}<span class="muted"> … ${line.length} 字 · 点击显示</span></span><span class="recite-full hidden">${tokenHtml(line)}</span>`;
      } else {
        jp.innerHTML = tokenHtml(line);
      }
      const play = document.createElement("button");
      play.className = "icon-btn small";
      play.textContent = "🔊";
      play.setAttribute("aria-label", "朗读这句");
      play.onclick = (e) => { e.stopPropagation(); speak(line, null, null, play); };
      const gram = document.createElement("button");
      gram.className = "icon-btn small";
      gram.textContent = "文";
      gram.title = "逐句语法";
      gram.setAttribute("aria-label", "查看这句的语法");
      gram.onclick = (e) => { e.stopPropagation(); toggleGrammar(row, line, i); };
      row.appendChild(jp);
      row.appendChild(play);
      row.appendChild(gram);
      row.onclick = (e) => {
        if (recite) {
          const hint = jp.querySelector(".recite-hint");
          const full = jp.querySelector(".recite-full");
          if (full.classList.contains("hidden")) {
            full.classList.remove("hidden");
            hint.classList.add("hidden");
            return;
          }
        }
        const tok = e.target.closest(".tok");
        if (!tok) return;
        openWordPop(tok.dataset.s, tok);
      };
      body.appendChild(row);
      if (Array.isArray(r.lineZh) && r.lineZh[i]) {
        const zhRow = document.createElement("div");
        zhRow.className = "line-zh";
        zhRow.textContent = r.lineZh[i];
        body.appendChild(zhRow);
      }
    });

    const gl = $("#rGlossary");
    gl.innerHTML = "";
    const ids = r.glossary || [];
    const vmap = S.byId();
    ids.forEach((id) => {
      const v = vmap.get(id);
      if (!v) return;
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = `${v.w}（${v.k}）`;
      chip.onclick = () => speak(v.k);
      gl.appendChild(chip);
    });
  }

  function renderQuestions(r) {
    const wrap = $("#rQuestions");
    wrap.innerHTML = "";
    (r.questions || []).forEach((q, qi) => {
      const el = document.createElement("div");
      el.className = "q";
      const head = document.createElement("div");
      head.className = "q-text";
      head.textContent = `${qi + 1}. ${q.q}`;
      el.appendChild(head);
      const opts = document.createElement("div");
      opts.className = "opts";
      q.options.forEach((opt, oi) => {
        const b = document.createElement("button");
        b.className = "opt";
        b.textContent = opt;
        b.onclick = () => {
          if (el.dataset.done === "1") return;
          Array.from(opts.children).forEach((x) => (x.disabled = true));
          if (oi === q.answer) b.classList.add("correct");
          else { b.classList.add("wrong"); opts.children[q.answer].classList.add("correct"); }
          el.dataset.done = "1";
          toast(q.explain || (oi === q.answer ? "正确" : "再看一下原文"));
          if (Array.from(wrap.children).every((c) => c.dataset.done === "1")) S.markReadingDone(r.id);
        };
        opts.appendChild(b);
      });
      el.appendChild(opts);
      wrap.appendChild(el);
    });
  }

  /* ================= 口语 / 跟读纠音 ================= */
  const sp = { drill: null, recording: false, rec: null, chunks: [], stream: null, sr: null, busy: false, chat: [] };

  function asrEndpoint() {
    const s = st().settings.ai || {};
    return (s.asrEndpoint || "").trim();
  }

  function spSetStatus(msg) { $("#spStatus").textContent = msg; }

  function speechChar() {
    return charById(st().settings.speechChar || "ryo") || (window.JPChars || [])[0];
  }

  function renderSpCoach() {
    const c = speechChar();
    if (!c) return;
    const img = $("#spCoachImg");
    if (img) {
      img.src = "assets/characters/" + c.id + "_avatar.png";
      img.onerror = () => { img.style.display = "none"; };
    }
    $("#spCoachName").textContent = c.name;
    $("#spCoachLine").textContent = (c.lines && c.lines.greet && c.lines.greet[0]) || "";
    const sel = $("#spCoach");
    if (sel) {
      sel.innerHTML = "";
      for (const ch of window.JPChars) {
        const o = document.createElement("option");
        o.value = ch.id;
        o.textContent = ch.short;
        sel.appendChild(o);
      }
      sel.value = c.id;
      sel.onchange = () => {
        st().settings.speechChar = sel.value;
        S.save();
        renderSpCoach();
      };
    }
  }

  function pickLine(pool) {
    return pool && pool.length ? pool[Math.floor(Math.random() * pool.length)] : "";
  }

  // 按回答长度和结果选台词：太短 → short，太长 → long
  function speechLine(kind, text) {
    const c = speechChar();
    const sp2 = c.speech || {};
    const len = String(text || "").replace(/\s/g, "").length;
    let key = kind;
    if (len < 3) key = "short";
    else if (len > 40) key = "long";
    return pickLine(sp2[key]) || pickLine(sp2[kind]) || pickLine((c.lines || {})[kind]) || "";
  }

  function initSpeaking() {
    const sel = $("#spDrill");
    if (!sel) return;
    if (sel.children.length) { renderSpChat(); return; } // 已初始化，保留当前选择
    sel.innerHTML = "";
    for (const d of window.JPSpeech.DRILLS) {
      const o = document.createElement("option");
      o.value = d.id;
      o.textContent = d.ja + "（" + d.focus + "）";
      sel.appendChild(o);
    }
    sel.onchange = () => loadDrill(sel.value);
    loadDrill(window.JPSpeech.DRILLS[0].id);
    renderSpCoach();
    renderSpChat();
    if (!sp.chat.length) setTimeout(() => { if (!sp.chat.length) askNext(); }, 400);
  }

  function loadDrill(id) {
    sp.drill = window.JPSpeech.DRILLS.find((d) => d.id === id) || window.JPSpeech.DRILLS[0];
    $("#spJa").textContent = sp.drill.ja;
    $("#spKana").textContent = sp.drill.kana;
    $("#spZh").textContent = sp.drill.zh;
    $("#spFocus").textContent = "难点：" + sp.drill.focus;
    $("#spResult").classList.add("hidden");
    $("#spText").value = "";
    spSetStatus("点「听老师读」先听一遍，再录音跟读。");
  }

  function showResult(res, rhythm, azure) {
    const contentScore = azure ? Math.round(azure.pronunciation) : res.score;
    const rhythmScore = rhythm && rhythm.ok ? rhythm.score : null;
    const final = rhythmScore == null ? contentScore : Math.round(contentScore * 0.7 + rhythmScore * 0.3);
    $("#spResult").classList.remove("hidden");
    $("#spScore").textContent = final;
    $("#spScore").style.color = final >= 85 ? "var(--ok)" : final >= 60 ? "var(--warn)" : "var(--bad)";
    const sub = [];
    if (res.heard || res.score) sub.push("内容 <b>" + contentScore + "</b>");
    if (azure) {
      sub.push("准确度 <b>" + Math.round(azure.accuracy) + "</b>");
      sub.push("流利度 <b>" + Math.round(azure.fluency) + "</b>");
      sub.push("完整度 <b>" + Math.round(azure.completeness) + "</b>");
      if (azure.prosody != null) sub.push("韵律 <b>" + Math.round(azure.prosody) + "</b>");
    }
    if (rhythmScore != null) sub.push("节奏 <b>" + rhythmScore + "</b> · " + rhythm.rate.toFixed(1) + " 拍/秒");
    const subEl = $("#spSub");
    if (subEl) subEl.innerHTML = sub.join("　");
    const bars = $("#spBars");
    if (bars) {
      bars.innerHTML = "";
      if (rhythm && rhythm.ok && rhythm.segments.length) {
        for (const b of window.JPSpeech.segmentsToBars(rhythm.segments, rhythm.duration)) {
          const i = document.createElement("i");
          i.style.left = b.left + "%";
          i.style.width = b.width + "%";
          bars.appendChild(i);
        }
      }
    }
    $("#spComment").textContent = res.comment;
    $("#spHeard").textContent = res.heard ? "识别到：" + res.heard : "";
    $("#spDiff").innerHTML = window.JPSpeech.renderDiff(res.ops)
      .replace(/\[([^\]]+)\]/g, '<span class="sp-miss">$1</span>')
      .replace(/\{([^}]+)\}/g, '<span class="sp-extra">$1</span>');
    const ul = $("#spIssues");
    ul.innerHTML = "";
    if (!(res.issues || []).length && !((rhythm && rhythm.issues) || []).length) {
      ul.appendChild(document.createElement("li")).textContent = "没有发现典型发音问题。";
    } else {
      const all = (res.issues || []).concat((rhythm && rhythm.issues) || []);
      for (const it of all) {
        const li = document.createElement("li");
        li.innerHTML = "<b>" + esc(it.type) + "</b>：" + esc(it.hint);
        ul.appendChild(li);
      }
    }
    askCoach(res);
  }

  function scoreText(text, rhythm, azure) {
    if (!sp.drill) return;
    if (!text.trim() && !rhythm) { toast("先写点内容"); return; }
    const res = window.JPSpeech.scorePronunciation(sp.drill.kana, text || "");
    showResult(res, rhythm || null, azure || null);
    const parts = [];
    if (text.trim()) parts.push("内容 " + res.score);
    if (azure) parts.push("Azure 发音 " + Math.round(azure.pronunciation));
    if (rhythm && rhythm.ok) parts.push("节奏 " + rhythm.score);
    spSetStatus("评分完成（" + parts.join(" · ") + "）");
  }

  async function askCoach(res) {
    const ai = st().settings.ai || {};
    if (!(ai.enabled && ai.key && ai.endpoint)) return;
    try {
      const issues = res.issues.map((i) => i.type).join("、") || "无";
      const prompt = "学生跟读日语：「" + sp.drill.ja + "」（假名 " + sp.drill.kana + "）。识别结果：" + (res.heard || "（空）") +
        "。发音分 " + res.score + "，问题：" + issues + "。请用中文给一句 40 字以内的纠音建议，直接给建议，不要客套。";
      const out = await callChat(prompt);
      if (out) $("#spComment").textContent = out.trim();
    } catch (e) { /* 忽略，保留规则建议 */ }
  }

  async function callChat(prompt) {
    const ai = st().settings.ai;
    const res = await fetch(ai.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + ai.key },
      body: JSON.stringify({
        model: ai.model || "gpt-4o-mini",
        temperature: 0.5,
        messages: [
          { role: "system", content: "你是严格的日语发音老师，用简洁中文给建议。" },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    return (((data.choices || [])[0] || {}).message || {}).content || "";
  }

  async function analyzeBlobRhythm(blob) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      const ctx = new Ctx();
      const buf = await blob.arrayBuffer();
      const ab = await ctx.decodeAudioData(buf);
      const pcm = { sampleRate: ab.sampleRate, data: ab.getChannelData(0) };
      const r = window.JPSpeech.analyzeRhythm(pcm, sp.drill ? sp.drill.kana : "");
      if (ctx.close) ctx.close();
      return r;
    } catch (e) {
      return null;
    }
  }

  // 16k 单声道 WAV（Azure 更认这个格式）
  function encodeWav(ab, targetRate) {
    const src = ab.getChannelData(0);
    const ratio = (ab.sampleRate / (targetRate || 16000));
    const len = Math.floor(src.length / ratio);
    const out = new DataView(new ArrayBuffer(44 + len * 2));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); out.setUint32(4, 36 + len * 2, true); str(8, "WAVE");
    str(12, "fmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true);
    out.setUint16(22, 1, true); out.setUint32(24, targetRate || 16000, true);
    out.setUint32(28, (targetRate || 16000) * 2, true); out.setUint16(32, 2, true);
    out.setUint16(34, 16, true); str(36, "data"); out.setUint32(40, len * 2, true);
    for (let i = 0; i < len; i++) {
      const s = Math.max(-1, Math.min(1, src[Math.floor(i * ratio)] || 0));
      out.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([out.buffer], { type: "audio/wav" });
  }

  // Azure 发音评估（音素级）：需要 key + region
  async function azureScore(blob) {
    const key = st().settings.azureKey;
    const region = st().settings.azureRegion;
    if (!key || !region || !sp.drill) return null;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const ab = await ctx.decodeAudioData(await blob.arrayBuffer());
      const wav = encodeWav(ab, 16000);
      if (ctx.close) ctx.close();
      const json = JSON.stringify({
        ReferenceText: sp.drill.ja,
        GradingSystem: "HundredMark",
        Granularity: "Phoneme",
        EnableMiscue: true,
      });
      const cfg = btoa(String.fromCharCode.apply(null, new TextEncoder().encode(json)));
      const url = "https://" + region + ".stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=ja-JP&format=detailed";
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": key,
          "Content-Type": "audio/wav; codecs=audio/pcm; samplerate=16000",
          "Pronunciation-Assessment": cfg,
        },
        body: wav,
      });
      if (!res.ok) return null;
      const data = await res.json();
      const best = (data.NBest || [])[0] || {};
      const pa = best.PronunciationAssessment || {};
      if (!pa.PronScore) return null;
      return {
        accuracy: pa.AccuracyScore,
        fluency: pa.FluencyScore,
        completeness: pa.CompletenessScore,
        pronunciation: pa.PronScore,
        prosody: (pa.ProsodyScore === undefined ? null : pa.ProsodyScore),
      };
    } catch (e) {
      return null;
    }
  }

  async function transcribeBlob(blob) {
    const ep = asrEndpoint();
    if (!ep) throw new Error("没有配置识别接口");
    const ai = st().settings.ai;
    const fd = new FormData();
    fd.append("file", blob, "speech.webm");
    fd.append("model", ai.asrModel || "whisper-1");
    fd.append("language", "ja");
    const res = await fetch(ep, {
      method: "POST",
      headers: { Authorization: "Bearer " + (ai.key || "") },
      body: fd,
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    return String(data.text || "").trim();
  }

  async function startRecord() {
    if (sp.recording) return;
    const ep = asrEndpoint();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!ep && !SR) {
      spSetStatus("没有可用的语音识别：在设置里填识别接口，或用下面的文字兜底。");
      toast("未配置识别接口");
      return;
    }
    if (!ep && SR) return startBrowserRec(SR);
    // 录音 → 上传识别
    try {
      sp.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      spSetStatus("拿不到麦克风：" + e.message + "（file:// 打开时可能被浏览器限制，可换文字兜底）");
      return;
    }
    sp.chunks = [];
    sp.rec = new MediaRecorder(sp.stream);
    sp.rec.ondataavailable = (e) => { if (e.data && e.data.size) sp.chunks.push(e.data); };
    sp.rec.onstop = async () => {
      sp.stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(sp.chunks, { type: sp.rec.mimeType || "audio/webm" });
      const rhythm = await analyzeBlobRhythm(blob);
      const azure = await azureScore(blob);
      spSetStatus("识别中…");
      try {
        const text = await transcribeBlob(blob);
        if (sp.onReply) { sp.onReply = false; replyChat(text); } else { scoreText(text, rhythm, azure); }
      } catch (e) {
        // 识别失败但节奏拿到了，也能给节奏反馈
        if (rhythm) { scoreText("", rhythm, azure); spSetStatus("识别失败，但节奏分析已给出"); }
        else spSetStatus("识别失败：" + e.message + "，可用下方文字兜底");
      }
    };
    sp.rec.start();
    sp.recording = true;
    $("#spRecord").classList.add("hidden");
    $("#spStop").classList.remove("hidden");
    spSetStatus("录音中…读完点「停止并评分」");
  }

  function startBrowserRec(SR) {
    const rec = new SR();
    rec.lang = "ja-JP";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript || "";
      if (sp.onReply) { sp.onReply = false; replyChat(text); } else { scoreText(text); }
    };
    rec.onerror = (e) => spSetStatus("识别出错：" + e.error + "（可用文字兜底）");
    rec.onend = () => {
      sp.recording = false;
      $("#spRecord").classList.remove("hidden");
      $("#spStop").classList.add("hidden");
    };
    sp.sr = rec;
    rec.start();
    sp.recording = true;
    $("#spRecord").classList.add("hidden");
    $("#spStop").classList.remove("hidden");
    spSetStatus("正在听…读完点「停止并评分」");
  }

  function stopRecord() {
    if (sp.rec && sp.rec.state !== "inactive") {
      sp.rec.stop();
    } else if (sp.sr) {
      sp.sr.stop();
    }
    sp.recording = false;
    $("#spRecord").classList.remove("hidden");
    $("#spStop").classList.add("hidden");
  }

  /* ---- 对话 ---- */
  const CHAT_SCRIPT = [
    { q: "お名前は何ですか。", zh: "你叫什么名字？", hint: "名字 + です" },
    { q: "毎日、日本語を勉強していますか。", zh: "每天学日语吗？", hint: "はい／いいえ + 理由" },
    { q: "昨日、何を食べましたか。", zh: "昨天吃了什么？", hint: "〜を食べました" },
    { q: "休みの日は何をしますか。", zh: "休息日做什么？", hint: "〜ます／〜ています" },
    { q: "日本語で難しかったことは何ですか。", zh: "日语里什么最难？", hint: "〜が難しいです" },
  ];

  function renderSpChat() {
    const box = $("#spChat");
    if (!box) return;
    box.innerHTML = "";
    for (const m of sp.chat) {
      const d = document.createElement("div");
      d.classList.add("sp-msg", m.who);
      d.textContent = m.text;
      box.appendChild(d);
    }
  }

  function pushChat(who, text) {
    sp.chat.push({ who, text });
    if (sp.chat.length > 30) sp.chat.shift();
    renderSpChat();
  }

  function pickQuestion() {
    if (!sp.qQueue || !sp.qQueue.length) {
      // 洗牌，且排除刚问过的那条
      sp.qQueue = CHAT_SCRIPT.map((_, i) => i).filter((i) => i !== sp.lastQIdx);
      for (let i = sp.qQueue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [sp.qQueue[i], sp.qQueue[j]] = [sp.qQueue[j], sp.qQueue[i]];
      }
    }
    const idx = sp.qQueue.pop();
    sp.lastQIdx = idx;
    return CHAT_SCRIPT[idx];
  }

  function questionText(item) {
    return item.q + "（" + item.zh + "）";
  }

  function askNext() {
    const item = pickQuestion();
    sp.lastAsk = item;
    pushChat("teacher", questionText(item));
    speak(item.q, null, speechChar().id);
  }

  function withNextQuestion(line, askNext) {
    const auto = $("#spAuto") && $("#spAuto").checked;
    if (!auto || askNext === false) return { text: line, speakText: line };
    const next = pickQuestion();
    sp.lastAsk = next;
    const c = speechChar();
    const trans = pickLine((c.speech || {}).next) || "じゃあ次——";
    const lead = trans.endsWith("——") || trans.endsWith("—") ? trans : trans + " ";
    return { text: line + "\n" + lead + questionText(next), speakText: line + "。" + next.q };
  }

  async function teacherReply(text) {
    const ask = sp.lastAsk || CHAT_SCRIPT[0];
    const ai = st().settings.ai || {};
    if (ai.enabled && ai.key && ai.endpoint) {
      try {
        const c = speechChar();
        const persona = (c.speech || {}).persona || "";
        const out = await callChat(
          "你在扮演口语陪练「" + c.name + "」。" + persona +
          " 刚才你问：「" + ask.q + "」。学生回答：「" + text +
          "」。请严格用这个角色的口吻：先用一句很短的日语回应（符合人设，不要过分热情），再用一句中文指出一个改进点，总字数不超过 45 字。"
        );
        if (out && out.trim()) {
          const packed = withNextQuestion(out.trim());
          pushChat("teacher", packed.text);
          speak(packed.speakText, null, speechChar().id);
          return;
        }
      } catch (e) { /* 回退规则 */ }
    }
    const okLen = text.replace(/\s/g, "").length >= 3;
    const line = speechLine(okLen ? "correct" : "wrong", text) || (okLen ? "いいね。" : "もう一度。");
    const packed = withNextQuestion(line, okLen);
    pushChat("teacher", packed.text);
    speak(packed.speakText, null, speechChar().id);
  }

  function replyChat(text) {
    pushChat("me", text);
    teacherReply(text);
    const res = window.JPSpeech.scorePronunciation("", text);
    if (res.heard) spSetStatus("已记录你的回答（" + res.heard.length + " 音）");
  }

  function sendTyped() {
    const el = $("#spType");
    const text = (el.value || "").trim();
    if (!text) { toast("先写一句"); return; }
    el.value = "";
    replyChat(text);
  }


  /* ================= 陪学角色 ================= */
  let lastCharaLine = "";

  function charList() {
    return window.JPChars || [];
  }

  function currentChar() {
    const list = charList();
    const id = (st().settings.charId) || (list[0] && list[0].id);
    return list.find((c) => c.id === id) || list[0] || null;
  }

  function paintCompanion(c) {
    if (!c) return;
    const av = $("#charaAvatar");
    if (av) {
      av.style.background = "linear-gradient(135deg, " + c.color + ", " + c.color2 + ")";
      const img = $("#charaImg");
      const ini = $("#charaInitial");
      if (img) {
        img.hidden = false;
        img.src = "assets/characters/" + c.id + "_avatar.png";
        img.onerror = () => { img.hidden = true; if (ini) ini.hidden = false; };
        if (ini) ini.hidden = true;
      }
      if (ini) ini.textContent = c.initial;
    }
    $("#charaName").textContent = c.name;
    $("#charaBubble").style.borderColor = c.color + "66";
  }

  function charaSay(event, force) {
    const c = currentChar();
    if (!c) return;
    const pool = (c.lines && c.lines[event]) || [];
    if (!pool.length) return;
    const now = Date.now();
    // 避免刷屏：同一类事件 6 秒内只出一次
    if (!force && charaSay._last && charaSay._last.event === event && now - charaSay._last.at < 6000) return;
    charaSay._last = { event: event, at: now };
    let line = pool[Math.floor(Math.random() * pool.length)];
    if (line === lastCharaLine && pool.length > 1) {
      line = pool[(pool.indexOf(line) + 1) % pool.length];
    }
    lastCharaLine = line;
    $("#charaLine").textContent = line;
    const b = $("#charaBubble");
    b.classList.remove("say");
    void b.offsetWidth;
    b.classList.add("say");
  }


  const CHARA_TIERS = ["", "初対面", "顔知り", "仲間", "相棒"];

  function renderBond() {
    const c = currentChar();
    if (!c) return;
    const s2 = S.charaState(c.id);
    const fill = $("#charaMeterFill");
    const tier = $("#charaTier");
    if (fill) fill.style.width = Math.max(2, Math.min(100, s2.aff || 0)) + "%";
    if (tier) tier.textContent = (CHARA_TIERS[s2.tier || 1] || "初対面") + " · " + (s2.aff || 0);
  }

  // 直接让角色说一句（不等概率池）
  function charaSpeak(text, force) {
    if (!text) return;
    const now = Date.now();
    if (!force && charaSpeak._t && now - charaSpeak._t < 4000) return;
    charaSpeak._t = now;
    lastCharaLine = text;
    $("#charaLine").textContent = text;
    const b = $("#charaBubble");
    b.classList.remove("say");
    void b.offsetWidth;
    b.classList.add("say");
  }

  // 答题后加/减好感，升级时角色说羁绊台词
  function bumpChara(ok) {
    const c = currentChar();
    if (!c) return;
    const r = S.charaBump(c.id, ok);
    renderBond();
    if (r.upgraded) {
      const bond = (c.bond || [])[r.tier] || "";
      charaSpeak(bond, true);
      toast(c.name + " 和你更熟了：" + (CHARA_TIERS[r.tier] || ""));
    }
  }

  // 故事生成后，角色点评一句
  function storyComment(story) {
    const c = currentChar();
    if (!c) return "";
    const n = (story.words || []).length;
    const th = story.themeName || "";
    const map = {
      bocchi: "「" + th + "」…" + n + "語、書いてみました…",
      nijika: th + "のお話できたよ！" + n + "語入り！",
      ryo: th + "か。" + n + "語、無駄なく入れた",
      kita: th + "のお話だよ！" + n + "語ぜんぶ入ってる！",
    };
    return map[c.id] || th + "・" + n + "語";
  }

  function openCharaView(c) {
    if (!c) return;
    $("#cvName").textContent = c.name;
    $("#cvTag").textContent = c.tag || "";
    const img = $("#cvImg");
    img.src = "assets/characters/" + c.id + "_full.png";
    img.onerror = () => { img.alt = "（立绘文件缺失）"; };
    $("#charaView").classList.remove("hidden");
  }

  function renderCompanion() {
    const c = currentChar();
    if (!c) return;
    paintCompanion(c);
    renderBond();
    charaSay("greet", true);
  }

  function renderCharaPicker() {
    const box = $("#charaPicker");
    if (!box) return;
    box.innerHTML = "";
    const cur = currentChar();
    for (const c of charList()) {
      const chip = document.createElement("button");
      chip.classList.add("chara-chip");
      if (cur && c.id === cur.id) chip.classList.add("on");
      const aff = S.charaState(c.id).aff || 0;
      chip.innerHTML = '<span class="dot" style="background:linear-gradient(135deg,' + c.color + "," + c.color2 + ')"></span>' +
        '<span>' + esc(c.short) + '</span>' +
        '<span class="chara-tag">' + esc(c.tag) + ' · 好感 ' + aff + '</span>';
      chip.onclick = () => {
        st().settings.charId = c.id;
        S.save();
        renderCompanion();
        renderCharaPicker();
        toast("陪学角色换成「" + c.name + "」");
      };
      box.appendChild(chip);
    }
  }

  function cycleChar() {
    const list = charList();
    if (!list.length) return;
    const cur = currentChar();
    const i = cur ? list.findIndex((c) => c.id === cur.id) : -1;
    const next = list[(i + 1) % list.length];
    st().settings.charId = next.id;
    S.save();
    paintCompanion(next);
    lastCharaLine = "";
    charaSay("greet", true);
  }



  /* ================= 例句悬停释义 ================= */
  let hoverTimer = null;

  function showHoverTip(surface, rect) {
    const tip = $("#hoverTip");
    if (!tip || !surface) return;
    let entry = S.dict().get(surface) || null;
    let infl = null;
    if (!entry) {
      const r = C.deinflect(surface, S.dict());
      if (r) { entry = r.entry; infl = r; }
    }
    if (!entry) {
      tip.innerHTML = '<span class="hw">' + esc(surface) + '</span><div class="hz">未收录（可点开补录）</div>';
    } else {
      tip.innerHTML = '<span class="hw">' + esc(entry.w || surface) + '</span>' +
        '<span class="hk">' + esc(entry.k || "") + '</span>' +
        (entry.level ? ' <span class="lv">N' + entry.level + "</span>" : "") +
        '<div class="hz">' + esc(entry.zh || "") + "</div>" +
        (infl && infl.form ? '<div class="hz">原形：' + esc(infl.base) + "（" + esc(infl.form) + "）</div>" : "");
    }
    tip.classList.remove("hidden");
    const pad = 10;
    const w = tip.offsetWidth || 200;
    const hh = tip.offsetHeight || 70;
    let left = rect.left;
    let top = rect.bottom + 8;
    if (left + w + pad > window.innerWidth) left = window.innerWidth - w - pad;
    if (top + hh + pad > window.innerHeight) top = Math.max(pad, rect.top - hh - 8);
    tip.style.left = Math.max(pad, left) + "px";
    tip.style.top = Math.max(pad, top) + "px";
  }

  function hideHoverTip() {
    const tip = $("#hoverTip");
    if (tip) tip.classList.add("hidden");
  }

  // 给例句容器挂上「悬停显示、移开隐藏」
  function bindHoverTokens(el) {
    if (!el) return;
    el.onmouseover = (ev) => {
      const tok = ev.target && ev.target.closest ? ev.target.closest(".tok") : null;
      if (!tok) return;
      clearTimeout(hoverTimer);
      const rect = tok.getBoundingClientRect ? tok.getBoundingClientRect() : { left: 20, top: 100, bottom: 120 };
      showHoverTip(tok.dataset.s, rect);
    };
    el.onmouseout = (ev) => {
      const tok = ev.target && ev.target.closest ? ev.target.closest(".tok") : null;
      if (!tok) return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(hideHoverTip, 80);
    };
  }

  // 例句专用：已知词靠悬停看释义，未收录词点一下才弹补录
  function isTouchUI() {
    const root = document.documentElement;
    if (root && root.classList && root.classList.contains) {
      if (root.classList.contains("touch")) return true;
    }
    return !!(window.__JP_IOS__ && window.__JP_IOS__.isTouch);
  }

  function bindExampleTokens(el) {
    if (!el) return;
    bindHoverTokens(el);
    el.onclick = (ev) => {
      const tok = ev.target && ev.target.closest ? ev.target.closest(".tok") : null;
      if (!tok) return;
      const surface = tok.dataset.s;
      const known = S.dict().has(surface) || !!C.deinflect(surface, S.dict());

      // 触屏没有 hover：点一下就在指头附近显示释义
      if (isTouchUI()) {
        const rect = tok.getBoundingClientRect ? tok.getBoundingClientRect() : null;
        if (rect) {
          showHoverTip(surface, rect);
          clearTimeout(el._tapTipTimer);
          el._tapTipTimer = setTimeout(hideHoverTip, 2600);
        }
        if (!known) openWordPop(surface, tok);
        return;
      }

      if (known) return; // 桌面：已知词只用悬停
      if (ev.stopPropagation) ev.stopPropagation();
      openWordPop(surface, tok);
    };
  }

  /* ================= 反馈 / 提需求 ================= */
  function openFeedback() {
    $("#fbModal").classList.remove("hidden");
    $("#fbText").value = "";
    $("#fbResult").classList.add("hidden");
    $("#fbHint").textContent = "";
    setTimeout(() => $("#fbText").focus(), 60);
    checkServerStatus();
  }

  function serverBase() {
    const s = (st().settings.serverUrl || "").trim();
    if (s) return s.replace(/\/$/, "");
    return location.protocol.startsWith("http") ? location.origin : "";
  }

  async function checkServerStatus() {
    const el = $("#fbServer");
    if (!el) return false;
    const base = serverBase();
    if (!base) {
      el.textContent = "服务器：未配置（离线模式）";
      el.className = "muted small";
      return false;
    }
    try {
      const ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
      const res = await fetch(base + "/api/health", { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
      if (timer) clearTimeout(timer);
      const d = await res.json();
      el.textContent = "服务器：🟢 在线 · 版本 " + (d.version || "?") + " · 待处理需求 " + (d.queue || 0);
      el.className = "small";
      el.style.color = "var(--ok)";
      return true;
    } catch (e) {
      el.textContent = "服务器：⚪ 未开启（只用本地记录）";
      el.className = "muted small";
      el.style.color = "";
      return false;
    }
  }

  async function sendToServer(payload) {
    const base = serverBase();
    if (!base) return false;
    const headers = { "Content-Type": "application/json" };
    const token = (st().settings.serverToken || "").trim();
    if (token) headers["X-JP-Token"] = token;
    try {
      const res = await fetch(base + "/api/feedback", {
        method: "POST", headers, body: JSON.stringify(payload),
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  }

  function submitFeedback() {
    const text = $("#fbText").value.trim();
    const type = $("#fbType").value;
    if (!text) { toast("先写点内容"); return; }
    const history = S.listFeedback().map((x) => ({ text: x.text }));
    const ev = window.JPFeedback.evaluate(text, { type: type, history: history });
    S.addFeedback({
      text: text, type: type, score: ev.score, verdict: ev.verdict,
      category: ev.category, reason: ev.reason, chosen: null,
    });
    currentFeedback = { text: text, ev: ev, option: null };
    renderFeedbackResult(ev, text);
    if ($("#fbSend") && $("#fbSend").checked) {
      sendToServer({ text: text, type: type, score: ev.score, verdict: ev.verdict }).then((ok) => {
        toast(ok ? "已提交到服务器" : "服务器未响应，已存本地");
      });
    }
    $("#fbHint").textContent = ev.verdict === "plan" ? "需求成立，选一个方案" : "已给出结论";
  }

  let currentFeedback = null;

  function renderFeedbackResult(ev, text) {
    const box = $("#fbResult");
    box.classList.remove("hidden");
    const color = ev.verdict === "reject" ? "var(--bad)" : ev.score >= 75 ? "var(--ok)" : "var(--warn)";
    let html = '<div class="fb-score"><b style="color:' + color + '">' + ev.score + '</b>' +
      '<div class="fb-bar"><i style="width:' + ev.score + '%"></i></div>' +
      '<span class="muted small">' + (ev.verdict === "reject" ? "不建议排期" : "可以排期") + "</span></div>" +
      '<div class="fb-verdict">' + esc(ev.reason) + "</div>";

    if (ev.verdict === "plan" && ev.options && ev.options.length) {
      html += '<div class="muted small" style="margin-top:8px">两种实现路线，选一个：</div>';
      ev.options.forEach((o, i) => {
        html += '<label class="fb-opt" data-opt="' + i + '"><b>' + esc(o.title) + "</b>" +
          '<div class="meta">投入 ' + esc(o.effort) + " · 风险 " + esc(o.risk) + "</div>" +
          '<div class="meta">' + esc(o.detail) + "</div></label>";
      });
      html += '<div class="row gap wrap" style="margin-top:8px"><button class="btn primary" id="fbConfirm" disabled>按所选方案生成需求单</button>' +
        '<button class="btn ghost" id="fbDownload" disabled>下载需求单</button></div>' +
        '<div class="fb-spec hidden" id="fbSpec"></div>';
    }
    box.innerHTML = html;

    if (ev.verdict === "plan") {
      const opts = box.querySelectorAll(".fb-opt");
      opts.forEach((el) => {
        el.onclick = () => {
          opts.forEach((x) => x.classList.remove("on"));
          el.classList.add("on");
          currentFeedback.option = ev.options[Number(el.dataset.opt)];
          $("#fbConfirm").disabled = false;
          $("#fbDownload").disabled = false;
          const spec = window.JPFeedback.buildSpec(text, currentFeedback.option);
          currentFeedback.spec = spec;
          const pre = $("#fbSpec");
          pre.classList.remove("hidden");
          pre.textContent = spec;
        };
      });
      $("#fbConfirm").onclick = () => confirmFeedback();
      $("#fbDownload").onclick = () => downloadSpec();
    }
  }

  function confirmFeedback() {
    if (!currentFeedback || !currentFeedback.option) { toast("先选一个方案"); return; }
    const rec = S.listFeedback()[0];
    if (rec) {
      rec.chosen = currentFeedback.option.id;
      rec.status = "已确认";
      S.save();
    }
    toast("已确认方案：" + currentFeedback.option.title);
    downloadSpec();
  }

  function downloadSpec() {
    if (!currentFeedback || !currentFeedback.spec) return;
    const blob = new Blob([currentFeedback.spec], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "需求单-" + howDate() + ".md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast("需求单已下载，可交给开发者执行");
  }

  function howDate() {
    const d = new Date();
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
  }

  /* ================= 版本与更新 ================= */
  const APP_VER = (window.JPVersion && window.JPVersion.version) || "0.0.0";
  let updateData = null;

  function cmpVer(a, b) {
    const pa = String(a).split(".").map((x) => parseInt(x, 10) || 0);
    const pb = String(b).split(".").map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }

  function renderUpdateNotes(data) {
    const box = $("#updNotes");
    if (!box) return;
    box.innerHTML = "";
    if (!data || !(data.notes || []).length) { box.textContent = "暂无更新说明"; return; }
    const ul = document.createElement("ul");
    for (const n of data.notes) {
      const li = document.createElement("li");
      li.textContent = n;
      ul.appendChild(li);
    }
    box.appendChild(ul);
  }

  async function checkUpdates(silent) {
    const hint = $("#updHint");
    if (hint && !silent) hint.textContent = "检查中…";
    try {
      const res = await fetch("updates.json?t=" + Date.now(), { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      updateData = data;
      try { localStorage.setItem("jp-update-last", String(Date.now())); } catch (e) { /* ignore */ }
      renderUpdateNotes(data);
      if (cmpVer(data.latest, APP_VER) > 0) {
        if (hint) hint.textContent = "发现新版本 " + data.latest;
        $("#btnApplyUpdate").classList.remove("hidden");
        if (silent) toast("有新版本 " + data.latest + "，可在设置里更新");
      } else if (hint) {
        hint.textContent = "已是最新（" + APP_VER + "）";
        $("#btnApplyUpdate").classList.add("hidden");
      }
    } catch (e) {
      if (hint && !silent) hint.textContent = "检查失败：" + e.message + "（file:// 下无法检查）";
    }
  }

  async function applyUpdate() {
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if (window.caches) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch (e) { /* ignore */ }
    location.reload();
  }

  function initUpdateCheck() {
    if ($("#verNow")) $("#verNow").textContent = APP_VER + (window.JPVersion ? "（" + window.JPVersion.build + "）" : "");
    renderUpdateNotes(null);
    let last = 0;
    try { last = Number(localStorage.getItem("jp-update-last") || 0); } catch (e) { last = 0; }
    // 一天三次 ≈ 每 8 小时一次
    if (Date.now() - last > 8 * 3600 * 1000) {
      setTimeout(() => checkUpdates(true), 1500);
    }
  }

  /* ================= 查词 ================= */
  function openDict() {
    $("#dictModal").classList.remove("hidden");
    $("#dictInput").value = "";
    $("#dictDetail").classList.add("hidden");
    renderDictResults("");
    setTimeout(() => $("#dictInput").focus(), 50);
  }

  function renderDictResults(q) {
    const box = $("#dictResults");
    if (!box) return;
    box.innerHTML = "";
    // 模糊搜索 + top-30：按相关度排序，弱模糊项会被过滤
    const hits = C.searchVocab(S.wordBank(), q, { topK: 30 });
    if (!hits.length) {
      box.innerHTML = '<p class="muted small">没有找到。试试汉字 / 假名 / 罗马字，或去掉一个假名再搜。</p>';
      return;
    }
    const head = document.createElement("p");
    head.className = "muted small";
    head.textContent = (String(q || "").trim() ? "相关度前 " : "先看看这些（") + hits.length + " 条" + (String(q || "").trim() ? "" : "）");
    box.appendChild(head);
    for (const hit of hits) {
      const v = hit.entry;
      const row = document.createElement("div");
      row.classList.add("dict-item");
      row.innerHTML = '<span class="dw">' + esc(v.w) + '</span>' +
        '<span class="dk">' + esc(v.k) + '</span>' +
        '<span class="lv">N' + esc(v.level) + '</span>' +
        '<span class="dz">' + esc(v.zh) + "</span>" +
        (hit.fuzzy ? '<span class="lv" title="模糊匹配">≈</span>' : "");
      row.onclick = () => renderDictDetail(v);
      box.appendChild(row);
    }
  }

  function renderDictDetail(v) {
    const box = $("#dictDetail");
    if (!box) return;
    box.classList.remove("hidden");
    box.innerHTML =
      "<h4>" + esc(v.w) + "　<span class='dk'>" + esc(v.k) + "</span></h4>" +
      '<div class="row gap wrap"><span class="level-badge">N' + esc(v.level) + "</span>" +
      '<span class="muted small">' + esc(v.pos || "") + "</span></div>" +
      '<p class="explain">' + esc(v.zh) + "</p>" +
      (v.ex ? '<div class="dict-ex"><div class="jp">' + tokenHtml(v.ex) + "</div>" +
        (v.exZh ? '<div class="muted small">' + esc(v.exZh) + "</div>" : "") + "</div>" : "");
    bindExampleTokens(box);
    const actions = document.createElement("div");
    actions.className = "row gap wrap";
    actions.style.marginTop = "10px";
    const add = document.createElement("button");
    add.className = "btn";
    add.textContent = "加入生词本";
    add.onclick = () => {
      try {
        S.addWord({ w: v.w, k: v.k, zh: v.zh, pos: v.pos || "自建", level: v.level });
        toast("已加入生词本：" + v.w);
        refreshVocabStats();
      } catch (e) { toast(e.message); }
    };
    const gram = document.createElement("button");
    gram.className = "btn ghost";
    gram.textContent = "查相关语法";
    gram.onclick = () => {
      $("#dictModal").classList.add("hidden");
      switchTab("grammar");
      $("#gSearch").value = v.w;
      renderGrammarList(v.w);
    };
    actions.appendChild(add);
    actions.appendChild(gram);
    box.appendChild(actions);
  }

  /* ================= 故事生成 ================= */
  const storyState = { draft: null, busy: false };

  function storyThemeOptions() {
    const prefs = S.storyPrefs();
    const blocked = new Set(prefs.blocked || []);
    const sel = $("#stTheme");
    sel.innerHTML = "";
    const auto = document.createElement("option");
    auto.value = "auto";
    auto.textContent = "自动（按喜好选）";
    sel.appendChild(auto);
    for (const t of window.JPStory.THEMES) {
      const o = document.createElement("option");
      o.value = t.id;
      o.textContent = t.name + (blocked.has(t.id) ? "（已拉黑）" : "");
      if (blocked.has(t.id)) o.disabled = true;
      sel.appendChild(o);
    }
    sel.value = st().settings.storyTheme || "auto";
    if (sel.value !== "auto" && blocked.has(sel.value)) sel.value = "auto";
  }

  function openStoryModal() {
    storyThemeOptions();
    $("#stCount").value = String(st().settings.storyCount || 10);
    $("#stZh").checked = st().settings.storyZh !== false;
    const ai = st().settings.ai || {};
    const canAI = !!(ai.enabled && ai.key && ai.endpoint);
    $("#stAI").checked = !!(st().settings.storyAI && canAI);
    $("#stAI").disabled = !canAI;
    $("#stHint").textContent = canAI
      ? "用 AI 写会更自然；生成时会把「主题 + 选中的词」发送到你配置的接口。"
      : "未配置 AI 接口，将用本地模板生成（语法正确、情节简单）。";
    $("#stPreview").classList.add("hidden");
    $("#stReasons").classList.add("hidden");
    $("#storyModal").classList.remove("hidden");
    return generateStory();
  }

  function storyBank() {
    return S.vocabInLevels(st().settings.levels);
  }

  function renderStoryPreview(story) {
    storyState.draft = story;
    $("#stPreview").classList.remove("hidden");
    $("#stTitle").textContent = story.title;
    const words = story.words || [];
    const focus = (story.focus || []).join("、") || "—";
    $("#stCoverage").textContent = words.length + " 词 · 重点复现：" + focus + " · 来源：" + (story.source === "ai" ? "AI" : "模板");
    const zh = $("#stZh").checked;
    $("#stText").value = story.lines.map((l) => (zh && l.zh ? l.ja + " ｜ " + l.zh : l.ja)).join("\n");
  }

  async function generateStory(forceTheme) {
    if (storyState.busy) return;
    storyState.busy = true;
    try {
      const count = Number($("#stCount").value) || 10;
      const themeId = forceTheme || $("#stTheme").value;
      const theme = themeId === "auto" ? null : window.JPStory.THEMES.find((t) => t.id === themeId);
      const opts = {
        count: count,
        theme: theme,
        exclude: S.storyPrefs().exclude || [],
        prefs: S.storyPrefs(),
      };
      let story = window.JPStory.buildStory(storyBank(), st().cards, opts);
      if (!story) { toast("能用的词太少，先去背几个词再来"); return; }
      if ($("#stAI").checked && !$("#stAI").disabled) {
        toast("AI 生成中…");
        try {
          const ai = await aiWriteStory(story);
          if (ai) story = ai;
        } catch (e) {
          toast("AI 不可用，已用模板生成");
        }
      }
      st().settings.storyCount = count;
      st().settings.storyTheme = themeId;
      st().settings.storyAI = $("#stAI").checked;
      st().settings.storyZh = $("#stZh").checked;
      S.save();
      renderStoryPreview(story);
      charaSay("story", true);
      charaSpeak(storyComment(story), true);
      S.rememberStoryWords((story.words || []).map((w) => w.id));
    } finally {
      storyState.busy = false;
    }
  }

  // AI 模式：让模型用指定词写 8–12 句，每行「日文 ｜ 中文」
  async function aiWriteStory(base) {
    const cfg = st().settings.ai;
    const words = (base.words || []).map((w) => w.w + "（" + w.k + "）：" + w.zh).join("；");
    const level = Math.max.apply(null, st().settings.levels || [5]);
    const prompt = [
      "请用下面这些日语词写一篇 8–12 句的短文，主题「" + base.themeName + "」，难度 JLPT N" + level + " 左右。",
      "每个词至少出现一次，句子自然连贯，不要列清单。",
      "每行一句，格式：日文句子 ｜ 中文翻译。",
      "词表：" + words,
    ].join("\n");
    const res = await fetch(cfg.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.key },
      body: JSON.stringify({
        model: cfg.model || "gpt-4o-mini",
        temperature: 0.8,
        messages: [
          { role: "system", content: "你是日语教师，擅长用指定单词写短小而连贯的日语文章。" },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const text = (((data.choices || [])[0] || {}).message || {}).content || "";
    const lines = text
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => {
        const parts = x.split(/[｜|]/);
        return { ja: (parts[0] || "").trim(), zh: (parts[1] || "").trim(), words: [] };
      })
      .filter((l) => /[\u3040-\u30ff]/.test(l.ja));
    if (lines.length < 4) throw new Error("AI 输出不可用");
    return Object.assign({}, base, { lines: lines, source: "ai", title: "【故事】" + base.themeName + "（AI）" });
  }

  function parseStoryDraft() {
    const raw = $("#stText").value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    return raw
      .map((x) => {
        const parts = x.split(/[｜|]/);
        return { ja: (parts[0] || "").trim(), zh: (parts[1] || "").trim(), words: [] };
      })
      .filter((l) => l.ja);
  }

  function saveStoryDraft() {
    const d = storyState.draft;
    if (!d) { toast("先生成一篇"); return; }
    const lines = parseStoryDraft();
    if (lines.length < 2) { toast("内容太少"); return; }
    const story = Object.assign({}, d, { lines: lines });
    S.saveStory(story);
    S.rememberStoryWords((d.words || []).map((w) => w.id));
    $("#storyModal").classList.add("hidden");
    renderReadingList();
    toast("已保存《" + story.title + "》，共 " + lines.length + " 句");
  }

  function rateStory(thumb) {
    const d = storyState.draft;
    if (!d) return;
    if (thumb > 0) {
      S.rateStory(d.theme, 1, "");
      $("#stReasons").classList.add("hidden");
      toast("已记录 👍 之后会多写这类主题");
      return;
    }
    $("#stReasons").classList.remove("hidden");
  }

  function rateStoryReason(reason) {
    const d = storyState.draft;
    if (!d) return;
    S.rateStory(d.theme, -1, reason);
    $("#stReasons").classList.add("hidden");
    if (reason === "主题不感兴趣") {
      S.blockTheme(d.theme);
      toast("已拉黑这个主题，换一篇不同类型的");
      generateStory();
      return;
    }
    toast("已记录 👎 会调整难度");
  }

  function renderStoryPrefs() {
    const box = $("#storyPrefsList");
    if (!box) return;
    box.innerHTML = "";
    const stats = S.storyThemeStats();
    stats.forEach((t) => {
      const row = document.createElement("div");
      row.classList.add("story-pref-row");
      row.innerHTML = '<span class="sp-name">' + esc(t.name) + '</span>' +
        '<span class="sp-num">👍 ' + t.like + '</span>' +
        '<span class="sp-num">👎 ' + t.dislike + '</span>';
      const btn = document.createElement("button");
      btn.classList.add("btn", "ghost", "small");
      btn.textContent = t.blocked ? "取消拉黑" : "拉黑";
      btn.onclick = () => {
        if (t.blocked) S.unblockTheme(t.id); else S.blockTheme(t.id);
        renderStoryPrefs();
      };
      row.appendChild(btn);
      box.appendChild(row);
    });
  }


  /* ================= 逐句语法 ================= */

  /* 这一行的中文译文：逐句对齐 → 全篇逐句 → 整段 → 整篇 → 逐词兜底 */
  function lineTranslation(r, idx, line) {
    const out = { zh: "", pairs: [] };
    if (!r) return out;

    // 1) 导入时逐句对齐的译文
    if (Array.isArray(r.lineZh) && r.lineZh[idx]) {
      out.zh = r.lineZh[idx];
      return out;
    }
    if (!r.zh) return out;

    // 2) 全篇按句切分对齐（内置文章常见：多段日文 + 一整段译文）
    try {
      const jaAll = [];
      (r.lines || []).forEach((ln, i) => {
        C.splitSentences(ln).forEach((s) => jaAll.push({ line: i, text: s }));
      });
      const zhAll = C.splitSentences(String(r.zh));
      if (jaAll.length === zhAll.length && jaAll.length) {
        const mine = jaAll.map((x, k) => ({ ja: x, zh: zhAll[k] })).filter((x) => x.ja.line === idx);
        if (mine.length === 1) {
          out.zh = mine[0].zh;
        } else if (mine.length > 1) {
          out.pairs = mine.map((x) => ({ ja: x.ja.text, zh: x.zh }));
          out.zh = mine.map((x) => x.zh).join("");
        }
        if (out.zh) return out;
      }
    } catch (e) { /* ignore */ }

    // 3) 按段落对齐
    const paras = String(r.zh).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    let para = "";
    if (paras.length === (r.lines || []).length) para = paras[idx] || "";
    else if (paras.length === 1) para = paras[0];
    if (!para) return out;
    out.zh = para;

    // 4) 一行里多句时，尝试逐句对照
    try {
      const jaParts = C.splitSentences(line);
      const zhParts = C.splitSentences(para);
      if (jaParts.length > 1 && jaParts.length === zhParts.length) {
        out.pairs = jaParts.map((ja, k) => ({ ja: ja, zh: zhParts[k] }));
      }
    } catch (e) { /* ignore */ }
    return out;
  }

  /* 没有译文时的兜底：逐词释义 */
  function tokenGloss(line) {
    const dict = S.dict();
    const parts = [];
    for (const t of C.segment(line, dict)) {
      if (!t.known) continue;
      const zh = t.entry && t.entry.zh ? t.entry.zh : "";
      if (!zh) continue;
      parts.push(t.text + "（" + zh.split(/[；;]/)[0] + "）");
    }
    return parts.slice(0, 14).join(" · ");
  }

  function toggleGrammar(row, line, lineIdx) {
    const next = row.nextElementSibling;
    if (next && next.classList && next.classList.contains("gram-panel")) {
      next.remove();
      return;
    }
    const res = C.analyzeSentence(line, S.dict(), window.JPGrammarPatterns || []);
    const box = document.createElement("div");
    box.classList.add("gram-panel");
    const pats = res.patterns.length
      ? res.patterns.map((p) => `<li><b>${esc(p.name)}</b>${p.level ? ` <span class="lv">${p.level}</span>` : ""}：${esc(p.explain)}</li>`).join("")
      : `<li class="muted">规则库里没匹配到句型；可参考下面的助词与谓语形态。</li>`;
    const parts = res.particles.length
      ? res.particles.map((p) => `<li><b>${esc(p.p)}</b>（${esc(p.role)}）${p.before ? `　前面是「${esc(p.before)}」` : ""}</li>`).join("")
      : `<li class="muted">这句没有明显的格助词。</li>`;
    const forms = res.forms.length ? res.forms.join("、") : "未识别到明显的时态标记";

    const tr = lineTranslation(currentReading, lineIdx, line);
    let zhBlock = "";
    if (tr.pairs.length) {
      zhBlock = '<div class="gram-sec"><div class="gram-h">整句翻译</div><ul>' +
        tr.pairs.map((p) => '<li><span class="jp-inline">' + esc(p.ja) + '</span><br><span class="muted">' + esc(p.zh) + "</span></li>").join("") +
        "</ul></div>";
    } else if (tr.zh) {
      zhBlock = '<div class="gram-sec"><div class="gram-h">整句翻译</div><div>' + esc(tr.zh) + "</div></div>";
    } else {
      const gloss = tokenGloss(line);
      zhBlock = '<div class="gram-sec"><div class="gram-h">整句翻译</div>' +
        '<div class="muted">这篇没有配译文。</div>' +
        (gloss ? '<div class="muted small" style="margin-top:4px">词义参考：' + esc(gloss) + "</div>" : "") +
        "</div>";
    }

    box.innerHTML = zhBlock + `
      <div class="gram-sec"><div class="gram-h">句型</div><ul>${pats}</ul></div>
      <div class="gram-sec"><div class="gram-h">助词</div><ul>${parts}</ul></div>
      <div class="gram-sec"><div class="gram-h">谓语形态</div><div>${esc(forms)}</div></div>
      <div class="gram-sec"><div class="gram-h">词</div><div class="gram-tokens">${
        res.tokens.filter((t) => t.known).map((t) => `<span class="tok" data-s="${esc(t.text)}">${esc(t.text)}</span>`).join(" ")
      }</div></div>`;
    box.onclick = (e) => {
      const tok = e.target.closest(".tok");
      if (tok) openWordPop(tok.dataset.s, tok);
    };
    row.parentNode.insertBefore(box, row.nextSibling);
  }


  /* ---- 管理课文（删除自建文章） ---- */
  function deleteReadingById(id, title) {
    const ok = typeof confirm === "function"
      ? confirm("删除《" + title + "》？\n删了就找不回来，删前可在设置里导出备份。")
      : true;
    if (!ok) return false;
    S.removeReading(id);
    if (currentReading && currentReading.id === id) {
      currentReading = null;
      $("#reader").classList.add("hidden");
    }
    renderReadingList();
    renderManageList();
    toast("已删除《" + title + "》");
    return true;
  }

  function readingRow(r, action) {
    const row = document.createElement("div");
    row.className = "item";
    row.style.position = "relative";
    const tag = r.custom ? "我的" : "内置";
    row.innerHTML = '<h4>' + esc(r.title) + ' <span class="tag">' + tag + '</span></h4>' +
      '<div class="meta">' + (r.level || "自建") + " · " + (r.lines || []).length + " 句</div>";
    const btn = document.createElement("button");
    btn.className = "btn ghost small del-reading" + (action === "delete" ? " danger" : "");
    btn.textContent = action === "delete" ? "删除" : action === "hide" ? "隐藏" : "恢复";
    btn.onclick = (e) => {
      e.stopPropagation();
      if (action === "delete") {
        deleteReadingById(r.id, r.title);
      } else if (action === "hide") {
        const ok = typeof confirm === "function" ? confirm("隐藏《" + r.title + "》？\n隐藏后列表里不再显示，可以随时恢复。") : true;
        if (!ok) return;
        S.hideReading(r.id);
        renderReadingList();
        renderManageList();
        toast("已隐藏《" + r.title + "》，可在「已隐藏」里恢复");
      } else {
        S.unhideReading(r.id);
        renderReadingList();
        renderManageList();
        toast("已恢复《" + r.title + "》");
      }
    };
    row.appendChild(btn);
    row.onclick = () => {
      $("#manageModal").classList.add("hidden");
      const fresh = S.readingsAll().find((x) => x.id === r.id);
      if (fresh) openReading(fresh);
    };
    return row;
  }

  function renderManageList() {
    const box = $("#manageList");
    if (!box) return;
    box.innerHTML = "";

    const all = S.allReadings();
    const hidden = S.hiddenReadings();
    const visible = all.filter((r) => !S.isHidden(r.id));

    const h1 = document.createElement("p");
    h1.className = "muted small";
    h1.textContent = "全部课文（" + visible.length + "）";
    box.appendChild(h1);

    if (!visible.length) {
      const p = document.createElement("p");
      p.className = "muted small";
      p.textContent = "没有课文了。";
      box.appendChild(p);
    }
    visible.forEach((r) => box.appendChild(readingRow(r, r.custom ? "delete" : "hide")));

    if (hidden.length) {
      const h2 = document.createElement("p");
      h2.className = "muted small";
      h2.style.marginTop = "14px";
      h2.textContent = "已隐藏（" + hidden.length + "）";
      box.appendChild(h2);
      hidden.forEach((r) => box.appendChild(readingRow(r, "restore")));
    }
  }

  function openManage() {
    $("#manageModal").classList.remove("hidden");
    renderManageList();
  }

  /* ================= 粘贴导入 ================= */
  function importSentences() {
    return C.splitSentences($("#imText").value);
  }

  function refreshImportPreview() {
    const n = importSentences().length;
    $("#imPreview").textContent = n ? `已切出 ${n} 句` : "还没有内容";
    return n;
  }

  function openImport() {
    $("#imName").value = "";
    $("#imText").value = "";
    $("#imZh").value = "";
    refreshImportPreview();
    $("#importModal").classList.remove("hidden");
    setTimeout(() => $("#imText").focus(), 60);
  }

  function saveImport() {
    const lines = importSentences();
    if (!lines.length) { toast("先粘一段日语正文"); return; }
    const zhRaw = $("#imZh").value.trim();
    const zhLines = zhRaw ? zhRaw.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : [];
    const aligned = zhLines.length === lines.length && zhLines.length > 0;
    const title = $("#imName").value.trim() || lines[0].slice(0, 14);
    let reading;
    try {
      reading = S.addReading({ title, lines, zh: aligned ? "" : zhRaw, questions: [] });
    } catch (e) {
      toast(e.message);
      return;
    }
    if (aligned) {
      const target = st().userReadings.find((x) => x.id === reading.id);
      if (target) { target.lineZh = zhLines; S.save(); }
    }
    $("#importModal").classList.add("hidden");
    renderReadingList();
    const fresh = S.readingsAll().find((x) => x.id === reading.id);
    if (fresh) openReading(fresh);
    toast(`已导入 ${lines.length} 句，点句子右侧的「文」看语法`);
  }

  /* ================= 点词弹层 ================= */
  let popTarget = null;

  function openWordPop(surface, anchor) {
    let entry = S.dict().get(surface) || null;
    let infl = null;
    if (!entry) {
      const r = C.deinflect(surface, S.dict());
      if (r) { entry = r.entry; infl = r; }
    }
    popTarget = { surface, entry };
    const pop = $("#wordPop");
    const particleRole = C.PARTICLE_ROLES[surface];
    $("#wpWord").textContent = surface;
    $("#wpKana").textContent = entry ? entry.k : (particleRole ? "助词" : "（词典里没有，可以自己补一条）");
    $("#wpZh").textContent = entry && entry.zh
      ? entry.zh
      : (particleRole ? particleRole : (entry ? "（词典只收了读音，释义待补）" : ""));
    const posText = entry ? [entry.pos, entry.level ? "N" + entry.level : "", entry.custom ? "自建" : ""].filter(Boolean).join(" · ") : "";
    $("#wpPos").textContent = infl && infl.form
      ? `原形：${infl.base}（${infl.form}）${posText ? " · " + posText : ""}`
      : posText;
    const wpEx = $("#wpEx");
    if (entry && entry.ex) {
      wpEx.innerHTML = '<div class="jp">' + tokenHtml(entry.ex) + "</div>" +
        (entry.exZh ? '<div class="zh muted small">' + esc(entry.exZh) + "</div>" : "");
      bindExampleTokens(wpEx);
    } else {
      wpEx.innerHTML = "";
    }
    $("#wpEx").classList.toggle("hidden", !(entry && entry.ex));

    // 相关语法：例句里出现这个词的语法点（内置语法库 + 手写要点）
    const normG = (s) => String(s || "").replace(/[～〜~\s]/g, "");
    const kanaChunk = /^[\u3040-\u309f\u30a0-\u30ffー]{1,6}$/.test(surface);
    const byPattern = kanaChunk
      ? S.grammarAll()
          .filter((g) => {
            const np = normG(g.pattern);
            const ns = normG(surface);
            // 单字助词只认「以它开头」的语法点，避免命中一大片
            return ns.length >= 2 ? np.includes(ns) : np.startsWith(ns);
          })
          .slice(0, 5)
      : [];
    const related = S.grammarAll()
      .filter((g) => (g.examples || []).some((e) => e.ja.includes(surface)))
      .slice(0, 4);
    const extra = (Data.grammar || [])
      .filter((g) => (g.examples || []).some((e) => e.ja.includes(surface)))
      .slice(0, 2);
    const seenG = new Set();
    const links = byPattern
      .concat(related)
      .filter((g) => { if (seenG.has(g.id)) return false; seenG.add(g.id); return true; })
      .map((g) => `<a href="#" class="g-link" data-g="${esc(g.id)}"><span class="lv">N${g.level}</span> ${esc(g.pattern)}</a>`)
      .concat(extra.map((g) => `<a href="#" class="g-link" data-g="${esc(g.id)}">${esc(g.title)}</a>`));
    $("#wpGrammar").innerHTML = links.length
      ? `<div class="pop-label">相关语法</div>` + links.join("")
      : `<div class="pop-label muted">没有直接关联的语法点</div>`;
    $$("#wpGrammar .g-link").forEach((a) => {
      a.onclick = (e) => {
        e.preventDefault();
        closeWordPop();
        switchTab("grammar");
        openGrammarById(a.dataset.g);
      };
    });

    const actions = $("#wpActions");
    actions.innerHTML = "";
    const addBtn = (label, cls, fn) => {
      const b = document.createElement("button");
      b.className = "btn " + (cls || "");
      b.textContent = label;
      b.onclick = fn;
      actions.appendChild(b);
    };

    if (kanaChunk) {
      addBtn("在语法库中搜索「" + surface + "」", "ghost", () => {
        closeWordPop();
        switchTab("grammar");
        $("#gSearch").value = surface;
        renderGrammarList(surface);
      });
    }

    if (!entry || !entry.zh) {
      addBtn(entry ? "补释义并加入生词本" : "补一条并加入生词本", "primary", () => {
        closeWordPop();
        openEditorForWord(surface);
      });
    } else {
      const hasCard = !!st().cards[entry.id];
      if (!hasCard) addBtn("加入生词本并开始背", "primary", () => { ensureCard(entry); toast("已加入，下一轮会出现"); });
      if (entry.custom) addBtn("从生词本删除", "danger", () => { S.removeWord(entry.id); toast("已删除"); closeWordPop(); refreshVocabStats(); });
      addBtn("标记已掌握", "", () => { markMastered(entry); closeWordPop(); });
    }
    addBtn("朗读", "ghost", () => speak(entry ? entry.k : surface));

    pop.classList.remove("hidden");
    const rect = anchor.getBoundingClientRect();
    const w = 320;
    let left = rect.left + window.scrollX;
    left = Math.min(left, window.scrollX + window.innerWidth - w - 16);
    pop.style.left = Math.max(8, left) + "px";
    const h = pop.offsetHeight || 240;
    let top = rect.bottom + window.scrollY + 8;
    if (rect.bottom + h + 16 > window.innerHeight) {
      top = Math.max(window.scrollY + 8, rect.top + window.scrollY - h - 8);
    }
    pop.style.top = top + "px";
  }

  function closeWordPop() {
    $("#wordPop").classList.add("hidden");
    popTarget = null;
  }

  function ensureCard(entry) {
    if (!st().cards[entry.id]) {
      st().cards[entry.id] = C.newCardState(entry.id);
      S.save();
      refreshVocabStats();
    }
  }

  function markMastered(entry) {
    const now = Date.now();
    const card = C.newCardState(entry.id, now);
    card.reps = 3;
    card.intervalDays = 60;
    card.due = now + 60 * C.DAY;
    card.lastGrade = 2;
    st().cards[entry.id] = card;
    S.save();
    refreshVocabStats();
    toast("已标记掌握，60 天后再见");
  }

  /* 单词补录：复用课文编辑器？这里用 prompt 式轻量表单 */
  function openEditorForWord(surface) {
    const kana = prompt(`「${surface}」的假名读音？（例：がくせい）`, "");
    if (kana === null) return;
    const zh = prompt(`「${surface}」的中文意思？`, "");
    if (zh === null) return;
    try {
      S.addWord({ w: surface, k: kana.trim(), zh: zh.trim(), pos: "自建" });
      toast("已加入生词本");
      refreshVocabStats();
      if (currentReading) renderBody();
    } catch (e) {
      toast(e.message);
    }
  }

  /* ================= 课文编辑器 ================= */
  let editing = null;
  function openEditor(reading) {
    editing = reading || null;
    $("#edTitle").textContent = reading ? "编辑课文" : "新建课文";
    $("#edName").value = reading ? reading.title : "";
    $("#edLines").value = reading ? reading.lines.join("\n") : "";
    $("#edZh").value = reading ? reading.zh || "" : "";
    $("#editorModal").classList.remove("hidden");
    setTimeout(() => $("#edName").focus(), 50);
  }
  function saveEditor() {
    const fields = {
      title: $("#edName").value,
      lines: $("#edLines").value.split("\n"),
      zh: $("#edZh").value,
    };
    try {
      if (editing) {
        S.updateReading(editing.id, fields);
        toast("已保存");
        const fresh = S.readingsAll().find((r) => r.id === editing.id);
        $("#editorModal").classList.add("hidden");
        renderReadingList();
        if (fresh) openReading(fresh);
      } else {
        const r = S.addReading(fields);
        toast("课文已创建");
        $("#editorModal").classList.add("hidden");
        renderReadingList();
        openReading(r);
      }
    } catch (e) {
      toast(e.message);
    }
  }

  /* ================= 语法 ================= */
  const gs = { queue: [], idx: 0, revealed: false, ok: 0, total: 0, active: false };

  function renderGrammarChips() {
    const box = $("#gLevelChips");
    if (!box) return;
    const counts = S.grammarLevelCounts();
    box.innerHTML = "";
    LEVELS.forEach((lv) => {
      const on = st().settings.grammarLevels.includes(lv);
      const b = document.createElement("button");
      b.classList.add("chip-level");
      if (on) b.classList.add("on");
      b.textContent = "N" + lv + " " + (counts.get(lv) || 0);
      b.dataset.level = String(lv);
      b.onclick = () => toggleGrammarLevel(lv);
      box.appendChild(b);
    });
  }

  function toggleGrammarLevel(lv) {
    const s = st().settings;
    const i = s.grammarLevels.indexOf(lv);
    if (i >= 0) {
      if (s.grammarLevels.length === 1) { toast("至少留一个等级"); return; }
      s.grammarLevels.splice(i, 1);
    } else {
      s.grammarLevels.push(lv);
    }
    s.grammarLevels.sort((a, b) => b - a);
    S.save();
    renderGrammarChips();
    renderGrammarList($("#gSearch").value);
    refreshGrammarStats();
  }

  function refreshGrammarStats() {
    const sum = S.grammarSummary();
    const set = (id, v) => { const e = $(id); if (e) e.textContent = v; };
    set("#gDue", sum.due);
    set("#gLearned", sum.learned);
    set("#gTotalN", sum.total);
    set("#btnGReviewN", sum.due);
    set("#btnGNewN", sum.newLeft);
  }

  function grammarQuery(q) {
    const norm = (s) => String(s || "").replace(/[～〜~\s]/g, "");
    const aliases = window.JPGrammarAlias || {};
    return aliases[norm(q)] || q;
  }

  function grammarMatches(g, q) {
    if (!q) return true;
    q = grammarQuery(q);
    const norm = (s) => String(s || "").replace(/[～〜~\s]/g, "");
    if (norm(g.pattern).includes(norm(q))) return true;
    const hay = [g.pattern, g.explain, g.id]
      .concat((g.examples || []).map((e) => e.ja + e.zh))
      .concat(g.notes || [])
      .join(" ")
      .toLowerCase();
    return hay.includes(q.toLowerCase());
  }

  function renderGrammarList(filter) {
    const q = (filter || "").trim();
    const list = $("#grammarList");
    list.innerHTML = "";
    list.classList.remove("hidden");
    $("#grammarDetail").classList.add("hidden");
    $("#gStudy").classList.add("hidden");
    const items = S.grammarInLevels(st().settings.grammarLevels).filter((g) => grammarMatches(g, q));
    if (!items.length) {
      list.innerHTML = `<p class="muted">没有匹配「${esc(q)}」的语法点</p>`;
      return;
    }
    const head = document.createElement("p");
    head.className = "muted small";
    head.textContent = `共 ${items.length} 条 · 点击看讲解与例句`;
    list.appendChild(head);
    items.forEach((g) => {
      const card = st().cards["g:" + g.id];
      const el = document.createElement("div");
      el.classList.add("item");
      el.innerHTML = `<h4><span class="level-badge">N${g.level}</span> ${esc(g.pattern)}</h4>
        <div class="meta">${esc((g.explain || "").slice(0, 70))}${(g.explain || "").length > 70 ? "…" : ""}</div>
        ${card ? `<div class="meta small">复习 ${card.reps} 次 · 下次 ${new Date(card.due).toLocaleDateString("zh-CN")}</div>` : ""}`;
      el.onclick = () => openGrammarById(g.id);
      list.appendChild(el);
    });
  }

  function grammarExampleHtml(e) {
    return `<div class="ja">${tokenHtml(e.ja)}</div><div class="zh">${esc(e.zh || "")}</div>`;
  }

  function openGrammarById(id) {
    const g = S.grammarAll().find((x) => x.id === id);
    if (!g) return;
    switchTab("grammar");
    $("#grammarList").classList.add("hidden");
    $("#gStudy").classList.add("hidden");
    $("#grammarDetail").classList.remove("hidden");
    $("#gTitle").textContent = g.pattern;
    $("#gLevel").textContent = "N" + g.level;
    $("#gId").textContent = g.id + (st().cards["g:" + g.id] ? ` · 复习 ${st().cards["g:" + g.id].reps} 次` : " · 未学");
    $("#gPattern").textContent = g.pattern;
    $("#gExplain").textContent = g.explain;
    const box = $("#gExamples");
    box.innerHTML = "";
    (g.examples || []).forEach((e) => {
      const item = document.createElement("div");
      item.classList.add("example-item");
      const txt = document.createElement("div");
      txt.style.flex = "1";
      txt.innerHTML = grammarExampleHtml(e);
      bindExampleTokens(txt);
      const play = document.createElement("button");
      play.classList.add("icon-btn", "small");
      play.textContent = "🔊";
      play.setAttribute("aria-label", "朗读例句");
      play.onclick = () => speak(e.ja);
      item.appendChild(txt);
      item.appendChild(play);
      box.appendChild(item);
    });
    const contrastEl = $("#gContrast");
    if (contrastEl) {
      const table = window.JPContrast || {};
      const norm = (s) => String(s || "").replace(/[～〜~\s]/g, "");
      let text = "";
      const k = Object.keys(table).find((key) => norm(g.pattern).includes(norm(key)));
      if (k) text = table[k];
      if (!text) {
        // 没单条辨析就用所在关联组的「组辨析」
        for (const grp of window.JPGrammarGroups || []) {
          if ((grp.keys || []).some((key) => norm(g.pattern).includes(norm(key)))) {
            text = grp.contrast || "";
            break;
          }
        }
      }
      if (text) {
        contrastEl.classList.remove("hidden");
        contrastEl.textContent = "辨析：" + text;
      } else {
        contrastEl.classList.add("hidden");
      }
    }
    const notes = $("#gNotes");
    if ((g.notes || []).length) {
      notes.classList.remove("hidden");
      notes.textContent = "⚠ " + g.notes.join(" ／ ");
    } else {
      notes.classList.add("hidden");
    }
    const simWrap = $("#gSimilarWrap");
    const sim = $("#gSimilar");
    const related = S.grammarRelated(g);
    if (related.length) {
      simWrap.classList.remove("hidden");
      sim.innerHTML = related
        .map((r) => `<span class="g-link" data-id="${esc(r.id)}"><span class="lv">N${r.level}</span> ${esc(r.pattern)}</span>`)
        .join("　");
      sim.onclick = (ev) => {
        const t = ev.target.closest(".g-link");
        if (!t) return;
        openGrammarById(t.dataset.id);
      };
    } else {
      simWrap.classList.add("hidden");
    }
  }

  /* ---- 语法复习（SRS）---- */
  function buildGrammarQueue(kind) {
    const now = Date.now();
    const sel = S.grammarInLevels(st().settings.grammarLevels);
    const batch = Math.max(1, st().settings.grammarBatch || 20);
    const due = sel
      .filter((g) => st().cards["g:" + g.id] && C.isDue(st().cards["g:" + g.id], now))
      .sort((a, b) => st().cards["g:" + a.id].due - st().cards["g:" + b.id].due);
    const sum = S.grammarSummary();
    const fresh = sel.filter((g) => !st().cards["g:" + g.id]).slice(0, sum.newLeft);
    if (kind === "review") return due.slice(0, batch);
    if (kind === "new") return fresh.slice(0, batch);
    return due.concat(fresh).slice(0, batch);
  }

  function startGrammarStudy(kind) {
    const q = buildGrammarQueue(kind || "review");
    if (!q.length) {
      toast(kind === "new" ? "今天的语法新学额度用完了（设置里可改）" : "没有到期的语法点，可以学新的");
      return;
    }
    gs.queue = q;
    gs.idx = 0;
    gs.ok = 0;
    gs.total = 0;
    gs.active = true;
    $("#grammarList").classList.add("hidden");
    $("#grammarDetail").classList.add("hidden");
    $("#gStudy").classList.remove("hidden");
    showGrammarCard();
  }

  function showGrammarCard() {
    if (gs.idx >= gs.queue.length) { finishGrammar(); return; }
    const g = gs.queue[gs.idx];
    gs.revealed = false;
    $("#gStudyLevel").textContent = "N" + g.level;
    $("#gStudyIdx").textContent = `${gs.idx + 1} / ${gs.queue.length} · 记住 ${gs.ok}`;
    $("#gStudyPattern").textContent = g.pattern;
    $("#gStudyExplain").textContent = g.explain;
    const box = $("#gStudyExamples");
    box.innerHTML = "";
    (g.examples || []).slice(0, 2).forEach((e) => {
      const d = document.createElement("div");
      d.classList.add("example-item");
      d.innerHTML = grammarExampleHtml(e);
      box.appendChild(d);
    });
    $("#gStudyBack").classList.add("hidden");
    $("#gStudyGrades").classList.add("hidden");
    $("#gStudyReveal").classList.remove("hidden");
    refreshGrammarStats();
  }

  function revealGrammar() {
    if (gs.revealed) return;
    gs.revealed = true;
    $("#gStudyBack").classList.remove("hidden");
    $("#gStudyGrades").classList.remove("hidden");
    $("#gStudyReveal").classList.add("hidden");
  }

  function gradeGrammar(g, grade) {
    if (!gs.revealed) return;
    gs.total += 1;
    const ok = grade !== "again";
    if (ok) gs.ok += 1;
    S.gradeGrammar(g.id, grade);
    S.logReview(ok);
    gs.idx += 1;
    showGrammarCard();
  }

  function finishGrammar() {
    gs.active = false;
    const sum = S.grammarSummary();
    $("#gStudy").classList.add("hidden");
    $("#grammarList").classList.remove("hidden");
    renderGrammarList($("#gSearch").value);
    const head = document.createElement("p");
    head.className = "muted";
    head.textContent = `这一轮结束：${gs.total} 条，记住 ${gs.ok} 条。还剩到期 ${sum.due} 条，新学额度 ${sum.newLeft}。`;
    $("#grammarList").insertBefore(head, $("#grammarList").children[0] || null);
    refreshGrammarStats();
  }

  /* ================= 听力 ================= */
  const listen = { list: [], idx: 0, ok: 0, answered: false };
  function listeningAll() {
    const base = Data.listening.map((x) => Object.assign({ level: 5 }, x));
    const gen = (window.JPListeningWords || []).map((x) => Object.assign({ level: 5 }, x));
    return base.concat(gen);
  }

  function renderListening() {
    const f = $("#lFilter").value;
    const lv = ($("#lLevel") && $("#lLevel").value) || "all";
    listen.list = listeningAll().filter(
      (x) => (f === "all" || x.type === f) && (lv === "all" || String(x.level) === lv)
    );
    listen.idx = 0;
    listen.ok = 0;
    showListen();
  }
  function showListen() {
    const item = listen.list[listen.idx];
    listen.answered = false;
    $("#lFeedback").textContent = "";
    $("#lFeedback").className = "quiz-feedback";
    $("#lInput").value = "";
    $("#lInput").disabled = false;
    $("#btnListenCheck").disabled = false;
    $("#lHint").classList.add("hidden");
    $("#lIndex").textContent = listen.list.length ? `${listen.idx + 1}/${listen.list.length}` : "0/0";
    $("#lScore").textContent = listen.ok;
    if (item) setTimeout(() => speak(item.audio, parseFloat($("#lRate").value)), 150);
  }
  function checkListen() {
    const item = listen.list[listen.idx];
    if (!item || listen.answered) return;
    const res = C.checkDictation($("#lInput").value, { answer: item.answer });
    listen.answered = true;
    $("#lInput").disabled = true;
    $("#btnListenCheck").disabled = true;
    const fb = $("#lFeedback");
    if (res.ok) {
      listen.ok += 1;
      $("#lScore").textContent = listen.ok;
      fb.textContent = `✓ 正确：${item.audio}`;
      fb.className = "quiz-feedback ok";
    } else {
      fb.textContent = `✗ 正确答案：${item.audio}（${item.zh}）`;
      fb.className = "quiz-feedback no";
    }
    S.logReview(res.ok);
  }

  /* ================= 统计 ================= */
  function renderStats() {
    const tk = C.todayKey();
    const row = st().log[tk] || { reviews: 0, correct: 0 };
    $("#sToday").textContent = row.reviews;
    $("#sAccuracy").textContent = row.reviews ? Math.round((row.correct / row.reviews) * 100) + "%" : "—";
    $("#sLearned").textContent = Object.keys(st().cards).length;
    $("#sDue").textContent = S.summary().due;

    let streak = 0;
    const d = new Date();
    for (;;) {
      const key = C.todayKey(d.getTime());
      if (st().log[key] && st().log[key].reviews > 0) { streak += 1; d.setDate(d.getDate() - 1); }
      else break;
    }
    $("#sStreak").textContent = streak;

    const buckets = [0, 0, 0, 0, 0, 0, 0];
    const now = Date.now();
    Object.values(st().cards).forEach((c) => {
      const days = Math.floor((c.due - now) / C.DAY);
      if (days <= 0) buckets[0] += 1;
      else if (days < 7) buckets[days] += 1;
    });
    $("#sForecast").textContent = buckets.join(" / ");

    const book = $("#wordBook");
    book.innerHTML = "";
    if (!st().userWords.length) book.innerHTML = `<p class="muted small">还没有自建词。阅读时点不认识的词，或直接「补一条」就会进这里。</p>`;
    st().userWords.forEach((w) => {
      const rowEl = document.createElement("div");
      rowEl.className = "wordbook-row";
      rowEl.innerHTML = `<span class="wb-w">${esc(w.w)}</span><span class="wb-k">${esc(w.k)}</span><span class="wb-z">${esc(w.zh)}</span>`;
      const del = document.createElement("button");
      del.className = "btn ghost small";
      del.textContent = "删除";
      del.onclick = () => { S.removeWord(w.id); renderStats(); refreshVocabStats(); };
      rowEl.appendChild(del);
      book.appendChild(rowEl);
    });

    const lc = S.levelCounts();
    const levelText = [5, 4, 3, 2, 1].map((lv) => "N" + lv + " " + (lc.get(lv) || 0)).join(" · ");
    const docCount = (window.JPDocReadings || []).length;
    $("#contentSummary").textContent =
      `词库 ${levelText}（合计 ${S.wordBank().filter((v) => !v.custom).length}）` +
      ` · 语法 ${S.grammarAll().length} · 课文 ${S.readingsAll().length} 篇（其中文档生成 ${docCount}）` +
      ` · 听力 ${Data.listening.length} · 自建 ${st().userWords.length} 词 / ${st().userReadings.length} 篇`;
  }

  /* ================= 设置 ================= */
  function openSettings() {
    const s = st().settings;
    $("#setNewPerDay").value = s.newPerDay;
    $("#setBatch").value = s.batchSize || 40;
    $("#setGrammarPerDay").value = s.grammarPerDay === undefined ? 5 : s.grammarPerDay;
    renderStoryPrefs();
    renderCharaPicker();
    $("#setRate").value = s.rate;
    loadVoices();
    $("#setVoice").value = s.voiceURI || ($("#setVoice").options[0] || {}).value || "";
    $("#setAiOn").checked = !!s.ai.enabled;
    $("#setAiEndpoint").value = s.ai.endpoint || "";
    $("#setAiModel").value = s.ai.model || "";
    $("#setAiKey").value = s.ai.key || "";
    $("#setAsrEndpoint").value = s.ai.asrEndpoint || "";
    $("#setAsrModel").value = s.ai.asrModel || "";
    $("#setTtsEndpoint").value = s.ai.ttsEndpoint || "";
    $("#setTtsModel").value = s.ai.ttsModel || "";
    $("#setAzKey").value = s.azureKey || "";
    $("#setServerUrl").value = s.serverUrl || "";
    $("#setServerToken").value = s.serverToken || "";
    $("#setAzRegion").value = s.azureRegion || "";
    $("#settingsModal").classList.remove("hidden");
  }
  function saveSettings() {
    const s = st().settings;
    s.newPerDay = Math.max(0, Math.min(80, parseInt($("#setNewPerDay").value, 10) || 0));
    s.batchSize = Math.max(5, Math.min(200, parseInt($("#setBatch").value, 10) || 40));
    s.grammarPerDay = Math.max(0, Math.min(50, parseInt($("#setGrammarPerDay").value, 10) || 0));
    s.rate = parseFloat($("#setRate").value) || 0.9;
    s.voiceURI = $("#setVoice").value || "";
    s.ai = Object.assign({}, s.ai, {
      enabled: $("#setAiOn").checked,
      endpoint: $("#setAiEndpoint").value.trim(),
      model: $("#setAiModel").value.trim(),
      key: $("#setAiKey").value.trim(),
      asrEndpoint: $("#setAsrEndpoint").value.trim(),
      asrModel: $("#setAsrModel").value.trim(),
      ttsEndpoint: $("#setTtsEndpoint").value.trim(),
      ttsModel: $("#setTtsModel").value.trim(),
    });
    s.azureKey = $("#setAzKey").value.trim();
    s.serverUrl = $("#setServerUrl").value.trim();
    s.serverToken = $("#setServerToken").value.trim();
    s.azureRegion = $("#setAzRegion").value.trim();
    S.save();
    $("#settingsModal").classList.add("hidden");
    refreshVocabStats();
    toast("设置已保存");
  }

  /* ================= 绑定 ================= */
  function bind() {
    $$(".tab").forEach((t) => (t.onclick = () => switchTab(t.dataset.tab)));

    $("#btnStart").onclick = () => startStudy("mixed");
    $("#btnDict").onclick = openDict;
    $("#btnFeedback").onclick = openFeedback;
    $("#fbClose").onclick = () => $("#fbModal").classList.add("hidden");
    $("#fbSubmit").onclick = submitFeedback;
    $("#fbHistory").onclick = () => {
      const list = S.listFeedback();
      const box = $("#fbResult");
      box.classList.remove("hidden");
      box.innerHTML = list.length
        ? list.map((x) => '<div class="fb-verdict">· [' + esc(x.verdict) + " " + x.score + "分] " + esc(x.text.slice(0, 60)) + (x.chosen ? "（已选 " + esc(x.chosen) + "）" : "") + "</div>").join("")
        : '<p class="muted small">还没有提交过反馈</p>';
    };
    $("#fbModal").addEventListener("click", (e) => {
      if (e.target.id === "fbModal") $("#fbModal").classList.add("hidden");
    });
    $("#btnCheckUpdate").onclick = () => checkUpdates(false);
    $("#btnApplyUpdate").onclick = () => applyUpdate();
    $("#dictClose").onclick = () => $("#dictModal").classList.add("hidden");
    $("#dictInput").oninput = (e) => renderDictResults(e.target.value);
    $("#dictModal").addEventListener("click", (e) => {
      if (e.target.id === "dictModal") $("#dictModal").classList.add("hidden");
    });
    $("#brPrev").onclick = () => browseStep(-1);
    $("#brNext").onclick = () => browseStep(1);
    $("#brKnown").onclick = () => { if (!study.item) return; finishAnswer(true); advance(); };
    $("#brUnknown").onclick = () => { if (!study.item) return; finishAnswer(false); advance(); };
    $("#btnRestart").onclick = () => {
      if (!study.active && !study.queue.length) { toast("还没有开始，点「混合开始」即可"); return; }
      const kind = study.kind || "mixed";
      startStudy(kind);
      toast("已按当前模式从头开始");
    };
    $("#vMode").onchange = () => {
      if ($("#vMode").value === "audio2kana" && $("#vAudio") && !$("#vAudio").checked) {
        toast("当前设了「不含听音题」，但这次显式选了听音模式，仍会出听音题");
      }
      if (study.active) {
        // 进行中改模式不会打断当前这轮，提示可以重开
        $("#btnRestart").classList.add("pulse");
        toast("模式已切换：点「从头开始」按新模式重排");
      }
    };
    $("#vAudio").checked = st().settings.audioMix !== false;
    $("#vAudio").onchange = () => {
      st().settings.audioMix = $("#vAudio").checked;
      S.save();
      toast($("#vAudio").checked ? "混合模式会包含听音题" : "混合模式已排除听音题");
    };
    $("#btnReview").onclick = () => startStudy("review");
    $("#btnNew").onclick = () => startStudy("new");
    $("#btnUndo").onclick = undo;
    $("#fpReveal").onclick = revealFlip;
    $("#fpSpeak").onclick = () => speak(study.item.k);
    $$("#fpGradeRow .grade").forEach((b) => (b.onclick = () => gradeFlip(b.dataset.grade)));
    $("#cpSpeak").onclick = () => study.item && speak(study.item.k);
    $("#cpNext").onclick = advance;
    $("#tpSpeak").onclick = () => study.item && speak(study.item.k);
    $("#tpCheck").onclick = checkType;
    $("#tpNext").onclick = advance;
    $("#tpSkip").onclick = () => {
      if (study.answered) return;
      $("#tpInput").value = "";
      study.answered = false;
      const w = study.item;
      $("#tpFeedback").textContent = `答案：${w.w}（${w.k}）— ${w.zh}`;
      $("#tpFeedback").className = "quiz-feedback";
      $("#tpInput").disabled = true;
      $("#tpCheck").disabled = true;
      $("#tpNext").disabled = false;
      study.answered = true;
      finishAnswer(false, 0);
    };
    $("#tpInput").addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      if (study.answered) advance(); else checkType();
    });

    $("#btnNewReading").onclick = () => openEditor(null);
    $("#btnPasteImport").onclick = openImport;
    $("#btnManageReading").onclick = openManage;
    $("#manageClose").onclick = () => $("#manageModal").classList.add("hidden");
    $("#manageModal").addEventListener("click", (e) => {
      if (e.target.id === "manageModal") $("#manageModal").classList.add("hidden");
    });
    $("#btnStory").onclick = openStoryModal;
    $("#charaSwitch").onclick = cycleChar;
    $("#spListen").onclick = (ev) => sp.drill && speak(sp.drill.ja, null, speechChar().id, ev && ev.currentTarget);
    $("#spRecord").onclick = startRecord;
    $("#spStop").onclick = stopRecord;
    $("#spRandom").onclick = () => {
      const list = window.JPSpeech.DRILLS;
      const next = list[Math.floor(Math.random() * list.length)];
      $("#spDrill").value = next.id;
      loadDrill(next.id);
    };
    $("#spCheck").onclick = () => scoreText($("#spText").value);
    $("#spText").addEventListener("keydown", (e) => { if (e.key === "Enter") scoreText($("#spText").value); });
    $("#spAsk").onclick = askNext;
    $("#spSend").onclick = sendTyped;
    $("#spType").addEventListener("keydown", (e) => { if (e.key === "Enter") sendTyped(); });
    $("#spReply").onclick = () => {
      startRecord();
      sp.onReply = true;
    };
    $("#charaAvatar").onclick = () => openCharaView(currentChar());
    $("#cvClose").onclick = () => $("#charaView").classList.add("hidden");
    $("#charaView").addEventListener("click", (e) => {
      if (e.target.id === "charaView") $("#charaView").classList.add("hidden");
    });
    $("#btnCharaReset").onclick = () => {
      if (!confirm("重置所有角色的好感度？")) return;
      S.charaReset();
      renderBond();
      toast("羁绊已重置");
    };
    $("#stClose").onclick = () => $("#storyModal").classList.add("hidden");
    $("#stGen").onclick = () => generateStory();
    $("#stReroll").onclick = () => generateStory();
    $("#stCount").onchange = () => generateStory();
    $("#stTheme").onchange = () => generateStory($("#stTheme").value);
    $("#stZh").onchange = () => { if (storyState.draft) renderStoryPreview(storyState.draft); };
    $("#stSave").onclick = saveStoryDraft;
    $("#stLike").onclick = () => rateStory(1);
    $("#stDislike").onclick = () => rateStory(-1);
    $$("#stReasons .chip-reason").forEach((b) => {
      b.onclick = () => rateStoryReason(b.dataset.reason);
    });
    $("#storyModal").addEventListener("click", (e) => {
      if (e.target.id === "storyModal") $("#storyModal").classList.add("hidden");
    });
    $("#btnStoryReset").onclick = () => {
      if (!confirm("重置故事记忆？会清空所有赞/踩和拉黑列表。")) return;
      S.resetStoryMemory();
      renderStoryPrefs();
      toast("故事记忆已重置");
    };
    $("#imCancel").onclick = () => $("#importModal").classList.add("hidden");
    $("#imSave").onclick = saveImport;
    $("#imSplit").onclick = refreshImportPreview;
    $("#imText").oninput = refreshImportPreview;
    $("#importModal").addEventListener("click", (e) => {
      if (e.target.id === "importModal") $("#importModal").classList.add("hidden");
    });
    $("#rBack").onclick = renderReadingList;
    $("#rDelete").onclick = () => {
      const r = currentReading;
      if (!r) return;
      if (r.custom) { deleteReadingById(r.id, r.title); return; }
      const ok = typeof confirm === "function" ? confirm("隐藏《" + r.title + "》？\n隐藏后列表里不再显示，可在「管理课文 → 已隐藏」里恢复。") : true;
      if (!ok) return;
      S.hideReading(r.id);
      currentReading = null;
      renderReadingList();
      toast("已隐藏《" + r.title + "》");
    };
    $("#rEdit").onclick = () => currentReading && currentReading.custom && openEditor(currentReading);
    $("#rStoryReview").onclick = () => {
      if (!currentReading || !currentReading.story) return;
      const n = S.gradeStoryWords(currentReading.story.wordIds || [], "good");
      toast(n ? "已把这篇里的 " + n + " 个词记为一次复习" : "这篇的词今天已经复习过了");
      refreshVocabStats();
    };
    $("#rFurigana").onchange = () => { st().settings.furigana = $("#rFurigana").checked; S.save(); renderBody(); };
    $("#rZh").onchange = () => $("#rZhBody").classList.toggle("hidden", !$("#rZh").checked);
    $("#rRecite").onchange = renderBody;
    $("#edCancel").onclick = () => $("#editorModal").classList.add("hidden");
    $("#edSave").onclick = saveEditor;

    let gTimer = null;
    $("#gSearch").oninput = (e) => {
      clearTimeout(gTimer);
      const v = e.target.value;
      gTimer = setTimeout(() => renderGrammarList(v), 120);
    };
    $("#btnGReview").onclick = () => startGrammarStudy("review");
    $("#btnGNew").onclick = () => startGrammarStudy("new");
    $("#btnGAll").onclick = () => renderGrammarList($("#gSearch").value);
    $("#gStudyReveal").onclick = revealGrammar;
    $("#gStudyStop").onclick = finishGrammar;
    $$("#gStudyGrades .grade").forEach((b) => {
      b.onclick = () => {
        const g = gs.queue[gs.idx];
        if (g) gradeGrammar(g, b.dataset.grade);
      };
    });
    $("#gBack").onclick = () => renderGrammarList($("#gSearch").value);

    $("#btnPlay").onclick = () => { const it = listen.list[listen.idx]; if (it) speak(it.audio, parseFloat($("#lRate").value)); };
    $("#btnReplay").onclick = $("#btnPlay").onclick;
    $("#btnHint").onclick = () => {
      const it = listen.list[listen.idx];
      if (!it) return;
      $("#lHint").textContent = "罗马字：" + it.hint;
      $("#lHint").classList.remove("hidden");
    };
    $("#btnRevealListen").onclick = () => {
      const it = listen.list[listen.idx];
      if (!it) return;
      $("#lFeedback").textContent = `答案：${it.audio}（${it.zh}）`;
      $("#lFeedback").className = "quiz-feedback";
      $("#lInput").disabled = true;
      listen.answered = true;
    };
    $("#btnListenCheck").onclick = checkListen;
    $("#lInput").addEventListener("keydown", (e) => { if (e.key === "Enter") checkListen(); });
    $("#btnListenNext").onclick = () => { listen.idx = (listen.idx + 1) % Math.max(listen.list.length, 1); showListen(); };
    $("#btnListenRestart").onclick = renderListening;
    $("#lFilter").onchange = renderListening;
    $("#lLevel").onchange = renderListening;
    $("#lRate").onchange = () => { st().settings.rate = parseFloat($("#lRate").value); S.save(); };

    $("#btnExport").onclick = () => {
      const blob = new Blob([S.exportJson()], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `jp-tutor-${C.todayKey()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    };
    $("#btnImport").onclick = () => $("#fileImport").click();
    $("#fileImport").onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        try { S.importJson(fr.result); refreshVocabStats(); renderStats(); renderReadingList(); toast("导入完成"); }
        catch (err) { toast("导入失败：" + err.message); }
      };
      fr.readAsText(f);
    };
    $("#btnImportWords").onclick = () => $("#fileWords").click();
    $("#fileWords").onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        try {
          const r = S.importWordList(fr.result);
          refreshVocabStats(); renderLevelChips(); renderStats();
          toast(`导入 ${r.added} 个词，跳过 ${r.skipped} 行（重复或格式不符）`);
        } catch (err) { toast("导入失败：" + err.message); }
      };
      fr.readAsText(f);
    };
    $("#btnReset").onclick = () => {
      if (!confirm("确定清空全部学习记录和自建内容？建议先导出。")) return;
      S.resetProgress({ withUserContent: true });
      refreshVocabStats();
      renderLevelChips();
      refreshGrammarStats();
      renderGrammarChips();
      renderGrammarList($("#gSearch").value);
      renderStats();
      renderReadingList();
      toast("已清空");
    };

    $("#btnSettings").onclick = openSettings;
    $("#btnCloseSettings").onclick = saveSettings;
    $("#btnVoiceTest").onclick = () => speak("日本語の勉強、頑張りましょう。", parseFloat($("#setRate").value));
    $("#settingsModal").addEventListener("click", (e) => { if (e.target.id === "settingsModal") $("#settingsModal").classList.add("hidden"); });
    $("#editorModal").addEventListener("click", (e) => { if (e.target.id === "editorModal") $("#editorModal").classList.add("hidden"); });
    $("#wpClose").onclick = closeWordPop;
    $("#wpSpeak").onclick = () => speak(popTarget && popTarget.entry ? popTarget.entry.k : popTarget && popTarget.surface);
    document.addEventListener("scroll", hideHoverTip, true);
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#wordPop") && !e.target.closest(".tok")) closeWordPop();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeWordPop();
        $("#editorModal").classList.add("hidden");
        $("#importModal").classList.add("hidden");
        if (gs.active) finishGrammar();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); return; }
      const tag = (e.target.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      // 语法复习：Enter 显示讲解，1–4 评分
      if ($("#pane-grammar").classList.contains("active") && gs.active) {
        if (e.key === "Enter") {
          if (!gs.revealed) revealGrammar();
          return;
        }
        if (gs.revealed && ["1", "2", "3", "4"].includes(e.key)) {
          const g = gs.queue[gs.idx];
          if (g) gradeGrammar(g, ["again", "hard", "good", "easy"][Number(e.key) - 1]);
        }
        return;
      }

      if (!$("#pane-vocab").classList.contains("active") || !study.active) return;
      if (study.cardMode === "browse") {
        if (e.key === "ArrowLeft") { e.preventDefault(); browseStep(-1); return; }
        if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); browseStep(1); return; }
      }
      if (e.key === "Enter") {
        if (study.cardMode === "flip" && !study.revealed) { revealFlip(); return; }
        advance();
        return;
      }
      if (study.cardMode === "flip" && study.revealed && ["1", "2", "3", "4"].includes(e.key)) {
        gradeFlip(["again", "hard", "good", "easy"][Number(e.key) - 1]);
      }
    });
  }

  /* ================= 启动 ================= */
  function init() {
    const sum = S.summary();
    $("#brandSub").textContent =
      `词库 ${S.wordBank().filter((v) => !v.custom).length} 词 / 语法 ${S.grammarAll().length} / 课文 ${S.readingsAll().length} 篇 / 听力 ${Data.listening.length} 题 · 自建 ${st().userWords.length} 词`;
    bind();
    renderLevelChips();
    refreshVocabStats();
    renderGrammarChips();
    refreshGrammarStats();
    renderReadingList();
    renderGrammarList();
    renderStats();
    switchTab("vocab");
    if (!window.__quiet) toast(`到期 ${sum.due} 个词，选个模式开始吧`);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
