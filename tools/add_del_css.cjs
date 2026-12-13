const fs = require("fs");
let c = fs.readFileSync("styles.css", "utf8");
if (!c.includes(".del-reading")) {
  c += `
.del-reading { position: absolute; right: 12px; top: 12px; font-size: 12px; padding: 6px 10px; }
.btn.danger { border-color: #ff6b6b55; color: #ff8f8f; }
.btn.danger:hover { background: #ff6b6b1a; }
`;
  fs.writeFileSync("styles.css", c);
  console.log("css ok");
} else console.log("css already");
