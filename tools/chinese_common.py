# -*- coding: utf-8 -*-
"""
國綜試題工具共用的東西：路徑、設定檔、文字整理、標記、段落指稱、著作權登記。
import_chinese_exam.py、validate_chinese_exam.py、validate_chinese_solutions.py 都用這裡。只用標準函式庫。
格式見 docs/chinese-exam-json-schema.md。
"""
from __future__ import annotations

import json
import os
import re
import struct
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(ROOT, "tools", "chinese_import")
DRAFTS = os.path.join(CONFIG, "drafts")
PARSED = os.path.join(ROOT, "data", "exams", "parsed-chinese")
FIGURES_REL = "data/exams/figures-chinese"
SOLUTIONS = os.path.join(ROOT, "data", "exams", "chinese-solutions")

EXAM_SCHEMA = "gsat-chinese-exam/v1"
SOLUTIONS_SCHEMA = "gsat-chinese-solutions/v1"
PAPER_ID = re.compile(r"gsat-chinese-(\d{3})")

# prose 白話散文、小說、論述；classical 文言；poem 古典詩詞曲；modern_poem 現代詩；drama 戲曲、劇本；
# dialogue 對話；info 介紹、公告、法規、表格等資料
PASSAGE_KINDS = ("prose", "classical", "poem", "modern_poem", "drama", "dialogue", "info")
OLD_KINDS = {"classical", "poem"}
# p 一般段落（只有它算「第幾段」）；quote 縮排引文；verse 分行的詩句；heading 小標；speech 對話、賓白；list 條列
PARAGRAPH_KINDS = ("p", "quote", "verse", "heading", "speech", "list")
FIG_KINDS = ("photo", "illustration", "diagram", "chart", "calligraphy", "table_image")
SLOT_KINDS = ("text", "check")
RIGHTS_STATUS = ("protected", "confirm")
RIGHTS_DECISIONS = ("undecided", "keep", "remove")

TAGS = ("u", "w", "b", "i", "box", "small")
TAG = re.compile(rf"</?(?:{'|'.join(TAGS)})>")
MARK = re.compile(r"\[\[(TABLE|FIG|PASSAGE):(\d+)\]\]")
BLANK = re.compile(r"\[\[BLANK(?::([^\[\]:]{1,4}))?\]\]")
RARE = re.compile(r"\[\[CHAR:([⿰-⿻\u3400-\u9fff\U00020000-\U0003ffff]{3,12})\]\]")
CJK = r"\u2e80-\u2fdf\u2ff0-\u9fff\uf900-\ufaff\uff00-\uffef\U00020000-\U0003ffff"
CN = "一二三四五六七八九十"


def read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def dump(value):
    return json.dumps(value, ensure_ascii=False, indent=1) + "\n"


def write_json(path, value):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(dump(value))


class Config:
    """tools/chinese_import 的設定；測試可以直接給值。"""

    def __init__(self, papers=None, keys=None, stats=None, units=None, rights=None):
        def load(name, field):
            return read_json(os.path.join(CONFIG, name))[field]
        self.papers = papers if papers is not None else load("papers.json", "papers")
        self.keys = keys if keys is not None else load("answer-keys.json", "keys")
        self.stats = stats if stats is not None else load("stats.json", "stats")
        self.rights = rights if rights is not None else load("rights.json", "papers")
        self.units = units if units is not None else [u["code"] for u in load("units.json", "units")]

    def key(self, pid):
        """{題號: "C"／"BE"／"／"}"""
        return dict(enumerate(self.keys[pid].split(), 1))

    def register(self, pid):
        """{標的: [登記]}；一個標的可以有好幾筆（文章引用了別人的詩）。"""
        out = {}
        for entry in self.rights.get(pid) or []:
            for target in entry["targets"]:
                out.setdefault(target, []).append(entry)
        return out


# --- 文字 -----------------------------------------------------------------

def fix_compat(text):
    """PDF 文字層的相容漢字與部首字元換成一般的字。"""
    return "".join(unicodedata.normalize("NFKC", c) if "\uf900" <= c <= "\ufaff" or "\u2e80" <= c <= "\u2fdf" else c for c in text)


def clean_text(text):
    """去掉 PDF 排版空格，統一間隔號、破折號與中文括號。全形空格（空的方框、底線要用）與換行保留。"""
    text = fix_compat(text.replace("\r", "").replace("\u00a0", " "))
    text = re.sub(rf"(?<=[{CJK}])[·•・․‧](?=[{CJK}])", "‧", text)
    text = re.sub(r"[─—―]+", "——", text)
    text = re.sub(rf"\(([^()\n]*[{CJK}][^()\n]*)\)", r"（\1）", text)
    text = re.sub(r"(?m)^\((\d)\)", r"（\1）", text)
    text = re.sub(rf"(?<=[{CJK}])[ \t]+(?=[0-9A-Za-z(\[<\u2460-\u2473{CJK}])", "", text)
    text = re.sub(rf"(?<=[0-9A-Za-z)%\]>\u2460-\u2473])[ \t]+(?=[{CJK}])", "", text)
    return re.sub(r"[ \t]+\n", "\n", text).strip(" \t\n")


def plain_text(text):
    """去掉標籤與標記，比對引文用。"""
    return TAG.sub("", BLANK.sub("", MARK.sub("", text)))


def squash(text):
    """比對用：去掉標籤、標記、空白。"""
    return re.sub(r"\s+", "", plain_text(text))


def printed_points(stem):
    """（題幹「占N分」的加總, 有沒有「各占N分」）。"""
    found = re.findall(r"(各)?占\s*(\d+)\s*分", stem)
    return sum(int(n) for each, n in found if not each), any(each for each, _ in found)


def number(s):
    """「12」「十二」→ 12。"""
    if s.isdigit():
        return int(s)
    if "十" in s:
        a, b = s.split("十", 1)
        return (CN.index(a) + 1 if a else 1) * 10 + (CN.index(b) + 1 if b else 0)
    return CN.index(s) + 1


# --- 段落、行的指稱 --------------------------------------------------------

NUM = rf"(?:\d+|[{CN}]+)"
REF = re.compile(rf"(?:(?P<label>[甲乙丙丁戊己])(?:文|詩|詞|曲|篇)?(?:的)?)?"
                 rf"(?P<ref>倒數第(?P<back>{NUM})段|第(?P<para>{NUM})段|第(?P<line>{NUM})行|首段|最後一段|最末段|末段|文末)")


def block_text(block):
    """題幹加選項：會提到「第三段」「畫底線處」的地方。"""
    return "\n".join([block.get("stem") or "", *(block.get("options") or {}).values()])


def find_refs(text):
    """[(文字, 標籤, 段落數字, 行數字)]；段落的倒數用負數，同樣的文字只列一次。"""
    out = {}
    for m in REF.finditer(plain_text(text)):
        if m["line"]:
            para, line = None, number(m["line"])
        elif m["back"]:
            para, line = -number(m["back"]), None
        elif m["para"]:
            para, line = number(m["para"]), None
        else:
            para, line = (1 if m["ref"] == "首段" else -1), None
        out.setdefault(m.group(0), (m.group(0), m["label"], para, line))
    return list(out.values())


def count_p(passage):
    return sum(p["kind"] == "p" for p in passage["paragraphs"])


def passage_lines(passage):
    """分行的篇章每一行的文字；沒有 verse 就沒有行號。"""
    return [ln for p in passage["paragraphs"] if p["kind"] == "verse" for ln in p["text"].split("\n")]


def resolve_ref(ref, passages):
    """自動找出指稱的篇章與段落；不只一篇可能時回傳 None，要在轉錄稿的 refs 寫明。"""
    text, label, para, line = ref
    size = (lambda p: len(passage_lines(p))) if line else count_p
    want = line or abs(para)
    # 只有一段的篇章不會用「末段」「第幾段」來稱呼
    fit = [p for p in passages if size(p) >= max(want, 2) and (label is None or p["label"] == label)]
    if len(fit) != 1:
        return None
    p = fit[0]
    return {"text": text, "passage": p["id"], "paragraph": (para if para > 0 else count_p(p) + 1 + para) if para else None, "line": line}


# --- 圖、走訪、報告 ---------------------------------------------------------

def image_size(path):
    """PNG／JPEG 的（副檔名, 寬, 高）；看不懂回傳 None。"""
    with open(path, "rb") as f:
        data = f.read()
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return (".png", *struct.unpack(">II", data[16:24]))
    if data[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(data):
            if data[i] != 0xFF:
                return None
            marker, size = data[i + 1], struct.unpack(">H", data[i + 2:i + 4])[0]
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                h, w = struct.unpack(">HH", data[i + 5:i + 9])
                return ".jpg", w, h
            i += 2 + size
    return None


def all_groups(paper):
    return [g for s in paper.get("sections") or [] for g in s.get("groups") or []]


def all_items(paper):
    return [it for g in all_groups(paper) for it in g.get("items") or []]


def all_passages(paper):
    """（篇章, 題組, 題目或 None）"""
    for g in all_groups(paper):
        for p in g.get("passages") or []:
            yield p, g, None
        for it in g.get("items") or []:
            for p in it.get("passages") or []:
                yield p, g, it


def all_figures(paper):
    for p, _, _ in all_passages(paper):
        yield from p.get("figures") or []
    for it in all_items(paper):
        yield from it.get("figures") or []
        yield from (it.get("options_figures") or {}).values()


class Report:
    def __init__(self, name):
        self.name, self.errors, self.warnings = name, [], []

    def err(self, msg):
        self.errors.append(msg)

    def warn(self, msg):
        self.warnings.append(msg)


def print_reports(reports, quiet=False):
    """印結果，回傳有沒有 error。"""
    bad = False
    for r in reports:
        bad = bad or bool(r.errors)
        if r.errors or r.warnings or not quiet:
            print(f"{'FAIL' if r.errors else 'ok  '} {os.path.basename(r.name)}（error {len(r.errors)}、warning {len(r.warnings)}）")
        for m in r.errors:
            print(f"  error   {m}")
        for m in r.warnings:
            print(f"  warning {m}")
    return bad
