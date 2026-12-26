#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
檢查本站英文歷屆試題詳解 data/exams/english-solutions/{paper-id}.json（格式 gsat-english-solutions/v1，
寫法見 docs/english-solutions-guide.md）。有 error 以 1 結束。只用標準函式庫。

  python3 -I tools/validate_english_solutions.py --all
  python3 -I tools/validate_english_solutions.py --all --require gsat-115 --require gsat-114   # 這些卷要全部完成
  python3 -I tools/validate_english_solutions.py data/exams/english-solutions/gsat-115.json

- 只寫選擇題（單選、多選、選項庫），混合題裡的選擇題也要寫；非選擇題出現在詳解檔裡是 error。
- 證據句要逐字出現在那一題的選文、題幹、圖表文字或選項裡，而且不能切斷單字。
- 每個錯誤選項剛好說明一次。
- 解題紀錄記著題目文字的雜湊；題目文字改過，舊紀錄就失效。
- 檔案 status 是 partial 時缺題只列出；complete 時缺題、待複核都是 error。
"""
import argparse
import glob
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import english_solutions_common as c  # noqa: E402

SCHEMA = "gsat-english-solutions/v1"
FILE_KEYS = {"schema", "paper_id", "status", "items"}
ITEM_KEYS = {"label", "skill", "tested", "evidence", "reason", "wrong_options", "check", "flags"}
CHECK_KEYS = {"official", "solver_a", "solver_b", "status", "note"}
CHECK_STATUS = {"passed", "resolved", "pending"}
SEVERITIES = {"resolved", "needs_check", "owner_review"}
# 能力代碼沿用試題標註的封閉集合（docs/exam-json-schema.md「標註」）。
TEST_POINTS = {"word_meaning", "collocation", "phrase", "connective", "grammar", "word_form", "discourse"}
CLUES = {"pronoun_reference", "lexical_cohesion", "transition_word", "topic_sentence", "contrast", "example",
         "elaboration", "enumeration", "summary", "chronology", "other"}
ITEM_TYPES = {"main_idea", "detail", "inference", "vocab_in_context", "reference", "purpose", "tone_attitude", "structure",
              "chart_reading", "sequencing", "title", "not_mentioned", "application", "synthesis"}
SKILLS = {"vocabulary": ("test_point", TEST_POINTS), "cloze": ("test_point", TEST_POINTS), "word_bank": ("test_point", TEST_POINTS),
          "sentence_matching": ("test_point", TEST_POINTS), "structure": ("clue", CLUES),
          "reading": ("item_type", ITEM_TYPES), "mixed": ("item_type", ITEM_TYPES), "other": ("item_type", ITEM_TYPES)}
FORBIDDEN_RE = re.compile(
    r"大考中心|考試中心|ceec|評分原則|評分標準|參考答案|老師審|教師審|claude|anthropic|\bopus\b|sonnet|haiku|\bgpt|gemini|openai"
    r"|誘答|盲解|鑑別度|官方答案是|solver|test_point|item_type", re.I)
MARKUP_RE = re.compile(r"</?[a-z][^>]*>|\[\[|\*\*|`", re.I)
# 常用簡體字（不含繁簡同形的字），抓貼錯字體的文字。
SIMPLIFIED_RE = re.compile("[这们说时对为从样过还没关应该选项错误词义动语读写听线图标题问间实无统领经现两个单复数据则变难]")
HOLLOW_RE = re.compile(r"(這個|此)?(選項)?(與|和)?(文意|題意|文章|原文|上下文|語意)(內容)?(不符合?|不合|無關|不通)[，。]?(所以錯誤?。?)?")


class Report:
    def __init__(self, name):
        self.name, self.errors, self.warnings = name, [], []

    def err(self, m):
        self.errors.append(m)

    def warn(self, m):
        self.warnings.append(m)


def text(r, where, s, low, high):
    """檢查一段中文說明；格式可用時回傳 True。"""
    if not isinstance(s, str) or not s.strip():
        r.err(f"{where}：空白或不是文字")
        return False
    n = len(re.sub(r"\s", "", s))
    if n < low:
        r.err(f"{where}：太短（{n} 字，至少 {low} 字）")
    if n > high:
        r.err(f"{where}：太長（{n} 字，最多 {high} 字）")
    for w in sorted({m.group(0) for m in FORBIDDEN_RE.finditer(s)}):
        r.err(f"{where}：含不能給學生看的字詞「{w}」")
    if MARKUP_RE.search(s):
        r.err(f"{where}：只能用純文字（不能有標籤、[[…]]、**、`）")
    m = SIMPLIFIED_RE.search(s)
    if m:
        r.err(f"{where}：有簡體字「{m.group(0)}」")
    if not re.search(r"[\u4e00-\u9fff]", s):
        r.err(f"{where}：要用中文說明")
    return True


def keys(r, where, obj, want):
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


def quote_problem(quote, source):
    """證據句不能用的原因；可以用回傳 None。要逐字相同、在同一段裡，而且前後不切斷單字。"""
    if not isinstance(quote, str) or not quote.strip():
        return "是空的"
    if quote != quote.strip() or "\n" in quote:
        return "前後不能有空白，也不能跨段（分成兩筆）"
    if source is None:
        return "的 where 這一題沒有"
    start = source.find(quote)
    if start < 0:
        return "不是原文的一字不差的片段（標點、彎引號也要相同）"
    while start >= 0:
        before, after = source[start - 1:start], source[start + len(quote):start + len(quote) + 1]
        if not (before.isalnum() and quote[0].isalnum()) and not (after.isalnum() and quote[-1].isalnum()):
            return None
        start = source.find(quote, start + 1)
    return "切斷了單字"


def check_evidence(r, w, x, section, group, q, correct):
    src = c.sources(group, q)
    options = c.options_of(group, q)
    used, about = set(), set()
    seen = set()
    for k, e in enumerate(as_list(r, f"{w} evidence", x["evidence"])):
        at = f"{w} evidence[{k}]"
        if not keys(r, at, e, {"where", "quote", "option", "note"}):
            continue
        where = str(e["where"])
        why = quote_problem(e["quote"], src.get(where))
        if why:
            r.err(f"{at}：「{e['quote']}」{why}（where 可用：{sorted(src)}）")
        elif len(e["quote"].split()) < 2 and not where.startswith("option:") and where != "figure":
            r.err(f"{at}：證據至少兩個英文單字")
        elif len(e["quote"]) > 400:
            r.err(f"{at}：證據太長，只留關鍵的一兩句")
        if (where, str(e["quote"])) in seen:
            r.err(f"{at}：和前面的證據重複")
        seen.add((where, str(e["quote"])))
        used.add(where)
        if e["option"] is not None:
            if e["option"] not in options:
                r.err(f"{at}.option {e['option']!r} 不是這一題的選項（不是針對某個選項就填 null）")
            about.add(str(e["option"]))
        text(r, f"{at}.note", e["note"], 6, 120)
    if section == "vocabulary":
        if "stem" not in used:
            r.err(f"{w}：詞彙題的證據要引用題幹（stem）")
    elif not any(u == "passage" or u == "figure" or u.startswith("part:") for u in used):
        r.err(f"{w}：至少一筆證據要引用選文或圖表")
    if section == "structure" and not used & {f"option:{o}" for o in correct}:
        r.err(f"{w}：篇章結構要另外引用正確選項裡接得上的字（option:{''.join(correct)}）")
    if q["mode"] == "multi_select" and set(correct) - about:
        r.err(f"{w}：多選題每個正確選項都要有自己的證據（evidence.option），缺 {sorted(set(correct) - about)}")


def check_wrong(r, w, x, q, wrong):
    seen, reasons = [], []
    for k, o in enumerate(as_list(r, f"{w} wrong_options", x["wrong_options"])):
        at = f"{w} wrong_options[{k}]"
        if not keys(r, at, o, {"options", "why"}):
            continue
        letters = as_list(r, f"{at}.options", o["options"])
        if not letters:
            r.err(f"{at}.options 是空的")
        if len(letters) > 1 and q["mode"] != "bank_choice":
            r.err(f"{at}：單選、多選題每個選項各寫一行，只有共用選項庫的題目可以把同一個理由的選項寫在一起")
        seen += [str(v) for v in letters]
        if text(r, f"{at}.why", o["why"], 10, 160):
            if HOLLOW_RE.fullmatch(o["why"].strip()):
                r.err(f"{at}.why 沒有說出錯在哪裡")
            reasons.append(o["why"].strip())
    if len(set(reasons)) != len(reasons):
        r.err(f"{w}：wrong_options 有兩行理由一模一樣")
    if len(set(seen)) != len(seen):
        r.err(f"{w}：wrong_options 有選項重複說明")
    if set(seen) != wrong:
        r.err(f"{w}：wrong_options 應該剛好說明 {sorted(wrong)}，現在是 {sorted(set(seen))}")


def check_record(r, w, x, group, q, key):
    ck = x["check"]
    if not keys(r, f"{w} check", ck, CHECK_KEYS):
        return
    st, official = ck["status"], c.normalize_answer(key["answer"])
    if st not in CHECK_STATUS:
        r.err(f"{w}：check.status 應為 {sorted(CHECK_STATUS)}")
    if ck["official"] != official:
        r.err(f"{w}：check.official {ck['official']!r} 和試題檔的答案不同")
    if ck["note"] is not None:
        text(r, f"{w} check.note", ck["note"], 4, 300)
    sha, answers = c.question_sha(group, q), []
    for name in ("solver_a", "solver_b"):
        s = ck[name]
        if s is None:
            answers.append(None)
            continue
        if not keys(r, f"{w} check.{name}", s, {"answer", "sha"}):
            answers.append(None)
            continue
        answers.append(s["answer"])
        if s["sha"] != sha:
            r.err(f"{w}：check.{name} 解的是舊的題目文字，要重解")
        if c.normalize_answer(s["answer"]) != s["answer"] or not set(s["answer"] or "?") <= set(c.options_of(group, q)):
            r.err(f"{w}：check.{name}.answer {s['answer']!r} 不是有效的選項")
    agree = [a is not None and c.is_correct(key, q["mode"], a) for a in answers]
    if st in ("passed", "resolved") and None in answers:
        r.err(f"{w}：兩位解題者都要有結果，status 才能是 {st}（現在應為 pending）")
    if st == "passed" and None not in answers and not all(agree):
        r.err(f"{w}：解題結果和官方不同，status 不能是 passed")
    sev = set()
    for k, f in enumerate(as_list(r, f"{w} flags", x["flags"])):
        if keys(r, f"{w} flags[{k}]", f, {"severity", "detail"}):
            if f["severity"] not in SEVERITIES:
                r.err(f"{w} flags[{k}].severity 應為 {sorted(SEVERITIES)}")
            sev.add(str(f["severity"]))
            if not isinstance(f["detail"], str) or len(f["detail"].strip()) < 6:
                r.err(f"{w} flags[{k}].detail 要說明問題")
    if st == "resolved" and "resolved" not in sev:
        r.err(f"{w}：status 是 resolved，flags 要有一筆 resolved 說明差異與結論")
    if st in ("passed", "resolved") and sev & {"needs_check", "owner_review"}:
        r.err(f"{w}：還有待確認的 flag，status 應為 pending")
    if any(a is not None and not ok for a, ok in zip(answers, agree)) and not sev:
        r.err(f"{w}：有解題結果和官方不同，flags 要說明")
    if st == "pending":
        r.warn(f"{w}：待複核，網站不會輸出")


def check_item(r, x, section, group, q, key):
    w = f"第 {q['label']} 題"
    if not keys(r, w, x, ITEM_KEYS):
        return
    field, allowed = SKILLS[section]
    if x["skill"] not in allowed:
        r.err(f"{w}：skill {x['skill']!r} 不對，可用：{sorted(allowed)}")
    elif key["tags"].get(field) not in (None, x["skill"]):
        r.warn(f"{w}：skill 是 {x['skill']}，試題標註是 {key['tags'][field]}；頁面只顯示試題標註，請確認哪個對")
    text(r, f"{w} tested", x["tested"], 10, 80)
    text(r, f"{w} reason", x["reason"], 20, 400)
    options = set(c.options_of(group, q))
    official = c.normalize_answer(key["answer"]) or ""
    # 官方公告也給分的選項不算錯。
    accepted = {a for v in key["accepted"] for a in (c.normalize_answer(v) or "")}
    if q["mode"] == "bank_choice":
        said = [x["reason"], *(o.get("why") for o in x["wrong_options"] if isinstance(o, dict)), *(e.get("note") for e in x["evidence"] if isinstance(e, dict))]
        others = {n for t in said if isinstance(t, str) for n in re.findall(r"第\s*(\d+)\s*[題格]", t)} - {q["label"]}
        if others:
            r.err(f"{w}：提到第 {'、'.join(sorted(others))} 題；共用選項庫的題目不要說出別格的答案，只說這一格為什麼不行")
    check_evidence(r, w, x, section, group, q, official)
    check_wrong(r, w, x, q, options - set(official) - accepted)
    check_record(r, w, x, group, q, key)


def validate_data(d, raw, r, require_complete=False):
    """raw 是考卷檔的內容；只取公開欄位與選擇題答案。"""
    if not keys(r, "檔案", d, FILE_KEYS):
        return r
    if d["schema"] != SCHEMA:
        r.err(f"schema 應為 {SCHEMA}")
    if d["paper_id"] != raw["id"]:
        r.err(f"paper_id 應為 {raw['id']}")
    if d["status"] not in ("partial", "complete"):
        r.err("status 應為 partial 或 complete")
    paper = c.public_paper(raw)
    key = c.choice_keys(raw)
    want = {q["label"]: (s["type"], g, q) for s, g, q in c.choice_questions(paper)}
    order = {label: i for i, label in enumerate(want)}
    open_items = {q["label"] for s in paper["sections"] for g in s["groups"] for q in g["questions"]} - set(want)
    got, last = set(), -1
    for x in as_list(r, "items", d["items"]):
        label = x.get("label") if isinstance(x, dict) else None
        if not isinstance(label, str) or label not in want:
            r.err(f"第 {label} 題是非選擇題，不寫詳解" if isinstance(label, str) and label in open_items else f"題號 {label!r} 不在試題裡")
            continue
        if label in got:
            r.err(f"第 {label} 題重複")
        elif order[label] < last:
            r.err(f"第 {label} 題沒有依題本順序排列")
        got.add(label)
        last = max(last, order[label])
        try:
            check_item(r, x, *want[label], key[label])
        except (TypeError, AttributeError) as e:  # 例如該是文字的地方寫成陣列
            r.err(f"第 {label} 題：欄位的資料型別不對（{e}）")
        if d["status"] == "complete" and isinstance(x.get("check"), dict) and x["check"].get("status") == "pending":
            r.err(f"第 {label} 題還是 pending，檔案的 status 不能是 complete")
    missing = [k for k in want if k not in got]
    if missing:
        (r.err if d["status"] == "complete" else r.warn)(f"缺 {len(missing)} 題：{'、'.join(missing)}")
    if require_complete and d["status"] != "complete":
        r.err("這一卷必須全部完成，status 還不是 complete")
    return r


def validate_file(path, require=()):
    r = Report(os.path.basename(path))
    pid = os.path.basename(path)[:-5]
    try:
        d = c.load_json(path)
        raw = c.load_json(os.path.join(c.PARSED, f"{pid}.json"))
    except (OSError, ValueError) as e:
        r.err(f"讀取失敗，或檔名對不到試題：{e}")
        return r, 0
    validate_data(d, raw, r, pid in require)
    items = d.get("items") if isinstance(d, dict) else None
    return r, len(items) if isinstance(items, list) else 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="*")
    ap.add_argument("--all", action="store_true", help="檢查全部詳解檔")
    ap.add_argument("--require", action="append", default=[], metavar="卷", help="這一卷一定要有檔案，而且全部完成（可重複）")
    ap.add_argument("-q", "--quiet", action="store_true", help="不印 warning")
    a = ap.parse_args(argv)
    if not a.all and not a.files:
        ap.error("請給檔案或 --all")
    files = list(a.files) + (sorted(glob.glob(os.path.join(c.SOLS, "*.json"))) if a.all else [])
    n_err = n_items = 0
    names = {os.path.basename(f)[:-5] for f in files}
    for pid in a.require:
        if pid not in names:
            print(f"ERROR {pid}：還沒有詳解檔")
            n_err += 1
    for f in files:
        r, n = validate_file(f, a.require)
        n_items += n
        n_err += len(r.errors)
        print(f"{'FAIL' if r.errors else 'ok'} {r.name}：{n} 題")
        for m in r.errors:
            print(f"  ERROR {m}")
        if not a.quiet:
            for m in r.warnings:
                print(f"  warning {m}")
    print(f"{len(files)} 個詳解檔、{n_items} 題，{n_err} 個錯誤")
    return 1 if n_err else 0


if __name__ == "__main__":
    sys.exit(main())
