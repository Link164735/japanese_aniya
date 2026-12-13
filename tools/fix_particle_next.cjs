const fs = require("fs");
let s = fs.readFileSync("core.js", "utf8");
const oldLine = '        const nextOk = !!nextCh && nextCh !== hit && (sparse || PUNCT.test(nextCh) || (nextTok && nextTok.known) || /[\u4e00-\u9fff]/.test(nextCh));';
if (s.includes(oldLine)) {
  const neu = '        // 后面接标点、已知词，或任意假名/汉字都算合法（片假名生词很多，不能因此丢掉助词）\n        const nextOk = !!nextCh && nextCh !== hit && (sparse || PUNCT.test(nextCh) || (nextTok && nextTok.known) || /[\u3040-\u30ff\u4e00-\u9fff]/.test(nextCh));';
  s = s.replace(oldLine, neu);
  fs.writeFileSync("core.js", s);
  console.log("core patched");
} else {
  console.log("pattern not found");
}
