/* 句型识别规则：用来给每一句自动标注语法
 * 每条：{ id, name, re, explain, level }
 * re 用正则在句子上匹配（假名/汉字混排）。
 */
(function (root) {
  root.JPGrammarPatterns = [
    // ---- 时态 / 体 ----
    { id: "p_teiru", name: "〜ている / 〜でいる", re: /(て|で)い(ます|る|た|ません)/, explain: "表示动作正在进行，或动作结果留下的状态（如「住んでいる」「知っている」）。", level: "N5" },
    { id: "p_tearu", name: "〜てある", re: /てあ(る|ります)/, explain: "表示某人有意做过的动作所留下的状态，常与他动词搭配。", level: "N4" },
    { id: "p_teoku", name: "〜ておく", re: /てお(く|きます|いた)/, explain: "表示事先做好某事、为以后做准备。", level: "N4" },
    { id: "p_teshimau", name: "〜てしまう", re: /てしま(う|います|った)/, explain: "表示动作完成，或带有「不小心、遗憾」的语气。", level: "N4" },
    { id: "p_temiru", name: "〜てみる", re: /てみ(る|ます|た)/, explain: "表示尝试做某事。", level: "N4" },
    { id: "p_tekuru", name: "〜てくる", re: /て(き|来)(ます|た|て)/, explain: "表示动作朝说话人方向、或从过去到现在持续（「〜てきた」）。", level: "N4" },
    { id: "p_teiku", name: "〜ていく", re: /て(い|行)(きます|く|った)/, explain: "表示动作远离说话人、或从现在向未来持续。", level: "N4" },
    { id: "p_takoto", name: "〜たことがある", re: /たことがあ(る|ります)/, explain: "表示过去有过某种经历。", level: "N4" },

    // ---- 请求 / 许可 / 义务 ----
    { id: "p_tekudasai", name: "〜てください", re: /てください/, explain: "礼貌地请求对方做某事。", level: "N5" },
    { id: "p_teitadake", name: "〜ていただけませんか", re: /ていただけ(ませんか|ますか)/, explain: "更客气的请求，用于上级或不太熟的人。", level: "N3" },
    { id: "p_temoi", name: "〜てもいい", re: /ても(いい|よろしい)/, explain: "表示许可：「可以做……」。", level: "N4" },
    { id: "p_tewaikenai", name: "〜てはいけない", re: /ては(いけない|だめ|なりません)/, explain: "表示禁止：「不可以做……」。", level: "N4" },
    { id: "p_nakereba", name: "〜なければならない", re: /(なければ|なくては|ないと)\s*(なら|なり|いけ|だめ)/, explain: "表示义务：「必须做……」。", level: "N4" },
    { id: "p_nakutemoi", name: "〜なくてもいい", re: /なくても(いい|かまわない)/, explain: "表示不必：「不做也可以」。", level: "N4" },

    // ---- 可能 / 意志 / 使役 / 被动 ----
    { id: "p_kotoga", name: "〜ことができる", re: /ことが(でき|できません)/, explain: "表示能力或可能性：「能够做……」。", level: "N4" },
    { id: "p_reru", name: "〜られる / 〜れる（可能・被动・尊敬）", re: /(られ|れ)(る|ます|た|ません)/, explain: "可能（能……）、被动（被……）、或尊敬语，需按上下文判断。", level: "N4" },
    { id: "p_seru", name: "〜させる / 〜せる（使役）", re: /(させ|せ)(る|ます|た|られ)/, explain: "表示让某人做某事（使役），「〜させられる」为使役被动。", level: "N3" },
    { id: "p_tsumori", name: "〜つもりだ", re: /つもり(だ|です|だった)/, explain: "表示打算、意图。", level: "N4" },
    { id: "p_yotei", name: "〜予定だ", re: /予定(だ|です)/, explain: "表示预定、计划。", level: "N4" },

    // ---- 条件 / 让步 / 原因 ----
    { id: "p_tara", name: "〜たら", re: /(?:^|[^あもや])たら/, explain: "表示假定条件：「如果……的话」。", level: "N4" },
    { id: "p_ba", name: "〜ば", re: /(れば|けば|せば|えば)/, explain: "表示假定条件，常用于「〜ばいい」「〜ば〜ほど」。", level: "N4" },
    { id: "p_nara", name: "〜なら", re: /なら/, explain: "承接对方话题提出条件或建议：「如果是……的话」。", level: "N4" },
    { id: "p_temo", name: "〜ても", re: /(?:^|[^と])ても/, explain: "表示让步：「即使……也……」。", level: "N4" },
    { id: "p_node", name: "〜ので", re: /ので/, explain: "表示原因，语气比「から」客观、委婉。", level: "N4" },
    { id: "p_kara", name: "〜から（原因）", re: /から(?:[、。！？!?，,]|\s|$)/, explain: "表示原因、理由（也可表示起点，按位置判断）。", level: "N5" },
    { id: "p_tame", name: "〜ため（に）", re: /ため(に|の)?/, explain: "表示目的（为了）或原因（因为），书面语。", level: "N3" },
    { id: "p_noni", name: "〜のに", re: /のに/, explain: "表示逆接，带有不满、遗憾的语气：「明明……却……」。", level: "N4" },
    { id: "p_keredo", name: "〜けど / けれど / が", re: /(けど|けれど|ですが|だが)/, explain: "表示逆接或铺垫，口语常用「けど」。", level: "N4" },

    // ---- 引用 / 传闻 / 推测 ----
    { id: "p_toiu", name: "〜という", re: /という/, explain: "表示称谓、引用或「所谓……」。", level: "N4" },
    { id: "p_toomo", name: "〜と思う", re: /と(思い|思います|思った|考え)/, explain: "引用想法：「我认为……」。", level: "N4" },
    { id: "p_souda_den", name: "〜そうだ（传闻）", re: /(だ|た|る|い|ない)そう(だ|です)/, explain: "表示传闻：「听说……」。", level: "N4" },
    { id: "p_souda_you", name: "〜そうだ（样态）", re: /そう(な|に|だ|です)/, explain: "表示样态：「看起来好像……」。", level: "N4" },
    { id: "p_rashii", name: "〜らしい", re: /らしい/, explain: "表示推测或传闻：「好像、据说」。", level: "N3" },
    { id: "p_you_desu", name: "〜ようだ / 〜ようです", re: /よう(だ|です|な)/, explain: "表示推测或比喻：「好像……」。", level: "N4" },
    { id: "p_mitai", name: "〜みたいだ", re: /みたい(だ|です|な)/, explain: "口语的推测或比喻：「像……一样」。", level: "N3" },
    { id: "p_deshou", name: "〜でしょう / だろう", re: /(でしょう|だろう)/, explain: "表示推测或确认：「大概……吧」。", level: "N4" },
    { id: "p_kamo", name: "〜かもしれない", re: /かもしれ(ない|ません)/, explain: "表示不确定的推测：「也许……」。", level: "N4" },
    { id: "p_ni_chigai", name: "〜に違いない", re: /に違い(ない|ありません)/, explain: "表示强烈推断：「一定……」。", level: "N2" },
    { id: "p_to_sare", name: "〜とされている / 〜と考えられている", re: /と(され|考えられ)/, explain: "表示公认、一般认为。", level: "N2" },

    // ---- 目的 / 决定 / 努力 ----
    { id: "p_youni", name: "〜ように", re: /ように/, explain: "表示目的（为了能……）或比喻、要求。", level: "N4" },
    { id: "p_younisuru", name: "〜ようにする", re: /ように(する|しています|して)/, explain: "表示尽量做到、养成习惯。", level: "N4" },
    { id: "p_kotonisuru", name: "〜ことにする", re: /ことに(する|しました)/, explain: "表示自己做出决定。", level: "N3" },
    { id: "p_kotoninaru", name: "〜ことになる", re: /ことに(なる|なりました)/, explain: "表示（由外部）决定的结果。", level: "N3" },
    { id: "p_kotogaaru2", name: "〜ことがある（有时）", re: /ことが(あり|あります)/, explain: "表示有时会发生，常与「たまに」「よく」搭配。", level: "N4" },

    // ---- 并列 / 列举 / 程度 ----
    { id: "p_nagara", name: "〜ながら", re: /ながら/, explain: "表示两个动作同时进行：「一边……一边……」。", level: "N4" },
    { id: "p_tari", name: "〜たり〜たり", re: /たり.*たり|たり(する|します)/, explain: "列举若干代表性动作。", level: "N4" },
    { id: "p_shika", name: "〜しか〜ない", re: /しか(?!し|も|た|く|け|る|め|が|を|に|は|の|と|や|へ).*(ない|ません)/, explain: "「只有……」，必须与否定呼应。", level: "N4" },
    { id: "p_hodo", name: "〜ほど", re: /ほど/, explain: "表示程度：「到……的地步」。", level: "N3" },
    { id: "p_bakari", name: "〜ばかり", re: /ばかり/, explain: "表示「光是、净是」或「刚刚」。", level: "N3" },
    { id: "p_sugiru", name: "〜すぎる", re: /すぎ(る|ます|た)/, explain: "表示程度过分：「太……」。", level: "N4" },
    { id: "p_yasui", name: "〜やすい / 〜にくい", re: /(やす|にく)(い|かった)/, explain: "复合形容词：容易……／难以……。", level: "N4" },
    { id: "p_hajimeru", name: "〜はじめる / 〜おわる / 〜つづける", re: /(はじめ|おわ|つづけ)(る|ます|た)/, explain: "复合动词：开始……／结束……／继续……。", level: "N4" },

    // ---- 敬语 / 文体 ----
    { id: "p_sonkei", name: "お〜になる / ご〜になる", re: /(お|ご)[^ ]{1,6}(になる|になります)/, explain: "尊敬语：描述对方或第三者的动作。", level: "N3" },
    { id: "p_kenjou", name: "〜いたします / 〜させていただきます", re: /(いたし|させていただ)/, explain: "谦让语：降低自己抬高对方。", level: "N2" },
    { id: "p_ndesu", name: "〜んです / 〜のです", re: /(ん|の)です/, explain: "用于说明原因、补充背景或加强语气。", level: "N4" },
    { id: "p_desu_masu", name: "です・ます（礼貌体）", re: /(です|ます|でした|ました)/, explain: "礼貌体（敬体），用于正式场合或对不熟的人。", level: "N5" },

    // ---- 补充：常见但容易漏的句型 ----
    { id: "p_nominal", name: "〜のは / 〜のが / 〜のを（名词化）", re: /の[はがを]/, explain: "形式名词「の」把前面的从句变成名词，可作主题、主语或宾语。", level: "N4" },
    { id: "p_madeni", name: "〜までに", re: /までに/, explain: "表示期限：「在……之前完成」。与「まで」（持续到……）不同。", level: "N4" },
    { id: "p_kadouka", name: "〜かどうか", re: /かどうか/, explain: "表示不确定的疑问内容：「是否……」。", level: "N4" },
    { id: "p_wake", name: "〜わけにはいかない / 〜わけだ", re: /わけ(にはいかない|ではない|だ|です)/, explain: "「わけにはいかない」表示不能做；「わけだ」表示理所当然的结论。", level: "N2" },
    { id: "p_shi", name: "〜し、〜し", re: /し[、，,].*し|[^。]し[、，,。！？!?]/, explain: "并列列举理由或特征：「又……又……」。", level: "N4" },
    { id: "p_ga_gyaku", name: "〜が（逆接・铺垫）", re: /[^。]{2,}が[、，,。！？!?]/, explain: "接在句尾表示转折「但是」，或用于引出下文（铺垫）。", level: "N4" },
    { id: "p_tekara", name: "〜てから", re: /てから/, explain: "表示「做完……之后」。", level: "N4" },
    { id: "p_dakedenaku", name: "〜だけでなく", re: /だけでなく/, explain: "「不仅……而且……」。", level: "N2" },
    { id: "p_ba_hodo", name: "〜ば〜ほど", re: /ば.*ほど/, explain: "「越……越……」。", level: "N2" },
    { id: "p_baai", name: "〜場合（は）", re: /場合(は|には)?/, explain: "表示假定情况：「在……的情况下」。", level: "N3" },
    { id: "p_to_jouken", name: "〜と（条件）", re: /[^。]{2,}と[、，,！？!?]/, explain: "表示必然的条件或结果：「一……就……」。", level: "N4" },
    { id: "p_ta_plain", name: "〜た / 〜だった（普通体过去）", re: /(だった|かった|した|った|んだ|いた)(?:[。、！？!?，,]|\s|$)/, explain: "普通体的过去式，用于叙述已发生的事。", level: "N5" },
    { id: "p_i_adj", name: "い形容词", re: /(い|く|かった|くない)(です|ない)?(?:[。、！？!?，,]|\s|$)/, explain: "い形容词直接修饰名词、作谓语时词尾变化（〜い／〜くない／〜かった）。", level: "N5" },
  ];
})(typeof globalThis !== "undefined" ? globalThis : this);
