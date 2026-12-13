const fs = require("fs");
let s = fs.readFileSync("sw.js", "utf8");
if (!s.includes('"./ios.css"')) {
  s = s.replace('  "./styles.css",', '  "./styles.css",\n  "./ios.css",\n  "./ios.js",');
  fs.writeFileSync("sw.js", s);
  console.log("sw patched");
} else console.log("already");
