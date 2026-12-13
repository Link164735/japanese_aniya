/* 需求评估引擎（离线）
 * 输入一条反馈，输出：评分、结论（拒绝/给方案）、分类、重复度、两个可选方案、需求单文本
 * 说明：这是一套规则+相似度的启发式评估，不是"理解需求"的模型；
 *       配了 AI 接口时，app 会再让模型润色/补充方案。
 */
(function (root) {
  "use strict";

  // 已实现功能的关键词：命中即视为重复需求
  const IMPLEMENTED = [
    ["听音题开关", ["听音", "听力题", "audio", "听写开关"]],
    ["速刷模式", ["速刷", "快速浏览", "上一个下一个", "翻页看词"]],
    ["查词搜索", ["查词", "搜索单词", "词典", "罗马字搜索", "模糊搜索"]],
    ["语法关联与辨析", ["相关语法", "相似语法", "辨析", "にとって", "として"]],
    ["逐句语法分析", ["逐句", "语法分析", "句子分析", "粘贴导入"]],
    ["故事记忆", ["编故事", "故事", "生成文章", "赞踩"]],
    ["口语跟读评分", ["跟读", "发音", "评分", "录音", "纠音"]],
    ["陪学角色", ["角色", "皮肤", "动漫", "立绘", "好感"]],
    ["记忆曲线", ["srs", "复习", "到期", "记忆曲线", "间隔"]],
    ["数据导出导入", ["导出", "导入", "备份", "json"]],
    ["更新检测", ["更新", "版本", "升级", "新版本"]],
  ];

  // 分类关键词 → 方案模板
  const CATALOG = [
    {
      id: "vocab", name: "单词 / 背诵",
      keys: ["单词", "背", "词库", "记忆", "复习", "例句", "发音", "听写"],
      options: [
        { id: "vocab-a", title: "只加数据/配置（快）", effort: "小", risk: "低", detail: "在现有背诵引擎上扩数据或加一个开关，不动核心流程；半天内可出包。" },
        { id: "vocab-b", title: "改造背诵引擎（慢）", effort: "中", risk: "中", detail: "新增题型/调度策略，要动队列、SRS、UI 三处；需要回归测试，1–2 天。" },
      ],
    },
    {
      id: "speech", name: "口语 / 发音",
      keys: ["口语", "发音", "录音", "跟读", "语音", "识别", "对话"],
      options: [
        { id: "speech-a", title: "本地规则增强（免费）", effort: "小", risk: "低", detail: "扩评分规则与提示文案，仍不联网；对音素级问题无能为力。" },
        { id: "speech-b", title: "接第三方评估（更准）", effort: "中", risk: "中", detail: "接 Azure 发音评估，拿准确度/流利度分项；需要 key、按量计费。" },
      ],
    },
    {
      id: "grammar", name: "语法 / 阅读",
      keys: ["语法", "阅读", "课文", "例句", "讲解", "辨析", "文章"],
      options: [
        { id: "grammar-a", title: "补数据与关联（快）", effort: "小", risk: "低", detail: "扩语法条目/关联组/例句，走现有数据结构，不新增页面。" },
        { id: "grammar-b", title: "新增学习流程（慢）", effort: "中", risk: "中", detail: "加语法专项练习/错题本，需要新交互与进度模型。" },
      ],
    },
    {
      id: "ui", name: "界面 / 交互",
      keys: ["界面", "布局", "好看", "颜色", "主题", "皮肤", "按钮", "字体", "动画"],
      options: [
        { id: "ui-a", title: "调样式变量（快）", effort: "小", risk: "低", detail: "改 CSS 变量/间距/圆角，不动结构；风险是局部错位。" },
        { id: "ui-b", title: "重构布局组件（慢）", effort: "大", risk: "中", detail: "重排页面结构、抽组件；要逐页回归，容易牵连其他页面。" },
      ],
    },
    {
      id: "data", name: "数据 / 同步",
      keys: ["同步", "备份", "导出", "云", "多设备", "账号", "恢复"],
      options: [
        { id: "data-a", title: "文件式备份（快）", effort: "小", risk: "低", detail: "沿用 JSON 导出/导入，加自动备份提醒与校验；不上服务器。" },
        { id: "data-b", title: "接云同步（慢）", effort: "大", risk: "高", detail: "需要账号体系与后端存储，涉及隐私与合规；不建议个人项目轻上。" },
      ],
    },
    {
      id: "perf", name: "性能 / 稳定性",
      keys: ["卡", "慢", "性能", "加载", "崩溃", "闪退", "内存"],
      options: [
        { id: "perf-a", title: "定点优化（快）", effort: "小", risk: "低", detail: "按审计脚本定位热点（渲染/搜索/分词），只改局部。" },
        { id: "perf-b", title: "引入缓存与懒加载（中）", effort: "中", risk: "中", detail: "给词库/语法加索引缓存、列表分批渲染；需要处理缓存失效。" },
      ],
    },
  ];

  const VAGUE = ["优化", "改进", "完善", "好看", "流畅", "智能", "更好", "丰富", "加强", "提升"];
  const BUG_WORDS = ["报错", "崩溃", "闪退", "不能用", "没反应", "错误", "bug", "异常", "白屏", "点了没"];
  const CHANGE_WORDS = ["希望", "改成", "不能", "现在", "每次", "修复", "应该", "建议", "增加", "加一个", "删除", "调整", "固定", "支持", "切换", "显示", "跳到"];
  const CONCRETE = ["按钮", "页面", "列表", "弹窗", "输入", "模式", "快捷键", "导出", "导入", "开关", "评分", "例句", "词汇", "语法", "听力", "口语", "故事", "更新"];

  function normalize(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[\s\u3000]+/g, "")
      .replace(/[，。！？、；：""''（）()\[\]{}<>《》~～\-_/\\|]/g, "");
  }

  function bigrams(s) {
    const out = new Set();
    const t = normalize(s);
    for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
    return out;
  }

  function similarity(a, b) {
    const A = bigrams(a);
    const B = bigrams(b);
    if (!A.size || !B.size) return 0;
    let inter = 0;
    for (const x of A) if (B.has(x)) inter += 1;
    return (2 * inter) / (A.size + B.size);
  }

  function detectCategory(text) {
    const t = normalize(text);
    let best = null;
    let score = 0;
    for (const c of CATALOG) {
      const hit = c.keys.filter((k) => t.includes(normalize(k))).length;
      if (hit > score) { score = hit; best = c; }
    }
    return best || CATALOG[0];
  }

  // 已实现功能命中 → 返回功能名
  function matchImplemented(text) {
    const t = normalize(text);
    for (const [name, keys] of IMPLEMENTED) {
      if (keys.some((k) => t.includes(normalize(k)))) return name;
    }
    return "";
  }

  /* 主入口
   * opts: { history: [{text}], type: "bug"|"feature"|"other" }
   */
  function evaluate(text, opts) {
    const o = opts || {};
    const raw = String(text || "").trim();
    if (raw.length < 4) {
      return {
        score: 0, verdict: "reject", category: "unknown", reason: "描述太短，无法判断要做什么。请写清楚「在哪个页面、想做什么、为什么」。",
        options: [], similar: [], spec: "",
      };
    }

    const t = normalize(raw);
    const category = detectCategory(raw);
    const isBug = (o.type === "bug") || BUG_WORDS.some((w) => t.includes(normalize(w)));
    const vagueHits = VAGUE.filter((w) => t.includes(normalize(w)) && !CONCRETE.some((c) => t.includes(normalize(c))));
    const concreteHits = CONCRETE.filter((w) => t.includes(normalize(w)));

    // 重复度：与历史反馈 + 已实现功能比
    let similar = [];
    for (const h of o.history || []) {
      const sim = similarity(raw, h.text);
      if (sim >= 0.6) similar.push({ text: h.text, sim });
    }
    similar.sort((a, b) => b.sim - a.sim);
    const implemented = matchImplemented(raw);

    let score = 55;
    if (isBug) score += 20;
    if (concreteHits.length >= 2) score += 10;
    if (concreteHits.length >= 4) score += 5;
    if (raw.length >= 20) score += 5;
    if (raw.length > 400) score -= 10;
    score -= vagueHits.length * 18;
    if (similar.length) score -= 35;
    if (implemented && !isBug) score -= 20;
    score = Math.max(0, Math.min(100, Math.round(score)));

    // 结论
    const isVariant = CHANGE_WORDS.some((w) => t.includes(normalize(w))) && raw.length >= 12;
    if (implemented && !isBug && !isVariant) {
      return {
        score: Math.min(score, 30), verdict: "reject", category: category.id,
        reason: "这个能力已经实现了：「" + implemented + "」。如果你要的是它的变体，请写清楚和现在差在哪（比如「现有的 X 不能 Y」）。",
        options: [], similar, spec: "",
      };
    }
    if (similar.length && similar[0].sim >= 0.75) {
      return {
        score: Math.min(score, 35), verdict: "reject", category: category.id,
        reason: "和之前提过的需求高度重复（相似度 " + Math.round(similar[0].sim * 100) + "%）。我先不重复排期，等那条落地后你再提增量会更有效率。",
        options: [], similar, spec: "",
      };
    }
    if (implemented && isVariant) score += 4;
    if (score < 40) {
      return {
        score, verdict: "reject", category: category.id,
        reason: "这条太笼统，做出来大概率不是你要的。补三个信息我就能排：① 在哪个页面 ② 现在哪里不顺 ③ 你期望看到什么结果。",
        options: [], similar, spec: "",
      };
    }

    // 给两个方案
    const options = category.options.map((x) => Object.assign({ category: category.id, categoryName: category.name }, x));
    const spec = [
      "# 需求单",
      "",
      "## 原始描述",
      raw,
      "",
      "## 分类 / 评分",
      "- 分类：" + category.name,
      "- 评分：" + score + " / 100",
      "- 类型：" + (isBug ? "缺陷修复" : "功能需求"),
      "",
      "## 验收标准（建议）",
      "- 触发路径可复现，不破坏现有功能",
      "- 相关测试通过（core / dom / audit）",
      "- 版本号 +1，更新记录写明改动",
    ].join("\n");

    return {
      score, verdict: "plan", category: category.id, categoryName: category.name,
      reason: (implemented && isVariant
        ? "已有「" + implemented + "」，这条按增强处理。"
        : (isBug ? "按缺陷处理，优先修。" : "需求成立，我给了两个实现路线，你选一个我再按它做。")),
      options, similar, spec, isBug,
    };
  }

  // 选定方案后生成可执行需求单
  function buildSpec(text, option) {
    const ev = evaluate(text, {});
    const lines = [
      "# 需求单",
      "",
      "## 原始描述",
      String(text || "").trim(),
      "",
      "## 已选方案",
      "**" + (option ? option.title : "（未选）") + "**",
      option ? "投入：" + option.effort + " · 风险：" + option.risk : "",
      option ? "说明：" + option.detail : "",
      "",
      "## 分类 / 评分",
      "- 分类：" + (ev.categoryName || ev.category),
      "- 评分：" + ev.score + " / 100",
      "",
      "## 实施要点",
      "- 改哪个模块：______",
      "- 需要动的数据/接口：______",
      "- 兼容性影响：______",
      "",
      "## 验收标准",
      "- 功能可用，触发路径可复现",
      "- core / dom / audit 三套测试通过",
      "- 版本号 +1，CHANGELOG 写明改动与修复",
    ];
    return lines.filter(Boolean).join("\n");
  }

  root.JPFeedback = { evaluate, buildSpec, similarity, detectCategory, matchImplemented, CATALOG, IMPLEMENTED };
})(typeof globalThis !== "undefined" ? globalThis : this);
