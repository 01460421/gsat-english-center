#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
檢查 data/exams/parsed-chinese/*.json 是否符合 `gsat-chinese-exam/v1`（docs/chinese-exam-json-schema.md）。
有 error 以 1 結束。只用標準函式庫。

  python3 tools/validate_chinese_exam.py --all
  python3 tools/validate_chinese_exam.py --all --require gsat-chinese     # papers.json 列的每一年都要在
  python3 tools/validate_chinese_exam.py --all --answers /path/to/papers  # 另外直接讀官方選擇題答案 PDF 再比對
  python3 tools/validate_chinese_exam.py --partial --root OUT OUT/gsat-chinese-115.json   # 轉錄到一半
  python3 tools/validate_chinese_exam.py --rights    # 列出著作權登記與站主的決定

每題答案都和 tools/chinese_import/answer-keys.json（從官方答案檔抄出）比對；
每一篇選文都要寫明已屆滿的理由（public_domain）或在 rights.json 有登記。
"""
from __future__ import annotations

import argparse
import glob
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chinese_common import (BLANK, CJK, EXAM_SCHEMA, FIG_KINDS, FIGURES_REL, MARK, PAPER_ID, PARAGRAPH_KINDS, PARSED, PASSAGE_KINDS,  # noqa: E402
                            RARE, RIGHTS_DECISIONS, RIGHTS_STATUS, ROOT, SLOT_KINDS, TAG, Config, Report, all_figures, all_items,
                            all_passages, block_text, clean_text, count_p, find_refs, image_size, passage_lines, print_reports,
                            printed_points, read_json, squash)

MAX_FIG_BYTES = 350_000
# 這些欄位或字詞一出現，就代表可能收進了官方參考答案或評分標準（不得收錄）
FORBIDDEN_KEYS = {"scoring_notes", "reference_answer", "official_answer", "rubric", "scoring_criteria", "solution_official", "reference_translation"}
FORBIDDEN_WORDS = ("大考中心", "考試中心", "CEEC", "ceec.edu.tw", "評分原則", "參考答案", "參考譯文")
BAD_CHARS = [
    (re.compile(r"[\u00a0\u2000-\u200b\u202f\u205f\u2028\u2029\ufeff\u00ad\t\r]"), "不該出現的空白字元"),
    (re.compile(r"[\ue000-\uf8ff\ufffd]"), "PDF 造字或亂碼，要看題本改成正確的字；沒有這個字時用 [[CHAR:…]]"),
    (re.compile(r"[\uf900-\ufaff\u2e80-\u2fdf]"), "相容漢字，要用一般的字"),
    (re.compile(r"_|＿"), "空格要寫成 [[BLANK]] 或 [[BLANK:甲]]"),
    (re.compile(r"○\s*\d"), "拆開的圈號，要寫成①②"),
    (re.compile(r"\$"), "國綜沒有公式，不能用 $"),
]
PAIRS = {"「": "」", "『": "』", "《": "》", "〈": "〉", "（": "）", "【": "】", "〔": "〕"}
HALF = re.compile(rf"(?<=[{CJK}])[,;:!?](?![0-9])|[,;:!?](?=[{CJK}])")
UNDERLINE_WORD = re.compile(r"[畫劃]\s*(?:底|直|雙|波浪|波狀)?線|波浪線|底線")


def walk(value, path=""):
    if isinstance(value, dict):
        for k, v in value.items():
            yield path, k, v
            yield from walk(v, f"{path}.{k}")
    elif isinstance(value, list):
        for i, v in enumerate(value):
            yield from walk(v, f"{path}[{i}]")


def check_text(r, at, text, marks=(), tags=True, balanced=True):
    """一段文字：標籤、標記、怪字元、標點。marks 是這裡可以放的標記種類。"""
    if not isinstance(text, str):
        r.err(f"{at}：應該是字串")
        return
    for bad, why in BAD_CHARS:
        if m := bad.search(text):
            r.err(f"{at}：有{why}（{m.group(0)!r}）")
    stack = []
    for m in TAG.finditer(text):
        t = m.group(0).strip("<>")
        if not tags:
            r.err(f"{at}：這裡不能用標籤 {m.group(0)}")
            return
        if not t.startswith("/"):
            if t in stack:
                r.err(f"{at}：<{t}> 重複巢狀")
            stack.append(t)
        elif not stack or stack.pop() != t[1:]:
            r.err(f"{at}：<{t}> 沒有對應的開頭")
            return
    if stack:
        r.err(f"{at}：標籤沒有收尾 {stack}")
    if re.search(r"<(\w+)></\1>", text):
        r.err(f"{at}：空的標籤；空的方框或底線裡要放全形空格")
    for kind, _ in MARK.findall(text):
        if kind not in marks:
            r.err(f"{at}：這裡不能放 [[{kind}:…]]")
    rest = RARE.sub("字", BLANK.sub("", MARK.sub("", TAG.sub("", text))))
    if "[[" in rest or "]]" in rest:
        r.err(f"{at}：有寫錯的標記")
    if "<" in rest or ">" in rest:
        r.err(f"{at}：不允許的標籤或半形大於、小於：{re.search('[^<>]{0,6}[<>][^<>]{0,8}', rest).group(0)}")
    if m := HALF.search(rest):
        r.err(f"{at}：中文旁邊用了半形標點「{rest[max(0, m.start() - 4):m.end() + 4]}」")
    if re.search(rf"[{CJK}]  *[{CJK}]", rest):
        r.err(f"{at}：中文字之間有排版空格")
    if balanced:
        for a, b in PAIRS.items():
            if rest.count(a) != rest.count(b):
                r.warn(f"{at}：{a}{b} 不成對，請對照題本")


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
    if label is not None:
        check_text(r, f"{at} label", label, tags=False)
    alt = fig.get("alt") or ""
    if len(str(alt).strip()) < 15:
        r.err(f"{at}：alt 太短，要寫出作答需要的資料")
    check_text(r, f"{at} alt", alt, tags=False)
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


def check_table(r, at, t):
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
    if t.get("caption") is not None:
        check_text(r, f"{at} caption", t["caption"])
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
            check_text(r, f"{at}[{i}][{j}]", c)
    if t.get("kind") == "data" and not t.get("note"):
        blank = [(i, j) for i, row in enumerate(rows) for j, c in enumerate(row) if not c and (i, j) not in taken and (i, j) != (0, 0)]
        if blank:
            r.err(f"{at}：資料表有空格 {blank}；題本真的留白時在 note 說明")


def check_marks(r, at, text, have):
    """標記從 1 起連號，每個表、圖、篇章剛好出現一次。"""
    found = {k: [int(n) for kind, n in MARK.findall(str(text)) if kind == k] for k in have}
    for kind, count in have.items():
        if found[kind] != list(range(1, count + 1)):
            r.err(f"{at}：[[{kind}:k]] 標記 {found[kind]} 和資料的 {count} 個對不上")


def check_notes(r, at, notes):
    for i, n in enumerate(notes if isinstance(notes, list) else [None], 1):
        if not isinstance(n, dict) or set(n) != {"term", "text"} or not n["text"]:
            r.err(f"{at}：第 {i} 條註釋要有 term（可以是 null）與 text")
            continue
        if n["term"] is not None:
            check_text(r, f"{at} 註釋 {i} term", n["term"])
        check_text(r, f"{at} 註釋 {i}", n["text"])


def check_rights(r, at, target, block_ids, register, public_domain, printed, body, removed):
    """public_domain 與登記二選一；登記的出處要和題本印的相同。"""
    entries = register.get(target) or []
    own = [e["id"] for e in entries]
    if not set(own) <= set(block_ids):
        r.err(f"{at}：rights 要列出 rights.json 的登記 {own}")
    if public_domain is not None and (not isinstance(public_domain, str) or len(public_domain.strip()) < 2):
        r.err(f"{at}：public_domain 要寫理由，例如「唐代作品」「作者1943年過世」")
    if public_domain and own:
        r.err(f"{at}：public_domain 與 rights.json 的登記只能擇一")
    if not public_domain and not own:
        r.err(f"{at}：沒有寫 public_domain，也沒有在 rights.json 登記作者、作品與出處")
    if printed and not public_domain and entries and printed not in [e["printed"] for e in entries]:
        r.err(f"{at}：題本印的出處「{printed}」和 rights.json 的 {[e['printed'] for e in entries]} 不同")
    if not removed:
        for e in entries:
            if e["printed"] and e["printed"] != printed and squash(e["printed"]) not in squash(body):
                r.err(f"{at}：rights.json {e['id']} 的出處「{e['printed']}」在這裡找不到")
    if any(e["decision"] == "remove" for e in entries) != bool(removed):
        r.err(f"{at}：站主的決定和 removed 不一致，請重跑匯入")


def check_passage(r, p, group, item, pid, root, seen, register, context):
    at = f"篇章 {p.get('id')}"
    if p.get("id") in seen:
        r.err(f"{at}：id 重複")
    seen.add(p.get("id"))
    first = (item or group["items"][0])["no"]
    if not re.fullmatch(rf"{'q' if item else 'p'}{first}[a-p]", str(p.get("id"))):
        r.err(f"{at}：id 應該是 {'q' if item else 'p'}{first} 加 a、b、c…")
    if p.get("kind") not in PASSAGE_KINDS:
        r.err(f"{at}：kind 不對：{p.get('kind')}")
    if p.get("label") is not None and not re.fullmatch("[甲乙丙丁戊己庚]", str(p["label"])):
        r.err(f"{at}：label 只放甲、乙、丙…：{p['label']}")
    nos = [it["no"] for it in group["items"]]
    if p.get("before") not in ([first] if item else nos):
        r.err(f"{at}：before 要是這一組的題號：{p.get('before')}")
    if p.get("title") is not None:
        check_text(r, f"{at} title", p["title"])
    printed = (p.get("source") or {}).get("printed")
    if printed is not None:
        check_text(r, f"{at} source", printed, tags=False)
        if printed.startswith("（") and printed.endswith("）"):
            r.err(f"{at}：source.printed 不寫外層括號")
    rows, removed = p.get("paragraphs"), bool(p.get("removed"))
    if not isinstance(rows, list) or (not rows) != removed:
        r.err(f"{at}：paragraphs 至少一段；下架的篇章才是空陣列")
        return
    n = 0
    for i, para in enumerate(rows, 1):
        where = f"{at} 第 {i} 塊"
        if para.get("kind") not in PARAGRAPH_KINDS:
            r.err(f"{where}：kind 不對：{para.get('kind')}")
            continue
        n += para["kind"] == "p"
        if para.get("n") != (n if para["kind"] == "p" else None):
            r.err(f"{where}：n 只算 kind 是 p 的段落，應該是 {n if para['kind'] == 'p' else None}")
        if (para["kind"] == "speech") != bool(para.get("speaker")):
            r.err(f"{where}：speech 要有 speaker，其他不能有")
        entries = register.get(f"{p['id']}:{i}") or []
        if entries:
            check_rights(r, where, f"{p['id']}:{i}", p.get("rights") or [], register, None, None, para["text"], para.get("removed"))
        if para.get("removed"):
            if para["text"]:
                r.err(f"{where}：已下架的段落 text 要是空字串")
            continue
        if not para["text"]:
            r.err(f"{where}：空的段落")
        check_text(r, where, para["text"], ("TABLE", "FIG"), balanced=para["kind"] != "verse")
        if para["kind"] == "p" and "\n" in para["text"]:
            r.err(f"{where}：一段放一個項目，段落裡不換行；分行的詩用 verse")
        if "改寫自" in para["text"] or (i == len(rows) and re.search(r"（[^（）]*[〈《][^（）]*[〉》]）$", para["text"])):
            r.err(f"{where}：出處要放 source.printed，不留在文中")
        if p["kind"] == "classical" and re.search(rf"[\u3400-\u9fff]{{40,}}", squash(para["text"])):
            r.warn(f"{where}：文言文連續 40 字沒有標點，請對照題本")
    body = "\n".join(x["text"] for x in rows)
    if not removed:
        check_marks(r, at, body, {"TABLE": len(p.get("tables") or []), "FIG": len(p.get("figures") or [])})
    check_notes(r, at, p.get("notes"))
    for i, t in enumerate(p.get("tables") or [], 1):
        check_table(r, f"{at} 表 {i}", t)
    for f in p.get("figures") or []:
        check_figure(r, at, f, pid, root, seen)
    check_rights(r, at, p["id"], p.get("rights") or [], register, p.get("public_domain"), printed, body + context, removed)


def check_refs(r, at, it, passages):
    """「第三段」都有對應的篇章與段落；提到畫底線處、方框時，文字裡真的有標。"""
    want = [x[0] for x in find_refs(block_text(it))]
    refs = it.get("refs") or []
    if [x.get("text") for x in refs] != want:
        r.err(f"{at}：refs 應該依序列出 {want}")
        return
    by_id = {p["id"]: p for p in passages}
    for x in refs:
        p = by_id.get(x.get("passage"))
        if x.get("passage") is None:
            if x.get("paragraph") is not None or x.get("line") is not None:
                r.err(f"{at}：「{x['text']}」沒有指定篇章，不能有段、行")
        elif p is None:
            r.err(f"{at}：「{x['text']}」指到不在這一組的篇章 {x['passage']}")
        elif p.get("removed"):
            continue
        elif (x.get("paragraph") is None) == (x.get("line") is None):
            r.err(f"{at}：「{x['text']}」要指定段或行其中一個")
        elif x["paragraph"] is not None and not 1 <= x["paragraph"] <= count_p(p):
            r.err(f"{at}：「{x['text']}」指到第 {x['paragraph']} 段，{p['id']} 只有 {count_p(p)} 段")
        elif x["line"] is not None and not 1 <= x["line"] <= len(passage_lines(p)):
            r.err(f"{at}：「{x['text']}」指到第 {x['line']} 行，{p['id']} 只有 {len(passage_lines(p))} 行")
    if UNDERLINE_WORD.search(it["stem"]) and not any(x.get("removed") for p in passages for x in [p, *p["paragraphs"]]):
        near = "\n".join([block_text(it), *(x["text"] for p in passages for x in p["paragraphs"])])
        if not re.search(r"<[uw]>", re.sub(r"<([ub])>\s*<[ub]>[^<]*</[ub]>\s*</\1>", "", near)):
            r.err(f"{at}：題目提到畫底線處，但選文與選項都沒有標 <u> 或 <w>")


def check_choice(r, at, it, pid, root, seen, register):
    opts, multi = it.get("options"), it["type"] == "multi"
    want = 5 if multi else 4
    if not isinstance(opts, dict) or list(opts) != list("ABCDE"[:want]):
        r.err(f"{at}：{'多選' if multi else '單選'}題要有 {'ABCDE'[:want]} 這 {want} 個選項")
        return
    pics, gone = it.get("options_figures") or {}, it.get("removed_options") or []
    if not set(pics) <= set(opts):
        r.err(f"{at}：options_figures 有多的選項")
    for k, f in pics.items():
        check_figure(r, f"{at}({k})", f, pid, root, seen)
    header = it.get("options_header")
    for k, v in opts.items():
        check_text(r, f"{at}({k})", v)
        entries = register.get(f"q{it['no']}:{k}") or []
        if entries:
            check_rights(r, f"{at}({k})", f"q{it['no']}:{k}", it.get("rights") or [], register, None, None, v, k in gone)
        if k in gone:
            if v:
                r.err(f"{at}({k})：已下架的選項要是空字串")
            continue
        if not v and k not in pics:
            r.err(f"{at}({k})：選項是空的")
        if re.match(r"\(?[A-E]\)", v):
            r.err(f"{at}({k})：選項不用再寫代號")
        if header is not None and len(v.split("｜")) != len(header):
            r.err(f"{at}({k})：options_header 有 {len(header)} 欄，選項要用「｜」分成一樣多格")
    texts = [v for v in opts.values() if v]
    if len(set(texts)) != len(texts):
        r.err(f"{at}：選項重複")
    ans = it.get("answer")
    if multi:
        if not isinstance(ans, list) or not ans or ans != sorted(set(ans)) or not set(ans) <= set(opts):
            r.err(f"{at}：多選答案要是依字母排序的選項陣列：{ans}")
    elif not isinstance(ans, str) or ans not in opts:
        r.err(f"{at}：答案不在選項裡：{ans}")
    if "單選題）" in it["stem"] and multi or "多選題）" in it["stem"] and not multi:
        r.err(f"{at}：題幹印的單選／多選和 type 不同")
    if "constructed" in it:
        r.err(f"{at}：選擇題不能有 constructed")


def check_constructed(r, at, it):
    if it.get("options") is not None or it.get("answer") is not None or it.get("stats"):
        r.err(f"{at}：非選擇題不能有選項、答案或 stats")
    c = it.get("constructed") or {}
    if set(c) != {"official_answer_stored", "sheet_only", "parts"} or c["official_answer_stored"] is not False:
        r.err(f"{at}：constructed 要有 official_answer_stored（false）、sheet_only、parts")
        return
    parts = c["parts"]
    if not isinstance(parts, list) or not parts:
        r.err(f"{at}：constructed.parts 至少一項")
        return
    everything = it["stem"] + "\n" + "\n".join(cell for t in it.get("tables") or [] for row in t["rows"] for cell in row)
    labels = [p.get("label") for p in parts]
    if len(parts) > 1 and (None in labels or len(set(labels)) != len(labels)):
        r.err(f"{at}：有好幾個小題時每一個都要有不同的 label")
    for p in parts:
        name = f"{at} 小題 {p.get('label') or ''}".strip()
        if p.get("label") is not None and f"（{p['label']}）" not in everything:
            r.err(f"{name}：題幹找不到「（{p['label']}）」（括號要用全形）")
        if not isinstance(p.get("points"), int) or p["points"] < 1:
            r.err(f"{name}：配分不對：{p.get('points')}")
            return
        slots, lim = p.get("slots"), p.get("limit_text")
        if not isinstance(slots, list) or not slots:
            r.err(f"{name}：slots 至少一格")
            continue
        if lim is not None and lim not in everything:
            r.err(f"{name}：limit_text 要照抄題幹：{lim}")
        for n in [p.get("limit"), *(s.get("limit") for s in slots)]:
            if n is not None and (lim is None or not re.search(rf"(?<!\d){n}\s*字", lim)):
                r.err(f"{name}：字數限制 {n} 在 limit_text 裡找不到")
        if lim is not None and p.get("limit") is None and all(s.get("limit") is None for s in slots):
            r.err(f"{name}：有 limit_text，要把字數寫進 limit（合計）或 slots 的 limit（各格）")
        if p.get("no_copy") != ("不可抄錄" in (lim or "")) and "不可抄錄" not in it["stem"]:
            r.err(f"{name}：no_copy 和題幹不一致")
        if len(slots) > 1 and len({s.get("label") for s in slots}) != len(slots):
            r.err(f"{name}：好幾格時每一格要有不同的 label")
        for s in slots:
            if s.get("kind") not in SLOT_KINDS:
                r.err(f"{name}：slots 的 kind 要是 {'、'.join(SLOT_KINDS)}")
            elif s["kind"] == "check":
                opts = s.get("options")
                if not isinstance(opts, dict) or len(opts) < 2:
                    r.err(f"{name}：勾選要有 options（至少兩個）")
                    continue
                for k, v in opts.items():
                    check_text(r, f"{name} 勾選 {k}", v)
                if s.get("pick") is not None and not 1 <= s["pick"] <= len(opts):
                    r.err(f"{name}：pick 是要勾幾個，不能超過選項數")
            elif s.get("options") is not None or s.get("pick") is not None:
                r.err(f"{name}：只有勾選才有 options 與 pick")
        pts = [s.get("points") for s in slots]
        if any(x is not None for x in pts) and sum(x or 0 for x in pts) != p["points"]:
            r.err(f"{name}：各格配分加總要等於 {p['points']}")
    total = sum(p["points"] for p in parts)
    if total != it.get("points"):
        r.err(f"{at}：parts 配分加總 {total}，這題是 {it.get('points')} 分")
    printed, each = printed_points(everything)
    if not each and printed != it.get("points"):
        r.err(f"{at}：題本印的配分加總 {printed}，這題是 {it.get('points')} 分")
    if each and printed >= (it.get("points") or 0):
        r.err(f"{at}：題本印的配分（{printed} 分加上「各占」）超過這題的 {it.get('points')} 分")
    if each and not any(s.get("points") for p in parts for s in p.get("slots") or []):
        r.err(f"{at}：題本寫「各占N分」，要把每格配分寫進 slots")
    if everything.count("作答字數") > sum((p.get("limit_text") or "").count("作答字數") for p in parts):
        r.err(f"{at}：題幹有 {everything.count('作答字數')} 處作答字數，parts 的 limit_text 不夠")


def check_item(r, it, group, pid, root, seen, cfg, register, sec):
    at = f"第 {it.get('no')} 題"
    if it.get("label") != str(it.get("no")):
        r.err(f"{at}：label 要和題號相同")
    units = (it.get("tags") or {}).get("units")
    if not isinstance(units, list) or not 1 <= len(units) <= 3 or len(set(units)) != len(units):
        r.err(f"{at}：tags.units 要有 1 到 3 個不重複的單元")
    elif [u for u in units if u not in cfg.units]:
        r.err(f"{at}：單元不在清單裡：{[u for u in units if u not in cfg.units]}")
    if not isinstance(it.get("stem"), str) or len(it["stem"].strip()) < 5:
        r.err(f"{at}：題幹太短")
        return
    if it.get("type") not in ("single", "multi", "constructed"):
        r.err(f"{at}：type 不對：{it.get('type')}")
        return
    check_text(r, at, it["stem"], ("TABLE", "FIG", "PASSAGE"))
    if re.match(r"\d{1,2}[.．]", it["stem"]):
        r.err(f"{at}：題幹不用再寫題號")
    check_marks(r, at, it["stem"], {"TABLE": len(it.get("tables") or []), "FIG": len(it.get("figures") or []), "PASSAGE": len(it.get("passages") or [])})
    for i, t in enumerate(it.get("tables") or [], 1):
        check_table(r, f"{at} 表 {i}", t)
    for f in it.get("figures") or []:
        check_figure(r, at, f, pid, root, seen)
    check_notes(r, at, it.get("notes"))
    for p in it.get("passages") or []:
        check_passage(r, p, group, it, pid, root, seen, register, it["stem"])
    check_refs(r, at, it, (group.get("passages") or []) + (it.get("passages") or []))
    if it["type"] == "constructed":
        check_constructed(r, at, it)
        if sec["type"] != "mixed":
            r.err(f"{at}：非選擇題只在混合題大題")
        return
    check_choice(r, at, it, pid, root, seen, register)
    if it.get("points") != sec["choice_points"]:
        r.err(f"{at}：這個大題的選擇題每題 {sec['choice_points']} 分")
    if sec["type"] != "mixed" and it["type"] != sec["type"]:
        r.err(f"{at}：題型和大題不符")
    want, have = (cfg.stats.get(pid) or {}).get(str(it.get("no"))), it.get("stats")
    if want != (have and [have.get("P"), have.get("D")]):
        r.err(f"{at}：stats 和 stats.json 不同")


def check_group(r, g):
    gid, items, passages = str(g.get("id")), g["items"], g.get("passages") or []
    if not passages:
        if len(items) != 1 or g.get("group_label") is not None or g.get("intro") is not None:
            r.err(f"{gid}：沒有共用選文的只能放一題，group_label、intro 要是 null")
        return
    if g.get("group_label") != f"{items[0]['no']}-{items[-1]['no']}為題組":
        r.err(f"{gid}：group_label 應該是「{items[0]['no']}-{items[-1]['no']}為題組」")
    for k in ("heading", "intro"):
        if g.get(k) is not None:
            check_text(r, f"{gid} {k}", g[k])
    order = [p.get("before") for p in passages]
    if all(isinstance(x, int) for x in order) and order != sorted(order):
        r.err(f"{gid}：篇章要依題本的順序排，before 不能往回：{order}")
    if order and order[0] != items[0]["no"]:
        r.err(f"{gid}：第一篇要印在第一題之前")
    printed = re.search(r"占\s*(\d+)\s*分", g.get("heading") or "")
    if printed and int(printed.group(1)) != sum(it.get("points") or 0 for it in items):
        r.err(f"{gid}：標題寫 {printed.group(1)} 分，小題加總是 {sum(it.get('points') or 0 for it in items)}")


def check_register(r, cfg):
    """rights.json 本身：編號不重複、狀態與決定合法、出處已整理成和試題相同的寫法。"""
    seen = set()
    for pid, entries in cfg.rights.items():
        if pid not in cfg.papers:
            r.err(f"rights.json：不認得的考卷 {pid}")
        for e in entries:
            at = f"rights.json {e.get('id')}"
            if set(e) != {"id", "targets", "authors", "work", "printed", "status", "decision", "note"}:
                r.err(f"{at}：欄位不對：{sorted(e)}")
                continue
            if e["id"] in seen or not re.fullmatch(rf"r{pid[-3:]}-\d{{2}}", e["id"]):
                r.err(f"{at}：id 重複或不是 r{pid[-3:]}-NN")
            seen.add(e["id"])
            if e["status"] not in RIGHTS_STATUS or e["decision"] not in RIGHTS_DECISIONS:
                r.err(f"{at}：status 要是 {'、'.join(RIGHTS_STATUS)}，decision 要是 {'、'.join(RIGHTS_DECISIONS)}")
            if not e["targets"] or not all(re.fullmatch(r"[pq]\d{1,2}[a-p](:\d+)?|q\d{1,2}:[A-E]", t) for t in e["targets"]):
                r.err(f"{at}：targets 要像 p9a、p9a:2、q28a、q28:D：{e['targets']}")
            if not all(set(a) == {"name", "role"} and a["name"] and a["role"] for a in e["authors"]):
                r.err(f"{at}：authors 每一位要有 name 與 role")
            if e["status"] == "protected" and not (e["authors"] and e["printed"]):
                r.err(f"{at}：protected 要有作者與題本印的出處")
            if e["status"] == "confirm" and not e["note"]:
                r.err(f"{at}：confirm 要在 note 寫要確認什麼")
            if e["printed"] and clean_text(e["printed"]) != e["printed"]:
                r.err(f"{at}：printed 的間隔號、破折號要整理成「{clean_text(e['printed'])}」")


def validate(paper, name="", root=ROOT, cfg=None, answers=None, partial=False):
    """answers：{題號: "BE"}（直接讀官方答案檔）。"""
    cfg = cfg or Config()
    r, pid = Report(name or str(paper.get("id"))), str(paper.get("id"))
    m, conf = PAPER_ID.fullmatch(pid), cfg.papers.get(pid)
    if paper.get("schema") != EXAM_SCHEMA:
        r.err(f"schema 應該是 {EXAM_SCHEMA}")
    if not m or not conf or pid not in cfg.keys:
        r.err(f"不認得的考卷 {pid}：papers.json 與 answer-keys.json 都要有")
        return r
    if (paper.get("exam"), paper.get("subject"), paper.get("year")) != ("gsat", "chinese", int(m.group(1))) or (name and os.path.basename(name) != f"{pid}.json"):
        r.err(f"exam、subject、year、檔名要和 id 一致：{pid}")
    for k in ("title", "time_minutes", "full_score", "sources"):
        if paper.get(k) != conf[k]:
            r.err(f"{k} 和 papers.json 不同")
    if set(paper.get("scoring_rules") or {}) != {"single", "multi", "constructed"}:
        r.err("scoring_rules 要有 single、multi、constructed")
    for path, key, value in walk(paper):
        if key in FORBIDDEN_KEYS:
            r.err(f"{path}.{key}：不能收錄官方參考答案或評分標準")
        for v in value if isinstance(value, list) else [value]:
            if isinstance(v, str):
                for w in FORBIDDEN_WORDS:
                    if w in v:
                        r.err(f"{path}.{key}：出現不能用的字詞「{w}」")
    register, seen, group_ids, items = cfg.register(pid), set(), set(), []
    left = {s["title"]: s for s in conf["sections"]}
    for s in paper.get("sections") or []:
        mine = [it for g in s.get("groups") or [] for it in g.get("items") or []]
        sec = left.pop(s.get("title"), None)
        if not mine or not sec or s.get("type") != sec["type"] or s.get("instructions") != sec["instructions"]:
            r.err(f"{s.get('id')}：大題的標題、說明、類型和 papers.json 不同，或沒有題目")
            continue
        nos = [it.get("no") for it in mine]
        if nos != sorted(set(nos)) or not set(nos) <= set(range(sec["from"], sec["to"] + 1)) or (not partial and len(nos) != sec["to"] - sec["from"] + 1):
            r.err(f"{s['id']}：題號應該是 {sec['from']} 到 {sec['to']}")
        for g in s["groups"]:
            if g.get("id") in group_ids:
                r.err(f"{g.get('id')}：id 重複")
            group_ids.add(g.get("id"))
            if not g.get("items"):
                r.err(f"{g.get('id')}：沒有題目")
                continue
            check_group(r, g)
            for p in g.get("passages") or []:
                check_passage(r, p, g, None, pid, root, seen, register, "")
            for it in g["items"]:
                check_item(r, it, g, pid, root, seen, cfg, register, sec)
        total = sum(it.get("points") or 0 for it in mine)
        if total != s.get("points_total") or (not partial and total != sec["points"]):
            r.err(f"{s['id']}：配分加總 {total}，points_total 是 {s.get('points_total')}，題本是 {sec['points']}")
        items += mine
    if left and not partial:
        r.err(f"缺大題：{list(left)}")
    sums = {s.get("id"): s.get("points_total") for s in paper.get("sections") or []}
    if [i for p in paper.get("parts") or [] for i in p.get("sections") or []] != list(sums):
        r.err("parts 列的大題和 sections 對不上")
    for p in paper.get("parts") or []:
        total = sum(sums.get(i) or 0 for i in p.get("sections") or [])
        printed = re.search(r"占(\d+)分", str(p.get("title")))
        if total != p.get("points") or not printed or (not partial and int(printed.group(1)) != total):
            r.err(f"「{p.get('title')}」的配分和小題加總 {total} 不同")
    check_targets(r, paper, register, partial)
    mine_keys = {it["no"]: "".join(it["answer"]) if it.get("answer") else "／" for it in items if isinstance(it.get("no"), int)}
    compare_keys(r, mine_keys, cfg.key(pid), "answer-keys.json", partial)
    if answers is not None:
        compare_keys(r, mine_keys, answers, "官方答案檔", partial)
    ext = paper.get("extraction") or {}
    if not ext.get("pages_checked"):
        r.warn("extraction.pages_checked 是空的：還沒記錄看過哪些頁")
    if not ext.get("reviewed"):
        r.warn("還沒有第二個人對照題本複核（reviewed 是 false）")
    return r


def check_targets(r, paper, register, partial):
    """rights.json 的每個標的都在試題裡，paper.rights 是同一份登記。"""
    exist = {p["id"] for p, _, _ in all_passages(paper)}
    exist |= {f"{p['id']}:{i}" for p, _, _ in all_passages(paper) for i in range(1, len(p.get("paragraphs") or []) + 1)}
    exist |= {f"q{it.get('no')}:{k}" for it in all_items(paper) for k in it.get("options") or {}}
    gone = {p["id"] for p, _, _ in all_passages(paper) if p.get("removed")}
    lost = {t for t in register if t not in exist and t.split(":")[0] not in gone}
    if lost and not partial:
        r.err(f"rights.json 的標的不在試題裡：{sorted(lost)}")
    want = {e["id"]: e for t, entries in register.items() if t not in lost for e in entries}
    have = paper.get("rights")
    if not isinstance(have, list) or {e.get("id"): e for e in have} != want:
        r.err("rights 和 rights.json 不同，請重跑匯入")


def print_rights(cfg):
    for pid, entries in cfg.rights.items():
        print(pid)
        for e in entries:
            names = "、".join(f"{a['name']}（{a['role']}）" for a in e["authors"]) or "作者不明"
            print(f"  {e['id']} {e['decision']:<9} {e['status']:<9} {'、'.join(e['targets'])}｜{names}｜{e['work'] or '（沒有作品名）'}｜{e['printed'] or '（題本沒印出處）'}")


def compare_keys(r, mine, want, source, partial=False):
    if set(mine) != set(want) and not partial:
        r.err(f"{source} 的題號和資料不同：{sorted(set(mine) ^ set(want))}")
    for no in sorted(set(mine) & set(want)):
        if mine[no] != want[no]:
            r.err(f"第 {no} 題答案 {mine[no]}，{source} 是 {want[no]}")


def parse_answers(text):
    """官方答案檔的文字：一列有幾組「題號 答案」；多選題連寫，非選擇題是「／」。"""
    return {int(no): ans.replace("/", "／") for no, ans in re.findall(r"(?<!\d)(\d{1,2})\s+([A-E]+|／|/)(?=\s|$)", text)}


def read_answer_pdf(folder, name):
    sub, file = name.split("/")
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
    ap = argparse.ArgumentParser(description="檢查 gsat-chinese-exam/v1")
    ap.add_argument("files", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--require", action="append", default=[], help="這個開頭的考卷（papers.json 列的每一年）都要有檔案，例如 gsat-chinese")
    ap.add_argument("--answers", help="官方答案 PDF 的資料夾（zh/{年}-answer.pdf）")
    ap.add_argument("--partial", action="store_true", help="轉錄到一半：不檢查題數、總分與連號")
    ap.add_argument("--root", default=ROOT, help="圖檔路徑的起點（--partial 的輸出資料夾）")
    ap.add_argument("--rights", action="store_true", help="列出著作權登記，不檢查檔案")
    ap.add_argument("-q", "--quiet", action="store_true", help="只印有問題的檔案")
    a = ap.parse_args(argv)
    if a.rights:
        print_rights(Config())
        return 0
    files = sorted(glob.glob(os.path.join(PARSED, "*.json"))) if a.all else a.files
    if not files and not a.all:
        ap.error("請給檔案，或用 --all")
    cfg, reports, papers = Config(), [], []
    for path in files:
        paper, answers = read_json(path), None
        papers.append(paper)
        if a.answers and paper.get("id") in cfg.papers:
            answers = read_answer_pdf(a.answers, cfg.papers[paper["id"]]["sources"]["answer"]["name"]) or {}
        reports.append(validate(paper, path, a.root, cfg, answers, a.partial))
    if a.all:
        extra, have = Report("全部"), {p.get("id") for p in papers}
        for pid in cfg.papers:
            if pid not in have and any(pid.startswith(x) for x in a.require):
                extra.err(f"缺考卷 {pid}")
        check_register(extra, cfg)
        for f in orphans(papers):
            extra.err(f"沒有用到的圖檔：{f}")
        reports.append(extra)
        print(f"已有 {len(have)} 份，還沒轉錄 {len(set(cfg.papers) - have)} 份")
    return 1 if print_reports(reports, a.quiet) else 0


if __name__ == "__main__":
    sys.exit(main())
