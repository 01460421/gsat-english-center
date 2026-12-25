# -*- coding: utf-8 -*-
"""
國綜選文清單：data/exams/chinese-passages.json（作者、作品、生卒年）＋試題檔 → docs/design/chinese-passages.md，給站主決定哪些選文要下架。

    python3 tools/chinese_passages_doc.py            # 重寫文件
    python3 tools/chinese_passages_doc.py --check    # 每一篇都有作者紀錄、下架清單寫對、文件是最新的

下架清單 data/exams/chinese-unpublish.jsonl 一行一篇：{"paper","passage","date","reason"}。
"""
from __future__ import annotations

import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chinese_common import PARSED, ROOT, read_json  # noqa: E402

RECORD = os.path.join(ROOT, "data", "exams", "chinese-passages.json")
UNPUBLISH = os.path.join(ROOT, "data", "exams", "chinese-unpublish.jsonl")
DOC = os.path.join(ROOT, "docs", "design", "chinese-passages.md")

# 由最需要站主看的排到最不需要的。
STATUS = {
    "living": "在世",
    "within50": "過世未滿 50 年",
    "unknown": "生卒年待確認",
    "over50": "過世超過 50 年",
}
RANK = list(STATUS)
UNPUBLISH_KEYS = {"paper", "passage", "date", "reason"}


def passages_of(paper):
    """（篇章, 用到它的題號）：題組共用的給整組題號，單題的給那一題。"""
    for section in paper["sections"]:
        for group in section["groups"]:
            nos = [i["no"] for i in group["items"]]
            for p in group["passages"]:
                yield p, nos
            for item in group["items"]:
                for p in item["passages"]:
                    yield p, [item["no"]]


def load_unpublish(papers):
    """[(行號, 資料)] 與錯誤。"""
    rows, errors, seen = [], [], set()
    if not os.path.exists(UNPUBLISH):
        return rows, [f"找不到 {os.path.relpath(UNPUBLISH, ROOT)}"]
    with open(UNPUBLISH, encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            if not line.strip():
                continue
            at = f"chinese-unpublish.jsonl 第 {n} 行"
            try:
                row = json.loads(line)
            except ValueError:
                errors.append(f"{at}：不是 JSON")
                continue
            if not isinstance(row, dict) or set(row) != UNPUBLISH_KEYS or not all(isinstance(v, str) and v.strip() for v in row.values()):
                errors.append(f"{at}：要有 paper、passage、date、reason 四個文字欄位")
                continue
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["date"]):
                errors.append(f"{at}：date 要寫成 YYYY-MM-DD")
            key = (row["paper"], row["passage"])
            if key in seen:
                errors.append(f"{at}：重複")
            seen.add(key)
            ids = {p["id"] for p, _ in passages_of(papers[row["paper"]])} if row["paper"] in papers else set()
            if row["passage"] not in ids:
                errors.append(f"{at}：找不到 {row['paper']} 的 {row['passage']}")
            rows.append(row)
    return rows, errors


def check_record(record, papers):
    errors = []
    people = record["people"]
    used = set()
    if set(record["papers"]) != set(papers):
        errors.append(f"chinese-passages.json 的卷子和試題檔不同：{sorted(set(record['papers']) ^ set(papers))}")
    for name, person in people.items():
        if person.get("status") not in STATUS or not person.get("basis"):
            errors.append(f"people「{name}」：status 要是 {'、'.join(STATUS)}，而且要寫 basis")
        elif person["status"] != "unknown" and not person.get("dates"):
            errors.append(f"people「{name}」：沒有 dates 時 status 要是 unknown")
    for pid, paper in papers.items():
        rows = record["papers"].get(pid, {})
        ids = {p["id"] for p, _ in passages_of(paper)}
        if set(rows) != ids:
            errors.append(f"{pid}：作者紀錄和篇章對不上：{sorted(set(rows) ^ ids)}")
        by_right = {r["id"]: r for r in paper["rights"]}
        for p, _ in passages_of(paper):
            row = rows.get(p["id"])
            if not row:
                continue
            at = f"{pid} {p['id']}"
            names = [a["name"] for a in row["authors"]]
            used.update(names)
            for name in names:
                if name not in people:
                    errors.append(f"{at}：people 沒有「{name}」")
            if not names and not row["note"]:
                errors.append(f"{at}：沒有作者時要寫 note")
            printed = p["source"]["printed"]
            if printed and not row["filled_in"] and row["work"] and row["work"].split("》")[0].strip("《〈〉") not in printed and "、" not in row["work"]:
                errors.append(f"{at}：作品「{row['work']}」不在題本印的出處「{printed}」裡")
            for r in p["rights"]:
                right = by_right[r]
                if p["id"] in right["targets"] and not {a["name"] for a in right["authors"]} <= set(names):
                    errors.append(f"{at}：著作權登記 {r} 的作者沒有全部列進來")
    quoted = {a["name"] for paper in papers.values() for r in paper["rights"] for a in r["authors"]}
    for name in sorted(quoted - set(people)):
        errors.append(f"著作權登記的作者「{name}」不在 people")
    for name in sorted(set(people) - used - quoted):
        errors.append(f"people「{name}」沒有任何選文用到")
    return errors


def passage_status(p, row, people):
    """整篇的狀態：取最需要注意的那位作者；沒有作者時看題本有沒有公有領域的理由。"""
    found = [people[a["name"]]["status"] for a in row["authors"]]
    if found:
        worst = min(found, key=RANK.index)
        # 原作超過 50 年，但譯者不明的（中島敦〈弟子〉）還是要看。
        return "unknown" if worst == "over50" and p["public_domain"] is None and p["kind"] in ("prose", "dialogue", "info") else worst
    return "over50" if p["public_domain"] else "unknown"


def cell(text):
    return (text or "—").replace("|", "｜").replace("\n", " ")


def person_text(a, people):
    who = people[a["name"]]
    role = "" if a["role"] == "作者" else f"（{a['role']}）"
    return f"{a['name']}{role}：{STATUS[who['status']]}{'，' + who['dates'] if who['dates'] else ''}"


def nos_text(nos):
    return str(nos[0]) if len(nos) == 1 else f"{nos[0]}–{nos[-1]}"


def build(record, papers, removed):
    people = record["people"]
    rows = []
    for pid in sorted(papers, reverse=True):
        for p, nos in passages_of(papers[pid]):
            row = record["papers"][pid][p["id"]]
            rows.append((pid, p, nos, row, passage_status(p, row, people)))
    count = {s: sum(1 for r in rows if r[4] == s) for s in STATUS}
    nobody = [r for r in rows if r[4] == "unknown" and not r[3]["authors"]]
    gone = {(r["paper"], r["passage"]) for r in removed}
    out = [
        "# 國綜選文清單（給站主看）",
        "",
        "這份文件由 `python3 tools/chinese_passages_doc.py` 產生，不要直接改。作者與作品記在 `data/exams/chinese-passages.json`，題本印的出處與公有領域的理由在試題檔。",
        "",
        f"111–115 學年度國綜共 {len(rows)} 篇選文（題組裡的甲、乙、丙分開算）。生卒年查證日期 {record['checked_on']}。",
        "",
        "| 作者狀態 | 篇數 | 說明 |",
        "| --- | --- | --- |",
        f"| 在世 | {count['living']} | 有任何一位作者、譯者或整理者在世 |",
        f"| 過世未滿 50 年 | {count['within50']} | 沒有在世的作者，但有人過世未滿 50 年 |",
        f"| 待確認 | {count['unknown']} | 其中 {len(nobody)} 篇題本沒有印作者；其他是當代作者查不到生卒年，或譯者沒有印 |",
        f"| 過世超過 50 年或不受保護 | {count['over50']} | 古籍、作者早已過世的作品、法規與判決 |",
        "",
        "「過世未滿 50 年」照著作權法第三十條算：保護到作者過世後第 50 年的 12 月 31 日。林語堂 1976 年過世，2026 年底屆滿。這裡只整理事實，要不要保留由站主決定；考試試題本身能不能轉載、選文的權利是否另計，請另外徵詢法律意見。",
        "",
        "## 下架一篇",
        "",
        "在 `data/exams/chinese-unpublish.jsonl` 加一行（一行一篇，篇章代號看下面的表）：",
        "",
        "```json",
        '{"paper": "gsat-chinese-114", "passage": "p6a", "date": "2027-01-05", "reason": "權利人要求"}',
        "```",
        "",
        "重新建置後，網站的資料檔就沒有那一篇的內文、註釋、圖、表與語譯，也搜尋不到內文；原來的位置寫「選文已移除」和出處，用到它的每一題都會註明。題目、選項、答案與計分不變。把那一行刪掉就會恢復。題幹、選項與詳解裡提到選文的字句不會跟著移除。",
        "",
        "這種做法不會動到版本庫裡的試題檔。要連試題檔的內文一起拿掉，改用 `tools/chinese_import/rights.json` 的 `decision: \"remove\"`，見 `docs/chinese-exam-json-schema.md`。",
        "",
        f"目前下架：{'、'.join(f'{a} 的 {b}' for a, b in sorted(gone)) if gone else '沒有'}。",
        "",
    ]
    for status, title in (("living", "作者在世"), ("within50", "作者過世未滿 50 年"), ("unknown", "待確認")):
        out += [f"## {title}", "", "| 卷 | 篇章 | 題號 | 作者 | 作品 | 備註 |", "| --- | --- | --- | --- | --- | --- |"]
        for pid, p, nos, row, s in rows:
            if s == status:
                who = "；".join(person_text(a, people) for a in row["authors"]) or "題本沒有印"
                out.append(f"| {pid[-3:]} | {p['id']} | {nos_text(nos)} | {cell(who)} | {cell(row['work'])} | {cell(row['note'])} |")
        out.append("")
    out += [
        "## 夾在選文或選項裡的引用",
        "",
        "這些只是整篇裡的一小段，不能用上面的方法單獨下架，要用 `rights.json`。",
        "",
        "| 卷 | 位置 | 作者 | 作品 | 備註 |",
        "| --- | --- | --- | --- | --- |",
    ]
    for pid in sorted(papers, reverse=True):
        for r in papers[pid]["rights"]:
            if any(":" in t for t in r["targets"]):
                who = "；".join(person_text(a, people) for a in r["authors"]) or "—"
                out.append(f"| {pid[-3:]} | {'、'.join(r['targets'])} | {cell(who)} | {cell(r['work'])} | {cell(r['note'])} |")
    out += ["", "## 全部選文", "", "「補」＝題本沒有印作者或作品，本站依內容補上的。"]
    for pid in sorted(papers, reverse=True):
        out += ["", f"### {pid[-3:]} 學年度（`{pid}`）", "", "| 篇章 | 題號 | 作者 | 作品 | 題本印的出處 | 狀態 | 不受保護的理由 | 登記 |", "| --- | --- | --- | --- | --- | --- | --- | --- |"]
        for q, p, nos, row, s in rows:
            if q != pid:
                continue
            who = "；".join(person_text(a, people) for a in row["authors"]) or "題本沒有印"
            name = p["id"] + (f"（{p['label']}）" if p["label"] else "") + ("，已下架" if (pid, p["id"]) in gone or p.get("removed") else "")
            state = STATUS[s] if row["authors"] else ("不受保護" if s == "over50" else "待確認")
            work = cell(row["work"]) + ("（補）" if row["filled_in"] else "")
            out.append(f"| {name} | {nos_text(nos)} | {cell(who)} | {work} | {cell(p['source']['printed'])} | {state} | {cell(p['public_domain'])} | {'、'.join(p['rights']) or '—'} |")
    out += ["", "## 生卒年的依據", "", "| 作者 | 狀態 | 年代 | 依據 |", "| --- | --- | --- | --- |"]
    for name, who in sorted(people.items(), key=lambda x: RANK.index(x[1]["status"])):
        out.append(f"| {name} | {STATUS[who['status']]} | {cell(who['dates'])} | {cell(who['basis'])} |")
    return "\n".join(out) + "\n"


def main(argv):
    papers = {f[:-5]: read_json(os.path.join(PARSED, f)) for f in sorted(os.listdir(PARSED)) if f.endswith(".json")}
    record = read_json(RECORD)
    removed, errors = load_unpublish(papers)
    errors += check_record(record, papers)
    if not errors:
        text = build(record, papers, removed)
        if "--check" in argv:
            old = ""
            if os.path.exists(DOC):
                with open(DOC, encoding="utf-8") as f:
                    old = f.read()
            if old != text:
                errors.append("docs/design/chinese-passages.md 不是最新的，請執行 python3 tools/chinese_passages_doc.py")
        else:
            with open(DOC, "w", encoding="utf-8") as f:
                f.write(text)
    for e in errors:
        print(f"[錯誤] {e}")
    print(f"國綜選文清單：{sum(len(list(passages_of(p))) for p in papers.values())} 篇、下架 {len(removed)} 篇、{len(errors)} 個錯誤")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
