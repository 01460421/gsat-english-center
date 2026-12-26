#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""英文歷屆試題的獨立解題：印出沒有答案的題目卷，解完再核對（docs/english-solutions-guide.md）。

  python3 -I tools/english_blind.py sheet   gsat-115 --template /tmp/a.json   # 題目卷印到標準輸出，另外寫一份空白作答檔
  python3 -I tools/english_blind.py compare gsat-115 /tmp/a.json              # 只列出和官方不同的題號，不說出官方答案
  python3 -I tools/english_blind.py compare gsat-115 /tmp/a.json --show       # 重解過仍不同時，才列出官方答案
  python3 -I tools/english_blind.py record  gsat-115 a /tmp/a.json            # 把作答寫進詳解檔的 check.solver_a（第二位解題者用 b）

題目卷只有學生在題本上看得到的內容：說明、選文、圖表文字、題幹、選項。沒有答案、答對率、考點標註。
作答檔記了每一題題目文字的雜湊；題目文字後來改過，compare 與 record 會拒收，要重解。
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import english_solutions_common as c  # noqa: E402


def print_sheet(paper):
    out = [f"# {paper['title']}（只有選擇題；沒有答案）"]
    for s in paper["sections"]:
        if not any(q["mode"] in c.CHOICE_MODES for g in s["groups"] for q in g["questions"]):
            continue
        out += ["", f"## {s['title']}", s["instructions"] or ""]
        for g in s["groups"]:
            qs = [q for q in g["questions"] if q["mode"] in c.CHOICE_MODES]
            if not qs:
                continue
            if g["passage"]:
                out += ["", g["passage"]]
            for i, p in enumerate(g["passage_parts"], 1):
                out += ["", f"[{p['label'] or i}] {p['title'] or ''}".rstrip(), p["text"] or ""]
            for f in g["figures"]:
                out += ["", f"〔圖表：{f['kind']}〕", c.figure_text(f)]
            if g["options_bank"]:
                out += [""] + [f"({k}) {v}" for k, v in sorted(g["options_bank"].items())]
            for q in qs:
                multi = "（多選）" if q["mode"] == "multi_select" else ""
                refers = q["refers_to"]
                out += ["", f"{q['label']}.{multi} {q['stem'] or ''}".rstrip()]
                if refers:
                    out.append(f"（題目指的是選文裡第 {refers.get('occurrence', 1)} 個「{refers['text']}」）")
                out += [f"  ({k}) {v}" for k, v in sorted((q["options"] or {}).items())]
    return "\n".join(out)


def template(paper):
    return {"paper": paper["id"], "answers": {q["label"]: {"answer": "", "sha": c.question_sha(g, q)} for _, g, q in c.choice_questions(paper)}}


def read_answers(path, paper):
    """作答檔 → {label: 字母}；題號不存在、題目文字改過都直接停。"""
    data = c.load_json(path)
    if data.get("paper") != paper["id"]:
        sys.exit(f"這份作答是 {data.get('paper')} 的，不是 {paper['id']}")
    known = {q["label"]: (c.question_sha(g, q), c.options_of(g, q), q["mode"]) for _, g, q in c.choice_questions(paper)}
    out = {}
    for label, a in data["answers"].items():
        if label not in known:
            sys.exit(f"第 {label} 題不是這份考卷的選擇題")
        sha, options, mode = known[label]
        if a["sha"] != sha:
            sys.exit(f"第 {label} 題的題目文字在解題之後改過，請用新的題目卷重解")
        if a["answer"] in ("", None, []):
            continue
        got = c.normalize_answer(a["answer"])
        if got is None or not set(got) <= set(options) or (mode != "multi_select" and len(got) != 1):
            sys.exit(f"第 {label} 題的作答 {a['answer']!r} 不是有效的選項")
        out[label] = got
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("sheet")
    p.add_argument("paper")
    p.add_argument("--template", help="空白作答檔寫到這裡（已存在就不覆寫）")
    p = sub.add_parser("compare")
    p.add_argument("paper")
    p.add_argument("answers")
    p.add_argument("--show", action="store_true", help="列出不同的題目的官方答案")
    p = sub.add_parser("record")
    p.add_argument("paper")
    p.add_argument("solver", choices=["a", "b"])
    p.add_argument("answers")
    a = ap.parse_args(argv)
    paper = c.load_paper(a.paper)
    if a.cmd == "sheet":
        if a.template:
            with open(a.template, "x", encoding="utf-8") as f:
                json.dump(template(paper), f, ensure_ascii=False, indent=1)
        print(print_sheet(paper))
        return 0
    mine = read_answers(a.answers, paper)
    keys = c.choice_keys(c.load_json(os.path.join(c.PARSED, f"{a.paper}.json")))
    if a.cmd == "record":
        path = os.path.join(c.SOLS, f"{a.paper}.json")
        sols = c.load_json(path)
        sha = {q["label"]: (c.question_sha(g, q), q["mode"]) for _, g, q in c.choice_questions(paper)}
        n = passed = 0
        for x in sols["items"]:
            label, ck = x["label"], x["check"]
            if label not in mine:
                continue
            ck["official"] = c.normalize_answer(keys[label]["answer"])
            ck[f"solver_{a.solver}"] = {"answer": mine[label], "sha": sha[label][0]}
            n += 1
            both = [ck["solver_a"], ck["solver_b"]]
            same = all(s and s["sha"] == sha[label][0] and c.is_correct(keys[label], sha[label][1], s["answer"]) for s in both)
            if ck["status"] != "resolved":  # 有爭議的題目由人決定
                ck["status"] = "passed" if same and not x["flags"] else "pending"
            passed += ck["status"] == "passed"
        with open(path, "w", encoding="utf-8") as f:
            f.write(json.dumps(sols, ensure_ascii=False, indent=2) + "\n")
        print(f"寫入 {n} 題的 solver_{a.solver}，其中 {passed} 題兩人都解過而且和官方相同（passed）")
        return 0
    modes = {q["label"]: q["mode"] for _, _, q in c.choice_questions(paper)}
    wrong = [k for k, v in mine.items() if not c.is_correct(keys[k], modes[k], v)]
    blank = [k for k in modes if k not in mine]
    print(f"{a.paper}：作答 {len(mine)} 題，和官方相同 {len(mine) - len(wrong)} 題，不同 {len(wrong)} 題，沒作答 {len(blank)} 題")
    for k in wrong:
        print(f"  第 {k} 題：你的答案 {mine[k]}" + (f"，官方 {c.normalize_answer(keys[k]['answer'])}" if a.show else ""))
    if wrong and not a.show:
        print("請只看題目重解這幾題；重解後仍不同，再加 --show。")
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
