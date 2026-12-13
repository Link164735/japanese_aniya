import json
import urllib.request

PROXY = "http://127.0.0.1:7890"
OUT = r"C:\Users\aniya\Documents\deepseek-harness\default-workspace\jp-tutor\data_grammar.js"

opener = urllib.request.build_opener(urllib.request.ProxyHandler({"http": PROXY, "https": PROXY}))
opener.addheaders = [("User-Agent", "Mozilla/5.0")]
src = opener.open("https://raw.githubusercontent.com/Nero1100/jlpt-grammar/main/data/grammar.json", timeout=120).read()
raw = json.loads(src.decode("utf-8", "replace"))
print("raw entries:", len(raw))

LV = {"N5": 5, "N4": 4, "N3": 3, "N2": 2, "N1": 1}
out = []
seen = set()
for e in raw:
    bc = e.get("book_content") or {}
    pat = (bc.get("grammar") or "").strip()
    expl = (bc.get("explanation") or "").strip()
    if not pat or not expl:
        continue
    lv = LV.get(e.get("level"))
    if not lv:
        continue
    key = (pat, lv)
    if key in seen:
        continue
    seen.add(key)
    examples = []
    for ex in (bc.get("examples") or [])[:3]:
        ja = (ex.get("ja") or "").strip()
        zh = (ex.get("zh") or "").strip()
        if ja:
            examples.append([ja, zh])
    notes = [n.strip() for n in (bc.get("notes") or []) if n and n.strip()][:2]
    sim = [s.strip() if isinstance(s, str) else (s.get("grammar") or "").strip()
           for s in (bc.get("similar_grammar") or [])][:4]
    sim = [s for s in sim if s]
    out.append({
        "id": e.get("id"),
        "lv": lv,
        "p": pat,
        "ex": expl,
        "eg": examples,
        "nt": notes,
        "sim": sim,
    })

out.sort(key=lambda x: (-x["lv"], str(x["id"])))
counts = {}
for g in out:
    counts[g["lv"]] = counts.get(g["lv"], 0) + 1
print("kept:", len(out), "levels:", dict(sorted(counts.items(), reverse=True)))

with open(OUT, "w", encoding="utf-8") as f:
    f.write("/* JLPT N5–N1 语法库（中文讲解 + 例句）\n")
    f.write(" * 数据来源：github.com/Nero1100/jlpt-grammar 的 data/grammar.json\n")
    f.write(" * 字段：id, lv(5–1), p(句型), ex(中文讲解), eg[[日文,中文]], nt(注意), sim(相似语法)\n */\n")
    f.write("(function (root) {\n  root.JPGrammar = ")
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n")

import os
print("output:", os.path.getsize(OUT) // 1024, "KB")
