# -*- coding: utf-8 -*-
"""英文歷屆試題詳解共用：逐一照欄位名取「學生看得到的文字」與選擇題答案。只用標準函式庫。

考卷檔（data/exams/parsed/*.json）另有非選擇題的評分說明與參考答案。這裡只讀 PUBLIC_* 列出的欄位，
以及選擇題的 answer、accepted_answers、tags；不要改成整題讀進來。
"""
import hashlib
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARSED = os.path.join(ROOT, "data", "exams", "parsed")
SOLS = os.path.join(ROOT, "data", "exams", "english-solutions")
CHOICE_MODES = ("single_choice", "multi_select", "bank_choice")
PUBLIC_GROUP = ("passage", "options_bank")
PUBLIC_FIGURE = ("kind", "label", "caption", "description", "rows", "question_no")
PUBLIC_QUESTION = ("label", "mode", "stem", "options", "refers_to")
TAG_RE = re.compile(r"</?[a-z][^>]*>", re.I)


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def load_paper(paper_id):
    """一份考卷裡學生看得到的部分：[{type, title, instructions, groups:[…]}]，答案與標註都不在裡面。"""
    raw = load_json(os.path.join(PARSED, f"{paper_id}.json"))
    return public_paper(raw)


def public_paper(raw):
    sections = []
    for s in raw["sections"]:
        groups = []
        for g in s["groups"]:
            groups.append({
                **{k: g.get(k) for k in PUBLIC_GROUP},
                "passage_parts": [{k: p.get(k) for k in ("label", "title", "text")} for p in g.get("passage_parts") or []],
                "figures": [{k: f.get(k) for k in PUBLIC_FIGURE} for f in g.get("figures") or []],
                "questions": [{k: q.get(k) for k in PUBLIC_QUESTION} for q in g["questions"]],
            })
        sections.append({"type": s["type"], "title": s.get("title"), "instructions": s.get("instructions"), "groups": groups})
    return {"id": raw["id"], "title": raw.get("title"), "sections": sections}


def choice_keys(raw):
    """選擇題（含混合題的多選）的官方答案：{label: {"answer", "accepted", "tags"}}。非選擇題的答案欄位完全不碰。"""
    out = {}
    for s in raw["sections"]:
        for g in s["groups"]:
            for q in g["questions"]:
                if q["mode"] in CHOICE_MODES:
                    out[q["label"]] = {"answer": q.get("answer"), "accepted": q.get("accepted_answers") or [], "tags": q.get("tags") or {}}
    return out


def choice_questions(paper):
    """[(section, group, question)]，只列選擇題，依題本順序。"""
    return [(s, g, q) for s in paper["sections"] for g in s["groups"] for q in g["questions"] if q["mode"] in CHOICE_MODES]


def options_of(group, q):
    return q["options"] or group["options_bank"] or {}


def question_sha(group, q):
    """這一題解題時看到的全部文字的雜湊：同題組的選文、多文本、圖表、選項庫，以及本題題幹與選項。

    任何一個字改了就不同，舊的解題紀錄隨之失效，必須重解。
    """
    seen = {
        "passage": group["passage"], "parts": group["passage_parts"], "figures": group["figures"],
        "bank": group["options_bank"], **{k: q[k] for k in PUBLIC_QUESTION},
    }
    text = json.dumps(seen, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def plain(s):
    """去掉 <u>、<b> 標記；空格標記 [[11]] 保留。"""
    return TAG_RE.sub("", s or "")


def figure_text(f):
    rows = [" | ".join(str(c) for c in r) for r in f["rows"] or []]
    return "\n".join(x for x in (f["label"], f["caption"], f["description"], *rows) if x)


def sources(group, q):
    """證據可以引用的地方 → 純文字。"""
    out = {"stem": plain(q["stem"]), "passage": plain(group["passage"])}
    # 沒有標示代號的多篇文本照順序編 1、2…，和頁面分頁的寫法相同（Passage.tsx）。
    for i, p in enumerate(group["passage_parts"], 1):
        out[f"part:{p['label'] or i}"] = plain("\n".join(x for x in (p["title"], p["text"]) if x))
    if group["figures"]:
        out["figure"] = plain("\n".join(figure_text(f) for f in group["figures"]))
    for k, v in options_of(group, q).items():
        out[f"option:{k}"] = plain(v)
    return {k: v for k, v in out.items() if v}


def normalize_answer(v):
    """'b'、'BE'、['E','B'] → 排好序的大寫字母串；看不懂回傳 None。"""
    if isinstance(v, list):
        v = "".join(str(x) for x in v)
    if not isinstance(v, str):
        return None
    letters = sorted(set(re.sub(r"[\s,、()]", "", v).upper()))
    return "".join(letters) if letters and all("A" <= c <= "Z" for c in letters) else None


def is_correct(key, mode, mine):
    want = normalize_answer(key["answer"])
    if mode != "multi_select":
        return mine is not None and mine in {want, *(normalize_answer(a) for a in key["accepted"])}
    return mine is not None and mine == want
