#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
檢查本站社會科詳解 data/exams/social-solutions/{paper-id}.json（格式 gsat-social-solutions/v1，
寫法見 docs/social-solutions-guide.md）。有 error 以 1 結束。只用標準函式庫。

  python3 tools/validate_social_solutions.py --all
  python3 tools/validate_social_solutions.py --all --require-complete      # 上線前：每卷都要完整
  python3 tools/validate_social_solutions.py data/exams/social-solutions/gsat-social-115.json

- 對照 data/exams/parsed-social/{paper-id}.json：題號、題型、分科、官方選擇題答案、錯誤選項、圖表、字數上限、配分。
- 單元只能用 data/exams/social-units.json 的代碼；第一個是主要單元，要和題目同一分科。
- 檔案 status 是 partial 時缺題只列出；complete 時缺題、待複核都是 error。
- time_sensitive 過了 review_by 只給 warning（不讓 CI 因為日期突然變紅）；--fail-overdue 才算 error。
"""
import argparse
import datetime as dt
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARSED = os.path.join(ROOT, "data", "exams", "parsed-social")
SOLS = os.path.join(ROOT, "data", "exams", "social-solutions")
UNITS = os.path.join(ROOT, "data", "exams", "social-units.json")
SCHEMA = "gsat-social-solutions/v1"
SUBJECTS = {"history", "geography", "civics"}
FILE_KEYS = {"schema", "paper_id", "status", "items"}
ITEM_KEYS = {"no", "type", "subject", "units", "tested", "reading", "reasoning", "wrong_options", "answer_display",
             "model_answer", "self_check", "takeaway", "common_mistake", "time_sensitive", "check", "flags"}
PART_KEYS = {"label", "kind", "lead_in", "text", "limit", "points"}
CHECK_KEYS = {"official", "solver_a", "solver_b", "status", "note"}
CHECK_STATUS = {"passed", "resolved", "pending"}
SEVERITIES = {"resolved", "needs_check", "owner_review"}
FORBIDDEN_RE = re.compile(r"大考中心|考試中心|ceec|評分原則|評分標準|參考答案|claude|anthropic|\bopus\b|sonnet|haiku|gpt|gemini|openai", re.I)
MARKUP_RE = re.compile(r"</?[a-z][^>]*>|\[\[|\*\*|`", re.I)
# 沒有選項分析資料，不能說「多數考生選了 B」。
CROWD_RE = re.compile(r"(多數|大部分|最多|許多|很多|不少)(的)?(人|考生|學生|同學)[^，。；]{0,4}選")
TIME_WORD_RE = re.compile(r"目前|現任|最新|迄今|至今|現行|近年")
LIMIT_RE = re.compile(r"(\d+)字(?:以)?內")
MAX_REVIEW_DAYS = 731


class Report:
    def __init__(self, name):
        self.name, self.errors, self.warnings = name, [], []

    def err(self, m):
        self.errors.append(m)

    def warn(self, m):
        self.warnings.append(m)


def load_units(path=UNITS):
    with open(path, encoding="utf-8") as f:
        return {u["id"]: u["subject"] for u in json.load(f)["units"]}


def count_chars(s):
    """字數：標點算一字，空白不算。"""
    return len(re.sub(r"\s", "", s))


def paper_items(paper):
    return {it["no"]: (g, it) for s in paper["sections"] for g in s["groups"] for it in g["items"]}


def checkbox_options(item):
    """作答表格裡的勾選項目（去掉 □）。"""
    out = []
    for t in item["tables"]:
        if t["kind"] == "answer_form":
            for row in t["rows"]:
                for cell in row:
                    out += [ln.strip()[1:].strip() for ln in cell.split("\n") if ln.strip().startswith("□")]
    return out


def word_limits(item):
    cells = [c for t in item["tables"] if t["kind"] == "answer_form" for r in t["rows"] for c in r]
    return {int(n) for s in [item["stem"], *cells] for n in LIMIT_RE.findall(s)}


def media_refs(group, item):
    """(可用的 ref, 一定要說明讀法的 ref)。作答用的表格與作答底圖不強制。"""
    allowed, own = {"text"}, set()
    if group.get("stem"):
        allowed.add("group.text")
    for scope, block in (("group", group), ("item", item)):
        for m in block["figures"]:
            allowed.add(f"{scope}.{m['id']}")
            if scope == "item" and item["type"] == "single":
                own.add(f"item.{m['id']}")
        for m in block["tables"]:
            allowed.add(f"{scope}.{m['id']}")
            if scope == "item" and m["kind"] == "data":
                own.add(f"item.{m['id']}")
    if item["type"] == "single":
        allowed.add("options")
    if item.get("options_figures"):
        own.add("options")
    return allowed, own


def text(r, where, s, low=1, high=600):
    """檢查一段文字；格式可用時回傳 True。"""
    if not isinstance(s, str) or not s.strip():
        r.err(f"{where}：空白或不是文字")
        return False
    n = count_chars(s)
    if n < low:
        r.err(f"{where}：太短（{n} 字，至少 {low} 字）")
    if n > high:
        r.err(f"{where}：太長（{n} 字，最多 {high} 字）")
    for w in sorted({m.group(0) for m in FORBIDDEN_RE.finditer(s)}):
        r.err(f"{where}：含禁止字詞「{w}」")
    if MARKUP_RE.search(s):
        r.err(f"{where}：只能用純文字（不能有標籤、[[…]]、**、`）")
    if CROWD_RE.search(s):
        r.err(f"{where}：沒有選項分析資料，不能寫多數考生選了哪個")
    return True


def keys(r, where, obj, want):
    """物件的欄位要剛好是 want。"""
    if not isinstance(obj, dict):
        r.err(f"{where}：應該是物件")
        return False
    miss, extra = want - set(obj), set(obj) - want
    if miss:
        r.err(f"{where}：缺欄位 {sorted(miss)}")
    if extra:
        r.err(f"{where}：多出欄位 {sorted(extra)}")
    return not miss


def as_list(r, where, v):
    if isinstance(v, list):
        return v
    r.err(f"{where}：應該是陣列")
    return []


def day(s):
    if not isinstance(s, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        return None
    try:
        return dt.date.fromisoformat(s)
    except ValueError:
        return None


def check_wrong(r, w, x, want):
    """want 是「一定要說明為什麼錯」的選項集合；None 表示題本沒有印，無法核對。"""
    seen = []
    for k, o in enumerate(as_list(r, f"{w} wrong_options", x["wrong_options"])):
        at = f"{w} wrong_options[{k}]"
        if keys(r, at, o, {"option", "why"}):
            seen.append(o["option"])
            text(r, f"{at}.why", o["why"], 10, 200)
    names = [str(s) for s in seen]
    if len(set(names)) != len(names):
        r.err(f"{w}：wrong_options 有重複的選項")
    if want is not None and set(names) != want:
        r.err(f"{w}：wrong_options 應該剛好說明 {sorted(want)}，現在是 {sorted(set(names))}")


def check_model(r, w, x, it):
    boxes = checkbox_options(it)
    limits = word_limits(it)
    ma = x["model_answer"]
    parts = []
    if keys(r, f"{w} model_answer", ma, {"parts"}):
        parts = as_list(r, f"{w} model_answer.parts", ma["parts"])
        if not parts:
            r.err(f"{w}：model_answer.parts 是空的")
    chosen, used, points, kinds = set(), set(), [], set()
    for k, p in enumerate(parts):
        at = f"{w} model_answer.parts[{k}]"
        if not keys(r, at, p, PART_KEYS):
            continue
        text(r, f"{at}.label", p["label"], 1, 40)
        ok = text(r, f"{at}.text", p["text"], 1, 300)
        kinds.add(str(p["kind"]))
        if p["kind"] not in ("choice", "text", "drawing"):
            r.err(f"{at}.kind 應為 choice、text 或 drawing")
        if p["lead_in"] is not None:
            text(r, f"{at}.lead_in", p["lead_in"], 1, 40)
        if p["kind"] == "choice" and ok:
            chosen.add(p["text"])
            if boxes and p["text"] not in boxes:
                r.err(f"{at}：「{p['text']}」不在作答表格的勾選項目裡")
        lim = p["limit"]
        if lim is not None:
            used.add(lim)
            if not isinstance(lim, int) or lim not in limits:
                r.err(f"{at}.limit：題目沒有「{lim}字內」（題目有 {sorted(limits)}）")
            elif ok and count_chars(p["text"]) > lim:
                r.err(f"{at}：{count_chars(p['text'])} 字，超過 {lim} 字")
        if p["points"] is not None and (isinstance(p["points"], bool) or not isinstance(p["points"], (int, float)) or p["points"] <= 0):
            r.err(f"{at}.points 應為正數；題目沒有分開寫配分時用 null")
        else:
            points.append(p["points"])
    if parts and limits - used:
        r.err(f"{w}：題目的字數上限 {sorted(limits - used)} 沒有寫在任何一格的 limit")
    if points and None not in points and sum(points) != it["points"]:
        r.err(f"{w}：各格配分合計 {sum(points)}，題目是 {it['points']} 分")
    if boxes and not chosen:
        r.err(f"{w}：有勾選項目，model_answer 要有 kind 是 choice 的一格")
    if it["constructed"]["has_drawing"] and "drawing" not in kinds:
        r.err(f"{w}：要畫圖的題目，model_answer 要有 kind 是 drawing 的一格")
    sc = as_list(r, f"{w} self_check", x["self_check"])
    if len(sc) < 2:
        r.err(f"{w}：self_check 至少兩點")
    for k, s in enumerate(sc):
        text(r, f"{w} self_check[{k}]", s, 8, 120)
    check_wrong(r, w, x, None if it["constructed"]["sheet_only"] else set(boxes) - chosen)


def check_result(r, w, x, it):
    ck = x["check"]
    if not keys(r, f"{w} check", ck, CHECK_KEYS):
        return
    st, off = ck["status"], it["answer"]
    if st not in CHECK_STATUS:
        r.err(f"{w}：check.status 應為 {sorted(CHECK_STATUS)}")
    if ck["official"] != off:
        r.err(f"{w}：check.official {ck['official']!r} 和試題的官方答案 {off!r} 不同（非選擇題是 null）")
    if ck["note"] is not None:
        text(r, f"{w} check.note", ck["note"], 4, 300)
    solvers = [ck["solver_a"], ck["solver_b"]]
    for name, s in zip(("solver_a", "solver_b"), solvers):
        if s is None:
            continue
        if it["type"] == "single":
            if s not in it["options"]:
                r.err(f"{w}：check.{name} 應為選項代號或 null")
        else:
            text(r, f"{w} check.{name}", s, 1, 300)
    if st in ("passed", "resolved") and None in solvers:
        r.err(f"{w}：兩位解題者都要有結果，status 才能是 {st}（現在應為 pending）")
    if it["type"] == "single" and st == "passed" and solvers != [off, off]:
        r.err(f"{w}：兩位解題者和官方答案不一致，status 不能是 passed")
    sev = set()
    for k, f in enumerate(as_list(r, f"{w} flags", x["flags"])):
        if keys(r, f"{w} flags[{k}]", f, {"severity", "detail"}):
            if f["severity"] not in SEVERITIES:
                r.err(f"{w} flags[{k}].severity 應為 {sorted(SEVERITIES)}")
            sev.add(str(f["severity"]))
            text(r, f"{w} flags[{k}].detail", f["detail"], 6, 400)
    if st == "resolved" and "resolved" not in sev:
        r.err(f"{w}：status 是 resolved，flags 要有一筆 resolved 說明差異與結論")
    if st in ("passed", "resolved") and sev & {"needs_check", "owner_review"}:
        r.err(f"{w}：還有待確認的 flag，status 應為 pending")
    if it["type"] == "single" and None not in solvers and solvers != [off, off] and not sev:
        r.err(f"{w}：解題結果不一致，flags 要說明")
    if st == "pending":
        r.warn(f"{w}：待複核，網站不會輸出")


def check_time(r, w, x, today, fail_overdue):
    items = as_list(r, f"{w} time_sensitive", x["time_sensitive"])
    for k, t in enumerate(items):
        at = f"{w} time_sensitive[{k}]"
        if not keys(r, at, t, {"claim", "as_of", "review_by", "source"}):
            continue
        text(r, f"{at}.claim", t["claim"], 6, 200)
        text(r, f"{at}.source", t["source"], 4, 200)
        a, b = day(t["as_of"]), day(t["review_by"])
        if not a or not b:
            r.err(f"{at}：as_of、review_by 要寫成 YYYY-MM-DD")
            continue
        if a > today:
            r.err(f"{at}：as_of 在未來")
        if not 0 < (b - a).days <= MAX_REVIEW_DAYS:
            r.err(f"{at}：review_by 要在 as_of 之後、兩年之內")
        elif b < today:
            (r.err if fail_overdue else r.warn)(f"{at}：{t['review_by']} 已到期，請重查「{t['claim']}」")
    return bool(items)


def check_item(r, x, group, it, units, today, fail_overdue=False):
    w = f"第 {it['no']} 題"
    if not keys(r, w, x, ITEM_KEYS):
        return
    for k in ("type", "subject"):
        if x[k] != it[k]:
            r.err(f"{w}：{k} 是 {x[k]!r}，試題是 {it[k]!r}")
    us = as_list(r, f"{w} units", x["units"])
    if not 1 <= len(us) <= 3 or len({str(u) for u in us}) != len(us):
        r.err(f"{w}：units 要有 1–3 個、不重複")
    for u in us:
        if not isinstance(u, str) or u not in units:
            r.err(f"{w}：units 的 {u!r} 不在 social-units.json")
    if us and isinstance(us[0], str) and us[0] in units and units[us[0]] != it["subject"]:
        r.err(f"{w}：主要單元 {us[0]} 和題目分科 {it['subject']} 不同")
    text(r, f"{w} tested", x["tested"], 10, 120)
    allowed, own = media_refs(group, it)
    refs = set()
    reading = as_list(r, f"{w} reading", x["reading"])
    if not reading:
        r.err(f"{w}：reading 至少一筆")
    for k, d in enumerate(reading):
        at = f"{w} reading[{k}]"
        if keys(r, at, d, {"ref", "how"}):
            if d["ref"] not in allowed:
                r.err(f"{at}.ref {d['ref']!r} 不對，可用：{sorted(allowed)}")
            refs.add(str(d["ref"]))
            text(r, f"{at}.how", d["how"], 12, 300)
    if own - refs:
        r.err(f"{w}：reading 沒有說明怎麼讀 {sorted(own - refs)}")
    steps = as_list(r, f"{w} reasoning", x["reasoning"])
    if len(steps) < 2:
        r.err(f"{w}：reasoning 至少兩步")
    for k, s in enumerate(steps):
        text(r, f"{w} reasoning[{k}]", s, 8, 300)
    text(r, f"{w} takeaway", x["takeaway"], 12, 200)
    text(r, f"{w} common_mistake", x["common_mistake"], 12, 200)
    text(r, f"{w} answer_display", x["answer_display"], 1, 300)
    if it["type"] == "single":
        if x["answer_display"] != it["answer"]:
            r.err(f"{w}：answer_display 應為 {it['answer']}")
        if x["model_answer"] is not None or x["self_check"] != []:
            r.err(f"{w}：單選題的 model_answer 是 null、self_check 是 []")
        check_wrong(r, w, x, set(it["options"]) - {it["answer"]})
    else:
        check_model(r, w, x, it)
    check_result(r, w, x, it)
    has_time = check_time(r, w, x, today, fail_overdue)
    if not has_time:
        body = json.dumps([x["reasoning"], x["takeaway"], x["common_mistake"], x["wrong_options"], x["model_answer"]], ensure_ascii=False)
        m = TIME_WORD_RE.search(body)
        if m:
            r.warn(f"{w}：用了「{m.group(0)}」但 time_sensitive 是空的，確認內容會不會過期")


def validate_data(d, paper, units, r, today=None, fail_overdue=False, require_complete=False):
    today = today or dt.date.today()
    if not keys(r, "檔案", d, FILE_KEYS):
        return r
    if d["schema"] != SCHEMA:
        r.err(f"schema 應為 {SCHEMA}")
    if d["paper_id"] != paper["id"]:
        r.err(f"paper_id 應為 {paper['id']}")
    if d["status"] not in ("partial", "complete"):
        r.err("status 應為 partial 或 complete")
    want, got = paper_items(paper), set()
    last = 0
    for x in as_list(r, "items", d["items"]):
        no = x.get("no") if isinstance(x, dict) else None
        if isinstance(no, bool) or not isinstance(no, int) or no not in want:
            r.err(f"題號 {no!r} 不在試題裡")
            continue
        if no in got:
            r.err(f"第 {no} 題重複")
        elif no < last:
            r.err(f"第 {no} 題沒有依題號排列")
        got.add(no)
        last = max(last, no)
        try:
            check_item(r, x, *want[no], units, today, fail_overdue)
        except (TypeError, AttributeError) as e:  # 例如該是文字的地方寫成陣列
            r.err(f"第 {no} 題：欄位的資料型別不對（{e}）")
        if d["status"] == "complete" and isinstance(x.get("check"), dict) and x["check"].get("status") == "pending":
            r.err(f"第 {no} 題還是 pending，檔案的 status 不能是 complete")
    missing = sorted(set(want) - got)
    if missing:
        msg = f"缺 {len(missing)} 題：{'、'.join(map(str, missing))}"
        (r.err if d["status"] == "complete" else r.warn)(msg)
    if require_complete and d["status"] != "complete":
        r.err("status 還不是 complete")
    return r


def validate_file(path, units, **kw):
    r = Report(os.path.basename(path))
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
    except (OSError, ValueError) as e:
        r.err(f"讀取失敗：{e}")
        return r, 0
    pid = os.path.basename(path)[:-5]
    ppath = os.path.join(PARSED, f"{pid}.json")
    if not os.path.exists(ppath):
        r.err(f"檔名對不到試題 {pid}")
        return r, 0
    with open(ppath, encoding="utf-8") as f:
        paper = json.load(f)
    validate_data(d, paper, units, r, **kw)
    items = d.get("items") if isinstance(d, dict) else None
    return r, len(items) if isinstance(items, list) else 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="*")
    ap.add_argument("--all", action="store_true", help="檢查全部詳解檔，並列出還沒有詳解檔的卷子")
    ap.add_argument("--require-complete", action="store_true", help="每一卷都要有檔案而且 status 是 complete")
    ap.add_argument("--fail-overdue", action="store_true", help="time_sensitive 過期算 error")
    ap.add_argument("--today", type=dt.date.fromisoformat, help="用這一天判斷是否過期（YYYY-MM-DD）")
    ap.add_argument("-q", "--quiet", action="store_true", help="不印 warning")
    a = ap.parse_args(argv)
    if not a.all and not a.files:
        ap.error("請給檔案或 --all")
    files, n_err, n_warn, n_items = list(a.files), 0, 0, 0
    if a.all:
        files += sorted(glob.glob(os.path.join(SOLS, "*.json")))
        for p in sorted(glob.glob(os.path.join(PARSED, "*.json"))):
            if not os.path.exists(os.path.join(SOLS, os.path.basename(p))):
                print(f"{'ERROR' if a.require_complete else 'pending'} {os.path.basename(p)}：還沒有詳解檔")
                n_err += a.require_complete
    units = load_units()
    for f in files:
        r, n = validate_file(f, units, today=a.today, fail_overdue=a.fail_overdue, require_complete=a.require_complete)
        n_items += n
        n_err += len(r.errors)
        n_warn += len(r.warnings)
        for e in r.errors:
            print(f"ERROR {r.name}：{e}")
        if not a.quiet:
            for m in r.warnings:
                print(f"warn  {r.name}：{m}")
    print(f"validate_social_solutions: {len(files)} file(s), {n_items} item(s), {n_err} error(s), {n_warn} warning(s)")
    return 1 if n_err else 0


if __name__ == "__main__":
    sys.exit(main())
