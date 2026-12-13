/* 节奏分析：从录音波形里量「语速 / 停顿 / 节拍」，不需要联网
 * 输入是解码后的 PCM（Float32Array），输出分段、语速、停顿、节奏分。
 */
(function (root) {
  "use strict";

  // 10ms 帧的能量包络
  function envelope(data, sampleRate, hopMs) {
    const hop = Math.max(1, Math.round((sampleRate * (hopMs || 10)) / 1000));
    const frames = Math.floor(data.length / hop);
    const env = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
      let sum = 0;
      const start = f * hop;
      for (let i = 0; i < hop; i++) {
        const v = data[start + i] || 0;
        sum += v * v;
      }
      env[f] = Math.sqrt(sum / hop);
    }
    return env;
  }

  // 把包络切成有声段（音节/词块的粗略近似）
  function segmentsFromEnvelope(env, hopMs) {
    const hop = (hopMs || 10) / 1000;
    let peak = 0;
    for (let i = 0; i < env.length; i++) if (env[i] > peak) peak = env[i];
    if (peak <= 0) return [];
    const th = Math.max(0.008, peak * 0.12);
    const segs = [];
    let inSeg = false;
    let start = 0;
    for (let i = 0; i < env.length; i++) {
      const on = env[i] >= th;
      if (on && !inSeg) { inSeg = true; start = i; }
      else if (!on && inSeg) {
        inSeg = false;
        const dur = (i - start) * hop;
        if (dur >= 0.04) segs.push({ start: start * hop, end: i * hop, dur });
      }
    }
    if (inSeg) {
      const dur = (env.length - start) * hop;
      if (dur >= 0.04) segs.push({ start: start * hop, end: env.length * hop, dur });
    }
    // 合并间隔小于 60ms 的碎段（同一个音节的破裂）
    const merged = [];
    for (const s of segs) {
      const last = merged[merged.length - 1];
      if (last && s.start - last.end < 0.035) {
        last.end = s.end;
        last.dur = last.end - last.start;
      } else {
        merged.push({ start: s.start, end: s.end, dur: s.dur });
      }
    }
    return merged;
  }

  // 假名 → 拍数（拗音算一拍，っ/ー/ん 各一拍）
  function moraeOf(kana) {
    const s = String(kana || "").replace(/[\s、。！？!?.,，]/g, "");
    let n = 0;
    const small = "ゃゅょぁぃぅぇぉ";
    for (const ch of s) {
      if (small.includes(ch)) continue; // 拗音的小字不单独计拍
      n += 1;
    }
    return n;
  }

  /* 主入口：{ sampleRate, data } + 期望假名 */
  function analyzeRhythm(pcm, kana, opts) {
    const hopMs = 10;
    const env = envelope(pcm.data, pcm.sampleRate, hopMs);
    const segs = segmentsFromEnvelope(env, hopMs);
    const total = pcm.data.length / pcm.sampleRate;
    const morae = moraeOf(kana);

    // 停顿：相邻段间隔 > 0.25s
    const pauses = [];
    for (let i = 1; i < segs.length; i++) {
      const gap = segs[i].start - segs[i - 1].end;
      if (gap > 0.25) pauses.push(gap);
    }

    // 语速：拍/秒（按有声段总时长算）
    const voiced = segs.reduce((a, s) => a + s.dur, 0);
    const rate = morae > 0 && voiced > 0 ? morae / voiced : 0;

    const issues = [];
    let score = 100;

    if (!segs.length) {
      return { ok: false, duration: total, segments: [], pauses: [], morae, rate: 0, score: 0, issues: [{ type: "无声音", hint: "没有录到有效声音，检查麦克风。" }] };
    }

    // 太快 / 太慢（日语约 6–9 拍/秒）
    if (rate > 9.5) {
      score -= 15;
      issues.push({ type: "语速偏快", hint: `约 ${rate.toFixed(1)} 拍/秒，放慢到 6–8 拍/秒更清楚。` });
    } else if (rate < 4.5) {
      score -= 12;
      issues.push({ type: "语速偏慢", hint: `约 ${rate.toFixed(1)} 拍/秒，可以连贯一些。` });
    }

    // 停顿过多
    if (pauses.length >= 3 && pauses.length > segs.length / 3) {
      score -= 12;
      issues.push({ type: "停顿偏多", hint: `检测到 ${pauses.length} 处较长停顿，试着一句读完再换气。` });
    }

    // 节拍不均：段时长方差大
    const durs = segs.map((s) => s.dur);
    const mean = durs.reduce((a, b) => a + b, 0) / durs.length;
    const variance = durs.reduce((a, b) => a + (b - mean) ** 2, 0) / durs.length;
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
    if (cv > 0.75) {
      score -= 10;
      issues.push({ type: "节拍不均", hint: "长短差别较大，注意促音和长音要占满一拍。" });
    }

    // 段数 vs 拍数：段明显少于拍数 → 吞音/连读过快
    if (segs.length < morae * 0.55) {
      score -= 10;
      issues.push({ type: "疑似吞音", hint: `检测到约 ${segs.length} 个音块，但这句话有 ${morae} 拍，可能有连读或吞音。` });
    }

    // 尾部太短 → 收尾仓促
    const tail = segs[segs.length - 1];
    if (tail && mean > 0 && tail.dur < mean * 0.45) {
      score -= 6;
      issues.push({ type: "收尾仓促", hint: "最后一个音太短，把词尾读完整。" });
    }

    return {
      ok: true,
      duration: total,
      voiced,
      segments: segs,
      pauses,
      morae,
      rate,
      cv,
      score: Math.max(0, Math.min(100, Math.round(score))),
      issues: issues.slice(0, 4),
    };
  }

  // 把分段画成横条（供界面渲染）
  function segmentsToBars(segments, total) {
    return segments.map((s) => ({
      left: (s.start / total) * 100,
      width: Math.max(0.6, (s.dur / total) * 100),
    }));
  }

  root.JPSpeech = root.JPSpeech || {};
  root.JPSpeech.analyzeRhythm = analyzeRhythm;
  root.JPSpeech.moraeOf = moraeOf;
  root.JPSpeech.segmentsToBars = segmentsToBars;
  root.JPSpeech.envelope = envelope;
})(typeof globalThis !== "undefined" ? globalThis : this);
