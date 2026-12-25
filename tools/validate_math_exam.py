#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
檢查 data/exams/parsed-math/*.json 是否符合 `gsat-math-exam/v1`
（docs/math-exam-json-schema.md）。有 error 以 1 結束。
學測（gsat-math*）與分科測驗（ast-matha-*、ast-mathb-*）用同一個檢查程式；分科測驗另外核對
tools/math_exam_spec.py 登記的卷面結構（80 分鐘、各部分配分、逐題題型與配分）與測驗範圍內的單元。

  python3 tools/validate_math_exam.py --all
  python3 tools/validate_math_exam.py data/exams/parsed-math/gsat-matha-115.json
  python3 tools/validate_math_exam.py --all --katex /path/to/node_modules/katex
  python3 tools/validate_math_exam.py --draft data/exams/math-drafts/ast-matha-105.json   # 轉錄中的草稿

指定科目考試（ast-math{a,b}-{101..110}，舊課綱）逐卷核對 AST_OLD_LAYOUT：題號與 label、題型、配分、選項數、
答案卡列號、封面資訊（paper_layout）、答案來源（answer_key）、每題的 syllabus（是否在現行分科測驗範圍）。
--draft：答案只由解題得到的卷子（ast-matha-107）可以還沒有答案，verified_by 可以還是 null；其他檢查相同。

--katex：另外用 KaTeX（node）實際排版每一段 $…$、選填 template、answer_latex，
排版失敗算 error。前端加入 KaTeX 相依後（P2），預設改用 apps/web 的 node_modules。
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import math_exam_spec as spec  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARSED = os.path.join(ROOT, "data", "exams", "parsed-math")
SCHEMA = spec.SCHEMA

ITEM_TYPES = {"single", "multi", "fill", "constructed"}
SECTION_TYPES = {"single", "multi", "fill", "mixed", "constructed"}
UNITS = set(spec.UNITS)
ERAS = {"108課綱", "舊課綱"}
STATS_KEYS = {"P", "Ph", "Pl", "D", "T", "options", "omit"}
FIG_KINDS = {"diagram", "graph", "chart", "table_image", "photo", "illustration", "other"}
FILL_CELL_VALUES = set("0123456789") | {"-", "±"}
# 這些欄位一出現就代表可能收進了官方參考答案或評分原則（受著作權保護，不得收錄）
FORBIDDEN_KEYS = {"scoring_notes", "reference_answer", "official_answer", "rubric",
                  "scoring_criteria", "solution_official"}
BAD_SPACE = re.compile(r"[\u00a0\u2000-\u200b\u202f\u205f\u2028\u2029\ufeff\u00ad\t]")


class Report:
    def __init__(self, name):
        self.name, self.errors, self.warnings = name, [], []

    def err(self, msg):
        self.errors.append(msg)

    def warn(self, msg):
        self.warnings.append(msg)


def math_segments(s):
    """'$…$' 片段；[[FILL]] 不算。"""
    return re.findall(r"\$([^$]+)\$", s or "")


def walk_keys(obj, path=""):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield k, path + "/" + k
            yield from walk_keys(v, path + "/" + k)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from walk_keys(v, f"{path}[{i}]")


def check_text(r, where, s, allow_fill=False, n_tables=0):
    if s is None:
        return
    if not isinstance(s, str):
        r.err(f"{where}: 應為字串")
        return
    if s.count("$") % 2:
        r.err(f"{where}: $ 不成對：{s[:80]}")
    for mk in re.findall(r"\[\[([^\]]*)\]\]", s):
        if mk == "FILL" and allow_fill:
            continue
        if re.fullmatch(r"TABLE:\d+", mk) and n_tables and int(mk[6:]) <= n_tables:
            continue
        r.err(f"{where}: 不合法的標記 [[{mk}]]：{s[:80]}")
    if BAD_SPACE.search(s):
        r.err(f"{where}: 含不可見或特殊空白字元")
    if s != s.strip():
        r.err(f"{where}: 前後有空白")
    for seg in math_segments(s):
        if re.search(r"[\u4e00-\u9fff]", seg) and r"\text{" not in seg:
            r.warn(f"{where}: 公式內有中文但沒有 \\text{{}}：{seg[:60]}")


def validate(path, katex_jobs, draft=False):
    r = Report(os.path.basename(path))
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
    except (OSError, ValueError) as e:
        r.err(f"讀檔失敗：{e}")
        return r
    if d.get("schema") != SCHEMA:
        r.err(f"schema 應為 {SCHEMA}")
    parsed = spec.parse_id(d.get("id"))
    subject, year = parsed or (None, None)
    cfg = spec.SUBJECTS.get(subject)
    ast = bool(cfg) and cfg["exam"] == "ast"
    old = d.get("era") == "舊課綱"
    ast_old = spec.is_ast_old(d.get("id"))
    pending = draft and d.get("id") in spec.AST_KEY_MISSING  # 答案還沒解出來
    if d.get("era") not in ERAS:
        r.err(f"era 應為 {sorted(ERAS)} 之一")
    if not cfg:
        r.err("id 格式應為 gsat-math{a|b}-{學年度}（108 課綱）、gsat-math-{學年度}（舊課綱）"
              "或 ast-math{a|b}-{學年度}（分科測驗）")
    else:
        if d.get("subject") != subject:
            r.err("subject 與 id 不符")
        if d.get("exam") != cfg["exam"]:
            r.err(f"exam 與 id 不符（應為 {cfg['exam']}）")
        if d.get("year") != year:
            r.err("year 與 id 不符")
        if os.path.basename(path) != d["id"] + ".json":
            r.err("檔名與 id 不符")
        if (cfg["era"] == "舊課綱" or ast_old) != old:
            r.err("era 與 id 不符：gsat-math-* 與 110 以前的 ast-math{a|b}-* 為舊課綱，其他為 108課綱")
        if (year >= 111) == old:
            r.err("era 與 year 不符：111 起為 108課綱，110 以前為舊課綱")
        if ast and (year < cfg["year_min"] or year in spec.AST_NO_PAPER.get(subject, ())):
            r.err(f"沒有 {year} 學年度的{cfg['label']}")
    for k in d:
        if k.startswith("_"):
            r.err(f"頂層欄位 {k} 是建置過程的暫存資料，完成前要刪除")
    for k, p in walk_keys(d):
        if k in FORBIDDEN_KEYS:
            r.err(f"{p}: 不得收錄官方參考答案／評分原則（欄位 {k}）")
    src = d.get("sources") or {}
    if not src.get("paper") or (not src.get("answer") and d.get("id") not in spec.AST_KEY_MISSING):
        r.err("sources.paper／answer 必填")
    if d.get("full_score") != 100:
        r.err("full_score 應為 100")
    for k in ("single", "multi", "fill"):
        check_text(r, f"scoring_rules.{k}", (d.get("scoring_rules") or {}).get(k))
        if k == "single" or k == "multi":
            katex_jobs += [(r, f"scoring_rules.{k}", seg) for seg in
                           math_segments((d.get("scoring_rules") or {}).get(k))]

    sec_ids = [s.get("id") for s in d.get("sections", [])]
    part_points = 0
    seen_secs = []
    for p in d.get("parts", []):
        part_points += p.get("points") or 0
        seen_secs += p.get("sections", [])
        psum = sum(s.get("points_total", 0) for s in d["sections"] if s["id"] in p.get("sections", []))
        if psum != p.get("points"):
            r.err(f"部分「{p.get('title')}」配分 {p.get('points')} ≠ 所屬大題合計 {psum}")
    if part_points != 100:
        r.err(f"各部分配分合計 {part_points} ≠ 100")
    if sorted(seen_secs) != sorted(sec_ids):
        r.err("parts.sections 與 sections 不一致")

    nos, labels, labels_in_order = [], set(), []
    fill_rows, fill_letters = [], []
    total = 0
    fig_ids = set()
    for s in d.get("sections", []):
        if s.get("type") not in SECTION_TYPES:
            r.err(f"{s.get('id')}: section.type 不合法")
        ssum = 0
        for g in s.get("groups", []):
            check_text(r, f"{g['id']}.stem", g.get("stem"), n_tables=len(g.get("tables", [])))
            katex_jobs += [(r, f"{g['id']}.stem", seg) for seg in math_segments(g.get("stem"))]
            for fg in g.get("figures", []):
                check_figure(r, d, fg, f"{g['id']}", fig_ids)
            for tb in g.get("tables", []):
                check_table(r, tb, g["id"], katex_jobs)
            if not g.get("items"):
                r.err(f"{g['id']}: 題組沒有小題")
            for it in g.get("items", []):
                no = it.get("no")
                where = f"第{no}題"
                nos.append(no)
                if it.get("label") in labels:
                    r.err(f"{where}: label 重複")
                labels.add(it.get("label"))
                labels_in_order.append(it.get("label"))
                t = it.get("type")
                if old and t == "fill":
                    fill_letters.append(it.get("label"))
                    where = f"第{it.get('label')}題"
                elif ast_old and t == "constructed":
                    where = f"第{it.get('label')}題"  # label 由 check_ast_old_structure 核對
                elif it.get("label") != str(no):
                    r.err(f"{where}: label 應為題號 {no}")
                if t not in ITEM_TYPES:
                    r.err(f"{where}: type 不合法 {t}")
                if s["type"] in ("single", "multi", "fill", "constructed") and t != s["type"]:
                    r.err(f"{where}: type {t} 與大題 {s['type']} 不符")
                pts = it.get("points")
                if not isinstance(pts, (int, float)) or pts <= 0:
                    r.err(f"{where}: points 缺漏")
                else:
                    ssum += pts
                check_text(r, f"{where}.stem", it.get("stem"), allow_fill=(t == "fill"),
                           n_tables=len(it.get("tables", [])))
                katex_jobs += [(r, f"{where}.stem", seg) for seg in math_segments(it.get("stem"))]
                opts = it.get("options")
                if t in ("single", "multi"):
                    if not opts or list(opts) != [str(i) for i in range(1, len(opts) + 1)]:
                        r.err(f"{where}: 選項應為 1..n 連號")
                    elif len(opts) < 4:
                        r.warn(f"{where}: 只有 {len(opts)} 個選項")
                    for k, v in (opts or {}).items():
                        check_text(r, f"{where}({k})", v)
                        if not v and not (it.get("options_figures") or {}).get(k):
                            r.err(f"{where}({k}): 選項空白")
                        katex_jobs += [(r, f"{where}({k})", seg) for seg in math_segments(v)]
                elif opts:
                    r.err(f"{where}: {t} 題不應有 options")
                a = it.get("answer")
                if t in ("single", "multi") and a is None and pending:
                    r.warn(f"{where}: 還沒有答案（只由解題得到）")
                elif t == "single":
                    if not (isinstance(a, str) and opts and a in opts):
                        r.err(f"{where}: 單選答案 {a!r} 不在選項內")
                elif t == "multi":
                    if not (isinstance(a, list) and a and opts and all(x in opts for x in a)
                            and a == sorted(set(a), key=int)):
                        r.err(f"{where}: 多選答案 {a!r} 不合法")
                elif t == "fill":
                    if a is not None:
                        r.err(f"{where}: 選填題 answer 應為 null（答案在 fill）")
                    check_fill(r, it, where, katex_jobs, pending)
                    oc = (it.get("fill") or {}).get("official_cells")
                    if old:
                        if not isinstance(oc, list) or len(oc) != len((it.get("fill") or {}).get("cells") or []) \
                                or not all(isinstance(x, str) and x.isdigit() for x in oc):
                            r.err(f"{where}: 舊課綱選填題要有 fill.official_cells（答案卡列號，與 cells 一一對應）")
                        else:
                            fill_rows += [int(x) for x in oc]
                    elif ast and oc is not None:
                        # 題本把唯一的一格印成題號的圈號（例如 111 數學甲第 12 題的⑫）
                        if oc != [str(no)] or len((it.get("fill") or {}).get("cells") or []) != 1:
                            r.err(f"{where}: 分科測驗的 fill.official_cells 只用於「只有一格、題本印題號圈號」"
                                  f"的選填題，值為 [\"{no}\"]")
                    elif oc is not None:
                        r.err(f"{where}: fill.official_cells 只用於舊課綱")
                elif t == "constructed":
                    if a is not None:
                        r.err(f"{where}: 非選擇題不得存答案")
                    c = it.get("constructed") or {}
                    if c.get("official_answer_stored") is not False:
                        r.err(f"{where}: constructed.official_answer_stored 必須是 false")
                for fg in it.get("figures", []):
                    check_figure(r, d, fg, where, fig_ids)
                for k, fg in (it.get("options_figures") or {}).items():
                    check_figure(r, d, fg, f"{where}({k})", fig_ids)
                for tb in it.get("tables", []):
                    check_table(r, tb, where, katex_jobs)
                if "stats" in it:
                    check_stats(r, it, where)
                check_units(r, it, where, subject, ast, ast_old)
                if ast:
                    check_ast_item(r, it, where, d["id"])
                if ast_old:
                    check_syllabus(r, it, where, katex_jobs)
        if ssum != s.get("points_total"):
            r.err(f"{s['id']}: 小題配分合計 {ssum} ≠ points_total {s.get('points_total')}")
        total += ssum
    if total != 100:
        r.err(f"全卷配分合計 {total} ≠ 100")
    if ast_old:
        check_ast_old_structure(r, d, draft)
    elif ast:
        check_ast_structure(r, d, subject)
    if nos != list(range(1, len(nos) + 1)):
        r.err(f"題號不連續：{nos}")
    if old:
        n_fill = len(fill_letters)
        if fill_letters != [chr(ord("A") + i) for i in range(n_fill)]:
            r.err(f"舊課綱選填題 label 應依序為 A、B、C…：{fill_letters}")
        first = nos[labels_in_order.index("A")] if n_fill and "A" in labels_in_order else len(nos) - n_fill + 1
        if fill_rows and fill_rows != list(range(first, first + len(fill_rows))):
            r.err(f"選填題答案卡列號應從 {first} 起全卷連號：{fill_rows}")
        fill_sec = [s for s in d.get("sections", []) if s.get("type") == "fill"]
        mm = re.search(r"列號\s*[（(]\s*(\d+)\s*[–\-－~]\s*(\d+)\s*[）)]",
                       (fill_sec[0].get("instructions") or "") if fill_sec else "")
        if fill_rows and mm and (fill_rows[0], fill_rows[-1]) != (int(mm.group(1)), int(mm.group(2))):
            r.err(f"選填列號 {fill_rows[0]}–{fill_rows[-1]} 與大題說明「{mm.group(0)}」不符")
    for i, f in enumerate(d.get("reference_formulas", [])):
        check_text(r, f"reference_formulas[{i}]", f)
        katex_jobs += [(r, f"reference_formulas[{i}]", seg) for seg in math_segments(f)]
    ex = d.get("extraction") or {}
    if not ex.get("method"):
        r.err("extraction.method 必填")
    if not isinstance(ex.get("issues"), list):
        r.err("extraction.issues 應為陣列")
    return r


def check_syllabus(r, it, where, katex_jobs):
    """指定科目考試：這一題在不在現行分科測驗同一科的範圍（in／partial／out），超出的要寫原因。"""
    x = it.get("syllabus")
    if not isinstance(x, dict) or set(x) != {"scope", "reason"} or x["scope"] not in spec.SCOPES:
        r.err(f"{where}: syllabus 應為 {{scope: {'／'.join(spec.SCOPES)}, reason}}")
        return
    if x["scope"] == "in":
        if x["reason"] is not None:
            r.err(f"{where}: 在範圍內（in）時 syllabus.reason 要是 null")
    elif not isinstance(x["reason"], str) or not 4 <= len(x["reason"]) <= 80:
        r.err(f"{where}: syllabus.scope 是 {x['scope']} 時，reason 要用 4–80 字說明超出的是什麼")
    else:
        check_text(r, f"{where}.syllabus", x["reason"])
        katex_jobs += [(r, f"{where}.syllabus", seg) for seg in math_segments(x["reason"])]


# 舊版 Word 檔轉出來的殘留：向量變成 ^{Com} _{bin} 或 ^{()}、作答格 ○8、下標掉到箭頭裡的 \overrightarrow{OC1}
CONVERT_JUNK_RX = re.compile(r"\^\{(?:Com|\(\))\}|○\d|\\overrightarrow\{[A-Za-z]+[\dn]\}|embeddings/oleObject")


def check_ast_old_structure(r, d, draft):
    """指定科目考試：逐題 label、題型、配分、列號、封面資訊要和 AST_OLD_LAYOUT 登記的題本結構相同。"""
    doc_id = d["id"]
    lay = spec.AST_OLD_LAYOUT.get(doc_id)
    if lay is None:
        r.err("AST_OLD_LAYOUT 沒有登記這份卷子")
        return
    if d.get("time_minutes") != spec.AST_TIME_MINUTES:
        r.err(f"time_minutes 應為 {spec.AST_TIME_MINUTES}")
    if d.get("title") != spec.title_of(d.get("subject"), d["year"]):
        r.err(f"title 應為 {spec.title_of(d.get('subject'), d['year'])}")
    if d.get("paper_layout") != spec.ast_old_paper_layout(doc_id):
        r.err("paper_layout 與 tools/math_exam_spec.py 登記的卷面不同（不要手改；登記有錯請回報）")
    if d.get("answer_key") != spec.answer_key_of(doc_id):
        r.err(f"answer_key 應為 {spec.answer_key_of(doc_id)}")
    if tuple(p.get("points") for p in d.get("parts", [])) != lay["part_points"]:
        r.err(f"兩個部分的配分應為 {lay['part_points']}")
    if d.get("reference_formulas"):
        r.err("指定科目考試題本沒有印參考公式，reference_formulas 應為 []")
    types = [s.get("type") for s in d.get("sections", [])]
    if types != ["single", "multi", "fill", "constructed"]:
        r.err(f"大題應依序為單選、多選、選填、非選擇題：{types}")
    else:
        for i, (g, subs) in enumerate(zip(d["sections"][3]["groups"], lay["constructed"])):
            if g.get("group_label") != spec.CN_BIG[i] or len(g.get("items", [])) != len(subs):
                r.err(f"{g.get('id')}: 應為第{spec.CN_BIG[i]}大題、{len(subs)} 個小題")
        if len(d["sections"][3]["groups"]) != len(lay["constructed"]):
            r.err(f"第貳部分應有 {len(lay['constructed'])} 大題")
    rows = []
    got = []
    for s in d.get("sections", []):
        for g in s.get("groups", []):
            texts = [("題組", g.get("stem"))]
            for it in g.get("items", []):
                got.append((it.get("no"), it.get("label"), it.get("type"), it.get("points")))
                texts += [(it.get("label"), v) for v in [it.get("stem"), *(it.get("options") or {}).values()]]
                texts += [(it.get("label"), c) for tb in it.get("tables") or [] for row in tb["rows"] for c in row]
                f = it.get("fill") or {}
                rows += [int(x) for x in f.get("official_cells") or [] if str(x).isdigit()]
                alts = [{c: a.get(r_) for r_, c in zip(f.get("official_cells") or [], f.get("cells") or [])}
                        for a in spec.AST_ALT_ANSWERS.get(doc_id, {}).get(it.get("label"), [])]
                if (f.get("alt_answer_cells") or []) != alts:
                    r.err(f"第{it.get('label')}題: fill.alt_answer_cells 應為 {alts or '不寫'}（官方答案檔註明的其他正確答案）")
            for lab, v in texts:
                if CONVERT_JUNK_RX.search(v or ""):
                    r.err(f"第{lab}題: 有 Word 轉檔殘留（向量、作答格或下標），請照 PDF 改：{(v or '')[:60]}")
    want = spec.expected_ast_old_items(doc_id)
    if len(got) != len(want):
        r.err(f"題數 {len(got)} ≠ 題本 {len(want)}")
    for g, w in zip(got, want):
        if g != w:
            r.err(f"第{w[1]}題: 題號／label／題型／配分 {g} 與題本 {w} 不符")
    if rows != list(range(lay["rows"][0], lay["rows"][1] + 1)):
        r.err(f"選填題答案卡列號應為 {lay['rows'][0]}–{lay['rows'][1]} 連號：{rows}")
    if not draft and not (d.get("extraction") or {}).get("verified_by"):
        r.err("extraction.verified_by 必填：逐頁對過頁面影像後寫 visual-check")


def check_units(r, it, where, subject, ast, ast_old=False):
    units = (it.get("tags") or {}).get("units")
    if not units:
        (r.err if ast else r.warn)(f"{where}: 沒有 tags.units")
        return
    unknown = [u for u in units if u not in UNITS]
    if unknown:
        r.err(f"{where}: 未知單元 {unknown}")
    allowed = spec.allowed_units(subject)
    reasons = spec.UNITS_OUT_OF_SCOPE.get(subject, {})
    outside = (it.get("syllabus") or {}).get("scope") in ("partial", "out") if ast_old else False
    for u in units:
        if ast_old and outside and u != "inequality_lp":
            continue  # 舊課綱的題目可以標現行範圍以外的單元，但 syllabus 要寫明超出範圍
        if u in UNITS and u not in allowed:
            r.err(f"{where}: 單元 {u} 不能用在這個考科：{reasons.get(u, '12 年級單元只用於分科測驗')}")
    if len(set(units)) != len(units):
        r.err(f"{where}: tags.units 重複")


def check_ast_item(r, it, where, doc_id=None):
    """分科測驗逐題：選項數、作圖欄位由人工填過、草稿標記清乾淨。"""
    n_opt = spec.AST_OPTION_COUNT
    if it.get("type") == "multi" and doc_id in spec.AST_OLD_LAYOUT:
        n_opt = spec.AST_OLD_LAYOUT[doc_id]["multi_options"]  # 101 數學乙的多選題只有 4 個選項
    if it.get("type") in ("single", "multi") and len(it.get("options") or {}) != n_opt:
        r.err(f"{where}: 這一題應有 {n_opt} 個選項")
    if it.get("type") == "constructed" and not isinstance((it.get("constructed") or {}).get("has_drawing"), bool):
        r.err(f"{where}: constructed.has_drawing 應為 true／false（看題目是否要求作圖）")
    for k in ("figures", "tables"):
        if not isinstance(it.get(k), list):
            r.err(f"{where}: {k} 應為陣列（沒有就寫 []）")


def check_ast_structure(r, d, subject):
    """整份分科測驗卷與題本結構一致：抓漏題、題型或配分抄錯。"""
    lay = spec.AST_LAYOUT[subject]
    if d.get("time_minutes") != spec.AST_TIME_MINUTES:
        r.err(f"time_minutes 應為 {spec.AST_TIME_MINUTES}（分科測驗數學考試時間）")
    if tuple(p.get("points") for p in d.get("parts", [])) != lay["part_points"]:
        r.err(f"兩個部分的配分應為 {lay['part_points']}")
    types = [s.get("type") for s in d.get("sections", [])]
    if types != ["single", "multi", "fill", "mixed"]:
        r.err(f"大題應依序為單選、多選、選填、第貳部分：{types}")
    else:
        groups = tuple(tuple(it.get("no") for it in g.get("items", [])) for g in d["sections"][3]["groups"])
        if groups != lay["groups"]:
            r.err(f"第貳部分的題組應為 {lay['groups']}：{groups}")
        for g, nos in zip(d["sections"][3]["groups"], lay["groups"]):
            if not (g.get("group_label") or "").startswith(f"{nos[0]}-{nos[-1]}"):
                r.err(f"{g.get('id')}: group_label 應照題本寫「{nos[0]}-{nos[-1]}題為題組」")
    want = spec.expected_ast_items(d["id"])
    if want is None:
        r.err("tools/math_exam_spec.py 的 AST_MIXED 還沒有這份卷子第貳部分的題型與配分，請先看題本補上")
        return
    got = [(it.get("no"), it.get("type"), it.get("points")) for s in d.get("sections", [])
           for g in s.get("groups", []) for it in g.get("items", [])]
    if len(got) != len(want):
        r.err(f"題數 {len(got)} ≠ 題本 {len(want)}")
    for g, w in zip(got, want):
        if g != w:
            r.err(f"第{w[0]}題: 題號／題型／配分 {g} 與題本 {w} 不符")


def check_fill(r, it, where, katex_jobs, pending=False):
    f = it.get("fill") or {}
    cells = f.get("cells") or []
    if not cells or cells != [f"{it['no']}-{i}" for i in range(1, len(cells) + 1)]:
        r.err(f"{where}: fill.cells 應為 {it['no']}-1…")
    tpl = f.get("template") or ""
    if re.findall(r"\[\[(\d+-\d+)\]\]", tpl) != cells:
        r.err(f"{where}: fill.template 的格子與 cells 不一致")
    ac = f.get("answer_cells") or {}
    pending = pending and not ac and f.get("answer_latex") is None
    if pending:
        r.warn(f"{where}: 還沒有答案（只由解題得到）")
    elif list(ac) != cells:
        r.err(f"{where}: fill.answer_cells 與 cells 不一致")
    for c, v in ac.items():
        if v not in FILL_CELL_VALUES:
            r.err(f"{where}: {c} 的答案 {v!r} 不是 0–9、-、±")
    expect = tpl
    for c in cells:
        expect = expect.replace(f"[[{c}]]", ac.get(c, "?"))
    if not pending and f.get("answer_latex") != expect:
        r.err(f"{where}: answer_latex 應為 template 代入答案的結果 {expect!r}")
    if (it.get("stem") or "").count("[[FILL]]") != 1:
        r.err(f"{where}: 選填題幹要有恰好一個 [[FILL]]")
    boxed = re.sub(r"\[\[(\d+-\d+)\]\]", r"\\boxed{\1}", tpl)
    katex_jobs.append((r, f"{where}.fill.template", boxed))
    katex_jobs.append((r, f"{where}.fill.answer_latex", f.get("answer_latex") or ""))


def check_stats(r, it, where):
    st = it.get("stats")
    if not isinstance(st, dict):
        r.err(f"{where}: stats 應為物件")
        return
    for k in st:
        if k not in STATS_KEYS:
            r.err(f"{where}: stats 不認得的欄位 {k}")
    for k in ("P", "Ph", "Pl", "T", "omit"):
        v = st.get(k)
        if v is not None and not (isinstance(v, (int, float)) and 0 <= v <= 1):
            r.err(f"{where}: stats.{k}={v!r} 應為 0–1 的小數")
    d_ = st.get("D")
    if d_ is not None and not (isinstance(d_, (int, float)) and -1 <= d_ <= 1):
        r.err(f"{where}: stats.D={d_!r} 應為 −1–1")
    if "T" in st and it.get("type") != "multi":
        r.err(f"{where}: stats.T（全對率）只用於多選題")
    if "options" in st:
        if it.get("type") not in ("single", "multi") or set(st["options"]) != set(it.get("options") or {}):
            r.err(f"{where}: stats.options 的鍵應與選項相同")
        elif any(v is not None and not (0 <= v <= 1) for v in st["options"].values()):
            r.err(f"{where}: stats.options 的比例應為 0–1")


def check_figure(r, d, fg, where, fig_ids):
    fid = fg.get("id")
    if not fid or fid in fig_ids:
        r.err(f"{where}: 圖 id 缺漏或重複 {fid}")
    fig_ids.add(fid)
    if fg.get("kind") not in FIG_KINDS:
        r.err(f"{where}: 圖 kind 不合法 {fg.get('kind')}")
    if not (fg.get("alt") or "").strip() or len(fg.get("alt", "")) < 8:
        r.err(f"{where}: 圖 {fid} 缺少替代文字")
    src = fg.get("source") or {}
    if not isinstance(src.get("page"), int) or len(src.get("bbox_pt") or []) != 4:
        r.err(f"{where}: 圖 {fid} source.page／bbox_pt 缺漏")
    file = fg.get("file")
    expect = f"data/exams/figures-math/{d.get('id')}/{fid}.png"
    if file != expect:
        r.err(f"{where}: 圖 {fid} file 應為 {expect}（先跑 tools/crop_math_figures.py）")
    elif not os.path.exists(os.path.join(ROOT, file)):
        r.err(f"{where}: 找不到圖檔 {file}")


def check_table(r, tb, where, katex_jobs):
    rows = tb.get("rows")
    if not rows or not all(isinstance(x, list) for x in rows):
        r.err(f"{where}: 表格 rows 應為二維陣列")
        return
    for row in rows:
        for cell in row:
            check_text(r, f"{where}.table", cell)
            katex_jobs += [(r, f"{where}.table", seg) for seg in math_segments(cell)]


KATEX_JS = r"""
const katex = require(process.argv[1]);
const jobs = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const bad = [];
jobs.forEach((tex, i) => {
  try { katex.renderToString(tex, {throwOnError: true, strict: 'ignore'}); }
  catch (e) { bad.push([i, String(e.message).slice(0, 160)]); }
});
process.stdout.write(JSON.stringify(bad));
"""


def run_katex(jobs, katex_dir):
    node = shutil.which("node")
    if not node:
        print("[katex] 找不到 node，略過", file=sys.stderr)
        return
    res = subprocess.run([node, "-e", KATEX_JS, os.path.abspath(katex_dir)],
                         input=json.dumps([j[2] for j in jobs]).encode(),
                         capture_output=True, timeout=300)
    if res.returncode:
        print(res.stderr.decode()[:2000], file=sys.stderr)
        raise SystemExit(2)
    for i, msg in json.loads(res.stdout or b"[]"):
        rep, where, tex = jobs[i]
        rep.err(f"{where}: KaTeX 無法排版：{msg}｜{tex[:80]}")
    print(f"[katex] {len(jobs)} 段公式已排版檢查", file=sys.stderr)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--katex", help="katex 套件目錄（node_modules/katex）")
    ap.add_argument("--draft", action="store_true", help="轉錄中的草稿（見上）")
    ap.add_argument("-q", "--quiet", action="store_true", help="不印 warning")
    a = ap.parse_args(argv)
    files = a.files
    if a.all:
        files = sorted(glob.glob(os.path.join(PARSED, "*.json")))
    jobs = []
    reps = [validate(f, jobs, a.draft) for f in files]
    if a.katex:
        run_katex(jobs, a.katex)
    n_err = 0
    for r in reps:
        n_err += len(r.errors)
        for e in r.errors:
            print(f"ERROR {r.name}: {e}")
        if not a.quiet:
            for w in r.warnings:
                print(f"warn  {r.name}: {w}")
    print(f"validate_math_exam: {len(reps)} file(s), {n_err} error(s), "
          f"{sum(len(r.warnings) for r in reps)} warning(s)")
    return 1 if n_err else 0


if __name__ == "__main__":
    sys.exit(main())
