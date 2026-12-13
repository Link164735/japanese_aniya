import collections
import json
import re

SRC = r"C:\Users\aniya\Documents\deepseek-harness\default-workspace\jp-tutor\tools\notes.csv"
OUT = r"C:\Users\aniya\Documents\deepseek-harness\default-workspace\jp-tutor\data_jlpt.js"

KANA = re.compile(r"^[\u3040-\u309f\u30a0-\u30ff\u30fc・\s]+$")
HAN = re.compile(r"[\u4e00-\u9fff]")
LEVEL_MAP = {"1-N5": 5, "2-N4": 4, "3-N3": 3, "4-N2": 2, "5-N1": 1}


def clean(s):
    s = re.sub(r"<[^>]+>", "", s or "")
    s = s.replace("[sound:", "").strip()
    return s.strip()


rows = [l.split("\t") for l in open(SRC, encoding="utf-8", errors="replace").read().split("\n")
        if l.strip() and not l.startswith("#")]

decks = collections.Counter()
entries = {}
for r in rows:
    if len(r) < 8:
        continue
    deck = r[1]
    lv = None
    for token, level in LEVEL_MAP.items():
        if "::" + token in deck or deck.endswith(token):
            lv = level
            break
    if lv is None:
        m = re.search(r"(\d)-N(\d)", deck)
        if m:
            lv = 6 - int(m.group(2))
    if lv is None:
        continue
    decks[deck.split("::")[-2] if "::" in deck else deck] += 1

    w = clean(r[3])
    k = clean(r[6])
    zh = clean(r[7]) or clean(r[8])
    pos = clean(r[5])
    ex = clean(r[12])
    ex_zh = clean(r[14]) or clean(r[15])
    if not w or not k or not zh:
        continue
    if not KANA.match(k):
        continue
    if not HAN.search(w) and not KANA.match(w):
        continue
    if len(w) > 12 or len(k) > 20 or len(zh) > 40:
        continue

    key = (w, k)
    if key in entries:
        # 多义项：合并释义（去重）
        cur = entries[key]
        if zh not in cur["zh"]:
            cur["zh"] = (cur["zh"] + "；" + zh)[:60]
        continue
    entries[key] = {"w": w, "k": k, "zh": zh, "pos": pos, "ex": ex, "exZh": ex_zh, "lv": lv}

by_level = collections.Counter(e["lv"] for e in entries.values())
print("原始行:", len(rows), " 有效词条:", len(entries))
print("等级分布:", dict(sorted(by_level.items(), reverse=True)))
print("deck 分布:", dict(decks.most_common(8)))

# 输出紧凑格式：[词, 假名, 中文, 词性, 例句, 例句中文]
groups = collections.defaultdict(list)
for e in entries.values():
    groups[e["lv"]].append([e["w"], e["k"], e["zh"], e["pos"], e["ex"], e["exZh"]])

with open(OUT, "w", encoding="utf-8") as f:
    f.write("/* JLPT N5–N1 词库（含中文释义与例句）\n")
    f.write(" * 数据来源：github.com/5mdld/anki-jlpt-decks（eggrolls-JLPT10k）\n")
    f.write(" * 字段：[词形, 假名, 中文释义, 词性, 例句, 例句中文]\n */\n")
    f.write("(function (root) {\n  root.JPWords = root.JPWords || [];\n")
    for lv in (5, 4, 3, 2, 1):
        f.write("  root.JPWords.push({ level: %d, list: " % lv)
        json.dump(groups.get(lv, []), f, ensure_ascii=False, separators=(",", ":"))
        f.write(" });\n")
    f.write("})(typeof globalThis !== 'undefined' ? globalThis : this);\n")

import os
print("输出:", OUT, os.path.getsize(OUT) // 1024, "KB")
