# -*- coding: utf-8 -*-
"""
自然科試題工具共用的東西：路徑、設定檔、文字整理、公式切分、KaTeX 排版檢查。
import_science_exam.py、validate_science_exam.py、validate_science_solutions.py 都用這裡。只用標準函式庫。
"""
from __future__ import annotations

import json
import os
import re
import shutil
import struct
import subprocess
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(ROOT, "tools", "science_import")
DRAFTS = os.path.join(CONFIG, "drafts")
PARSED = os.path.join(ROOT, "data", "exams", "parsed-science")
FIGURES_REL = "data/exams/figures-science"
SOLUTIONS = os.path.join(ROOT, "data", "exams", "science-solutions")
KATEX_DIRS = [os.path.join(ROOT, "apps", "web", "node_modules", "katex"), os.path.join(ROOT, "node_modules", "katex")]

EXAM_SCHEMA = "gsat-science-exam/v1"
SOLUTIONS_SCHEMA = "gsat-science-solutions/v1"
FIELDS = ("physics", "chemistry", "biology", "earth_science")
FIELD_LABELS = {"physics": "物理", "chemistry": "化學", "biology": "生物", "earth_science": "地球科學"}
SUBJECT_BY_CODE = {"nat": "science", "phy": "physics", "chem": "chemistry", "bio": "biology"}
# 結尾的 r 是補考（目前只有 109 學年度指定科目考試）
PAPER_ID = re.compile(r"(gsat-nat|ast-(?:phy|chem|bio))-(\d{3})(r?)")
OLD = "pre108"  # papers.json 的 curriculum：110 學年度以前、舊課程的考卷
FIG_KINDS = {"chart", "diagram", "apparatus", "circuit", "structure", "map", "photo", "illustration", "table_image"}
RESPONSES = {"check", "fill", "formula", "calculate", "explain", "draw"}

MATH = re.compile(r"\$[^$]*\$")
MARK = re.compile(r"\[\[(TABLE|FIG):(\d+)\]\]")
CJK = r"\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef"
CJK_RE = re.compile(f"[{CJK}]")


def read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(path, value):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(dump(value))


def dump(value):
    return json.dumps(value, ensure_ascii=False, indent=1) + "\n"


class Config:
    """tools/science_import 的設定；測試可以直接給值。"""

    def __init__(self, papers=None, keys=None, stats=None, units=None, notes=None):
        self.papers = papers if papers is not None else read_json(os.path.join(CONFIG, "papers.json"))["papers"]
        self.keys = keys if keys is not None else read_json(os.path.join(CONFIG, "answer-keys.json"))["keys"]
        self.stats = stats if stats is not None else read_json(os.path.join(CONFIG, "stats.json"))["stats"]
        units = units if units is not None else read_json(os.path.join(CONFIG, "units.json"))["fields"]
        self.unit_field = {u: field for field, us in units.items() for u in us}
        if notes is None:  # 直接給 keys 的測試沒有 notes
            notes = {} if keys is not None else read_json(os.path.join(CONFIG, "answer-keys.json")).get("notes") or {}
        self.notes = notes  # {考卷: {題號: 官方對「都給分」「無答案」的說明}}

    def key(self, pid):
        """{題號: "C"／"BE"／"／"}；「A|B」是兩種答案都給分，「*」是官方公布無答案、一律給分。"""
        return dict(enumerate(self.keys[pid].split(), 1))

    def old(self, pid):
        """是不是舊課程的考卷（110 學年度以前）。"""
        return (self.papers.get(pid) or {}).get("curriculum") == OLD

    def constructed(self, pid):
        """{題號: {no, label, points}}：非選擇題各子題的題本編號與配分；只有舊課程考卷有登記。"""
        return {i["no"]: i for s in (self.papers.get(pid) or {}).get("sections", []) for i in s.get("items") or []}


def paper_meta(pid):
    """id → (exam, subject, year)；不認得回傳 None。"""
    m = PAPER_ID.fullmatch(str(pid))
    if not m:
        return None
    exam, code = m.group(1).split("-")
    return exam, SUBJECT_BY_CODE[code], int(m.group(2))


def paper_session(pid):
    """regular 或 makeup（補考）。"""
    return "makeup" if str(pid).endswith("r") else "regular"


def item_key(item):
    """題目資料 → answer-keys.json 的寫法：「C」「BE」「A|B」「*」「／」。"""
    g = item.get("grading") or {}
    if g.get("void"):
        return "*"
    if g.get("accepted"):
        return "|".join("".join(a) for a in g["accepted"])
    return "".join(item["answer"]) if item.get("answer") else "／"


def split_math(text):
    """[(是不是公式, 內容)]；公式的內容不含 $。$ 不成對時回傳 None。"""
    if text.count("$") % 2:
        return None
    out, last = [], 0
    for m in MATH.finditer(text):
        if m.start() > last:
            out.append((False, text[last:m.start()]))
        out.append((True, m.group(0)[1:-1]))
        last = m.end()
    if last < len(text):
        out.append((False, text[last:]))
    return out


def fix_compat(text):
    """PDF 文字層常用相容漢字（「說」U+F96F、「理」U+F9E4），換成一般的字。"""
    return "".join(unicodedata.normalize("NFKC", c) if "\uf900" <= c <= "\ufaff" or "\u2e80" <= c <= "\u2fdf" else c for c in text)


def clean_text(text):
    """去掉中文與英數、中文與公式之間的排版空格，行尾空白，相容漢字；公式內容與英文單字、單位之間的空格不動。"""
    text = fix_compat(text.replace("\r", "").replace("\u00a0", " "))
    segs = split_math(text)
    if segs is None:
        return text.strip()
    out = []
    for i, (is_math, s) in enumerate(segs):
        if is_math:
            out.append(f"${s.strip()}$")
            continue
        s = re.sub(rf"(?<=[{CJK}])[ \t]+(?=[0-9A-Za-z({CJK}])", "", s)
        s = re.sub(rf"(?<=[0-9A-Za-z)%℃°])[ \t]+(?=[{CJK}])", "", s)
        if i > 0:
            s = re.sub(rf"^[ \t]+(?=[{CJK}])", "", s)
        if i < len(segs) - 1:
            s = re.sub(rf"(?<=[{CJK}])[ \t]+$", "", s)
        s = re.sub(r"(?<=\d)[ \t]+(?=℃)", "", s)
        out.append(re.sub(r"[ \t]+\n", "\n", s))
    return "".join(out).strip()


def stem_points(stem):
    """題幹括號裡的「N分」加總；同一個括號只算第一個（「（2分，20字以內）」算 2）。"""
    total = 0
    for inner in re.findall(r"（([^（）]*)）", stem):
        if m := re.search(r"(?<![0-9])(\d+)\s*分(?!鐘|子|之)", inner):
            total += int(m.group(1))
    return total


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


def blocks(paper):
    """（說明文字, 區塊）：封面參考資料、每個題組、每一題。"""
    if paper.get("reference"):
        yield "參考資料", paper["reference"]
    for s in paper.get("sections") or []:
        for g in s.get("groups") or []:
            yield f"題組 {g.get('id')}", g
            for it in g.get("items") or []:
                yield f"第 {it.get('no')} 題", it


def all_figures(paper):
    for _, b in blocks(paper):
        yield from b.get("figures") or []
        yield from (b.get("options_figures") or {}).values()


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


def check_tex(r, at, tex):
    """一段公式的靜態檢查；能不能排版交給 KaTeX。"""
    if not tex.strip():
        r.err(f"{at}：空的公式")
        return
    if re.search(r"\\(ce|pu)\s*\{", tex):
        r.err(f"{at}：不能用 \\ce、\\pu（網站沒有載入 mhchem），化學式寫 \\mathrm{{…}}：{tex[:60]}")
    if CJK_RE.search(re.sub(r"\\text\s*\{[^{}]*\}", "", tex)):
        r.err(f"{at}：公式裡的中文與全形字要放進 \\text{{}}：{tex[:60]}")


KATEX_JS = r"""
const katex = require(process.argv[1]);
const bad = [];
JSON.parse(require('fs').readFileSync(0, 'utf8')).forEach((tex, i) => {
  try { katex.renderToString(tex, {throwOnError: true, strict: 'ignore'}); }
  catch (e) { bad.push([i, String(e.message).slice(0, 160)]); }
});
process.stdout.write(JSON.stringify(bad));
"""


def find_katex(given=None):
    return given or next((d for d in KATEX_DIRS if os.path.isdir(d)), None)


def run_katex(jobs, katex_dir):
    """jobs：[(Report, 位置, tex)]。用 KaTeX 排版每一段，失敗記進該份報告；沒有 node 或 KaTeX 時回傳 False。"""
    node = shutil.which("node")
    if not node or not katex_dir:
        return False
    res = subprocess.run([node, "-e", KATEX_JS, os.path.abspath(katex_dir)], input=json.dumps([j[2] for j in jobs]).encode(),
                         capture_output=True, timeout=600)
    if res.returncode:
        raise SystemExit("KaTeX 執行失敗：" + res.stderr.decode()[:1000])
    for i, msg in json.loads(res.stdout):
        r, at, tex = jobs[i]
        r.err(f"{at}：KaTeX 無法排版：{msg}｜{tex[:80]}")
    return True


def finish_katex(jobs, given, required, reports):
    """main() 用：排版並回報；--require-katex 而找不到 KaTeX 時算 error。"""
    if not jobs or run_katex(jobs, find_katex(given)):
        print(f"[katex] 排版 {len(jobs)} 段公式")
        return
    if required:
        r = Report("KaTeX")
        r.err("找不到 node 或 KaTeX，請先 npm ci，或用 --katex 指定 node_modules/katex")
        reports.append(r)
    else:
        print("[katex] 找不到 KaTeX，只做靜態檢查")
