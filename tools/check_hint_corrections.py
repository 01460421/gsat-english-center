#!/usr/bin/env python3
"""檢查已經合併的題庫檔案只改了提示（data/bank/README.md §2.1 的「只改提示」例外）。

用法：
    python3 tools/check_hint_corrections.py                         # 和 origin/main 比（取兩者的共同祖先）
    python3 tools/check_hint_corrections.py --base origin/main
    python3 tools/check_hint_corrections.py --record --reason "…" [--date YYYY-MM-DD]   # 把還沒登記的更正加進清單

data/bank/v1 裡，基準版本已經有的檔案：
  - 不能刪除、改名（data/takedowns.jsonl 登記的路徑除外）；
  - 除了 annotations.explanations.items.*.hints，其他內容必須完全相同；
  - 每題的提示層數不變，每層都是非空字串（學生的紀錄只存「看過幾層」）；
  - 閱讀題：中文欄位提到的選項代號（A–D）不變。自組模擬考靠它決定哪些選項可以對調，並算進每題的答案指紋，
    變了就會讓已經印出的考卷被當成「答案已更正」（apps/web/scripts/lib/bank-mock-letters.mjs）；
  - 在 data/bank-hint-corrections.jsonl 有登記：基準版本之後新增的行要涵蓋改過的題號，最後一行的 hints_sha256 等於現在的提示。
登記清單本身只能往後加，不能改舊的行。新增的檔案（新題或 @{version+1}）不歸這裡管。

有錯誤時結束碼為 1；讀不到基準版本時為 2（不能當成通過）。只用標準函式庫。
"""
import argparse
import copy
import datetime
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BANK = 'data/bank/v1'
LOG = 'data/bank-hint-corrections.jsonl'
TAKEDOWNS = 'data/takedowns.jsonl'
LOG_KEYS = {'path', 'date', 'questions', 'hints_sha256', 'reason'}
_FULLWIDTH = str.maketrans('ＡＢＣＤ', 'ABCD')


class BaseError(Exception):
    """讀不到基準版本。"""


def git(root, *args):
    r = subprocess.run(['git', '-c', 'core.quotepath=off', *args], cwd=root, capture_output=True)
    if r.returncode != 0:
        raise BaseError(r.stderr.decode('utf-8', 'replace').strip() or f'git {args[0]} 失敗')
    return r.stdout.decode('utf-8')


def items_of(d):
    try:
        items = d['annotations']['explanations']['items']
    except (KeyError, TypeError):
        return {}
    return items if isinstance(items, dict) else {}


def hints_of(d):
    return {k: v['hints'] for k, v in items_of(d).items() if isinstance(v, dict) and 'hints' in v}


def hints_sha(d):
    text = json.dumps(hints_of(d), ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(text.encode('utf-8')).hexdigest()[:16]


def without_hints(d):
    d = copy.deepcopy(d)
    for v in items_of(d).values():
        if isinstance(v, dict):
            v.pop('hints', None)
    return d


def same(a, b):
    """逐字相同（1 和 1.0、True 和 1 也要分得出來）。"""
    return json.dumps(a, ensure_ascii=False, sort_keys=True) == json.dumps(b, ensure_ascii=False, sort_keys=True)


def mentioned_letters(text):
    """文字裡提到的選項代號，規則同 bank-mock-letters.mjs 的 mentionedLetters。"""
    out = set()
    for m in re.finditer(r'(?<![A-Za-z])[A-DＡＢＣＤ](?![A-Za-z])', text):
        if m.group() == 'A' and re.match(r' [a-z]', text[m.end():]):
            continue   # 英文冠詞
        out.add(m.group().translate(_FULLWIDTH))
    return out


def item_letters(item):
    texts = [item.get('explanation_zh'), item.get('strategy_zh'), *(item.get('hints') or [])]
    notes = item.get('option_notes_zh')
    texts += list(notes.values()) if isinstance(notes, dict) else []
    return set().union(*(mentioned_letters(t) for t in texts if isinstance(t, str)))


def compare(old, new):
    """回傳（改過提示的題號, 問題）。"""
    problems = []
    if not same(without_hints(old), without_hints(new)):
        problems.append('除了 hints 還改了別的內容：請還原，改用新的 @{version+1} 檔案')
        return [], problems
    a, b = hints_of(old), hints_of(new)
    changed = [k for k in items_of(old) if not same(a.get(k), b.get(k))]
    for k in changed:
        x, y = a.get(k), b.get(k)
        if not (isinstance(y, list) and all(isinstance(h, str) and h.strip() for h in y)):
            problems.append(f'第 {k} 題的 hints 必須是非空字串的陣列')
        elif not isinstance(x, list) or len(x) != len(y):
            problems.append(f'第 {k} 題的提示層數變了')
        elif old.get('section_type') == 'reading' and item_letters(items_of(old)[k]) != item_letters(items_of(new)[k]):
            problems.append(f'第 {k} 題中文欄位提到的選項代號變了，會改變自組模擬考的答案指紋')
    return changed, problems


def parse_log(text):
    """回傳（[行], 問題）；行是解析後的物件。"""
    rows, problems = [], []
    for i, line in enumerate(text.splitlines(), 1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            problems.append(f'{LOG}:{i}：不是 JSON')
            continue
        ok = (isinstance(row, dict) and set(row) == LOG_KEYS
              and all(isinstance(row[k], str) and row[k].strip() for k in LOG_KEYS - {'questions'})
              and re.fullmatch(r'\d{4}-\d{2}-\d{2}', row['date'])
              and isinstance(row['questions'], list) and row['questions'] and all(isinstance(q, str) for q in row['questions']))
        if not ok:
            problems.append(f'{LOG}:{i}：欄位必須是 {sorted(LOG_KEYS)}')
            continue
        rows.append(row)
    return rows, problems


def read(root, rel):
    p = Path(root) / rel
    return p.read_text(encoding='utf-8') if p.exists() else ''


def scan(root, base):
    """回傳（{路徑: 改過的題號}, 問題, 基準的清單文字）。"""
    commit = git(root, 'merge-base', base, 'HEAD').strip()
    problems, changed = [], {}
    allowed = {json.loads(x).get('path') for x in read(root, TAKEDOWNS).splitlines() if x.strip()}
    fields = git(root, 'diff', '--no-renames', '--name-status', '-z', commit, '--', BANK).split('\0')
    for status, rel in zip(fields[0::2], fields[1::2]):
        if status == 'A':
            continue
        if status == 'D':
            if rel not in allowed:
                problems.append(f'{rel}：已經合併的檔案不能刪除或改名')
            continue
        try:
            new = json.loads(read(root, rel))
        except ValueError as e:
            problems.append(f'{rel}：JSON 解析失敗：{e}')
            continue
        qs, bad = compare(json.loads(git(root, 'show', f'{commit}:{rel}')), new)
        problems += [f'{rel}：{x}' for x in bad]
        if qs:
            changed[rel] = qs
    has_log = git(root, 'ls-tree', '--name-only', commit, '--', LOG).strip()
    return changed, problems, git(root, 'show', f'{commit}:{LOG}') if has_log else ''


def check_log(root, changed, base_log):
    """回傳（還沒登記的 {路徑: 題號}, 問題）。"""
    text = read(root, LOG)
    rows, problems = parse_log(text)
    if not text.startswith(base_log):
        problems.append(f'{LOG}：舊的行不能刪改，只能往後加')
    fresh = rows[len(parse_log(base_log)[0]):]
    last = {r['path']: r for r in rows}
    missing = {}
    for rel, r in last.items():
        p = Path(root) / rel
        if p.exists() and hints_sha(json.loads(p.read_text(encoding='utf-8'))) != r['hints_sha256']:
            missing[rel] = list(changed.get(rel, r['questions']))
    for rel, qs in changed.items():
        logged = {q for r in fresh if r['path'] == rel for q in r['questions']}
        if rel not in missing and not set(qs) <= logged:
            missing[rel] = [q for q in qs if q not in logged]
    return missing, problems


def main(argv):
    ap = argparse.ArgumentParser(description='檢查已經合併的題庫檔案只改了提示')
    ap.add_argument('--base', default='origin/main')
    ap.add_argument('--root', type=Path, default=ROOT, help=argparse.SUPPRESS)
    ap.add_argument('--record', action='store_true', help=f'把還沒登記的更正加進 {LOG}')
    ap.add_argument('--reason', default='')
    ap.add_argument('--date', default=datetime.date.today().isoformat())
    a = ap.parse_args(argv)
    if a.record and not a.reason.strip():
        ap.error('--record 要寫 --reason')
    try:
        changed, problems, base_log = scan(a.root, a.base)
    except BaseError as e:
        print(f'讀不到基準版本 {a.base}：{e}')
        return 2
    missing, log_problems = check_log(a.root, changed, base_log)
    problems += log_problems
    if a.record and not problems and missing:
        with open(Path(a.root) / LOG, 'a', encoding='utf-8') as f:
            for rel, qs in sorted(missing.items()):
                sha = hints_sha(json.loads(read(a.root, rel)))
                row = {'path': rel, 'date': a.date, 'questions': qs, 'hints_sha256': sha, 'reason': a.reason.strip()}
                f.write(json.dumps(row, ensure_ascii=False) + '\n')
        print(f'登記 {len(missing)} 個檔案')
        missing, problems = check_log(a.root, changed, base_log)
    problems += [f'{rel}：第 {"、".join(qs)} 題的提示更正沒有登記在 {LOG}（用 --record 登記）' for rel, qs in sorted(missing.items())]
    for p in problems:
        print(f'ERROR {p}')
    print(f'和 {a.base} 比：只改提示的檔案 {len(changed)} 個、{sum(map(len, changed.values()))} 題；錯誤 {len(problems)} 個')
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
