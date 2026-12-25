#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
檢查本站國綜詳解 data/exams/chinese-solutions/{考卷 id}.json（gsat-chinese-solutions/v1，格式見 docs/chinese-exam-json-schema.md）。
有 error 以 1 結束。只用標準函式庫。

  python3 tools/validate_chinese_solutions.py --all
  python3 tools/validate_chinese_solutions.py --all --require gsat-chinese
  python3 tools/validate_chinese_solutions.py --partial data/exams/chinese-solutions/gsat-chinese-115.json

檢查：題目齊全、題型一致；每個選項都有理由，要選的就是官方答案；引用的原文真的在選文裡；文言與詩詞曲都有本站自譯的語譯；
非選擇題每一格的示範作答不超過題本的字數限制，給分點加總等於配分；兩位解題者與官方答案的比對；禁用字詞。
"""
from __future__ import annotations

import argparse
import glob
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chinese_common import (OLD_KINDS, PARSED, SOLUTIONS, SOLUTIONS_SCHEMA, Config, Report, all_items, all_passages, block_text,  # noqa: E402
                            print_reports, read_json, squash)
from validate_chinese_exam import check_text  # noqa: E402

LEVELS = {"穩定基礎", "進階練習", "超越頂標"}
SEVERITIES = {"resolved", "owner_review"}
FORBIDDEN = re.compile(r"大考中心|考試中心|ceec|評分原則|參考答案|參考譯文|claude|anthropic|\bopus\b|\bsonnet\b|\bhaiku\b|gpt|gemini|openai", re.I)
KEYS = {"no", "type", "key_idea", "evidence", "options", "parts", "common_mistake", "difficulty", "check", "flags"}
# 作者權利還在的選文，一次只引一小段
QUOTE_LIMIT = 40
COPY_RUN = 10


def official(item):
    return "".join(item["answer"]) if item["answer"] else None


def answer_length(text):
    """作答字數：空白不算，標點照算。"""
    return len(re.sub(r"\s", "", text))


def copied(answer, source, run=COPY_RUN):
    """答案有沒有連續 run 個字和原文相同；回傳那一段。"""
    a = squash(answer)
    return next((a[i:i + run] for i in range(len(a) - run + 1) if a[i:i + run] in source), None)


class Checker:
    def __init__(self, r, paper):
        self.r = r
        self.passages = {p["id"]: p for p, _, _ in all_passages(paper)}
        self.near = {}
        for p, g, it in all_passages(paper):
            for no in [it["no"]] if it else [x["no"] for x in g["items"]]:
                self.near.setdefault(no, []).append(p)

    def text(self, at, s, least=2):
        if not isinstance(s, str) or len(s.strip()) < least:
            self.r.err(f"{at}：空白或太短")
            return
        for w in sorted({m.group(0) for m in FORBIDDEN.finditer(s)}):
            self.r.err(f"{at}：不能出現「{w}」")
        check_text(self.r, at, s)

    def body(self, p):
        """選文全部文字：段落、註釋、表格。"""
        return squash("\n".join([x["text"] for x in p["paragraphs"]] + [n["text"] for n in p["notes"]] +
                                [c for t in p["tables"] for row in t["rows"] for c in row]))

    def evidence(self, at, rows, it):
        r = self.r
        if not isinstance(rows, list) or not rows:
            r.err(f"{at}：evidence 至少一項")
            return
        for i, e in enumerate(rows, 1):
            where = f"{at} evidence[{i}]"
            if not isinstance(e, dict) or set(e) != {"passage", "paragraph", "quote", "point"}:
                r.err(f"{where}：要有 passage、paragraph、quote、point")
                continue
            self.text(f"{where} point", e["point"], 4)
            quote = e["quote"]
            if e["passage"] is None:
                if e["paragraph"] is not None:
                    r.err(f"{where}：沒有 passage 時 paragraph 要是 null")
                if quote is not None and squash(quote) not in squash(block_text(it)) and not it.get("removed_options"):
                    r.err(f"{where}：引文不在題幹或選項裡；課本知識寫在 point，quote 用 null")
                continue
            p = self.passages.get(e["passage"])
            if p is None or p not in self.near.get(it["no"], []):
                r.err(f"{where}：這一題沒有篇章 {e['passage']}")
                continue
            if p.get("removed"):
                continue
            numbered = {x["n"]: x for x in p["paragraphs"] if x["n"]}
            if e["paragraph"] is not None and e["paragraph"] not in numbered:
                r.err(f"{where}：{p['id']} 沒有第 {e['paragraph']} 段")
                continue
            if quote is None:
                continue
            place = squash(numbered[e["paragraph"]]["text"]) if e["paragraph"] else self.body(p)
            if any(x.get("removed") for x in p["paragraphs"]) and squash(quote) not in self.body(p):
                continue
            if not squash(quote) or squash(quote) not in place:
                r.err(f"{where}：引文和 {p['id']}{'第 %d 段' % e['paragraph'] if e['paragraph'] else ''}的原文不同：{quote}")
            if p["rights"] and answer_length(quote) > QUOTE_LIMIT:
                r.err(f"{where}：{p['id']} 的作者權利還在，引文不超過 {QUOTE_LIMIT} 字")

    def constructed(self, at, x, it):
        r = self.r
        if x["options"] is not None:
            r.err(f"{at}：非選擇題的 options 要是 null")
        want, parts = it["constructed"]["parts"], x["parts"] or []
        if [(p.get("label"), p.get("points")) for p in parts] != [(p["label"], p["points"]) for p in want]:
            r.err(f"{at}：parts 的小題與配分要和試題相同：{[(p['label'], p['points']) for p in want]}")
            return
        source = "".join(self.body(p) for p in self.near.get(it["no"], []))
        for p, w in zip(parts, want):
            name = f"{at} 小題 {w['label'] or ''}".strip()
            if set(p) != {"label", "points", "answers", "scoring_points"}:
                r.err(f"{name}：欄位要是 label、points、answers、scoring_points")
                continue
            if [a.get("label") for a in p["answers"]] != [s["label"] for s in w["slots"]]:
                r.err(f"{name}：answers 要和試題的 {len(w['slots'])} 格相同：{[s['label'] for s in w['slots']]}")
                continue
            total = 0
            for a, s in zip(p["answers"], w["slots"]):
                spot = f"{name} {a['label'] or ''}".strip()
                if set(a) != {"label", "text", "checked"}:
                    r.err(f"{spot}：answers 要有 label、text、checked")
                    continue
                if s["kind"] == "check":
                    picked = a["checked"]
                    if not isinstance(picked, list) or not picked or not set(picked) <= set(s["options"]) or (s["pick"] and len(picked) != s["pick"]):
                        r.err(f"{spot}：checked 要從 {list(s['options'])} 選{' %d 個' % s['pick'] if s['pick'] else ''}")
                    if a["text"] is not None:
                        r.err(f"{spot}：勾選的 text 要是 null，理由寫在 scoring_points")
                    continue
                if a["checked"] is not None:
                    r.err(f"{spot}：不是勾選，checked 要是 null")
                self.text(f"{spot} 示範作答", a["text"], 1)
                size = answer_length(a["text"] or "")
                total += size
                if s["limit"] and size > s["limit"]:
                    r.err(f"{spot}：示範作答 {size} 字，題本限 {s['limit']} 字")
                if w["no_copy"] and (same := copied(a["text"] or "", source)):
                    r.err(f"{spot}：題本規定不可抄錄原文，示範作答連續照抄「{same}」")
            if w["limit"] and total > w["limit"]:
                r.err(f"{name}：示範作答合計 {total} 字，題本限 {w['limit']} 字")
            for s in p["scoring_points"] or []:
                self.text(f"{name} scoring_points", s.get("text"), 2)
            if sum(s.get("points") or 0 for s in p["scoring_points"] or []) != w["points"]:
                r.err(f"{name}：scoring_points 加總要等於 {w['points']}")

    def choice(self, at, x, it):
        r = self.r
        if x["parts"] is not None:
            r.err(f"{at}：選擇題的 parts 要是 null")
        opts = x["options"] if isinstance(x["options"], dict) else {}
        if list(opts) != list(it["options"]):
            r.err(f"{at}：每個選項都要有理由，順序和試題相同")
        for k, o in opts.items():
            if not isinstance(o, dict) or set(o) != {"select", "reason"} or not isinstance(o["select"], bool):
                r.err(f"{at}({k})：要有 select（true／false）與 reason")
                continue
            self.text(f"{at}({k}) reason", o["reason"], 4)
        chosen = "".join(k for k, o in opts.items() if isinstance(o, dict) and o.get("select") is True)
        if chosen != official(it):
            r.err(f"{at}：理由選的是 {chosen or '（無）'}，官方答案是 {official(it)}")

    def check(self, at, x, it):
        r, dif, p = self.r, x["difficulty"] or {}, (it.get("stats") or {}).get("P")
        basis = "本站估計" if p is None else "官方答對率"
        if set(dif) != {"level", "official_p", "basis"} or dif["level"] not in LEVELS:
            r.err(f"{at}：difficulty 要有 level（{'、'.join(sorted(LEVELS))}）、official_p、basis")
        elif dif["official_p"] != p or dif["basis"] != basis:
            r.err(f"{at}：official_p 應該是 {p}，basis 應該是「{basis}」")
        ck, flags = x["check"] or {}, x["flags"]
        if set(ck) != {"official", "solver_a", "solver_b", "agree", "independent", "note"} or not isinstance(ck["agree"], bool) \
                or not isinstance(ck["independent"], bool) or not ck["solver_a"] or not ck["solver_b"]:
            r.err(f"{at}：check 要有 official、solver_a、solver_b、agree、independent、note")
            return
        if ck["official"] != official(it):
            r.err(f"{at}：check.official 應該是 {official(it)}")
        if it["type"] == "constructed":
            for k in ("solver_a", "solver_b"):
                self.text(f"{at} check.{k}", ck[k], 1)
        elif ck["agree"] != (ck["solver_a"] == ck["solver_b"] == official(it)):
            r.err(f"{at}：check.agree 和實際比對結果不同")
        if not isinstance(flags, list):
            r.err(f"{at}：flags 要是陣列")
            return
        for f in flags:
            if not isinstance(f, dict) or f.get("severity") not in SEVERITIES:
                r.err(f"{at}：flag 的 severity 要是 resolved 或 owner_review")
            else:
                self.text(f"{at} flags", f.get("detail"), 4)
        if not ck["agree"] and not flags:
            r.err(f"{at}：解題結果不一致，要在 flags 說明")
        # 網頁照 independent 寫「已由第二次獨立解題核對」：事先看過答案的人不算，除非另有第三位只看原卷解出同樣的結果。
        details = "".join(str(f.get("detail")) for f in flags if isinstance(f, dict))
        if not ck["independent"] and not flags:
            r.err(f"{at}：independent 是 false，要在 flags 說明原因")
        if ck["independent"] and re.search(r"不算(?:完全)?獨立|不是獨立", details) and "只看原卷" not in details:
            r.err(f"{at}：flags 寫了不算獨立解題，independent 應該是 false")
        if ck["note"] is not None:
            self.text(f"{at} check.note", ck["note"], 8)

    def item(self, x, it):
        at = f"第 {it['no']} 題"
        if set(x) != KEYS:
            self.r.err(f"{at}：欄位不對，缺 {sorted(KEYS - set(x))}，多 {sorted(set(x) - KEYS)}")
            return
        if x["type"] != it["type"]:
            self.r.err(f"{at}：type {x['type']} 和試題 {it['type']} 不同")
            return
        self.text(f"{at} key_idea", x["key_idea"], 8)
        self.evidence(at, x["evidence"], it)
        if x["common_mistake"] is not None:
            self.text(f"{at} common_mistake", x["common_mistake"], 6)
        (self.constructed if it["type"] == "constructed" else self.choice)(at, x, it)
        self.check(at, x, it)

    def translations(self, rows, partial):
        """文言與詩詞曲：每一塊一段本站自譯的語譯，加上難詞解釋。"""
        r, done = self.r, set()
        for t in rows if isinstance(rows, list) else []:
            at = f"語譯 {t.get('passage')}"
            p = self.passages.get(t.get("passage"))
            if set(t) != {"passage", "translation", "glossary"} or p is None or t["passage"] in done:
                r.err(f"{at}：欄位要是 passage、translation、glossary，篇章要存在而且不重複")
                continue
            done.add(t["passage"])
            if p["rights"]:
                r.err(f"{at}：作者權利還在的選文不能提供語譯或全文改寫")
            if not p.get("removed") and len(t["translation"]) != len(p["paragraphs"]):
                r.err(f"{at}：translation 要和選文的 {len(p['paragraphs'])} 塊一一對應")
            for i, s in enumerate(t["translation"], 1):
                self.text(f"{at}[{i}]", s, 2)
            for g in t["glossary"]:
                if set(g) != {"term", "meaning"} or (not p.get("removed") and squash(g["term"]) not in self.body(p)):
                    r.err(f"{at}：glossary 的 term 要是選文裡的詞：{g.get('term')}")
                    continue
                self.text(f"{at} {g['term']}", g["meaning"], 1)
        need = {i for i, p in self.passages.items() if p["kind"] in OLD_KINDS and p.get("public_domain")}
        if need - done and not partial:
            r.err(f"缺語譯：{sorted(need - done)}")


def validate(sol, paper, name="", partial=False):
    r = Report(name or str(sol.get("paper_id")))
    if sol.get("schema") != SOLUTIONS_SCHEMA:
        r.err(f"schema 應該是 {SOLUTIONS_SCHEMA}")
    if paper is None or sol.get("paper_id") != paper["id"] or (name and os.path.basename(name) != f"{paper['id']}.json"):
        r.err(f"找不到試題，或 paper_id、檔名不一致：{sol.get('paper_id')}")
        return r
    if not isinstance(sol.get("note"), str) or FORBIDDEN.search(sol["note"]):
        r.err("note 要是字串，而且不能有禁用字詞")
    want, c = {it["no"]: it for it in all_items(paper)}, Checker(r, paper)
    nos = [x.get("no") for x in sol.get("items") or []]
    if nos != sorted(set(nos)):
        r.err("題號要遞增、不重複")
    if set(nos) - set(want) or (not partial and set(want) - set(nos)):
        r.err(f"缺題 {sorted(set(want) - set(nos))}，多出 {sorted(set(nos) - set(want))}")
    c.translations(sol.get("passages"), partial)
    for x in sol.get("items") or []:
        if x.get("no") in want:
            c.item(x, want[x["no"]])
    return r


def main(argv=None):
    ap = argparse.ArgumentParser(description="檢查 gsat-chinese-solutions/v1")
    ap.add_argument("files", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--require", action="append", default=[], help="這個開頭的考卷都要有詳解檔，例如 gsat-chinese")
    ap.add_argument("--partial", action="store_true", help="允許還沒寫完")
    ap.add_argument("-q", "--quiet", action="store_true")
    a = ap.parse_args(argv)
    files = sorted(glob.glob(os.path.join(SOLUTIONS, "*.json"))) if a.all else a.files
    if not files and not a.all:
        ap.error("請給檔案，或用 --all")
    reports = []
    for path in files:
        sol = read_json(path)
        exam = os.path.join(PARSED, f"{sol.get('paper_id')}.json")
        reports.append(validate(sol, read_json(exam) if os.path.exists(exam) else None, path, a.partial))
    if a.all:
        have, extra = {os.path.basename(f)[:-5] for f in files}, Report("全部")
        for pid in Config().papers:
            if pid not in have and any(pid.startswith(x) for x in a.require):
                extra.err(f"缺詳解 {pid}")
        reports.append(extra)
        print(f"已有 {len(have)} 份詳解")
    return 1 if print_reports(reports, a.quiet) else 0


if __name__ == "__main__":
    sys.exit(main())
