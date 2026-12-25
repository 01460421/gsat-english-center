#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
檢查本站自然科詳解 data/exams/science-solutions/{考卷 id}.json（gsat-science-solutions/v1，格式見 docs/science-exam-json-schema.md）。
有 error 以 1 結束。

  python3 tools/validate_science_solutions.py --all
  python3 tools/validate_science_solutions.py --all --require gsat-nat --require-katex
  python3 tools/validate_science_solutions.py --partial data/exams/science-solutions/gsat-nat-115.json

檢查：題目齊全、題型一致；每個選項都有理由，要選的選項就是官方答案；非選擇題每個小題的示範作答與給分點加總；
兩位解題者與官方答案的比對（agree 要和實際結果相同，不一致一定要有 flags）；難度的官方答對率；
禁用字詞（官方機構、評分原則、AI 名稱）；公式用 KaTeX 排版。
"""
from __future__ import annotations

import argparse
import glob
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from science_common import PARSED, SOLUTIONS, SOLUTIONS_SCHEMA, Config, Report, finish_katex, item_key, print_reports, read_json  # noqa: E402
from validate_science_exam import check_text  # noqa: E402

LEVELS = {"穩定基礎", "進階練習", "超越頂標"}
SEVERITIES = {"resolved", "owner_review"}
FORBIDDEN = re.compile(r"大考中心|考試中心|ceec|評分原則|參考答案|claude|anthropic|\bopus\b|\bsonnet\b|\bhaiku\b|gpt|gemini|openai", re.I)
KEYS = {"no", "type", "key_idea", "steps", "options", "parts", "common_mistake", "difficulty", "check", "flags"}
OPTIONAL = {"disputed"}  # 有爭議的選項，頁面在題目旁顯示


def official(item):
    """官方答案：「C」「BE」；兩種答案都給分是「A|B」，官方公布無答案是「*」；非選擇題 None。"""
    key = item_key(item)
    return None if key == "／" else key


def same_answer(item, a, b):
    """兩位解題者的答案相同，而且官方也給分（官方公布無答案時，兩人相同就算）。"""
    return a == b and (official(item) == "*" or a in official(item).split("|"))


def check_solution(r, x, it, jobs):
    at = f"第 {it['no']} 題"
    if set(x) - OPTIONAL != KEYS:
        r.err(f"{at}：欄位不對，缺 {sorted(KEYS - set(x))}，多 {sorted(set(x) - KEYS - OPTIONAL)}")
        return
    if x["type"] != it["type"]:
        r.err(f"{at}：type {x['type']} 和試題 {it['type']} 不同")
        return

    def text(where, s, least=2):
        if not isinstance(s, str) or len(s.strip()) < least:
            r.err(f"{at} {where}：空白或太短")
            return
        for w in sorted({m.group(0) for m in FORBIDDEN.finditer(s)}):
            r.err(f"{at} {where}：不能出現「{w}」")
        check_text(r, f"{at} {where}", s, jobs, markers=False)

    text("key_idea", x["key_idea"], 8)
    if not isinstance(x["steps"], list) or not x["steps"]:
        r.err(f"{at}：steps 至少一步")
    else:
        for i, s in enumerate(x["steps"], 1):
            text(f"steps[{i}]", s, 4)
    if x["common_mistake"] is not None:
        text("common_mistake", x["common_mistake"], 6)
    if it["type"] == "constructed":
        if x["options"] is not None:
            r.err(f"{at}：非選擇題的 options 要是 null")
        want = [(p["label"], p["points"]) for p in it["constructed"]["parts"]]
        parts = x["parts"] or []
        if [(p.get("label"), p.get("points")) for p in parts] != want:
            r.err(f"{at}：parts 的小題與配分要和試題相同：{want}")
        for p in parts:
            name = f"小題 {p.get('label') or ''}".strip()
            text(f"{name} answer", p.get("answer"), 1)
            points = p.get("scoring_points") or []
            for s in points:
                text(f"{name} scoring_points", s.get("text"), 2)
            if sum(s.get("points") or 0 for s in points) != p.get("points"):
                r.err(f"{at} {name}：scoring_points 加總要等於 {p.get('points')}")
    else:
        if x["parts"] is not None:
            r.err(f"{at}：選擇題的 parts 要是 null")
        opts = x["options"] if isinstance(x["options"], dict) else {}
        if list(opts) != list(it["options"]):
            r.err(f"{at}：每個選項都要有理由，順序和試題相同")
        for k, o in opts.items():
            if set(o) != {"select", "reason"} or not isinstance(o.get("select"), bool):
                r.err(f"{at}({k})：要有 select（true／false）與 reason")
                continue
            text(f"({k}) reason", o["reason"], 4)
        chosen = "".join(k for k, o in opts.items() if o.get("select") is True)
        key = official(it)
        if key != "*" and chosen not in key.split("|"):
            r.err(f"{at}：理由選的是 {chosen or '（無）'}，官方答案是 {key}")
        if ("|" in key or key == "*") and not x["flags"]:
            r.err(f"{at}：官方公布這題無答案或好幾種答案都給分，要在 flags 說明原因")
    dif, p = x["difficulty"] or {}, (it.get("stats") or {}).get("P")
    if set(dif) != {"level", "official_p", "basis"} or dif["level"] not in LEVELS:
        r.err(f"{at}：difficulty 要有 level（{'、'.join(sorted(LEVELS))}）、official_p、basis")
    elif dif["official_p"] != p or dif["basis"] != ("本站估計" if p is None else "官方答對率"):
        r.err(f"{at}：official_p 應該是 {p}，basis 應該是「{'本站估計' if p is None else '官方答對率'}」")
    ck, flags = x["check"] or {}, x["flags"]
    if set(ck) - {"verified"} != {"official", "solver_a", "solver_b", "agree"} or not isinstance(ck["agree"], bool) or not ck["solver_a"] or not ck["solver_b"]:
        r.err(f"{at}：check 要有 official、solver_a、solver_b、agree")
        return
    if ck["official"] != official(it):
        r.err(f"{at}：check.official 應該是 {official(it)}")
    if it["type"] != "constructed" and ck["agree"] != same_answer(it, ck["solver_a"], ck["solver_b"]):
        r.err(f"{at}：check.agree 和實際比對結果不同")
    if it["type"] == "constructed":
        for k in ("solver_a", "solver_b"):
            text(f"check.{k}", ck[k], 1)
    if not isinstance(flags, list):
        r.err(f"{at}：flags 要是陣列")
        return
    for f in flags:
        if not isinstance(f, dict) or f.get("severity") not in SEVERITIES:
            r.err(f"{at}：flag 的 severity 要是 resolved 或 owner_review")
        else:
            text("flags", f.get("detail"), 4)
    if not ck["agree"] and not flags:
        r.err(f"{at}：解題結果不一致，要在 flags 說明")
    if "verified" in ck and (ck["verified"] is not False or not flags):
        r.err(f"{at}：check.verified 只在不能寫「已獨立驗算」時寫 false，並在 flags 說明原因")
    if "disputed" in x:
        check_disputed(r, at, x, it)


def check_disputed(r, at, x, it):
    """disputed：有爭議的選項代號，由小到大；要有 owner_review，而且不能漏掉解題者和官方不同的選項。"""
    letters = x["disputed"]
    if it["type"] == "constructed":
        r.err(f"{at}：非選擇題不能有 disputed，其他可接受的答案寫在 parts 與 steps")
        return
    if not isinstance(letters, list) or not letters or any(k not in it["options"] for k in letters) or letters != sorted(set(letters)):
        r.err(f"{at}：disputed 要列出選項代號，由小到大，不重複")
        return
    if not any(isinstance(f, dict) and f.get("severity") == "owner_review" for f in x["flags"]):
        r.err(f"{at}：有 disputed 就要有一項 owner_review 的 flags")
    key = official(it)
    if key != "*" and "|" not in key:
        differ = {k for s in ("solver_a", "solver_b") for k in it["options"] if (k in x["check"][s]) != (k in key)}
        if differ - set(letters):
            r.err(f"{at}：disputed 漏了解題結果和官方不同的選項 {sorted(differ - set(letters))}")


def validate(sol, paper, name="", jobs=None, partial=False):
    jobs = jobs if jobs is not None else []
    r = Report(name or str(sol.get("paper_id")))
    if sol.get("schema") != SOLUTIONS_SCHEMA:
        r.err(f"schema 應該是 {SOLUTIONS_SCHEMA}")
    if paper is None or sol.get("paper_id") != paper["id"] or (name and os.path.basename(name) != f"{paper['id']}.json"):
        r.err(f"找不到試題，或 paper_id、檔名不一致：{sol.get('paper_id')}")
        return r
    if not isinstance(sol.get("note"), str) or FORBIDDEN.search(sol["note"]):
        r.err("note 要是字串，而且不能有禁用字詞")
    want = {it["no"]: it for s in paper["sections"] for g in s["groups"] for it in g["items"]}
    nos = [x.get("no") for x in sol.get("items") or []]
    if nos != sorted(set(nos)):
        r.err("題號要遞增、不重複")
    if set(nos) - set(want) or (not partial and set(want) - set(nos)):
        r.err(f"缺題 {sorted(set(want) - set(nos))}，多出 {sorted(set(nos) - set(want))}")
    for x in sol.get("items") or []:
        if x.get("no") in want:
            check_solution(r, x, want[x["no"]], jobs)
    return r


def main(argv=None):
    ap = argparse.ArgumentParser(description="檢查 gsat-science-solutions/v1")
    ap.add_argument("files", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--require", action="append", default=[], help="這個開頭的考卷都要有詳解檔，例如 gsat-nat")
    ap.add_argument("--partial", action="store_true", help="允許還沒寫完")
    ap.add_argument("--katex", help="katex 套件目錄")
    ap.add_argument("--require-katex", action="store_true")
    ap.add_argument("-q", "--quiet", action="store_true")
    a = ap.parse_args(argv)
    files = sorted(glob.glob(os.path.join(SOLUTIONS, "*.json"))) if a.all else a.files
    if not files and not a.all:
        ap.error("請給檔案，或用 --all")
    jobs, reports = [], []
    for path in files:
        sol = read_json(path)
        exam = os.path.join(PARSED, f"{sol.get('paper_id')}.json")
        reports.append(validate(sol, read_json(exam) if os.path.exists(exam) else None, path, jobs, a.partial))
    if a.all:
        have, extra = {os.path.basename(f)[:-5] for f in files}, Report("全部")
        for pid in Config().papers:
            if pid not in have and any(pid.startswith(x) for x in a.require):
                extra.err(f"缺詳解 {pid}")
        reports.append(extra)
        print(f"已有 {len(have)} 份詳解")
    finish_katex(jobs, a.katex, a.require_katex, reports)
    return 1 if print_reports(reports, a.quiet) else 0


if __name__ == "__main__":
    sys.exit(main())
