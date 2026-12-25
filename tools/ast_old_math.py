#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""指定科目考試數學甲、數學乙（101–110）：草稿 → 發布的逐卷工具。步驟見 docs/ast-math-old-guide.md。

每一卷只動自己的檔案，所以可以一人一卷同時做：
  data/exams/math-drafts/{id}.json               試題草稿（骨架由 tools/build_math_exam.py 產生，已進版控）
  data/exams/math-drafts/{id}.solver-a.json      解題者 A 的答案（看官方答案、選項分析之前先存檔）
  data/exams/math-drafts/{id}.solver-b.json      解題者 B 的答案（獨立重解，存檔前不看 A 的）
  data/exams/math-drafts/{id}.solution.json      詳解草稿
  data/exams/figures-math/{id}/                  圖（tools/crop_math_figures.py 產生）

子命令
------
  status             每一卷做到哪裡
  fill ID            選填題：transcriber 用答案卡列號寫好的 template（[[16]]）→ 本站的格號與官方答案
  blind ID           印出給解題者看的題目（不含答案與統計）
  check ID           比對 A、B 與官方答案；107 數學甲沒有官方答案，加 --fill 把 A、B 一致的答案寫進草稿
  solution ID        產生詳解檔的空白骨架（題號、單元、答對率、check 都先填好）
  publish ID         兩個 validator 都通過後，把草稿搬到 parsed-math/ 與 math-solutions/

--dir 可以改草稿資料夾（試跑用）。只用標準庫；不連網、不呼叫任何模型。
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_math_exam as bme  # noqa: E402
import math_exam_spec as spec  # noqa: E402

SOLS = os.path.join(spec.ROOT, "data", "exams", "math-solutions")
ROW_TPL_RX = re.compile(r"\[\[\d+\]\]")


class Stop(SystemExit):
    """說得出原因的停止（訊息印到 stderr，結束碼 1）。"""


def load(path):
    if not os.path.exists(path):
        raise Stop(f"找不到 {path}")
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save(path, doc):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(tmp, path)


def items_of(doc):
    return [it for s in doc["sections"] for g in s["groups"] for it in g["items"]]


# ---------- fill ----------

def fill(doc):
    """把 `[[列號]]` 的 template 換成格號並填入官方答案。回傳還沒寫好 template 的題目 label。

    可以重跑：已轉換的題目不動；要改格式時，把 template 改回列號寫法再跑一次。
    """
    doc_id = doc["id"]
    held = doc_id in spec.AST_KEY_MISSING
    fills = [it for it in items_of(doc) if it["type"] == "fill"]
    key = dict(doc.get("_fill_key") or {})
    for it in fills:  # 已轉換過的題目：列號與答案還在題目裡
        f = it["fill"]
        for r, c in zip(f.get("official_cells") or [], f.get("cells") or []):
            if c in (f.get("answer_cells") or {}):
                key.setdefault(r, f["answer_cells"][c])
    todo = []
    for it in fills:
        f = it["fill"]
        tpl = f.get("template") or ""
        if ROW_TPL_RX.search(tpl):
            if "[[?]]" in tpl:
                todo.append(it["label"])
                continue
            rows = re.findall(r"\[\[(\d+)\]\]", tpl)
            bme.apply_official_template(it, tpl, {r: "0" for r in rows} if held else key)
            if held:
                it["fill"].update(answer_cells={}, answer_latex=None)
            alts = spec.AST_ALT_ANSWERS.get(doc_id, {}).get(it["label"])
            if alts:
                it["fill"]["alt_answer_cells"] = [dict(zip(it["fill"]["cells"], (a[r] for r in rows))) for a in alts]
        elif not f.get("cells"):
            todo.append(it["label"])
    if not todo:
        lo, hi = spec.AST_OLD_LAYOUT[doc_id]["rows"]
        used = [r for it in fills for r in it["fill"]["official_cells"]]
        if used != [str(i) for i in range(lo, hi + 1)]:
            raise Stop(f"{doc_id}: 選填題用到的列號 {used}，題本是 {lo}–{hi}")
        doc.pop("_fill_key", None)
    elif not held:
        doc["_fill_key"] = key
    return todo


# ---------- blind ----------

def blind(doc):
    """給解題者的題目：不印答案、統計、詳解。圖另外看 figures-math 或題本。"""
    out = [f"# {doc['title']}（{doc['id']}）", ""]
    for sec in doc["sections"]:
        out += [f"## {sec['title']}", ""]
        for g in sec["groups"]:
            if g.get("stem"):
                out += [f"【{g.get('group_label') or '題組'}】{g['stem']}", ""]
            figs = list(g.get("figures") or [])
            tables = list(g.get("tables") or [])
            for it in g["items"]:
                out.append(f"第 {it['label']} 題（{it['points']} 分，no {it['no']}）{it['stem']}")
                for k, v in (it.get("options") or {}).items():
                    out.append(f"  ({k}) {v}")
                f = it.get("fill")
                if f:
                    out.append(f"  作答格式：{f['template']}（格號 {', '.join(f['cells'])}；每格 1–9、0、−、± 選一個）")
                figs += it.get("figures") or []
                tables += it.get("tables") or []
                out.append("")
            out += [f"  圖 {f['id']}：{f.get('file')}｜{f.get('alt')}" for f in figs]
            for t in tables:
                out += ["  表：" + " | ".join(row) for row in t["rows"]]
            out.append("")
    return re.sub(r"\n{3,}", "\n\n", "\n".join(out))


# ---------- check ----------

def norm_answer(it, v):
    """解題者的答案 → 和試題檔相同的形狀；格式不對時丟 ValueError。"""
    t = it["type"]
    if t == "single":
        if not isinstance(v, str) or v not in it["options"]:
            raise ValueError("單選要寫選項代號字串，例如 \"3\"")
        return v
    if t == "multi":
        if not isinstance(v, list) or len(set(v)) != len(v) or not set(v) <= set(it["options"]):
            raise ValueError("多選要寫不重複的選項代號陣列，例如 [\"1\",\"3\"]")
        return sorted(v)
    if t == "fill":
        cells = it["fill"]["cells"]
        if not isinstance(v, dict) or set(v) != set(cells) or not all(x in list("1234567890-±") for x in v.values()):
            raise ValueError(f"選填要逐格寫 {cells}，每格是 1–9、0、-、± 其中一個")
        return {c: v[c] for c in cells}
    if not isinstance(v, str) or not v.strip():
        raise ValueError("非選擇題要寫最後答案的文字（證明題寫「已證」與關鍵步驟）")
    return v.strip()


def official_of(it):
    return it["fill"].get("answer_cells") or None if it["type"] == "fill" else it.get("answer") or None


def accepted(it):
    off = official_of(it)
    return ([off] if off else []) + ((it.get("fill") or {}).get("alt_answer_cells") or [])


def load_solver(directory, doc, who):
    path = os.path.join(directory, f"{doc['id']}.solver-{who}.json")
    if not os.path.exists(path):
        return None
    d = load(path)
    if d.get("paper_id") != doc["id"] or d.get("solver") != who:
        raise Stop(f"{path}: paper_id 應為 {doc['id']}、solver 應為 {who}")
    items = {str(it["no"]): it for it in items_of(doc)}
    ans = d.get("answers") or {}
    bad = [f"多出 no {k}" for k in ans if k not in items] + [f"缺 no {k}" for k in items if k not in ans]
    out = {}
    for k, it in items.items():
        if k not in ans:
            continue
        try:
            out[k] = norm_answer(it, ans[k])
        except ValueError as e:
            bad.append(f"第{it['label']}題（no {k}）：{e}")
    if bad:
        raise Stop(f"{path}:\n  " + "\n  ".join(bad))
    return out


def check(doc, a, b, do_fill=False):
    """回傳 (報告行, 要重解的 no 清單)。doc 只有在 do_fill 而且是 107 數學甲時才會改。"""
    held = doc["id"] in spec.AST_KEY_MISSING
    lines, redo = [], []
    for it in items_of(doc):
        k = str(it["no"])
        va, vb = a.get(k), b.get(k)
        lab = f"第{it['label']}題（no {k}）"
        if it["type"] == "constructed":
            lines.append(f"看  {lab}: A {va}｜B {vb}")
            continue
        if held:
            if va == vb:
                if do_fill:
                    write_answer(it, va)
                lines.append(f"同  {lab}: A＝B＝{va}")
            else:
                redo.append(it["no"])
                lines.append(f"不同 {lab}: A {va}｜B {vb}")
            continue
        right = accepted(it)
        if not right:
            raise Stop(f"{lab}: 草稿還沒有官方答案，先跑 fill")
        wrong = [w for w, v in (("A", va), ("B", vb)) if v not in right]
        if wrong:
            redo.append(it["no"])
            lines.append(f"不同 {lab}: {'、'.join(wrong)} 與官方不一致｜A {va}｜B {vb}｜官方 {right[0]}")
        else:
            lines.append(f"同  {lab}")
    return lines, redo


def write_answer(it, v):
    if it["type"] == "fill":
        f = it["fill"]
        f["answer_cells"] = dict(v)
        latex = f["template"]
        for c in f["cells"]:
            latex = latex.replace(f"[[{c}]]", v[c])
        f["answer_latex"] = latex
    else:
        it["answer"] = v


# ---------- solution 骨架 ----------

def level_of(p):
    """官方答對率 → 難度，和已發布的數學詳解用同一組界線。"""
    return "穩定基礎" if p >= 0.6 else "進階練習" if p >= 0.3 else "超越頂標"


def basis_of(kind, p):
    """難度依據的標籤：多選題的官方數字是得分率，不是答對率（tools/validate_math_solutions.py 會檢查）。"""
    if p is None:
        return "本站估計"
    return "官方得分率（多選）" if kind == "multi" else "官方答對率"


def flat(it, v):
    return ",".join(v) if it["type"] == "multi" and v is not None else v


def solution_skeleton(doc, a, b):
    held = doc["id"] in spec.AST_KEY_MISSING
    out = []
    for it in items_of(doc):
        k = str(it["no"])
        p = (it.get("stats") or {}).get("P")
        if it["type"] == "constructed":
            official, agree = None, None  # 兩份文字答案是否相同要人看
        else:
            official = None if held else flat(it, official_of(it))
            agree = a[k] in accepted(it) and b[k] in accepted(it)
        out.append({
            "no": it["no"], "type": it["type"], "unit": "", "unit_tags": it["tags"]["units"],
            "difficulty": {"level": None if p is None else level_of(p), "official_p": p,
                           "basis": basis_of(it["type"], p)},
            "solution_md": "", "answer_display": "",
            "check": {"official": official, "solver_a": flat(it, a[k]), "solver_b": flat(it, b[k]), "agree": agree},
            "flags": [],
        })
    return {"schema": "gsat-math-solutions/v1", "paper_id": doc["id"], "note": "", "items": out}


# ---------- status ----------

def progress(doc, directory):
    """這一卷還缺什麼（依步驟順序）；全部完成時是空清單。"""
    todo = []
    items = items_of(doc)
    text = json.dumps(doc["sections"], ensure_ascii=False)
    if any(it["type"] == "fill" and not it["fill"].get("cells") for it in items):
        todo.append("選填格式")
    if "[[IMG" in text or "[[TXBX" in text:
        todo.append("圖")
    if any(not it["tags"]["units"] for it in items):
        todo.append("單元")
    if any((it.get("syllabus") or {}).get("scope") is None for it in items):
        todo.append("現行範圍")
    if not (doc.get("extraction") or {}).get("verified_by"):
        todo.append("逐頁校對")
    for who in "ab":
        if not os.path.exists(os.path.join(directory, f"{doc['id']}.solver-{who}.json")):
            todo.append(f"解題者 {who.upper()}")
    if any(it["type"] != "constructed" and not official_of(it) for it in items) and "選填格式" not in todo:
        todo.append("答案")
    if any(it["type"] != "constructed" and not it.get("stats") for it in items):
        todo.append("統計")
    if not os.path.exists(os.path.join(directory, f"{doc['id']}.solution.json")):
        todo.append("詳解")
    return todo


def status(directory):
    lines = []
    for doc_id in spec.ast_old_ids():
        if os.path.exists(os.path.join(spec.PARSED_DIR, f"{doc_id}.json")):
            lines.append(f"{doc_id}  已發布")
            continue
        path = os.path.join(directory, f"{doc_id}.json")
        if not os.path.exists(path):
            lines.append(f"{doc_id}  還沒有骨架")
            continue
        todo = progress(load(path), directory)
        lines.append(f"{doc_id}  " + ("可以發布" if not todo else "待做：" + "、".join(todo)))
    return lines


# ---------- publish ----------

def publish(doc_id, directory):
    import validate_math_exam as vme
    import validate_math_solutions as vms
    src = os.path.join(directory, f"{doc_id}.json")
    sol = os.path.join(directory, f"{doc_id}.solution.json")
    doc = load(src)
    solutions = {x["no"]: x for x in load(sol).get("items", [])}
    todo = progress(doc, directory)
    if todo:
        raise Stop(f"{doc_id}: 還沒完成：{'、'.join(todo)}")
    dst, dst_sol = os.path.join(spec.PARSED_DIR, f"{doc_id}.json"), os.path.join(SOLS, f"{doc_id}.json")
    if os.path.exists(dst) or os.path.exists(dst_sol):
        raise Stop(f"{doc_id}: 已經發布過；要改請直接改 {dst}")
    a, b = load_solver(directory, doc, "a"), load_solver(directory, doc, "b")
    for it in items_of(doc):  # 詳解檔記的兩份答案要和存檔的相同
        x, k = solutions.get(it["no"], {}), str(it["no"])
        c = x.get("check") or {}
        if it["type"] != "constructed" and not x.get("flags") \
                and (c.get("solver_a"), c.get("solver_b")) != (flat(it, a[k]), flat(it, b[k])):
            raise Stop(f"{doc_id} 第{it['label']}題: check 的兩份答案和 solver 檔不同，要用 flags 說明重解經過")
    katex = os.path.join(spec.ROOT, "node_modules", "katex")
    if not os.path.isdir(katex):
        raise Stop("找不到 node_modules/katex，先跑 npm ci")
    if vme.main([src, "--katex", katex]) or vms.main([sol, "--katex", katex, "--require-katex"]):
        raise Stop(f"{doc_id}: 驗證沒過，沒有搬動任何檔案")
    os.replace(src, dst)
    os.replace(sol, dst_sol)
    return dst, dst_sol


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dir", default=spec.DRAFT_DIR, help="草稿資料夾（預設 data/exams/math-drafts）")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("status")
    for c in ("fill", "blind", "check", "solution", "publish"):
        p = sub.add_parser(c)
        p.add_argument("id", choices=spec.ast_old_ids(), metavar="ID")
        if c == "check":
            p.add_argument("--fill", action="store_true", help="107 數學甲：把 A、B 一致的答案寫進草稿")
    a = ap.parse_args(argv)
    if a.cmd == "status":
        print("\n".join(status(a.dir)))
        return 0
    path = os.path.join(a.dir, f"{a.id}.json")
    if a.cmd == "publish":
        if os.path.abspath(a.dir) != spec.DRAFT_DIR:
            raise Stop("publish 只能用正式的草稿資料夾")
        print("\n".join(publish(a.id, a.dir)))
        return 0
    doc = load(path)
    if a.cmd == "fill":
        todo = fill(doc)
        save(path, doc)
        if todo:
            print(f"{a.id}: 還沒寫好 template：{'、'.join(todo)}（用答案卡列號寫，例如 \\frac{{[[8]]}}{{[[9]]}}）")
            return 1
        print(f"{a.id}: 選填題都轉好了")
        return 0
    if a.cmd == "blind":
        if any(it["type"] == "fill" and not it["fill"].get("cells") for it in items_of(doc)):
            raise Stop(f"{a.id}: 選填題的作答格式還沒寫好，先做完轉錄")
        print(blind(doc))
        return 0
    sa, sb = load_solver(a.dir, doc, "a"), load_solver(a.dir, doc, "b")
    if sa is None or sb is None:
        raise Stop(f"{a.id}: 兩位解題者的答案都存檔後才能比對（{a.id}.solver-a.json、{a.id}.solver-b.json）")
    if a.cmd == "check":
        if a.fill and a.id not in spec.AST_KEY_MISSING:
            raise Stop("--fill 只用在沒有官方答案檔的卷子")
        lines, redo = check(doc, sa, sb, a.fill)
        print("\n".join(lines))
        if a.fill:
            save(path, doc)
        print(f"{a.id}: {len(redo)} 題要重解" + (f"：no {redo}" if redo else ""))
        return 1 if redo else 0
    out = os.path.join(a.dir, f"{a.id}.solution.json")
    if os.path.exists(out):
        raise Stop(f"{out} 已存在，不覆寫")
    if any(it["type"] != "constructed" and not it.get("stats") for it in items_of(doc)):
        raise Stop(f"{a.id}: 先併入官方統計（tools/merge_math_stats.py {a.id}）")
    save(out, solution_skeleton(doc, sa, sb))
    print(out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
