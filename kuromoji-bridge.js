/* kuromoji.js 分词桥（Kuromoji 版专用）
 * 加载 vendor/kuromoji 下的 IPADIC 词典，加载完成后把 tokenizer 注入 JPCore，
 * 逐句语法的「れる／せる」「とても」「しかし」「たら」「い形容词」等改用词性判定。
 * 加载失败时自动退回 JPCore 自带的词典+规则判定。
 */
(function (root) {
  "use strict";
  var tokenizer = null;
  var error = null;

  function install() {
    if (tokenizer && root.JPCore && root.JPCore.setMorphTokenizer) {
      root.JPCore.setMorphTokenizer(function (text) { return tokenizer.tokenize(text); });
    }
  }

  function init() {
    if (tokenizer) return Promise.resolve(true);
    if (!root.kuromoji) {
      error = new Error("kuromoji.js 未加载");
      return Promise.resolve(false);
    }
    return new Promise(function (resolve) {
      root.kuromoji.builder({ dicPath: "vendor/kuromoji/dict/" }).build(function (err, tk) {
        if (err) {
          error = err;
          if (root.console) root.console.error("[kuromoji] 词典加载失败，退回内置判定", err);
          resolve(false);
          return;
        }
        tokenizer = tk;
        install();
        resolve(true);
      });
    });
  }

  root.JPKuromoji = {
    init: init,
    ready: function () { return !!tokenizer; },
    tokenize: function (text) { return tokenizer ? tokenizer.tokenize(text) : null; },
    error: function () { return error; }
  };

  if (root.document) {
    if (root.document.readyState === "loading") {
      root.document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }
})(typeof window !== "undefined" ? window : this);
