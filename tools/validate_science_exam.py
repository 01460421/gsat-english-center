#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
檢查 data/exams/parsed-science/*.json 是否符合 `gsat-science-exam/v1`（docs/science-exam-json-schema.md）。
有 error 以 1 結束。只用標準函式庫；KaTeX 排版檢查另外需要 node 與 katex。

  python3 tools/validate_science_exam.py --all
  python3 tools/validate_science_exam.py --all --require gsat-nat      # 學測自然五年都要在
  python3 tools/validate_science_exam.py --all --require-katex         # 沒有 KaTeX 就算錯
  python3 tools/validate_science_exam.py --all --answers /path/to/papers  # 另外直接讀官方答案 PDF 再比對
  python3 tools/validate_science_exam.py --partial --root OUT OUT/gsat-nat-115.json   # 轉錄到一半

每題答案都和 tools/science_import/answer-keys.json（從官方答案檔抄出）比對。
"""
from __future__ import annotations

import argparse
import glob
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from science_common import (EXAM_SCHEMA, FIELDS, FIG_KINDS, FIGURES_REL, MARK, PARSED, RESPONSES, ROOT, Config, Report,  # noqa: E402
                            all_figures, blocks, check_tex, finish_katex, image_size, item_key, paper_meta, paper_session, print_reports,
                            read_json, split_math, stem_points)

MAX_FIG_BYTES = 350_000
# 這些欄位或字詞一出現，就代表可能收進了官方參考答案或評分標準（受著作權保護，不得收錄）
FORBIDDEN_KEYS = {"scoring_notes", "reference_answer", "official_answer", "rubric", "scoring_criteria", "solution_official"}
FORBIDDEN_WORDS = ("大考中心", "考試中心", "CEEC", "ceec.edu.tw", "評分原則", "參考答案")
BAD_CHARS = [
    (re.compile(r"[\u00a0\u2000-\u200b\u202f\u205f\u2028\u2029\ufeff\u00ad\t\r]"), "不該出現的空白字元"),
    (re.compile(r"[\ue000-\uf8ff\ufffd]"), "PDF 符號字型的亂碼，要看題本改成正確的字"),
    (re.compile(r"[\uf900-\ufaff\u2e80-\u2fdf]"), "相容漢字，要用一般的字"),
    (re.compile(r"[\u00b2\u00b3\u00b9\u2070-\u209f]"), "上下標字元，要寫成 $…$"),
]
TAG = re.compile(r"</?[A-Za-z][^<>]*>")
CN = "一二三四五六七八九十"
LABEL = re.compile(rf"(圖|照片|式)(（?\d+）?|[{CN}]+)(（[^（）]+）)?")
NUM = rf"(\d+|[{CN}]+)"


def number(s):
    """「12」「十二」→ 12。"""
    if s.isdigit():
        return int(s)
    if "十" in s:
        a, b = s.split("十", 1)
        return (CN.index(a) + 1 if a else 1) * 10 + (CN.index(b) + 1 if b else 0)
    return CN.index(s) + 1


def walk(value, path=""):
    if isinstance(value, dict):
        for k, v in value.items():
            yield path, k, v
            yield from walk(v, f"{path}.{k}")
    elif isinstance(value, list):
        for i, v in enumerate(value):
            yield from walk(v, f"{path}[{i}]")


def check_text(r, at, text, jobs, markers=True, tags=True):
    """一段文字：公式、標籤、怪字元、標記。公式先切出來，裡面的 < 不算標籤。"""
    if not isinstance(text, str):
        r.err(f"{at}：應該是字串")
        return
    for bad, why in BAD_CHARS:
        if m := bad.search(text):
            r.err(f"{at}：有{why}（U+{ord(m.group(0)):04X}）")
    segs = split_math(text)
    if segs is None:
        r.err(f"{at}：$ 不成對")
        return
    plain = "\u0001".join("" if is_math else s for is_math, s in segs)
    for is_math, s in segs:
        if is_math:
            check_tex(r, at, s)
            jobs.append((r, at, s))
    stack = []
    for m in TAG.finditer(plain):
        t = m.group(0)
        if t in ("<u>", "<b>", "<i>") and tags:
            if t[1] in stack:
                r.err(f"{at}：{t} 重複巢狀")
            stack.append(t[1])
        elif t in ("</u>", "</b>", "</i>") and tags:
            if not stack or stack.pop() != t[2]:
                r.err(f"{at}：{t} 沒有對應的開頭")
                return
        else:
            r.err(f"{at}：不允許的標籤 {t}")
    if stack:
        r.err(f"{at}：標籤沒有收尾 {stack}")
    rest = TAG.sub("", plain)
    if re.search(r"<([ubi])></\1>", text):
        r.err(f"{at}：空的標籤")
    if "<" in rest or ">" in rest:
        r.err(f"{at}：公式外的大於、小於要用全形＞＜，或放進 $…$")
    if re.search(r"\\|\^|_\{|_\d", MARK.sub("", rest)):
        r.err(f"{at}：公式外有 LaTeX 的寫法，要包進 $…$")
    if not markers and MARK.search(rest):
        r.err(f"{at}：這裡不能放表或圖的標記")
    rest = MARK.sub("", rest)
    if "[[" in rest or "]]" in rest:
        r.err(f"{at}：有寫錯的標記")


def check_figure(r, at, fig, pid, root, seen, jobs):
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
    if label is not None and not all(LABEL.fullmatch(x) for x in str(label).split("、")):
        r.err(f"{at}：label 應該像「圖1」「圖19（a）」「式（1）」：{label}")
    alt = fig.get("alt") or ""
    if len(str(alt).strip()) < 15:
        r.err(f"{at}：alt 太短，要寫出作答需要的資料")
    check_text(r, f"{at} alt", alt, jobs, markers=False, tags=False)
    src = fig.get("source") or {}
    box = src.get("bbox_pt")
    if not isinstance(src.get("page"), int) or not isinstance(box, list) or len(box) != 4 or not (box[0] < box[2] and box[1] < box[3]):
        r.err(f"{at}：source 要有 page 與 bbox_pt（左、上、右、下）")
    if fig.get("removed"):
        if fig.get("file"):
            r.err(f"{at}：已下架的圖 file 要是空字串")
        return
    file = str(fig.get("file") or "")
    want = f"{FIGURES_REL}/{pid}/{fig['id']}"
    if os.path.splitext(file)[0] != want:
        r.err(f"{at}：file 應該是 {want}.png 或 .jpg")
        return
    path = os.path.join(root, file)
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


def check_table(r, at, t, jobs):
    rows = t.get("rows") if isinstance(t, dict) else None
    if not rows or not all(isinstance(row, list) and row and all(isinstance(c, str) for c in row) for row in rows):
        r.err(f"{at}：表格的 rows 要是字串的二維陣列")
        return
    if len({len(row) for row in rows}) != 1:
        r.err(f"{at}：每一列的欄數不同")
        return
    if t.get("kind") not in ("data", "answer_form"):
        r.err(f"{at}：kind 不對")
    if not isinstance(t.get("header_rows"), int) or not 0 <= t["header_rows"] <= len(rows):
        r.err(f"{at}：header_rows 不對")
    if t.get("caption") is not None and not re.fullmatch(f"表{NUM}", t["caption"]):
        r.err(f"{at}：caption 應該像「表1」「表二」")
    taken = set()
    for m in t.get("merges") or []:
        if not (isinstance(m, list) and len(m) == 4 and all(isinstance(x, int) and x >= 0 for x in m)):
            r.err(f"{at}：merges 每一項要是 [列, 欄, 跨列, 跨欄]")
            continue
        row, col, rs, cs = m
        cells = {(i, j) for i in range(row, row + rs) for j in range(col, col + cs)}
        if row + rs > len(rows) or col + cs > len(rows[0]) or len(cells) < 2:
            r.err(f"{at}：merges 超出表格：{m}")
            continue
        if cells & taken:
            r.err(f"{at}：merges 重疊：{m}")
        taken |= cells
        if any(rows[i][j] for i, j in cells - {(row, col)}):
            r.err(f"{at}：被合併的格子要是空字串：{m}")
    for i, row in enumerate(rows):
        for j, c in enumerate(row):
            check_text(r, f"{at}[{i}][{j}]", c, jobs, markers=False)
    if t.get("kind") == "data" and not t.get("note"):
        blank = [(i, j) for i, row in enumerate(rows) for j, c in enumerate(row) if not c and (i, j) not in taken and (i, j) != (0, 0)]
        if blank:
            r.err(f"{at}：資料表有空格 {blank}；題本真的留白時在 note 說明")


def check_block(r, at, b, pid, root, seen, jobs):
    """題文連同自己的表與圖：標記從 1 起連號、每個表與圖剛好出現一次。"""
    text, tables, figures = b.get("stem"), b.get("tables"), b.get("figures")
    if not isinstance(tables, list) or not isinstance(figures, list):
        r.err(f"{at}：缺 tables 或 figures")
        return
    if text is None:
        if tables or figures:
            r.err(f"{at}：沒有題文卻有表或圖")
    else:
        check_text(r, at, text, jobs)
        found = {"TABLE": [], "FIG": []}
        for kind, k in MARK.findall(str(text)):
            found[kind].append(int(k))
        for kind, have in (("TABLE", tables), ("FIG", figures)):
            if found[kind] != list(range(1, len(have) + 1)):
                r.err(f"{at}：[[{kind}:k]] 標記 {found[kind]} 和資料的 {len(have)} 個對不上")
        if re.search(rf"^(表|圖){NUM}$", MARK.sub("", str(text)), re.M):
            r.err(f"{at}：表號放 caption、圖號放 label，不要留在題文裡單獨一行")
    for i, t in enumerate(tables, 1):
        check_table(r, f"{at} 表 {i}", t, jobs)
    for f in figures:
        check_figure(r, at, f, pid, root, seen, jobs)


def check_choice(r, at, it, pid, root, seen, jobs, subject):
    opts = it.get("options")
    if not isinstance(opts, dict) or not 4 <= len(opts) <= 6 or list(opts) != list("ABCDEF"[:len(opts)]):
        r.err(f"{at}：選項要從 A 連續排到 D、E 或 F")
        return
    multi = it["type"] == "multi"
    if subject == "biology" and len(opts) != (5 if multi else 4):
        r.err(f"{at}：分科生物的單選有 4 個選項、多選有 5 個")
    pics = it.get("options_figures")
    if pics is not None:
        if not set(pics) <= set(opts):
            r.err(f"{at}：options_figures 有多的選項")
        for k, f in pics.items():
            check_figure(r, f"{at}({k})", f, pid, root, seen, jobs)
    for k, v in opts.items():
        check_text(r, f"{at}({k})", v, jobs, markers=False)
        if not v and k not in (pics or {}):
            r.err(f"{at}({k})：選項是空的")
    texts = [v for v in opts.values() if v]
    if len(set(texts)) != len(texts):
        r.err(f"{at}：選項重複")
    check_grading(r, at, it, opts, multi)
    ans = it.get("answer")
    if (it.get("grading") or {}).get("void"):
        if ans is not None:
            r.err(f"{at}：官方公布無答案的題目 answer 要是 null")
    elif multi:
        if not isinstance(ans, list) or not ans or ans != sorted(set(ans)) or not set(ans) <= set(opts):
            r.err(f"{at}：多選答案要是依字母排序的選項陣列：{ans}")
            return
    elif not isinstance(ans, str) or ans not in opts:
        r.err(f"{at}：答案不在選項裡：{ans}")
    printed = re.search(r"應選\s*(\d)\s*項", it["stem"])
    printed = int(printed.group(1)) if printed else None
    if multi:
        if it.get("select_count") != printed:
            r.err(f"{at}：select_count 是 {it.get('select_count')}，題幹印的是 {printed}")
        if printed and ans and printed != len(ans):
            r.err(f"{at}：題幹寫應選 {printed} 項，官方答案有 {len(ans)} 項")
        if not printed and subject == "science":
            r.warn(f"{at}：多選題沒有「應選 N 項」，請對照題本")
    elif printed or "select_count" in it:
        r.err(f"{at}：單選題不該有「應選 N 項」")
    elif "哪些" in it["stem"].split("\n")[-1]:
        r.warn(f"{at}：單選題的題幹寫「哪些」，請對照題本")
    if "（單選" in it["stem"] and multi or "（多選" in it["stem"] and not multi:
        r.err(f"{at}：題幹印的單選／多選和 type 不同")
    if "constructed" in it:
        r.err(f"{at}：選擇題不能有 constructed")


def check_grading(r, at, it, opts, multi):
    """grading：官方公布無答案（void），或好幾種答案都給分（accepted，第一種就是 answer）。"""
    g = it.get("grading")
    if g is None:
        return
    if not isinstance(g, dict) or not str(g.get("note") or "").strip() or set(g) - {"note"} not in ({"void"}, {"accepted"}) or g.get("void", True) is not True:
        r.err(f"{at}：grading 要有 note，再加 void: true 或 accepted")
        return
    acc = g.get("accepted")
    if acc is None:
        return
    shape = all(isinstance(a, list) and a and a == sorted(set(a)) and set(a) <= set(opts) if multi else isinstance(a, str) and a in opts for a in acc)
    if len(acc) < 2 or not shape or acc[0] != it.get("answer"):
        r.err(f"{at}：grading.accepted 要有兩種以上的答案，第一種和 answer 相同：{acc}")


def check_constructed(r, at, it, reg=None):
    """reg：papers.json 登記的 {label, points}（舊課程考卷）。"""
    if it.get("options") is not None or it.get("answer") is not None or it.get("stats") or "select_count" in it or "grading" in it:
        r.err(f"{at}：非選擇題不能有選項、答案或 stats")
    c = it.get("constructed") or {}
    if c.get("official_answer_stored") is not False:
        r.err(f"{at}：constructed.official_answer_stored 必須是 false")
    if set(c) != {"official_answer_stored", "has_drawing", "sheet_only", "parts"}:
        r.err(f"{at}：constructed 的欄位不對：{sorted(c)}")
        return
    parts = c["parts"]
    if not isinstance(parts, list) or not parts:
        r.err(f"{at}：constructed.parts 至少一項")
        return
    for p in parts:
        if not isinstance(p.get("points"), int) or p["points"] < 1:
            r.err(f"{at}：parts 的配分不對：{p}")
            return
        if not p.get("response") or not set(p["response"]) <= RESPONSES:
            r.err(f"{at}：parts 的 response 要從 {sorted(RESPONSES)} 選：{p.get('response')}")
            return
    labels = [p.get("label") for p in parts]
    if len(parts) > 1 and (None in labels or len(set(labels)) != len(labels)):
        r.err(f"{at}：有好幾個小題時每一個都要有不同的 label")
    for x in labels:
        if x is not None and f"（{x}）" not in it["stem"] and not (reg and re.fullmatch(r"[甲乙丙丁戊己庚辛]", x) and x in it["stem"]):
            r.err(f"{at}：題幹找不到小題「（{x}）」（括號要用全形）")
    if c["has_drawing"] != any("draw" in p["response"] for p in parts):
        r.err(f"{at}：has_drawing 和 parts 的 draw 不一致")
    total = sum(p["points"] for p in parts)
    if total != it.get("points"):
        r.err(f"{at}：parts 配分加總 {total}，這題是 {it.get('points')} 分")
    printed = stem_points(it["stem"]) or sum(stem_points(cell) for t in it["tables"] for row in t["rows"] for cell in row)
    if reg:
        # 舊考卷有的只在大題寫「每一子題2分，共8分」，有的寫「各1分」：以 papers.json 為準，印的對不上時只提醒
        if it.get("points") != reg["points"]:
            r.err(f"{at}：papers.json 登記這個子題 {reg['points']} 分，資料是 {it.get('points')} 分")
        if printed and printed != reg["points"]:
            r.warn(f"{at}：題幹印的配分加總 {printed}，登記是 {reg['points']} 分；題本寫「各N分」時是正常的，否則請對照題本")
    elif printed != it.get("points"):
        r.err(f"{at}：題本印的配分加總 {printed}，這題是 {it.get('points')} 分")


def check_item(r, it, pid, root, seen, jobs, cfg, subject, sec):
    at = f"第 {it.get('no')} 題"
    reg, old = cfg.constructed(pid).get(it.get("no")), cfg.old(pid)
    if reg:
        at = f"{at}（{reg['label']}）"
    if it.get("label") != (reg["label"] if reg else str(it.get("no"))):
        r.err(f"{at}：label 要和題號相同（舊考卷的非選擇題要和 papers.json 登記的相同）")
    if "out_of_syllabus" in it:
        why = it["out_of_syllabus"]
        if not old:
            r.err(f"{at}：只有 101–110 的考卷能標 out_of_syllabus")
        if not isinstance(why, str) or not 6 <= len(why.strip()) <= 80:
            r.err(f"{at}：out_of_syllabus 要用 6 到 80 個字說明現行課程沒有教什麼")
        else:
            check_text(r, f"{at} out_of_syllabus", why, jobs, markers=False, tags=False)
    if it.get("field") not in FIELDS:
        r.err(f"{at}：field 不對：{it.get('field')}")
    elif subject != "science" and it["field"] != subject:
        r.err(f"{at}：分科測驗的 field 要是 {subject}")
    units = (it.get("tags") or {}).get("units")
    if not isinstance(units, list) or not 1 <= len(units) <= 3 or len(set(units)) != len(units):
        r.err(f"{at}：tags.units 要有 1 到 3 個不重複的單元")
    else:
        unknown = [u for u in units if u not in cfg.unit_field]
        if unknown:
            r.err(f"{at}：單元不在清單裡：{unknown}")
        elif cfg.unit_field[units[0]] != it.get("field"):
            r.err(f"{at}：第一個單元 {units[0]} 不屬於 {it.get('field')}")
    if not isinstance(it.get("stem"), str) or len(it["stem"].strip()) < 5:
        r.err(f"{at}：題幹太短")
        return
    if not isinstance(it.get("points"), int) or not 1 <= it["points"] <= 10:
        r.err(f"{at}：配分不對：{it.get('points')}")
    check_block(r, at, it, pid, root, seen, jobs)
    if it.get("type") in ("single", "multi"):
        check_choice(r, at, it, pid, root, seen, jobs, subject)
        each = sec["choice_points"]
        each = each[it["type"]] if isinstance(each, dict) else each
        if each and it.get("points") != each:
            r.err(f"{at}：這個大題的選擇題每題 {each} 分")
        if not sec["choice_points"] and it.get("points") != stem_points(it["stem"]):
            r.err(f"{at}：配分和題末印的不同")
        want = (cfg.stats.get(pid) or {}).get(str(it.get("no")))
        have = it.get("stats") or None
        if (want or None) != (have and [have.get("P"), have.get("D")]):
            r.err(f"{at}：stats 和 stats.json 不同")
        if sec["type"] in ("single", "multi") and it["type"] != sec["type"]:
            r.err(f"{at}：題型和大題不符")
    elif it.get("type") == "constructed":
        check_constructed(r, at, it, reg)
        if sec["type"] != "mixed":
            r.err(f"{at}：非選擇題只在混合題大題")
    else:
        r.err(f"{at}：type 不對：{it.get('type')}")


def check_numbers(r, paper, partial):
    """圖號、表號從 1 起連續，題文提到的圖、表都有收。"""
    have = {"圖": set(), "照片": set(), "表": set()}
    for f in all_figures(paper):
        for word, no, _ in LABEL.findall(str(f.get("label") or "")):
            if word in have:
                have[word].add(number(no.strip("（）")))
    texts = []
    for at, b in blocks(paper):
        texts.append((at, b.get("stem") or ""))
        texts += [(f"{at}({k})", v) for k, v in (b.get("options") or {}).items()]
        for t in b.get("tables") or []:
            if t.get("caption"):
                have["表"].add(number(t["caption"][1:]))
    if not partial:
        for word, got in have.items():
            if got != set(range(1, len(got) + 1)):
                r.err(f"{word}號不連續，可能漏收：{sorted(got)}")
    for at, text in texts:
        plain = "".join("\u0001" if is_math else s for is_math, s in split_math(str(text)) or [])
        for word, no in re.findall(rf"(圖|(?<![地代])表|照片){NUM}", plain):
            if number(no) not in have[word]:
                (r.warn if partial else r.err)(f"{at}：提到{word}{no}，但沒有收這張{word}")


def validate(paper, name="", root=ROOT, cfg=None, answers=None, partial=False, jobs=None):
    """answers：{題號: "BE"}（直接讀官方答案檔）；jobs：收集要用 KaTeX 排版的公式。"""
    cfg, jobs = cfg or Config(), jobs if jobs is not None else []
    r, pid = Report(name or str(paper.get("id"))), str(paper.get("id"))
    meta, conf = paper_meta(pid), cfg.papers.get(pid)
    if paper.get("schema") != EXAM_SCHEMA:
        r.err(f"schema 應該是 {EXAM_SCHEMA}")
    if not meta or not conf or pid not in cfg.keys:
        r.err(f"不認得的考卷 {pid}：papers.json 與 answer-keys.json 都要有")
        return r
    subject = meta[1]
    if (paper.get("exam"), paper.get("subject"), paper.get("year")) != meta or (name and os.path.basename(name) != f"{pid}.json"):
        r.err(f"exam、subject、year、檔名要和 id 一致：{pid}")
    for k in ("title", "time_minutes", "full_score", "sources", "curriculum"):
        if paper.get(k) != conf.get(k):
            r.err(f"{k} 和 papers.json 不同")
    if paper.get("session") != paper_session(pid):
        r.err(f"session 應該是 {paper_session(pid)}")
    rules = paper.get("scoring_rules") or {}
    if set(rules) != {"single", "multi", "constructed"}:
        r.err("scoring_rules 要有 single、multi、constructed")
    for k, v in rules.items():
        check_text(r, f"scoring_rules.{k}", v, jobs, markers=False)
    for path, key, value in walk(paper):
        if key in FORBIDDEN_KEYS:
            r.err(f"{path}.{key}：不能收錄官方參考答案或評分標準")
        for v in value if isinstance(value, list) else [value]:
            if isinstance(v, str):
                for w in FORBIDDEN_WORDS:
                    if w in v:
                        r.err(f"{path}.{key}：出現不能用的字詞「{w}」")
    seen, group_ids, stems, items = set(), set(), {}, []
    ref = paper.get("reference")
    if ref is not None:
        check_block(r, "參考資料", ref, pid, root, seen, jobs)
    elif subject == "chemistry" and not partial:
        r.err("化學考科的封面有參考資料（週期表與氣體常數），要放 reference")
    by_range = {(s["title"], s["from"]): s for s in conf["sections"]}
    for s in paper.get("sections") or []:
        mine = [it for g in s.get("groups") or [] for it in g.get("items") or []]
        if not mine:
            r.err(f"{s.get('id')}：沒有題目")
            continue
        sec = next((c for c in conf["sections"] if c["title"] == s.get("title") and c["from"] <= mine[0].get("no", 0) <= c["to"]), None)
        if not sec or s.get("type") != sec["type"] or s.get("instructions") != sec["instructions"]:
            r.err(f"{s.get('id')}：大題的標題、說明、類型或題號範圍和 papers.json 不同")
            continue
        by_range.pop((sec["title"], sec["from"]), None)
        nos = [it.get("no") for it in mine]
        if not partial and nos != list(range(sec["from"], sec["to"] + 1)):
            r.err(f"{s['id']}：題號應該是 {sec['from']} 到 {sec['to']}")
        for g in s["groups"]:
            gid, gi = str(g.get("id")), g.get("items") or []
            if gid in group_ids:
                r.err(f"{gid}：id 重複")
            group_ids.add(gid)
            check_block(r, f"題組 {gid}", g, pid, root, seen, jobs)
            if not gi:
                r.err(f"{gid}：沒有題目")
                continue
            if g.get("stem") is None:
                if len(gi) != 1 or g.get("group_label") is not None:
                    r.err(f"{gid}：沒有題文的只能放一題，group_label 要是 null")
            else:
                want = f"{gi[0].get('no')}-{gi[-1].get('no')}題為題組"
                if reg := cfg.constructed(pid).get(gi[0].get("no")):
                    want = f"第{reg['label'].split('、')[0]}大題"
                if (len(gi) < 2 and not partial) or not re.fullmatch(rf"{re.escape(want)}|閱讀[{CN}]", str(g.get("group_label"))):
                    r.err(f"{gid}：group_label 應該是「{want}」（或「閱讀一」），而且至少兩題")
                if g["stem"] in stems:
                    r.err(f"{gid}：題文和 {stems[g['stem']]} 重複")
                stems[g["stem"]] = gid
                for it in gi:
                    if g["stem"] in str(it.get("stem")):
                        r.err(f"第 {it.get('no')} 題：題幹重複了題組的題文")
        for it in mine:
            check_item(r, it, pid, root, seen, jobs, cfg, subject, sec)
        total = sum(it.get("points") or 0 for it in mine)
        if total != s.get("points_total") or (not partial and total != sec["points"]):
            r.err(f"{s['id']}：配分加總 {total}，points_total 是 {s.get('points_total')}，題本是 {sec['points']}")
        items += mine
    if by_range and not partial:
        r.err(f"缺大題：{[k[0] for k in by_range]}")
    sums = {s.get("id"): s.get("points_total") for s in paper.get("sections") or []}
    if [i for p in paper.get("parts") or [] for i in p.get("sections") or []] != list(sums):
        r.err("parts 列的大題和 sections 對不上")
    for p in paper.get("parts") or []:
        total = sum(sums.get(i) or 0 for i in p.get("sections") or [])
        printed = re.search(r"占(\d+)分", str(p.get("title")))
        if total != p.get("points") or not printed or (not partial and int(printed.group(1)) != total):
            r.err(f"「{p.get('title')}」的配分和小題加總 {total} 不同")
    check_numbers(r, paper, partial)
    mine_keys = {it["no"]: item_key(it) for it in items if isinstance(it.get("no"), int)}
    for it in items:
        if (it.get("grading") or {}).get("note") != (cfg.notes.get(pid) or {}).get(str(it.get("no"))):
            r.err(f"第 {it.get('no')} 題：grading.note 和 answer-keys.json 的 notes 不同")
    compare_keys(r, mine_keys, cfg.key(pid), "answer-keys.json", partial)
    if answers is not None:
        if conf.get("curriculum"):
            # 舊的官方答案檔只列選擇題；都給分、無答案的題目用文字說明，不在表格裡，用 notes 人工核對
            mine_keys = {n: k for n, k in mine_keys.items() if re.fullmatch("[A-F]+", k)}
            answers = {n: k for n, k in answers.items() if n in mine_keys or str(n) not in cfg.notes.get(pid, {})}
        compare_keys(r, mine_keys, answers, "官方答案檔", partial)
    ext = paper.get("extraction") or {}
    if not ext.get("pages_checked"):
        r.warn("extraction.pages_checked 是空的：還沒記錄看過哪些頁")
    if not ext.get("reviewed"):
        r.warn("還沒有第二個人對照題本複核（reviewed 是 false）")
    return r


def compare_keys(r, mine, want, source, partial=False):
    if set(mine) != set(want) and not partial:
        r.err(f"{source} 的題號和資料不同：{sorted(set(mine) ^ set(want))}")
    for no in sorted(set(mine) & set(want)):
        if mine[no] != want[no]:
            r.err(f"第 {no} 題答案 {mine[no]}，{source} 是 {want[no]}")


def parse_answers(text):
    """官方答案檔的文字：一列有幾組「題號 答案」；多選題連寫，非選擇題是「／」。"""
    return {int(no): ans.replace("/", "／") for no, ans in re.findall(r"(?<!\d)(\d{1,2})\s+([A-H]+|／|/)(?=\s|$)", text)}


def read_answer_pdf(folder, name):
    sub, _, file = name.rpartition("/")
    for path in (os.path.join(folder, name), os.path.join(folder, sub, file.split("-")[0] + "_answer")):
        if os.path.isfile(path):
            res = subprocess.run(["pdftotext", "-layout", path, "-"], capture_output=True, timeout=60, check=True)
            return parse_answers(res.stdout.decode("utf-8", "replace"))
    return None


def orphans(papers, root=ROOT):
    used = {f.get("file") for p in papers for f in all_figures(p)}
    files = sorted(glob.glob(os.path.join(root, *FIGURES_REL.split("/"), "*", "*")))
    return [rel for rel in (os.path.relpath(f, root).replace(os.sep, "/") for f in files) if rel not in used]


def main(argv=None):
    ap = argparse.ArgumentParser(description="檢查 gsat-science-exam/v1")
    ap.add_argument("files", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--require", action="append", default=[], help="這個開頭的考卷（papers.json 列的每一年）都要有檔案，例如 gsat-nat")
    ap.add_argument("--answers", help="官方答案 PDF 的資料夾（{nat|phy|chem|bio}/{年}-answer.pdf；101–110 照 papers.json 的檔名）")
    ap.add_argument("--partial", action="store_true", help="轉錄到一半：不檢查題數、總分與連號")
    ap.add_argument("--root", default=ROOT, help="圖檔路徑的起點（--partial 的輸出資料夾）")
    ap.add_argument("--katex", help="katex 套件目錄")
    ap.add_argument("--require-katex", action="store_true", help="找不到 KaTeX 時算 error")
    ap.add_argument("-q", "--quiet", action="store_true", help="只印有問題的檔案")
    a = ap.parse_args(argv)
    files = sorted(glob.glob(os.path.join(PARSED, "*.json"))) if a.all else a.files
    if not files and not a.all:
        ap.error("請給檔案，或用 --all")
    cfg, jobs, reports, papers = Config(), [], [], []
    for path in files:
        paper, answers = read_json(path), None
        papers.append(paper)
        if a.answers and paper.get("id") in cfg.papers:
            answers = read_answer_pdf(a.answers, cfg.papers[paper["id"]]["sources"]["answer"]["name"]) or {}
        reports.append(validate(paper, path, a.root, cfg, answers, a.partial, jobs))
    if a.all:
        extra, have = Report("全部"), {p.get("id") for p in papers}
        for pid in cfg.papers:
            if pid not in have and any(pid.startswith(x) for x in a.require):
                extra.err(f"缺考卷 {pid}")
        for f in orphans(papers):
            extra.err(f"沒有用到的圖檔：{f}")
        reports.append(extra)
        print(f"已有 {len(have)} 份，還沒轉錄 {len(set(cfg.papers) - have)} 份")
    finish_katex(jobs, a.katex, a.require_katex, reports)
    return 1 if print_reports(reports, a.quiet) else 0


if __name__ == "__main__":
    sys.exit(main())
