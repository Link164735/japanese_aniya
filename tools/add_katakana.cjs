const fs = require("fs");
let h = fs.readFileSync("index.html", "utf8");
if (!h.includes("data_katakana.js")) {
  h = h.replace('<script src="data_docs.js"></script>', '<script src="data_katakana.js"></script>\n<script src="data_docs.js"></script>');
  fs.writeFileSync("index.html", h);
}
let s = fs.readFileSync("sw.js", "utf8");
if (!s.includes("data_katakana.js")) {
  s = s.replace('  "./data_docs.js",', '  "./data_katakana.js",\n  "./data_docs.js",');
  fs.writeFileSync("sw.js", s);
}
let b = fs.readFileSync("tools/build_site.cjs", "utf8");
if (!b.includes("data_katakana.js")) {
  b = b.replace('"data_grammar_related.js", "data_grammar_patterns.js", "data_docs.js",', '"data_grammar_related.js", "data_grammar_patterns.js", "data_katakana.js", "data_docs.js",');
  fs.writeFileSync("tools/build_site.cjs", b);
}
console.log("linked");
