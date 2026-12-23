#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
檢查 data/exams/parsed-social/*.json 是否符合 `gsat-social-exam/v1`
（docs/social-exam-json-schema.md）。有 error 以 1 結束。只用標準函式庫。

  python3 tools/validate_social_exam.py --all
  python3 tools/validate_social_exam.py data/exams/parsed-social/gsat-social-115.json
  python3 tools/validate_social_exam.py --all --answers /path/to/papers

每題答案都和 tools/social_import/answer-keys.json（從官方答案檔抄出的一年一行）比對；
--answers：另外直接讀 {year}-answer.txt（官方答案檔轉成的文字）再比對一次。
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARSED = os.path.join(ROOT, "data", "exams", "parsed-social")
FIGURES = os.path.join(ROOT, "data", "exams", "figures-social")
KEYS = os.path.join(ROOT, "tools", "social_import", "answer-keys.json")
SCHEMA = "gsat-social-exam/v1"

SUBJECTS = {"history", "geography", "civics"}
SECTION_TYPES = {"single", "mixed", "constructed"}
FIG_KINDS = {"map", "chart", "photo", "illustration", "document", "diagram", "table_image"}
# 每年的（總題數, 單選題數）
COUNTS = {111: (67, 57), 112: (66, 56), 113: (64, 54), 114: (64, 54), 115: (65, 54)}
FULL_SCORE = 144
MAX_FIG_BYTES = 350_000
# 這些欄位一出現就代表可能收進了官方參考答案或評分標準（受著作權保護，不得收錄）
FORBIDDEN_KEYS = {"scoring_notes", "reference_answer", "official_answer", "rubric", "scoring_criteria", "solution_official"}
FORBIDDEN_WORDS = ("大考中心", "大學入學考試中心", "CEEC", "ceec.edu.tw", "評分原則", "參考答案")
BAD_SPACE = re.compile(r"[\u00a0\u2000-\u200b\u202f\u205f\u2028\u2029\ufeff\u00ad\t\r]")
TAG = re.compile(r"</?[A-Za-z][^>]*>")
MARK = re.compile(r"\[\[(TABLE|FIG):(\d+)\]\]")


class Report:
    def __init__(self, name):
        self.name, self.errors, self.warnings = name, [], []

    def err(self, msg):
        self.errors.append(msg)

    def warn(self, msg):
        self.warnings.append(msg)


def walk(value, path=""):
    """所有（路徑, 鍵, 值）。"""
    if isinstance(value, dict):
        for k, v in value.items():
            yield path, k, v
            yield from walk(v, f"{path}.{k}")
    elif isinstance(value, list):
        for i, v in enumerate(value):
            yield from walk(v, f"{path}[{i}]")


def parse_answers(text):
    """官方答案檔的文字：一列有幾組「題號 答案」；非選擇題是「／」。"""
    out = {}
    for line in text.splitlines():
        for no, ans in re.findall(r"(?<!\d)(\d{1,2})\s+([A-D]|／|/)(?=\s|$)", line):
            out[int(no)] = ans.replace("/", "／")
    return out


def check_text(r, at, text, markers=True):
    """標籤只能是 <u>、<b>，要成對、不交錯、裡面有字；不能有怪空格；標記只在題幹。"""
    if BAD_SPACE.search(text):
        r.err(f"{at}：有不該出現的空白字元")
    stack = []
    for m in TAG.finditer(text):
        tag = m.group(0)
        if tag in ("<u>", "<b>"):
            if tag[1] in stack:
                r.err(f"{at}：{tag} 重複巢狀")
            stack.append(tag[1])
        elif tag in ("</u>", "</b>"):
            if not stack or stack.pop() != tag[2]:
                r.err(f"{at}：{tag} 沒有對應的開頭")
                return
        else:
            r.err(f"{at}：不允許的標籤 {tag}")
    if stack:
        r.err(f"{at}：標籤沒有收尾 {stack}")
    if re.search(r"<([ub])></\1>", text):
        r.err(f"{at}：空的標籤")
    if not markers and MARK.search(text):
        r.err(f"{at}：這裡不能放表或圖的標記")


def image_size(path):
    """PNG／JPEG 的（格式, 寬, 高）；看不懂回傳 None。"""
    with open(path, "rb") as f:
        data = f.read()
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return (".png", *struct.unpack(">II", data[16:24]))
    if data[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(data):
            if data[i] != 0xFF:
                return None
            marker, size = data[i + 1], struct.unpack(">H", data[i + 2:i + 4])[0]
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                h, w = struct.unpack(">HH", data[i + 5:i + 9])
                return ".jpg", w, h
            i += 2 + size
    return None


def check_figure(r, at, fig, pid, root, seen):
    if not isinstance(fig, dict) or not isinstance(fig.get("id"), str):
        r.err(f"{at}：圖的格式不對")
        return
    at = f"{at} 圖 {fig['id']}"
    if fig["id"] in seen:
        r.err(f"{at}：id 重複")
    seen.add(fig["id"])
    if fig.get("kind") not in FIG_KINDS:
        r.err(f"{at}：kind 不對：{fig.get('kind')}")
    label = fig.get("label")
    if label is not None and not re.fullmatch(r"(圖|照片)\d+(、(圖|照片)\d+)*", str(label)):
        r.err(f"{at}：label 應該像「圖1」「照片2」：{label}")
    alt = str(fig.get("alt") or "")
    if len(alt.strip()) < 15:
        r.err(f"{at}：alt 太短")
    check_text(r, f"{at} alt", alt, markers=False)
    want = f"data/exams/figures-social/{pid}/{fig['id']}"
    file = str(fig.get("file") or "")
    if os.path.splitext(file)[0] != want:
        r.err(f"{at}：file 應該是 {want}.png 或 .jpg")
        return
    path = os.path.join(root, file)
    if not isinstance(fig.get("removed", False), bool):
        r.err(f"{at}：removed 只能是 true 或 false")
    elif fig.get("removed"):
        # 已下架：網站不輸出這張圖，原檔可以刪掉
        if os.path.isfile(path):
            r.warn(f"{at}：已下架，但圖檔還在 {file}")
        return
    if not os.path.isfile(path):
        r.err(f"{at}：找不到圖檔 {file}")
        return
    size = image_size(path)
    if size is None or size[0] != os.path.splitext(file)[1]:
        r.err(f"{at}：圖檔格式和副檔名不符")
    elif size[1:] != (fig.get("width"), fig.get("height")):
        r.err(f"{at}：寬高應該是 {size[1]}×{size[2]}")
    if os.path.getsize(path) > MAX_FIG_BYTES:
        r.err(f"{at}：圖檔超過 {MAX_FIG_BYTES} bytes")
    src = fig.get("source") or {}
    if not isinstance(src.get("page"), int) or len(src.get("bbox_pt") or []) != 4:
        r.err(f"{at}：source 要有 page 與 bbox_pt")


def check_table(r, at, t):
    rows = t.get("rows") if isinstance(t, dict) else None
    if not rows or not all(isinstance(row, list) and all(isinstance(c, str) for c in row) for row in rows):
        r.err(f"{at}：表格的 rows 要是字串的二維陣列")
        return
    if len({len(row) for row in rows}) != 1:
        r.err(f"{at}：每一列的欄數不同")
        return
    if t.get("kind") not in ("data", "answer_form"):
        r.err(f"{at}：kind 不對")
    if not 1 <= t.get("header_rows", 0) <= len(rows):
        r.err(f"{at}：header_rows 不對")
    if t.get("caption") is not None and not re.fullmatch(r"表\d+", t["caption"]):
        r.err(f"{at}：caption 應該像「表1」")
    taken = set()
    for row, col, rs, cs in t.get("merges") or []:
        cells = {(i, j) for i in range(row, row + rs) for j in range(col, col + cs)}
        if row + rs > len(rows) or col + cs > len(rows[0]) or len(cells) < 2:
            r.err(f"{at}：merges 超出表格：{[row, col, rs, cs]}")
            continue
        if cells & taken:
            r.err(f"{at}：merges 重疊：{[row, col, rs, cs]}")
        taken |= cells
        if any(rows[i][j] for i, j in cells - {(row, col)}):
            r.err(f"{at}：被合併的格子要是空字串：{[row, col, rs, cs]}")
    for i, row in enumerate(rows):
        for j, c in enumerate(row):
            check_text(r, f"{at}[{i}][{j}]", c, markers=False)
    if t.get("kind") == "data":
        blank = [(i, j) for i, row in enumerate(rows) for j, c in enumerate(row) if not c and (i, j) not in taken and (i, j) != (0, 0)]
        if blank:
            r.err(f"{at}：資料表有空格：{blank}")


def check_block(r, at, block, pid, root, seen):
    """題幹（或題組題文）連同自己的表與圖：標記要從 1 起連號，而且和 tables、figures 一一對上。"""
    text = block.get("stem")
    tables, figures = block.get("tables"), block.get("figures")
    if not isinstance(tables, list) or not isinstance(figures, list):
        r.err(f"{at}：缺 tables 或 figures")
        return
    if text is not None:
        check_text(r, at, text)
        found = {"TABLE": [], "FIG": []}
        for kind, k in MARK.findall(text):
            found[kind].append(int(k))
        for kind, have in (("TABLE", tables), ("FIG", figures)):
            if found[kind] != list(range(1, len(have) + 1)):
                r.err(f"{at}：[[{kind}:k]] 標記 {found[kind]} 和資料的 {len(have)} 個對不上")
        rest = MARK.sub("", text)
        if "[[" in rest or "]]" in rest:
            r.err(f"{at}：有寫錯的標記")
        if re.search(r"^表\d+$", rest, re.M):
            r.err(f"{at}：表號應該放在 caption")
    elif tables or figures:
        r.err(f"{at}：沒有題文卻有表或圖")
    for i, t in enumerate(tables, 1):
        check_table(r, f"{at} 表 {i}", t)
    for f in figures:
        check_figure(r, at, f, pid, root, seen)


def check_item(r, at, it, pid, root, seen):
    if it.get("subject") not in SUBJECTS:
        r.err(f"{at}：subject 不對：{it.get('subject')}")
    if it.get("label") != str(it.get("no")):
        r.err(f"{at}：label 要和題號相同")
    if not isinstance(it.get("stem"), str) or len(it["stem"].strip()) < 5:
        r.err(f"{at}：題幹太短")
        return
    if not isinstance(it.get("points"), int) or not 1 <= it["points"] <= 10:
        r.err(f"{at}：配分不對：{it.get('points')}")
    check_block(r, at, it, pid, root, seen)
    kind = it.get("type")
    if kind == "single":
        opts = it.get("options")
        if not isinstance(opts, dict) or list(opts) != ["A", "B", "C", "D"]:
            r.err(f"{at}：單選要有 A–D 四個選項")
            return
        figs = it.get("options_figures")
        if figs is not None:
            if list(figs) != list(opts):
                r.err(f"{at}：options_figures 要有 A–D")
            for k, f in figs.items():
                check_figure(r, f"{at}({k})", f, pid, root, seen)
        for k, v in opts.items():
            check_text(r, f"{at}({k})", v, markers=False)
            if not v and not figs:
                r.err(f"{at}({k})：選項是空的")
        texts = [v for v in opts.values() if v]
        if len(set(texts)) != len(texts):
            r.err(f"{at}：選項重複")
        if it.get("answer") not in opts:
            r.err(f"{at}：答案不在選項裡：{it.get('answer')}")
        if it.get("points") != 2:
            r.err(f"{at}：單選每題 2 分")
        s = it.get("stats")
        if not isinstance(s, dict) or set(s) != {"P", "D"}:
            r.err(f"{at}：單選要有 stats 的 P 與 D")
        elif not (0 < s["P"] <= 1 and -1 <= s["D"] <= 1):
            r.err(f"{at}：stats 要是 0–1 的比例")
        if "constructed" in it:
            r.err(f"{at}：單選不能有 constructed")
        if any(t.get("kind") != "data" for t in it["tables"]):
            r.err(f"{at}：單選的表格應該是 data")
    elif kind == "constructed":
        if it.get("options") is not None or it.get("answer") is not None or it.get("stats"):
            r.err(f"{at}：非選擇題不能有選項、答案或 stats")
        c = it.get("constructed") or {}
        if c.get("official_answer_stored") is not False:
            r.err(f"{at}：constructed.official_answer_stored 必須是 false")
        for k in ("has_drawing", "sheet_only"):
            if not isinstance(c.get(k), bool):
                r.err(f"{at}：constructed.{k} 要是 true 或 false")
        if set(c) - {"official_answer_stored", "has_drawing", "sheet_only"}:
            r.err(f"{at}：constructed 有不認識的欄位")
        if c.get("sheet_only") and it["tables"]:
            r.err(f"{at}：sheet_only 表示題本沒有作答表格")
        if "分" not in it["stem"]:
            r.err(f"{at}：非選擇題的題幹要有配分")
    else:
        r.err(f"{at}：type 不對：{kind}")


def validate(paper, name="", root=ROOT, keys=None, answers=None):
    """keys：{年: "BADC…／"}；answers：{年: {題號: 答案}}（直接讀官方答案檔）。"""
    r = Report(name or str(paper.get("id")))
    pid, year = str(paper.get("id")), paper.get("year")
    if paper.get("schema") != SCHEMA:
        r.err(f"schema 應該是 {SCHEMA}")
    if pid != f"gsat-social-{year}" or (name and os.path.basename(name) != f"{pid}.json"):
        r.err(f"id、year、檔名對不上：{pid}")
    if paper.get("subject") != "social" or paper.get("exam") != "gsat":
        r.err("subject 應該是 social、exam 應該是 gsat")
    for path, key, value in walk(paper):
        if key in FORBIDDEN_KEYS:
            r.err(f"{path}.{key}：不能收錄官方參考答案或評分標準")
        for v in value if isinstance(value, list) else [value]:
            if isinstance(v, str):
                for w in FORBIDDEN_WORDS:
                    if w in v:
                        r.err(f"{path}.{key}：出現不能用的字詞「{w}」")
    sections = paper.get("sections") or []
    if not sections:
        r.err("沒有 sections")
        return r
    items, seen, group_ids, stems = [], set(), set(), {}
    for s in sections:
        sat = f"{s.get('id')}"
        if s.get("type") not in SECTION_TYPES:
            r.err(f"{sat}：type 不對")
        mine = []
        for g in s.get("groups") or []:
            gid = g.get("id")
            if gid in group_ids:
                r.err(f"{gid}：id 重複")
            group_ids.add(gid)
            gi = g.get("items") or []
            if not gi:
                r.err(f"{gid}：沒有題目")
                continue
            mine += gi
            check_block(r, str(gid), g, pid, root, seen)
            if g.get("stem") is None:
                if len(gi) != 1 or g.get("group_label") is not None:
                    r.err(f"{gid}：沒有題文的只能放一題，group_label 要是 null")
            else:
                want = f"{gi[0].get('no')}-{gi[-1].get('no')}為題組"
                if len(gi) < 2 or g.get("group_label") != want:
                    r.err(f"{gid}：group_label 應該是「{want}」，而且至少兩題")
                if g["stem"] in stems:
                    r.err(f"{gid}：題文和 {stems[g['stem']]} 重複，應該合成一個題組")
                stems[g["stem"]] = gid
                for it in gi:
                    if g["stem"] in str(it.get("stem")):
                        r.err(f"第 {it.get('no')} 題：題幹重複了題組的題文")
        for it in mine:
            check_item(r, f"第 {it.get('no')} 題", it, pid, root, seen)
            if s.get("type") in ("single", "constructed") and it.get("type") != s["type"]:
                r.err(f"第 {it.get('no')} 題：題型和大題 {sat} 不符")
        total = sum(it.get("points") or 0 for it in mine)
        if total != s.get("points_total"):
            r.err(f"{sat}：配分加總 {total}，points_total 是 {s.get('points_total')}")
        items += mine
    by_id = {s.get("id"): s for s in sections}
    listed = [i for p in paper.get("parts") or [] for i in p.get("sections") or []]
    if listed != list(by_id):
        r.err("parts 列的大題和 sections 對不上")
    for p in paper.get("parts") or []:
        total = sum(by_id[i].get("points_total") or 0 for i in p.get("sections") or [] if i in by_id)
        printed = re.search(r"占(\d+)分", str(p.get("title")))
        if total != p.get("points") or not printed or int(printed.group(1)) != total:
            r.err(f"「{p.get('title')}」的配分和小題加總 {total} 不同")
    if sum(it.get("points") or 0 for it in items) != FULL_SCORE or paper.get("full_score") != FULL_SCORE:
        r.err(f"全卷配分應該是 {FULL_SCORE}")
    nos = [it.get("no") for it in items]
    if nos != list(range(1, len(nos) + 1)):
        r.err("題號要從 1 起連續")
    count = (len(items), sum(it.get("type") == "single" for it in items))
    if year not in COUNTS:
        r.err(f"沒有 {year} 的預期題數，請加到 COUNTS")
    elif count != COUNTS[year]:
        r.err(f"題數（全部, 單選）是 {count}，應該是 {COUNTS[year]}")
    # 表號、圖號從 1 起連續，沒有漏抄
    tables = [t for s in sections for g in s["groups"] for b in [g, *g["items"]] for t in b.get("tables") or []]
    figs = [f for s in sections for g in s["groups"] for b in [g, *g["items"]] for f in b.get("figures") or []]
    for word, labels in (("表", [t.get("caption") for t in tables]), ("圖", [f.get("label") for f in figs]), ("照片", [f.get("label") for f in figs])):
        have = [int(n) for x in labels if x for n in re.findall(rf"{word}(\d+)", x)]
        if have != list(range(1, len(have) + 1)):
            r.err(f"{word}號不連續：{have}")
    mine_keys = {it["no"]: it.get("answer") or "／" for it in items if isinstance(it.get("no"), int)}
    if keys is not None:
        want = keys.get(str(year))
        if want is None:
            r.err(f"answer-keys.json 沒有 {year}")
        else:
            compare_keys(r, mine_keys, dict(enumerate(want, 1)), "answer-keys.json")
    if answers is not None:
        compare_keys(r, mine_keys, answers.get(year) or {}, "官方答案檔")
    return r


def compare_keys(r, mine, want, source):
    if set(mine) != set(want):
        r.err(f"{source} 的題號和資料不同：{sorted(set(mine) ^ set(want))}")
    for no in sorted(set(mine) & set(want)):
        if mine[no] != want[no]:
            r.err(f"第 {no} 題答案 {mine[no]}，{source} 是 {want[no]}")


def orphans(papers, root=ROOT):
    """沒有被任何題目用到的圖檔。"""
    used = {v for p in papers for _, k, v in walk(p) if k == "file"}
    base = os.path.join(root, "data", "exams", "figures-social")
    out = []
    for f in sorted(glob.glob(os.path.join(base, "*", "*"))):
        rel = os.path.relpath(f, root).replace(os.sep, "/")
        if rel not in used:
            out.append(rel)
    return out


def main():
    ap = argparse.ArgumentParser(description="檢查 gsat-social-exam/v1")
    ap.add_argument("files", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--answers", help="官方答案檔文字（{year}-answer.txt）的資料夾")
    ap.add_argument("-q", "--quiet", action="store_true", help="只印有問題的檔案")
    a = ap.parse_args()
    files = sorted(glob.glob(os.path.join(PARSED, "*.json"))) if a.all else a.files
    if not files:
        ap.error("請給檔案，或用 --all")
    with open(KEYS, encoding="utf-8") as f:
        keys = json.load(f)["keys"]
    reports, papers = [], []
    for path in files:
        with open(path, encoding="utf-8") as f:
            paper = json.load(f)
        answers = None
        if a.answers:
            with open(os.path.join(a.answers, f"{paper.get('year')}-answer.txt"), encoding="utf-8") as f:
                answers = {paper.get("year"): parse_answers(f.read())}
        papers.append(paper)
        reports.append(validate(paper, path, keys=keys, answers=answers))
    if a.all:
        extra = Report("全部")
        years = {p.get("year") for p in papers}
        if years != set(COUNTS):
            extra.err(f"缺少年度：{sorted(set(COUNTS) - years)}")
        for f in orphans(papers):
            extra.err(f"沒有用到的圖檔：{f}")
        reports.append(extra)
    bad = 0
    for r in reports:
        bad += bool(r.errors)
        if r.errors or r.warnings or not a.quiet:
            print(f"{'FAIL' if r.errors else 'ok  '} {os.path.basename(r.name)}（error {len(r.errors)}、warning {len(r.warnings)}）")
        for m in r.errors:
            print(f"  error   {m}")
        for m in r.warnings:
            print(f"  warning {m}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
