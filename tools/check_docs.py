import json, re

p = r"C:\Users\aniya\Documents\deepseek-harness\default-workspace\jp-tutor\data_docs.js"
src = open(p, encoding="utf-8").read()
body = src[src.index("root.JPDocReadings =") + 20 : src.index(";\n  root.JPDocFurigana")]
data = json.loads(body)
for r in data:
    print(r["id"], r["level"], "lines=%d" % len(r["lines"]), "zh_chars=%d" % len(r["zh"]))
    print("   first:", r["lines"][0][:40])
    print("   last :", r["lines"][-1][:40])
