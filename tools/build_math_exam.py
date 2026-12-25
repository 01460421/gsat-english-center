#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
學測數學A／數學B、分科測驗數學甲／數學乙（108 課綱）與舊課綱學測數學（100–110）題本 → `gsat-math-exam/v1`
JSON 骨架（docs/math-exam-json-schema.md）。

輸入：官方 Word 版題本（經 tools/docx_math_draft.py 轉成草稿）＋選擇（填）題答案 PDF。
輸出：data/exams/parsed-math/{id}.json 的「骨架」：大題、題組、題號、題幹、選項、
官方答案（選擇題、選填格）、配分。選填題的作答格式（template）、圖、表與所有
修正，要看 PDF 頁面影像後人工補上；所以本工具預設不覆寫既有檔案。

不收錄非選擇題的參考答案與評分原則（只記錄題型與配分）。

用法（讀不可信檔案，請用 -I）：
  python3 -I tools/build_math_exam.py --subject a --year 115 [--out PATH] [--force]
  python3 -I tools/build_math_exam.py --subject old --year 110 [--docx PATH]
  python3 -I tools/build_math_exam.py --subject ast-a --year 115   # 分科測驗數學甲（111 起）
  python3 -I tools/build_math_exam.py --subject ast-b --year 115   # 分科測驗數學乙（114 起）
  python3 -I tools/build_math_exam.py --subject ast-a --year 105   # 指定科目考試（101–110，舊課綱）→ math-drafts/

分科測驗（id ast-matha-*、ast-mathb-*）：骨架把題本的作答格換成 `[[FILL]]`，看得出的答案版面放在
`fill.template` 當草稿（格子寫成 `[[?]]`）。看過 PDF 後用 `apply_cell_template()` 填入正式的 template。
指定科目考試（--subject ast-a／ast-b，101–110 學年度）：第壹部分是單選、多選、選填 A、B、C…（答案卡列號接在
多選題後面連號），第貳部分是兩大題非選擇題（section type `constructed`，小題 label「一(1)」）。骨架寫到
data/exams/math-drafts/，不碰 parsed-math；轉錄、解題、發布的步驟見 docs/ast-math-old-guide.md。
只有一格的選填題（題本把格子印成題號的圈號，答案檔也只寫題號，例如 111 數學甲第 12 題）在
`fill.official_cells` 記題號，網站就照題本顯示⑫。骨架的題型與配分會和
tools/math_exam_spec.py 登記的卷面結構比對，不符就停下來。

舊課綱（--subject old，id gsat-math-{學年度}）：第貳部分是選填題 A、B、C…，答案卡列號
（⑭⑮…）全卷連號。骨架裡選填題的 `fill.official_cells` 與 template 留空，全卷的選填
答案（列號→劃記）暫放在頂層 `_fill_key`；看過 PDF 後用 `apply_official_template()`
依「用列號寫的 template」（例如 `\frac{[[19]]}{[[20]][[21]]}`）填入 cells／answer_cells，
全部選填題處理完再刪掉 `_fill_key`（validator 看到底線開頭的頂層欄位會報 error）。
100–102 的官方 Word 檔是舊版 .doc：先用 LibreOffice（headless、獨立的設定目錄）轉成
.docx 再以 --docx 指定；轉檔後 OLE 的 ProgID 會變成空字串，docx_math_draft 仍會讀出
MathType（MTEF v5）公式，Equation 3.0（MTEF v3）物件則留 [[EQ-ERROR]] 由人工依 PDF 補。
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import docx_math_draft as dd  # noqa: E402
import math_exam_spec as spec  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(ROOT, "data", "exams", "math-manifest.json")
OUT_DIR = spec.PARSED_DIR
SCHEMA = spec.SCHEMA
# --subject 的代號 → subject
CLI_SUBJECTS = {"a": "math_a", "b": "math_b", "old": "math", "ast-a": "ast_math_a", "ast-b": "ast_math_b"}

CN_NUM = "一二三四五六七八九十"


def manifest_sources(exam, year, stats_exam="gsat-matha"):
    with open(MANIFEST, encoding="utf-8") as f:
        items = [it for it in json.load(f)["items"]
                 if it["exam"] == exam and it["year"] == year and it["session"] == "regular"]
    src = {"paper": None, "paper_word": [], "answer": [], "answer_sheet": [], "stats": [],
           "scoring_not_stored": []}
    for it in items:
        p, sub = it["local_path"], it["subkind"]
        if sub == "paper":
            src["paper"] = p
        elif sub == "paper_word":
            src["paper_word"].append(p)
        elif sub == "answer":
            src["answer"].append(p)
        elif sub == "answer_sheet":
            src["answer_sheet"].append(p)
        elif sub == "scoring":
            src["scoring_not_stored"].append(p)
    # 統計檔是各科合併檔，只掛在 stats_exam（學測 gsat-matha、分科測驗 ast-matha）下
    with open(MANIFEST, encoding="utf-8") as f:
        for it in json.load(f)["items"]:
            if it["kind"] == "stats" and it["year"] == year and it["exam"] == stats_exam:
                src["stats"].append(it["local_path"])
    return src


ANS_RX = re.compile(r"(?<![\d-])(\d{1,2}(?:-\d{1,2})?)[ \t]+((?:[1-9](?:,[1-9])+)|[0-9]|／|－|-|±)(?=[ \t]|$)",
                    re.M)


def parse_answer_key(pdf_path):
    exe = shutil.which("pdftotext")
    txt = subprocess.run([exe, "-q", "-layout", "-enc", "UTF-8", pdf_path, "-"],
                         capture_output=True, timeout=60).stdout.decode("utf-8", "replace")
    key = {}
    for m in ANS_RX.finditer(txt):
        k, v = m.group(1), m.group(2)
        if v == "－":
            v = "-"
        if k in key and key[k] != v:
            raise ValueError(f"answer key conflict at {k}: {key[k]} vs {v}")
        key[k] = v
    return key


SEC_RX = re.compile(r"^([一二三四五六七八九十]+)、\s*(單選題|多選題|選填題|混合題|非選擇題)[^（(]*[（(]占\s*(\d+)\s*分[）)]")
PART_RX = re.compile(r"^第([壹貳參肆])部分[、，：:]\s*(.+?)[（(]占\s*(\d+)\s*分[）)]")
ITEM_RX = re.compile(r"^((?:\[\[(?:IMG|TXBX) [^\]]*\]\]\s*)*)(\d{1,2})\.\s*\t?(.*)$")
LEAD_MARK_RX = re.compile(r"\[\[(IMG|TXBX) ([^\]]*)\]\]")
OPT_RX = re.compile(r"\((\d)\)\s*")
GROUP_RX = re.compile(r"^(\d{1,2})\s*[-－至~]\s*(\d{1,2})\s*題為題組")
PAGE_NOTE_RX = re.compile(r"\[\[TXBX (?:背面還有試題|[-\d| ]+)\]\]")
EACH_RX = re.compile(r"每題\s*(\d+)\s*分")
MIXED_TAG_RX = re.compile(r"[（(]\s*(單選題|多選題|選填題|非選擇題)\s*[，,]\s*(\d+)\s*分\s*[）)]\s*$")
AST_TAG_RX = re.compile(MIXED_TAG_RX.pattern.replace(r"\s*$", ""))

SEC_TYPE = {"單選題": "single", "多選題": "multi", "選填題": "fill", "混合題": "mixed",
            "非選擇題": "mixed"}
ITEM_TYPE = {"單選題": "single", "多選題": "multi", "選填題": "fill", "非選擇題": "constructed"}


def _option_marks(ln):
    """一行中選項標記 (n) 的位置：不在 $…$ 內，且在行首或空白之後。"""
    marks, in_math = [], False
    for i, ch in enumerate(ln):
        if ch == "$":
            in_math = not in_math
            continue
        if in_math or ch != "(":
            continue
        m = OPT_RX.match(ln, i)
        if m and (i == 0 or ln[i - 1] in " \t\u3000"):
            marks.append((i, m.end(), m.group(1)))
    return marks


def split_options(lines):
    """選項行（可能一行多個、用 tab 分隔）→ {"1": "...", ...}；回傳 (stem_lines, options)。"""
    opts = {}
    stem = []
    cur = None
    for ln in lines:
        s = re.sub(r"\]\]\(", "]] (", ln.strip())
        lead = re.match(r"^((?:\[\[(?:IMG|TXBX) [^\]]*\]\]\s*)+)", s)
        if lead and _option_marks(s[lead.end():])[:1] and _option_marks(s[lead.end():])[0][0] == 0:
            stem.append(lead.group(1))  # 圖的標記留在題幹，選項照常切
            s = s[lead.end():]
        marks = _option_marks(s)
        if marks and marks[0][0] == 0:
            for j, (st, en, k) in enumerate(marks):
                end = marks[j + 1][0] if j + 1 < len(marks) else len(s)
                cur = k
                opts[k] = s[en:end].strip()
        elif cur is not None:
            opts[cur] = (opts[cur] + " " + s).strip()
        else:
            stem.append(ln)
    return stem, opts


def extract_tables(lines):
    """草稿中的 [[TABLE]]…[[/TABLE]] 區塊 → rows；原位置換成 [[TABLE:k]]。"""
    out, tables, cur = [], [], None
    for ln in lines:
        s = ln.strip()
        if s == "[[TABLE]]":
            cur = []
            continue
        if s == "[[/TABLE]]" and cur is not None:
            tables.append({"caption": None, "rows": [[clean(c) for c in r.split("｜")] for r in cur]})
            out.append(f"[[TABLE:{len(tables)}]]")
            cur = None
            continue
        if cur is not None:
            cur.append(ln.strip("\n"))
        else:
            out.append(ln)
    return out, tables


def clean(s):
    s = s.replace("\t", " ")
    s = s.replace("$$", "")  # 相鄰的兩段公式合併
    s = re.sub(r"\[\[IMG media/image\d+\.wmf\]\]", "", s)
    s = re.sub(r" {2,}", " ", s)
    return s.strip()


BOX_RX = re.compile(r"\$?\[\[BOX[^\]]*\]\]\$?")


def boxes_to_fill(stem):
    """題幹裡 Word 版的作答格 [[BOX …]] → 一個 [[FILL]]；回傳 (stem, template 草稿)。

    草稿的格子寫成 [[?]]：Word 版一個外框可能是好幾格，格數與版面要看 PDF 決定。
    """
    boxes = list(BOX_RX.finditer(stem))
    if not boxes:
        return stem, None
    a, b = boxes[0].start(), boxes[-1].end()
    # 作答格若在一段公式裡（例如 $x-[[BOX]]y+[[BOX]]z=[[BOX]]$），整段公式都算格式
    if stem[:a].count("$") % 2:
        a = stem.rfind("$", 0, a)
    if stem[b:].count("$") % 2:
        b = stem.find("$", b) + 1
    guess = BOX_RX.sub("[[?]]", stem[a:b]).replace("$", "")
    return stem[:a] + "[[FILL]]" + stem[b:], guess


def apply_cell_template(item, tpl):
    """108 課綱的選填題：看過 PDF 後寫的 template（格子 [[題號-格號]]）→ template 與 answer_latex。

    格子要和答案檔的格子（骨架的 fill.cells）順序、數目完全相同，否則 ValueError。
    """
    fill = item["fill"]
    cells = re.findall(r"\[\[(\d+-\d+)\]\]", tpl)
    if cells != fill["cells"]:
        raise ValueError(f"第{item['no']}題：template 的格子 {cells} 與答案檔 {fill['cells']} 不同")
    latex = tpl
    for c in cells:
        latex = latex.replace(f"[[{c}]]", fill["answer_cells"][c])
    fill["template"], fill["answer_latex"] = tpl, latex


def build(subject, year):
    cfg = spec.SUBJECTS[CLI_SUBJECTS[subject]]
    exam = cfg["prefix"]
    is_ast = cfg["exam"] == "ast"
    if year < cfg["year_min"] or year in spec.AST_NO_PAPER.get(CLI_SUBJECTS[subject], ()):
        raise SystemExit(f"沒有 {year} 學年度的{cfg['label']}")
    src = manifest_sources(exam, year, cfg["stats_exam"])
    if not src["paper"] or not src["paper_word"] or not src["answer"]:
        raise SystemExit(f"manifest 沒有 {exam} {year} 的題本、Word 版或答案"
                         "（先跑 tools/fetch_ceec_math.py discover／fetch）")
    docx = os.path.join(ROOT, src["paper_word"][0])
    text, stats, warns = dd.draft(docx)
    lines = text.split("\n")
    if is_ast:  # 部分年度把大題說明排在一格表格裡
        lines = _unwrap_instruction_tables(lines)
    key = parse_answer_key(os.path.join(ROOT, src["answer"][0]))

    m = re.search(r"考試時間[：:]\s*(\d+)\s*分鐘", text)
    time_minutes = int(m.group(1)) if m else None
    rules = {}
    for n_ln, ln in enumerate(lines):
        mm = re.match(r"^[˙․・]\s*(單選題|多選題|選填題)[：:]?(.*)$", ln)
        if mm:
            rule = mm.group(2)
            if is_ast:  # 封面的一條說明可能被手動斷行切開
                for more in lines[n_ln + 1:]:
                    if rule.rstrip().endswith("。") or re.match(r"^[˙․・※]|^第[壹貳]部分", more):
                        break
                    rule += more.strip()
            rules[ITEM_TYPE[mm.group(1)]] = clean(rule)

    parts, sections = [], []
    cur_part = cur_sec = cur_group = cur_item = None
    pending_part_instr = False
    ref_lines = []
    in_ref = False
    item_lines = []

    def flush_item():
        nonlocal cur_item, item_lines
        if cur_item is None:
            return
        item_lines, tables = extract_tables(item_lines)
        if tables:
            cur_item["tables"] = tables
        if is_ast:  # 換頁處的「背面還有試題」文字方塊會落在題尾，擋住配分標示
            item_lines = [x for x in item_lines if not PAGE_NOTE_RX.fullmatch(x.strip())]
        stem_lines, opts = split_options(item_lines)
        stem = clean(" ".join(stem_lines))
        # 分科測驗的配分標示後面可能還有「（註：…）」，不一定在題尾
        mt = AST_TAG_RX.search(clean(" ".join(item_lines))) if is_ast else MIXED_TAG_RX.search(stem)
        if is_ast and opts and (ITEM_TYPE[mt.group(1)] if mt else cur_item["type"]) in ("fill", "constructed"):
            # 選填、非選擇題題幹裡的 (1)(2) 是條件或步驟，不是選項
            stem, opts = clean(" ".join(item_lines)), {}
        if mt:
            cur_item["type"] = ITEM_TYPE[mt.group(1)]
            cur_item["points"] = int(mt.group(2))
            cur_item["type_label_raw"] = mt.group(0).strip()
        if is_ast:
            stem, cur_item["_template_guess"] = boxes_to_fill(stem)
        cur_item["stem"] = stem
        cur_item["options"] = {k: clean(v) for k, v in opts.items()} or None
        cur_group["items"].append(cur_item)
        cur_item, item_lines = None, []

    def close_group_stem(g):
        if g is None or "_lines" not in g:
            return
        lines_, tables = extract_tables(g.pop("_lines"))
        g["stem"] = clean(" ".join(x.strip() for x in lines_)) or None
        if tables:
            g["tables"] = tables

    def new_group(label=None):
        nonlocal cur_group
        cur_group = {"id": f"{cur_sec['id']}g{len(cur_sec['groups']) + 1}",
                     "group_label": label, "stem": None, "figures": [], "items": []}
        cur_sec["groups"].append(cur_group)

    for ln in lines:
        s = ln.strip()
        if s.startswith("參考公式"):
            flush_item()
            in_ref = True
            continue
        if in_ref:
            ref_lines.append(clean(s))
            continue
        pm = PART_RX.match(s.replace(" ", ""))
        if pm:
            flush_item()
            cur_part = {"title": s, "points": int(pm.group(3)), "instructions": None,
                        "sections": []}
            parts.append(cur_part)
            pending_part_instr = True
            if "混合題" in s or "非選擇題" in s:
                # 第貳部分本身就是一個大題（不再有「一、」標題）
                cur_sec = {"id": f"s{len(sections) + 1}", "type": "mixed", "title": s,
                           "instructions": None, "points_total": int(pm.group(3)),
                           "points_each": None, "groups": []}
                sections.append(cur_sec)
                cur_part["sections"].append(cur_sec["id"])
                cur_group = None
            continue
        sm = SEC_RX.match(s)
        if sm:
            flush_item()
            pending_part_instr = False
            cur_sec = {"id": f"s{len(sections) + 1}", "type": SEC_TYPE[sm.group(2)],
                       "title": s, "instructions": None, "points_total": int(sm.group(3)),
                       "points_each": None, "groups": []}
            sections.append(cur_sec)
            if cur_part:
                cur_part["sections"].append(cur_sec["id"])
            cur_group = None
            continue
        if cur_sec is None:
            continue
        if s.startswith("說明") and cur_item is None:
            if pending_part_instr and cur_sec["type"] == "mixed" and not cur_sec["groups"]:
                cur_part["instructions"] = clean(s)
                cur_sec["instructions"] = clean(s)
            else:
                cur_sec["instructions"] = clean(s)
            em = EACH_RX.search(s)
            if em:
                cur_sec["points_each"] = int(em.group(1))
            continue
        if pending_part_instr and cur_item is None and not cur_sec["groups"] and \
                not GROUP_RX.match(s) and not ITEM_RX.match(s):
            cur_part["instructions"] = clean((cur_part["instructions"] or "") + s)
            cur_sec["instructions"] = cur_part["instructions"]
            continue
        gm = GROUP_RX.match(s)
        if gm:
            flush_item()
            new_group(s)
            continue
        im = ITEM_RX.match(s)
        if im and (cur_item is None or 0 < int(im.group(2)) - cur_item["no"] <= 5) and \
                not OPT_RX.match(s):
            flush_item()
            if cur_group is None or (cur_group["group_label"] is None and cur_group["items"]):
                new_group()
            close_group_stem(cur_group)
            no = int(im.group(2))
            st = SEC_TYPE.get(cur_sec["type"], cur_sec["type"])
            cur_item = {"no": no, "label": str(no),
                        "type": {"single": "single", "multi": "multi", "fill": "fill"}.get(st, "single"),
                        "stem": None, "options": None, "answer": None,
                        "points": cur_sec["points_each"]}
            item_lines = [im.group(1) + im.group(3)]
            continue
        if cur_item is not None:
            item_lines.append(ln)
        elif cur_group is not None:
            cur_group.setdefault("_lines", []).append(ln)
    flush_item()

    # 官方答案
    for sec in sections:
        for g in sec["groups"]:
            for it in g["items"]:
                n = str(it["no"])
                guess = it.pop("_template_guess", None)
                cells = sorted((k for k in key if k.startswith(n + "-")),
                               key=lambda k: int(k.split("-")[1]))
                if it["type"] == "fill" or (cells and n not in key):
                    it["type"] = "fill"
                    it["answer"] = None
                    if is_ast and not cells and n in key and key[n] != "／":
                        # 只有一格的選填題：題本與答案檔都用題號當列號
                        it["fill"] = {"cells": [f"{n}-1"], "official_cells": [n], "template": guess,
                                      "answer_cells": {f"{n}-1": key[n]}, "answer_latex": None}
                    else:
                        it["fill"] = {"cells": cells, "template": guess,
                                      "answer_cells": {c: key[c] for c in cells},
                                      "answer_latex": None}
                elif key.get(n) == "／":
                    it["type"] = "constructed"
                    it["answer"] = None
                    it["constructed"] = {"official_answer_stored": False}
                elif it["type"] == "multi":
                    it["answer"] = key[n].split(",")
                else:
                    v = key.get(n)
                    if v and "," in v:
                        it["type"] = "multi"
                        it["answer"] = v.split(",")
                    else:
                        it["answer"] = v
                for k in ("type_label_raw",):
                    pass
    doc = {
        "schema": SCHEMA,
        "id": f"{exam}-{year}",
        "exam": cfg["exam"],
        "subject": CLI_SUBJECTS[subject],
        "era": cfg["era"],
        "year": year,
        "session": "regular",
        "title": cfg["title"].format(year=year),
        "time_minutes": time_minutes,
        "full_score": 100,
        "sources": {k: v for k, v in src.items() if v},
        "scoring_rules": rules,
        "parts": [{**p, "sections": p["sections"]} for p in parts],
        "sections": sections,
        "reference_formulas": [r for r in ref_lines if r],
        "extraction": {
            "method": "tools/docx_math_draft.py（Word 版題本，MathType→LaTeX）產生骨架，"
                      "答案取自 answer.pdf（pdftotext）；逐題以 pdftoppm 頁面影像人工校對",
            "issues": [],
            "verified_by": None,
        },
    }
    for sec in doc["sections"]:
        sec.pop("points_each", None)
    if is_ast:
        for sec in doc["sections"]:
            for g in sec["groups"]:
                g.setdefault("tables", [])
                for it in g["items"]:
                    it.setdefault("figures", [])
                    it.setdefault("tables", [])
                    it["tags"] = {"units": []}  # 由轉錄者標；validator 不接受空的
                    if it["type"] == "constructed":
                        it["constructed"]["has_drawing"] = None  # 看題目決定 true／false
        check_ast_structure(doc)
    return doc, stats, warns


def check_ast_structure(doc):
    """分科測驗：骨架的題號、題型、配分要和 math_exam_spec 登記的卷面結構一致（抓漏題、錯切）。"""
    want = spec.expected_ast_items(doc["id"])
    if want is None:
        raise ValueError(f"{doc['id']}: 先看題本，把第貳部分的題型與配分補進 tools/math_exam_spec.py 的 AST_MIXED")
    got = [(it["no"], it["type"], it["points"]) for s in doc["sections"] for g in s["groups"]
           for it in g["items"]]
    if got != want:
        diff = [f"{g} ≠ {w}" for g, w in zip(got, want) if g != w]
        raise ValueError(f"{doc['id']}: 骨架結構與題本不符（{len(got)}／{len(want)} 題）：{diff}")


# ---------------------------------------------------------------------------
# 舊課綱學測數學（100–110）：gsat-math-{學年度}
# ---------------------------------------------------------------------------
OLD_ANS_RX = re.compile(r"(?<![\d,])(\d{1,2})[ \t]+([1-5](?:,?[1-5])*|[0-9]|－|–|—|−|-|±)(?=[ \t]|$)", re.M)
OLD_FILL_RX = re.compile(r"^((?:\[\[(?:IMG|TXBX) [^\]]*\]\]\s*)*)([A-Z])[.．]\s*\t?(.*)$")
OLD_POINTS_RX = re.compile(r"答對(?:者)?[，,]?\s*(?:得|給)\s*(\d+)\s*分")


def parse_answer_key_old(pdf_path, n_mc):
    """舊課綱答案 PDF → ({題號: 答案}, {列號: 劃記})。

    選擇題 1..n_mc 的多選答案可能寫成「1,3,5」或「135」；選填列號 n_mc+1 起每列一個字元。
    """
    exe = shutil.which("pdftotext")
    txt = subprocess.run([exe, "-q", "-layout", "-enc", "UTF-8", pdf_path, "-"],
                         capture_output=True, timeout=60).stdout.decode("utf-8", "replace")
    return parse_answer_text_old(txt, n_mc)


def parse_answer_text_old(txt, n_mc):
    mc, cells = {}, {}
    for m in OLD_ANS_RX.finditer(txt):
        k, v = int(m.group(1)), m.group(2)
        if v in ("－", "–", "—", "−"):
            v = "-"
        if k <= n_mc:
            val = [c for c in v if c.isdigit()]
            if not val or any(c not in "12345" for c in val):
                raise ValueError(f"選擇題 {k} 答案不合法：{v}")
            dst, val = mc, val
        else:
            if len(v.replace(",", "")) != 1:
                raise ValueError(f"選填列號 {k} 的劃記不是單一字元：{v}")
            dst, val = cells, v
        if str(k) in dst and dst[str(k)] != val:
            raise ValueError(f"answer key conflict at {k}: {dst[str(k)]} vs {val}")
        dst[str(k)] = val
    return mc, cells


def apply_official_template(item, tpl_official, fill_key):
    """舊課綱選填題：用答案卡列號寫的 template（`[[19]]`）→ fill.cells／official_cells／
    template（`[[{題號}-k]]`）／answer_cells／answer_latex。回傳用到的列號。"""
    rows = re.findall(r"\[\[(\d+)\]\]", tpl_official)
    if not rows or rows != sorted(rows, key=int) or len(set(rows)) != len(rows):
        raise ValueError(f"{item['label']}: template 的列號應遞增且不重複：{rows}")
    no = item["no"]
    cells = [f"{no}-{i}" for i in range(1, len(rows) + 1)]
    tpl = tpl_official
    for r_, c in zip(rows, cells):
        tpl = tpl.replace(f"[[{r_}]]", f"[[{c}]]", 1)
    missing = [r_ for r_ in rows if r_ not in fill_key]
    if missing:
        raise ValueError(f"{item['label']}: 答案檔沒有列號 {missing}")
    ans = {c: fill_key[r_] for r_, c in zip(rows, cells)}
    latex = tpl
    for c in cells:
        latex = latex.replace(f"[[{c}]]", ans[c])
    item["fill"] = {"cells": cells, "official_cells": rows, "template": tpl,
                    "answer_cells": ans, "answer_latex": latex}
    return rows


def finalize_old_fill(doc):
    """全部選填題都套過 template 後：檢查列號全卷連號、與答案檔一致，刪掉 `_fill_key`。"""
    key = doc.get("_fill_key") or {}
    used = []
    for sec in doc["sections"]:
        for g in sec["groups"]:
            for it in g["items"]:
                if it["type"] == "fill":
                    used += (it.get("fill") or {}).get("official_cells") or []
    want = sorted(key, key=int)
    if used != want:
        raise ValueError(f"選填列號 {used} 與答案檔 {want} 不一致")
    doc.pop("_fill_key", None)


def _unwrap_instruction_tables(lines):
    """102 等年份把大題「說明」排在一格表格裡：拆掉 [[TABLE]] 外框。"""
    out, i = [], 0
    while i < len(lines):
        if lines[i].strip() == "[[TABLE]]":
            j = i + 1
            while j < len(lines) and lines[j].strip() != "[[/TABLE]]":
                j += 1
            body = lines[i + 1:j]
            if body and body[0].strip().startswith("說明") and not any("｜" in x for x in body):
                out += [x.strip() for ln in body for x in ln.split(" / ")]
                i = j + 1
                continue
        out.append(lines[i])
        i += 1
    return out


def build_old(year, docx=None):
    exam = "gsat-math"
    src = manifest_sources(exam, year)
    # 舊數學的統計檔掛在 gsat-math 自己底下（數A／數B 是掛在 gsat-matha）
    with open(MANIFEST, encoding="utf-8") as f:
        src["stats"] = [it["local_path"] for it in json.load(f)["items"]
                        if it["kind"] == "stats" and it["year"] == year and it["exam"] == exam]
    word = docx or os.path.join(ROOT, src["paper_word"][0])
    text, stats, warns = dd.draft(word)
    lines = _unwrap_instruction_tables(text.split("\n"))

    m = re.search(r"考試時間[：:]\s*(\d+)\s*分鐘", text)
    time_minutes = int(m.group(1)) if m else None
    parts, sections, ref_lines = [], [], []
    rules = {}
    cur_part = cur_sec = cur_group = cur_item = None
    item_lines, in_ref, started, pending_instr = [], False, False, False
    last_no, last_letter = 0, None

    def flush_item():
        nonlocal cur_item, item_lines
        if cur_item is None:
            return
        item_lines, tables = extract_tables(item_lines)
        if tables:
            cur_item["tables"] = tables
        if cur_item["type"] == "fill":
            stem = clean(" ".join(item_lines))
            stem, guess = boxes_to_fill(stem)
            cur_item["stem"] = stem
            cur_item["options"] = None
            cur_item["fill"] = {"cells": [], "official_cells": [], "template": guess,
                                "answer_cells": {}, "answer_latex": None}
        else:
            stem_lines, opts = split_options(item_lines)
            cur_item["stem"] = clean(" ".join(stem_lines))
            cur_item["options"] = {k: clean(v) for k, v in opts.items()} or None
        cur_group["items"].append(cur_item)
        cur_item, item_lines = None, []

    def new_group():
        nonlocal cur_group
        cur_group = {"id": f"{cur_sec['id']}g{len(cur_sec['groups']) + 1}",
                     "group_label": None, "stem": None, "figures": [], "items": []}
        cur_sec["groups"].append(cur_group)

    def new_section(typ, title, pts):
        nonlocal cur_sec, cur_group
        cur_sec = {"id": f"s{len(sections) + 1}", "type": typ, "title": title,
                   "instructions": None, "points_total": pts, "points_each": None, "groups": []}
        sections.append(cur_sec)
        cur_part["sections"].append(cur_sec["id"])
        cur_group = None

    for ln in lines:
        s = ln.strip()
        if s.startswith("參考公式"):
            flush_item()
            in_ref = True
            continue
        if in_ref:
            if s:
                ref_lines.append(clean(s))
            continue
        pm = PART_RX.match(s.replace(" ", ""))
        if pm:
            flush_item()
            started = True
            cur_part = {"title": s, "points": int(pm.group(3)), "instructions": None,
                        "sections": []}
            parts.append(cur_part)
            if "選填題" in s:
                new_section("fill", s, int(pm.group(3)))
            continue
        if not started:
            continue
        sm = SEC_RX.match(s)
        if sm:
            flush_item()
            new_section(SEC_TYPE[sm.group(2)], s, int(sm.group(3)))
            continue
        if cur_sec is None:
            continue
        if s.startswith("說明") and cur_item is None and not cur_sec["groups"]:
            cur_sec["instructions"] = clean(s)
            pending_instr = True
            continue
        fm = OLD_FILL_RX.match(s) if cur_sec["type"] == "fill" else None
        if fm and fm.group(2) == (chr(ord(last_letter) + 1) if last_letter else "A"):
            flush_item()
            new_group()
            pending_instr = False
            last_letter = fm.group(2)
            last_no += 1
            cur_item = {"no": last_no, "label": last_letter, "type": "fill", "stem": None,
                        "options": None, "answer": None, "points": cur_sec["points_each"]}
            item_lines = [fm.group(1) + fm.group(3)]
            continue
        im = ITEM_RX.match(s) if cur_sec["type"] != "fill" else None
        if im and int(im.group(2)) == last_no + 1 and not OPT_RX.match(s):
            flush_item()
            new_group()
            pending_instr = False
            last_no = int(im.group(2))
            cur_item = {"no": last_no, "label": str(last_no), "type": cur_sec["type"],
                        "stem": None, "options": None, "answer": None,
                        "points": cur_sec["points_each"]}
            item_lines = [im.group(1) + im.group(3)]
            continue
        if pending_instr and cur_item is None:
            if s:
                cur_sec["instructions"] = clean(cur_sec["instructions"] + " " + s)
            continue
        if cur_item is not None:
            item_lines.append(ln)
    flush_item()

    for sec in sections:
        ins = sec["instructions"] or ""
        pm = OLD_POINTS_RX.search(ins)
        if pm:
            sec["points_each"] = int(pm.group(1))
            for g in sec["groups"]:
                for it in g["items"]:
                    it["points"] = sec["points_each"]
        for typ, rx in (("single", r"(各題答對.*)$"), ("multi", r"(各題之選項獨立判定.*)$"),
                        ("fill", r"(每題完全答對.*)$")):
            mm = re.search(rx, ins)
            if sec["type"] == typ and mm:
                rules[typ] = clean(mm.group(1))

    n_mc = sum(len(g["items"]) for sec in sections if sec["type"] != "fill" for g in sec["groups"])
    mc_key, fill_key = parse_answer_key_old(os.path.join(ROOT, src["answer"][0]), n_mc)
    for sec in sections:
        for g in sec["groups"]:
            for it in g["items"]:
                if it["type"] == "fill":
                    continue
                v = mc_key.get(str(it["no"]))
                if v is None:
                    raise ValueError(f"答案檔沒有第 {it['no']} 題")
                it["answer"] = v if it["type"] == "multi" else (v[0] if len(v) == 1 else v)
    for sec in sections:
        sec.pop("points_each", None)
    doc = {
        "schema": SCHEMA,
        "id": f"{exam}-{year}",
        "exam": "gsat",
        "subject": "math",
        "era": "舊課綱",
        "year": year,
        "session": "regular",
        "title": f"{year}學年度學科能力測驗數學考科",
        "time_minutes": time_minutes,
        "full_score": 100,
        "sources": {k: v for k, v in src.items() if v},
        "scoring_rules": rules,
        "parts": parts,
        "sections": sections,
        "reference_formulas": [r for r in ref_lines if r],
        "extraction": {
            "method": ("tools/docx_math_draft.py（官方 Word 版題本"
                       + ("，舊版 .doc 先以 LibreOffice 轉 .docx" if docx else "")
                       + "，MathType→LaTeX）產生骨架，答案取自 answer.pdf（pdftotext）；"
                       "逐頁以 pdftoppm 頁面影像人工校對，選填題 template 依題本答案格式人工撰寫"),
            "corrections": [],
            "issues": [],
            "verified_by": None,
        },
        "_fill_key": fill_key,
    }
    return doc, stats, warns


# ---------------------------------------------------------------------------
# 指定科目考試數學甲／數學乙（101–110，舊課綱）：ast-math{a,b}-{101..110}
# ---------------------------------------------------------------------------
AST_OLD_PART_RX = re.compile(r"^第([壹貳])部分[：:、]\s*(非?選擇題).*?占\s*(\d+)\s*分")
AST_OLD_NOTE_RX = re.compile(r"^[─—–\-\s]*以下是?第貳部分的非選擇題|^\[\[TXBX 背面[還尚]有試題\]\]$|^背面[還尚]有試題$")
# 圖、文字方塊、排成矩陣的表格可能排在題號前面；104 數學甲的 Word 版第一大題的編號是「1.」（PDF 是「一.」）
AST_OLD_BIG_RX = re.compile(r"^((?:\[\[(?:IMG|TXBX) [^\]]*\]\]\s*|\$\\begin\{matrix\}[^$]*\$\s*)*)"
                            r"([一二三四五]|\d(?=\.))\s*[.．、]\s*(.*)$")
AST_OLD_SUB_RX = re.compile(r"^((?:\[\[(?:IMG|TXBX) [^\]]*\]\]\s*)*)[（(]\s*(\d)\s*[)）]\s*(.*)$")
AST_OLD_POINTS_RX = re.compile(r"[（(]\s*(\d+)\s*分\s*[)）]")
ROW_RX = re.compile(r"\$?○(\d{1,2})\$?")
ROW_MARK_RX = re.compile(r"\[\[(?:BOX[^\]]*|ROW \d+)\]\]")


def circled(n):
    return chr(0x2460 + n - 1) if n <= 20 else chr(0x3251 + n - 21)


def rows_to_fill(stem):
    """選填題幹的作答格（Word 的 [[BOX …]] 或「○8」）→ 一個 [[FILL]]；回傳 (stem, template 草稿)。

    草稿用答案卡列號寫（`[[8]]`）；Word 版看不出列號的寫 `[[?]]`，要看 PDF 補。
    """
    stem = ROW_RX.sub(r"[[ROW \1]]", stem)
    marks = list(ROW_MARK_RX.finditer(stem))
    if not marks:
        return stem, None
    a, b = marks[0].start(), marks[-1].end()
    if stem[:a].count("$") % 2:
        a = stem.rfind("$", 0, a)
    if stem[b:].count("$") % 2:
        b = stem.find("$", b) + 1
    guess = ROW_MARK_RX.sub(lambda m: "[[%s]]" % (re.sub(r"\D", "", m.group(0)) if "ROW" in m.group(0) else "?"),
                            stem[a:b]).replace("$", "")
    return clean(stem[:a] + "[[FILL]]" + stem[b:]), guess


def ast_old_rules(sections):
    """各大題說明 → 計分規則（照題本文字）。"""
    rules = {}
    for typ, rx in (("single", r"(各題答對.*)$"), ("multi", r"(各題之選項獨立判定.*)$"),
                    ("fill", r"(每題完全答對.*)$"), ("constructed", r"(答案必須寫在.*)$")):
        for sec in sections:
            m = re.search(rx, sec["instructions"] or "") if sec["type"] == typ else None
            if m:
                rules[typ] = clean(m.group(1))
    return rules


def check_ast_old_rules(doc_id, sections):
    """題本說明寫的題號範圍、配分、部分給分、選項數、列號，要和 AST_OLD_LAYOUT 登記的相同。"""
    lay = spec.AST_OLD_LAYOUT[doc_id]
    text = {s["type"]: re.sub(r"\s", "", s["instructions"] or "") for s in sections}
    n1, n2 = lay["single"][0], lay["multi"][0]
    partial = [p for p in spec.multi_partial_scores(lay["multi"][1], lay["multi_options"])[1:] if p]
    want = {
        "single": [f"第1題至第{n1}題", "每題有5個選項", f"得{lay['single'][1]}分"],
        "multi": [f"第{n1 + 1}題至第{n1 + n2}題", f"每題有{lay['multi_options']}個選項", f"得{lay['multi'][1]}分"]
        + [f"答錯{k}個選項者，得{p:g}分" for k, p in enumerate(partial, 1)],
        "fill": [f"每題完全答對給{lay['fill'][1]}分"],
        "constructed": ["本部分共有二大題"],
    }
    bad = [f"{t}：說明沒有「{w}」" for t, ws in want.items() for w in ws if w not in text.get(t, "")]
    m = re.search(r"列號[（(](\d+)\D+(\d+)[)）]", text.get("fill", ""))
    if not m or (int(m.group(1)), int(m.group(2))) != tuple(lay["rows"]):
        bad.append(f"fill：列號 {m and m.group(0)} ≠ {lay['rows']}")
    if bad:
        raise ValueError(f"{doc_id}: 題本說明與 AST_OLD_LAYOUT 不符：{bad}")


def ast_old_sections(lines, doc_id):
    """Word 草稿的行 → (parts, sections)。題號、子題只在符合登記結構時切開，避免把題幹裡的 (1)(2) 當成子題。"""
    lay = spec.AST_OLD_LAYOUT[doc_id]
    parts, sections = [], []
    cur_part = cur_sec = cur_group = cur_item = None
    buf, reading_instr = [], False
    no, letter, big = 0, 0, 0

    def flush():
        nonlocal cur_item, buf
        target, body = cur_item, buf
        cur_item, buf = None, []
        if target is None:
            if cur_group is not None and body:  # 大題的共同題幹
                body, tables = extract_tables(body)
                cur_group["stem"] = clean(" ".join(x.strip() for x in body)) or None
                cur_group["tables"] = tables
            return
        body, target["tables"] = extract_tables(body)
        for tb in target["tables"]:
            tb["rows"] = [[ROW_RX.sub(lambda m: circled(int(m.group(1))), c) for c in row] for row in tb["rows"]]
        if target["type"] in ("single", "multi"):
            stem_lines, opts = split_options(body)
            target["stem"] = clean(" ".join(stem_lines))
            target["options"] = {k: clean(v) for k, v in opts.items()} or None
        else:
            target["stem"] = clean(" ".join(body))
        if target["type"] == "fill":
            target["stem"], guess = rows_to_fill(target["stem"])
            target["fill"] = {"cells": [], "official_cells": [], "template": guess,
                              "answer_cells": {}, "answer_latex": None}
        if target["type"] == "constructed":
            pts = [int(x) for x in AST_OLD_POINTS_RX.findall(target["stem"])]
            target["points"] = pts[-1] if pts else None

    def new_group(label=None):
        nonlocal cur_group
        cur_group = {"id": f"{cur_sec['id']}g{len(cur_sec['groups']) + 1}", "group_label": label, "stem": None,
                     "figures": [], "tables": [], "items": []}
        cur_sec["groups"].append(cur_group)

    def new_item(typ, label, points, first):
        nonlocal cur_item, buf, no
        no += 1
        cur_item = {"no": no, "label": label, "type": typ, "stem": None, "options": None, "answer": None,
                    "points": points}
        if typ == "constructed":
            cur_item["constructed"] = {"official_answer_stored": False, "has_drawing": None}
        cur_item.update({"figures": [], "tables": [], "tags": {"units": []},
                         "syllabus": {"scope": None, "reason": None}})
        cur_group["items"].append(cur_item)
        buf = [first] if first.strip() else []

    def new_section(typ, title, pts):
        nonlocal cur_sec, cur_group
        cur_sec = {"id": f"s{len(sections) + 1}", "type": typ, "title": title, "instructions": None,
                   "points_total": pts, "groups": []}
        sections.append(cur_sec)
        cur_part["sections"].append(cur_sec["id"])
        cur_group = None

    for ln in lines:
        s = ln.strip()
        if AST_OLD_NOTE_RX.match(s):
            continue
        pm = AST_OLD_PART_RX.match(s)
        if pm:
            flush()
            cur_part = {"title": clean(s), "points": int(pm.group(3)), "instructions": None, "sections": []}
            parts.append(cur_part)
            cur_sec = cur_group = None
            reading_instr = False
            if pm.group(1) == "貳":
                new_section("constructed", clean(s), int(pm.group(3)))
            continue
        if cur_part is None:
            continue
        sm = SEC_RX.match(s) if cur_part["title"].startswith("第壹") else None
        if sm:
            flush()
            new_section(SEC_TYPE[sm.group(2)], clean(s), int(sm.group(3)))
            reading_instr = False
            continue
        if cur_sec is None or not s:
            continue
        typ = cur_sec["type"]
        if s.startswith("說明") and not cur_sec["groups"]:
            cur_sec["instructions"] = clean(s)
            reading_instr = True
            continue
        if typ == "constructed":
            bm = AST_OLD_BIG_RX.match(s)
            if bm and big < len(lay["constructed"]) and bm.group(2) in (spec.CN_BIG[big], str(big + 1)):
                flush()
                reading_instr = False
                new_group(spec.CN_BIG[big])
                big += 1
                rest = bm.group(1) + bm.group(3)
                if len(lay["constructed"][big - 1]) == 1:
                    new_item(typ, cur_group["group_label"], None, rest)
                else:
                    buf = [rest] if rest.strip() else []
                continue
            km = AST_OLD_SUB_RX.match(s) if cur_group is not None else None
            n_sub = len(cur_group["items"]) if cur_group is not None else 0
            if km and int(km.group(2)) == n_sub + 1 <= len(lay["constructed"][big - 1]) > 1:
                flush()
                if km.group(1):  # 圖排在子題前面：放到共同題幹，由轉錄者依 PDF 決定位置
                    cur_group["stem"] = clean((cur_group["stem"] or "") + " " + km.group(1))
                new_item(typ, f"{cur_group['group_label']}({km.group(2)})", None, km.group(3))
                continue
        elif typ == "fill":
            fm = OLD_FILL_RX.match(s)
            if fm and fm.group(2) == chr(ord("A") + letter):
                flush()
                reading_instr = False
                letter += 1
                new_group()
                new_item(typ, fm.group(2), lay["fill"][1], fm.group(1) + fm.group(3))
                continue
        else:
            im = ITEM_RX.match(s)
            if im and int(im.group(2)) == no + 1:
                flush()
                reading_instr = False
                new_group()
                new_item(typ, str(no + 1), lay[typ][1], im.group(1) + im.group(3))
                continue
        if reading_instr:
            cur_sec["instructions"] = clean(cur_sec["instructions"] + " " + s)
        elif cur_group is not None:
            buf.append(ln)
    flush()
    return parts, sections


LETTER_OPS_RX = re.compile(r"(?:\\operatorname\{[A-Za-z]\}){2,}")
KNOWN_OPS = {"sin", "cos", "tan", "cot", "sec", "csc", "log", "ln", "lim", "max", "min", "det"}


def join_letter_ops(v):
    """舊 Word 檔把 cos 轉成三個單字母的 \\operatorname：合併成 \\cos。逐一套到整份骨架的字串。"""
    if isinstance(v, dict):
        return {k: join_letter_ops(x) for k, x in v.items()}
    if isinstance(v, list):
        return [join_letter_ops(x) for x in v]
    if not isinstance(v, str):
        return v

    def one(m):
        name = "".join(re.findall(r"\{([A-Za-z])\}", m.group(0)))
        if name not in KNOWN_OPS:
            return "\\operatorname{%s}" % name
        return "\\" + name + (" " if v[m.end():m.end() + 1].isalnum() else "")
    return LETTER_OPS_RX.sub(one, v)


def build_ast_old(subject, year, docx=None):
    subj = CLI_SUBJECTS[subject]
    cfg = spec.SUBJECTS[subj]
    exam = cfg["prefix"]
    doc_id = f"{exam}-{year}"
    held = doc_id in spec.AST_KEY_MISSING
    src = manifest_sources(exam, year, cfg["stats_exam"])
    if held:
        src["answer"] = []
    if not src["paper"] or not src["paper_word"] or (not held and not src["answer"]):
        raise SystemExit(f"manifest 沒有 {doc_id} 的題本、Word 版或答案（先跑 tools/fetch_ceec_math.py）")
    word = docx or os.path.join(ROOT, src["paper_word"][0])
    if word.lower().endswith(".doc"):
        raise SystemExit(f"{doc_id}: 官方 Word 檔是舊版 .doc，先用 LibreOffice 轉成 .docx 再用 --docx 指定")
    text, stats, warns = dd.draft(word)
    parts, sections = ast_old_sections(_unwrap_instruction_tables(text.split("\n")), doc_id)
    got = [(it["no"], it["label"], it["type"], it["points"]) for s in sections for g in s["groups"] for it in g["items"]]
    want = spec.expected_ast_old_items(doc_id)
    if got != want:
        diff = [f"{g} ≠ {w}" for g, w in zip(got, want) if g != w]
        raise ValueError(f"{doc_id}: 骨架結構與題本不符（{len(got)}／{len(want)} 題）：{diff}")
    check_ast_old_rules(doc_id, sections)

    lay = spec.AST_OLD_LAYOUT[doc_id]
    fill_key = None
    if not held:
        n_mc = lay["single"][0] + lay["multi"][0]
        mc, fill_key = parse_answer_key_old(os.path.join(ROOT, src["answer"][0]), n_mc)
        rows = [str(i) for i in range(lay["rows"][0], lay["rows"][1] + 1)]
        if sorted(mc, key=int) != [str(i) for i in range(1, n_mc + 1)] or sorted(fill_key, key=int) != rows:
            raise ValueError(f"{doc_id}: 答案檔的題號或列號不齊：{sorted(mc)}／{sorted(fill_key)}")
        fill_key = {r: fill_key[r] for r in rows}
        for sec in sections[:2]:
            for g in sec["groups"]:
                for it in g["items"]:
                    v = mc[str(it["no"])]
                    if it["type"] == "single" and len(v) != 1:
                        raise ValueError(f"{doc_id} 第{it['no']}題：單選答案 {v}")
                    it["answer"] = v if it["type"] == "multi" else v[0]
    m = re.search(r"考試時間[：:]\s*(\d+)\s*分鐘", text)
    doc = {
        "schema": SCHEMA, "id": doc_id, "exam": cfg["exam"], "subject": subj, "era": "舊課綱", "year": year,
        "session": "regular", "title": spec.title_of(subj, year),
        "time_minutes": int(m.group(1)) if m else None, "full_score": 100,
        "sources": {k: v for k, v in src.items() if v},
        "answer_key": spec.answer_key_of(doc_id),
        "paper_layout": spec.ast_old_paper_layout(doc_id),
        "scoring_rules": ast_old_rules(sections),
        "parts": parts, "sections": sections, "reference_formulas": [],
        "extraction": {
            "method": "tools/docx_math_draft.py（官方 Word 版題本"
                      + ("，舊版 .doc 先以 LibreOffice 轉 .docx" if docx else "")
                      + "，MathType→LaTeX）產生骨架，"
                      + ("選擇（填）題答案只由解題得到；" if held else "選擇（填）題答案取自 answer.pdf（pdftotext）；")
                      + "逐頁以 pdftoppm 頁面影像人工校對，選填題 template 依題本答案格式人工撰寫",
            "corrections": [], "issues": [], "verified_by": None,
        },
    }
    doc["parts"], doc["sections"] = join_letter_ops(parts), join_letter_ops(sections)
    if fill_key:
        doc["_fill_key"] = fill_key
    return doc, stats, warns


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--subject", choices=list(CLI_SUBJECTS), required=True,
                    help="a＝數學A、b＝數學B（111 起）；old＝舊課綱學測數學（100–110）；"
                         "ast-a＝分科測驗數學甲（111 起）、ast-b＝數學乙（114 起）；101–110 是指定科目考試")
    ap.add_argument("--docx", help="舊課綱（學測、指定科目考試）：改用這個 .docx（例如由官方 .doc 轉出）")
    ap.add_argument("--year", type=int, required=True)
    ap.add_argument("--out")
    ap.add_argument("--force", action="store_true", help="覆寫已人工校對過的檔案")
    a = ap.parse_args(argv)
    if a.subject == "old":
        doc, stats, warns = build_old(a.year, a.docx)
    elif CLI_SUBJECTS[a.subject] in spec.AST_SUBJECTS and a.year in spec.AST_OLD_YEARS:
        doc, stats, warns = build_ast_old(a.subject, a.year, a.docx)
    else:
        doc, stats, warns = build(a.subject, a.year)
    out_dir = spec.DRAFT_DIR if spec.is_ast_old(doc["id"]) else OUT_DIR
    out = a.out or os.path.join(out_dir, doc["id"] + ".json")
    if os.path.exists(out) and not a.force and not a.out:
        print(f"{out} 已存在（可能已人工校對）；要覆寫請加 --force，或用 --out 另存", file=sys.stderr)
        return 1
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
        f.write("\n")
    n = sum(len(g["items"]) for s in doc["sections"] for g in s["groups"])
    print(f"[build] {doc['id']}: {n} items, equations={stats['equations']}, "
          f"eq_errors={stats['eq_errors']}, warnings={len(warns)} -> {out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
