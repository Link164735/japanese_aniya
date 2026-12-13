import glob, json, os, re, sys

EX = r"C:\Users\aniya\Documents\deepseek-harness\default-workspace\jp-tutor\extract"
OUT = r"C:\Users\aniya\Documents\deepseek-harness\default-workspace\jp-tutor\data_docs.js"

FURIGANA = re.compile(r"([\u4e00-\u9fff\u3005]{1,4})[（(]([\u3040-\u309f\u30a0-\u30ff\u30fc]{1,10})[）)]")
SEG = re.compile(r"^第\s*(\d+)\s*段[\s　]*(.*)$")
ZH_SEG = re.compile(r"^第\s*(\d+)\s*段[\s　]*([^：:]*)[：:](.*)$")


def load(name):
    return open(os.path.join(EX, name), encoding="utf-8").read().splitlines()


def parse(path):
    lines = [l.strip() for l in load(path)]
    title = ""
    jp = []
    zh = []
    mode = None
    for l in lines:
        if not l or l.startswith("### FILE") or l.startswith("### TABLES"):
            continue
        if mode == "jp" and re.match(r"^[二三四五六七八九十]+、", l):
            mode = None
            continue
        if "日语全文" in l:
            mode = "jp"
            continue
        if "中文对照" in l or "中文翻译" in l:
            mode = "zh"
            continue
        if l.startswith("日语背诵短文"):
            title = l.replace("日语背诵短文：", "").replace("日语背诵短文", "").strip("：: ")
            continue
        m = SEG.match(l)
        if mode == "jp" and m:
            jp.append((int(m.group(1)), m.group(2), ""))
            continue
        mz = ZH_SEG.match(l)
        if mode == "zh" and mz:
            zh.append((int(mz.group(1)), mz.group(3)))
            continue
        if mode == "jp" and jp:
            jp[-1] = (jp[-1][0], jp[-1][1], jp[-1][2] + l)
    return title, jp, zh


def strip_ruby(text):
    """去掉 漢字（かな） 里的括号读音，返回干净日语"""
    return FURIGANA.sub(r"\1", text)


def sentences(text):
    out = []
    buf = ""
    for ch in text:
        buf += ch
        if ch in "。！？":
            if buf.strip():
                out.append(buf.strip())
            buf = ""
    if buf.strip():
        out.append(buf.strip())
    return out


readings = []
pairs = {}
for f in ("14.txt", "15.txt"):
    title, jp, zh = parse(f)
    raw = "\n".join(load(f))
    zhmap = dict(zh)
    paras = []
    for idx, seg_title, body in jp:
        clean = strip_ruby(body).strip()
        if clean:
            paras.append({"seg": idx, "segTitle": seg_title, "ja": clean})
    for m in FURIGANA.finditer(raw):
        pairs[m.group(1)] = m.group(2)
    # 按段合并中文
    zh_text = "\n".join(zhmap[i] for i in sorted(zhmap))
    readings.append({
        "id": "doc_" + str(len(readings) + 1),
        "level": "N3",
        "title": title or f,
        "lines": [p["ja"] for p in paras],
        "segTitles": [p["segTitle"] for p in paras],
        "zh": zh_text,
        "glossary": [],
        "questions": [],
    })

# 去重：同一句只保留一次
for r in readings:
    seen = set()
    uniq = []
    for l in r["lines"]:
        if l in seen:
            continue
        seen.add(l)
        uniq.append(l)
    r["lines"] = uniq

with open(OUT, "w", encoding="utf-8") as f:
    f.write("/* 由桌面「日语」文件夹的 docx 生成：背诵短文（日文 + 中文对照）与注音词典 */\n")
    f.write("(function (root) {\n")
    f.write("  root.JPDocReadings = ")
    json.dump(readings, f, ensure_ascii=False, indent=1)
    f.write(";\n  root.JPDocFurigana = ")
    json.dump(pairs, f, ensure_ascii=False, indent=0)
    f.write(";\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n")

print("readings:", len(readings), "lines:", [len(r["lines"]) for r in readings], "furigana pairs:", len(pairs))

