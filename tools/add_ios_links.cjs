const fs = require("fs");
let h = fs.readFileSync("index.html", "utf8");
let changed = false;
if (!h.includes("ios.css")) {
  h = h.replace('<link rel="stylesheet" href="styles.css" />', '<link rel="stylesheet" href="styles.css" />\n<link rel="stylesheet" href="ios.css" />');
  changed = true;
}
if (!h.includes("ios.js")) {
  h = h.replace('<script src="app.js"></script>', '<script src="ios.js"></script>\n<script src="app.js"></script>');
  changed = true;
}
fs.writeFileSync("index.html", h);
console.log(changed ? "patched" : "already");
