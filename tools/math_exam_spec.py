#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
數學試卷（`gsat-math-exam/v1`）各考科共用的常數：id、考科、單元標籤與分科測驗的卷面結構。

build_math_exam.py、merge_math_stats.py、validate_math_exam.py、validate_math_solutions.py 都從這裡讀；
前端與批改用的同一份清單在 packages/shared/src/math-exam.ts，兩邊一致由 tools/tests/test_math_ast.py 檢查。

分科測驗的卷面結構抄自歷年題本（封面、各部分標題與說明）：
- 考試時間 80 分鐘、滿分 100；選擇題都是 5 個選項；計分方式與學測數學A／B 相同
  （單選全對給分、多選答錯 k 個得 (n−2k)/n、選填每格全對才給分）。
- 數學甲 17 題：第壹部分 76 分（單選 3×6、多選 5×8、選填 3×6），第貳部分 24 分（12–14、15–17 兩個題組）。
- 數學乙 18 題：第壹部分 72 分（單選 6×5、多選 3×8、選填 3×6），第貳部分 28 分（13–15、16–18 兩個題組）。
- 第貳部分每一小題的題型與配分逐年不同，列在 AST_MIXED。
分科測驗的數學乙從 114 學年度才有（111–113 只考數學甲）。

指定科目考試（分科測驗的前身，101–110，舊課綱）用同一組 id（ast-matha-101…ast-mathb-110）：
題型、題數、配分、答案卡列號逐年不同，每一卷都登記在 AST_OLD_LAYOUT。轉錄說明見 docs/ast-math-old-guide.md。
"""
from __future__ import annotations

import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARSED_DIR = os.path.join(ROOT, "data", "exams", "parsed-math")
# 還沒完成的卷子放在這裡（一卷一組檔案，見 docs/ast-math-old-guide.md）；完成後整卷搬到 parsed-math
DRAFT_DIR = os.path.join(ROOT, "data", "exams", "math-drafts")

SCHEMA = "gsat-math-exam/v1"

# subject → 考科設定。stats_exam：官方統計是各科合併檔，在 manifest 掛在哪個 exam 下。
SUBJECTS = {
    "math_a": {"exam": "gsat", "prefix": "gsat-matha", "era": "108課綱", "year_min": 111,
               "label": "數學A", "title": "{year}學年度學科能力測驗數學A考科",
               "stats_exam": "gsat-matha", "stats_sheet": "數學A"},
    "math_b": {"exam": "gsat", "prefix": "gsat-mathb", "era": "108課綱", "year_min": 111,
               "label": "數學B", "title": "{year}學年度學科能力測驗數學B考科",
               "stats_exam": "gsat-matha", "stats_sheet": "數學B"},
    "math": {"exam": "gsat", "prefix": "gsat-math", "era": "舊課綱", "year_min": 100, "year_max": 110,
             "label": "學測數學", "title": "{year}學年度學科能力測驗數學考科",
             "stats_exam": "gsat-math", "stats_sheet": "數學"},
    "ast_math_a": {"exam": "ast", "prefix": "ast-matha", "era": "108課綱", "year_min": 101,
                   "label": "數學甲", "title": "{year}學年度分科測驗數學甲考科",
                   "stats_exam": "ast-matha", "stats_sheet": "數學甲"},
    "ast_math_b": {"exam": "ast", "prefix": "ast-mathb", "era": "108課綱", "year_min": 101,
                   "label": "數學乙", "title": "{year}學年度分科測驗數學乙考科",
                   "stats_exam": "ast-matha", "stats_sheet": "數學乙"},
}
AST_SUBJECTS = ("ast_math_a", "ast_math_b")
AST_OLD_YEARS = range(101, 111)  # 指定科目考試（舊課綱）；110 是最後一年
AST_NO_PAPER = {"ast_math_b": (111, 112, 113)}  # 沒有考這一科的學年度
_BY_PREFIX = {c["prefix"]: s for s, c in SUBJECTS.items()}
ID_RX = re.compile(r"((?:gsat|ast)-math[ab]?)-(\d{3})")


def parse_id(doc_id):
    """'ast-matha-115' → ('ast_math_a', 115)；不認得的 id 回 None。"""
    m = ID_RX.fullmatch(doc_id or "") if isinstance(doc_id, str) else None
    if not m or m.group(1) not in _BY_PREFIX:
        return None
    return _BY_PREFIX[m.group(1)], int(m.group(2))


def paper_path(doc_id):
    """卷子的 JSON 檔：已發布的在 parsed-math，沒有的話用 math-drafts 裡的草稿。"""
    done = os.path.join(PARSED_DIR, f"{doc_id}.json")
    draft = os.path.join(DRAFT_DIR, f"{doc_id}.json")
    return draft if not os.path.exists(done) and os.path.exists(draft) else done


def is_ast_old(doc_id):
    """指定科目考試（舊課綱，101–110）的數學甲／數學乙。"""
    p = parse_id(doc_id)
    return bool(p) and p[0] in AST_SUBJECTS and p[1] in AST_OLD_YEARS


def era_of(subject, year):
    """卷子的課綱：110 以前是舊課綱，111 起是 108 課綱。"""
    return "舊課綱" if year <= 110 else SUBJECTS[subject]["era"]


def title_of(subject, year):
    if subject in AST_SUBJECTS and year in AST_OLD_YEARS:
        return f"{year}學年度指定科目考試{SUBJECTS[subject]['label']}考科"
    return SUBJECTS[subject]["title"].format(year=year)


# ---------------------------------------------------------------------------
# 單元標籤（封閉集合；範圍與領綱條目對照見 docs/math-exam-json-schema.md §tags.units）
# ---------------------------------------------------------------------------
BASE_UNITS = (
    "real_numbers", "polynomial", "exp_log", "sequence", "counting", "probability",
    "statistics", "trigonometry", "coordinate_line", "circle", "conics", "vector_plane",
    "vector_space", "space_line_plane", "matrix", "linear_system", "inequality_lp",
    "geometry", "functions", "logic_set", "data_modeling",
)
# 12 年級加深加廣選修（只出現在分科測驗）
GRADE12_UNITS = (
    "complex_numbers", "equation_roots", "limits_series", "limits_continuity", "derivatives",
    "derivative_apps", "integrals", "integral_apps", "random_variable", "binomial",
    "geometric_dist", "linear_programming",
)
UNITS = BASE_UNITS + GRADE12_UNITS

# 不在該考科測驗範圍的單元（分科測驗考試說明，114 學年度起適用，附表一–六）。
# 舊標籤 inequality_lp 的名稱是「不等式與線性規劃」，分科測驗一律改用更精確的標籤：
# 線性規劃（12 年級乙類）用 linear_programming；其他不等式依內容用 polynomial、real_numbers、coordinate_line。
UNITS_OUT_OF_SCOPE = {
    "ast_math_a": {
        "inequality_lp": "分科測驗改用 linear_programming（數乙）或 polynomial／real_numbers／coordinate_line",
        "linear_programming": "線性規劃（A-12乙-1）只在數學乙",
    },
    "ast_math_b": {
        "inequality_lp": "分科測驗改用 linear_programming（數乙）或 polynomial／real_numbers／coordinate_line",
        "conics": "二次曲線標準式（G-12甲-1）只在數學甲；圓錐截痕（S-11B-2）也不在數學乙範圍",
        "geometric_dist": "幾何分布（D-12甲-2）只在數學甲",
        "space_line_plane": "平面與空間直線方程式（G-11A-9、10）不在數學乙範圍；空間概念用 geometry、"
                            "空間坐標用 vector_space",
    },
}


def allowed_units(subject):
    """這個考科可以用的單元標籤。學測維持原來的 21 個；分科測驗加 12 年級單元、去掉範圍外的。"""
    if subject not in AST_SUBJECTS:
        return frozenset(BASE_UNITS)
    return frozenset(UNITS) - frozenset(UNITS_OUT_OF_SCOPE[subject])


# ---------------------------------------------------------------------------
# 分科測驗卷面結構
# ---------------------------------------------------------------------------
AST_TIME_MINUTES = 80
AST_OPTION_COUNT = 5
# 第壹部分：(大題題型, 題數, 每題配分)；part_points：兩個部分的配分；groups：第貳部分題組的題號
AST_LAYOUT = {
    "ast_math_a": {"part_points": (76, 24),
                   "part1": (("single", 3, 6), ("multi", 5, 8), ("fill", 3, 6)),
                   "groups": ((12, 13, 14), (15, 16, 17))},
    "ast_math_b": {"part_points": (72, 28),
                   "part1": (("single", 6, 5), ("multi", 3, 8), ("fill", 3, 6)),
                   "groups": ((13, 14, 15), (16, 17, 18))},
}
_S, _F, _C = "single", "fill", "constructed"
# 第貳部分逐題 (題型, 配分)，依題號順序；看歷年題本抄錄。新年度的卷子先補這張表再轉錄。
AST_MIXED = {
    "ast-matha-111": ((_F, 2), (_C, 4), (_C, 6), (_C, 4), (_C, 4), (_C, 4)),
    "ast-matha-112": ((_C, 2), (_C, 4), (_C, 6), (_F, 2), (_C, 4), (_C, 6)),
    "ast-matha-113": ((_C, 4), (_C, 4), (_C, 4), (_S, 2), (_C, 4), (_C, 6)),
    "ast-matha-114": ((_S, 2), (_C, 4), (_C, 6), (_C, 4), (_C, 2), (_C, 6)),
    "ast-matha-115": ((_C, 2), (_C, 4), (_C, 6), (_F, 2), (_C, 4), (_C, 6)),
    "ast-mathb-114": ((_S, 3), (_C, 6), (_C, 4), (_S, 3), (_C, 4), (_C, 8)),
    "ast-mathb-115": ((_S, 3), (_C, 4), (_C, 6), (_S, 3), (_C, 6), (_C, 6)),
}


def expected_ast_items(doc_id):
    """整份卷子逐題的 [(題號, 題型, 配分)]；第貳部分還沒登記的年度回 None。"""
    parsed = parse_id(doc_id)
    if not parsed or parsed[0] not in AST_LAYOUT or doc_id not in AST_MIXED:
        return None
    out = []
    for typ, n, pts in AST_LAYOUT[parsed[0]]["part1"]:
        out += [(typ, pts)] * n
    out += AST_MIXED[doc_id]
    return [(i, t, p) for i, (t, p) in enumerate(out, 1)]


# ---------------------------------------------------------------------------
# 指定科目考試（101–110，舊課綱）卷面結構：逐卷看題本的封面、各大題說明與第貳部分抄錄
#
# 共同點：80 分鐘、滿分 100；單選每題 6 分、多選每題 8 分；選填題題號 A、B、C…，答案卡列號接在多選題後面連號；
# 第貳部分是兩大題（一、二）的非選擇題，機器不計分；沒有混合題組，題本沒有印參考公式。
# single／multi／fill：(題數, 每題配分)；multi_options：多選題選項數；rows：選填題列號（起, 迄）；
# constructed：每一大題各子題的配分，(12,) 代表這一大題沒有分子題。
# ---------------------------------------------------------------------------
def _old(single, multi, fill, rows, constructed, multi_options=5):
    part1 = sum(n * p for n, p in (single, multi, fill))
    return {"part_points": (part1, 100 - part1), "single": single, "multi": multi, "fill": fill, "rows": rows,
            "constructed": constructed, "multi_options": multi_options}


AST_OLD_LAYOUT = {
    "ast-matha-101": _old((5, 6), (4, 8), (2, 7), (10, 15), ((3, 4, 5), (4, 4, 4))),
    "ast-matha-102": _old((4, 6), (5, 8), (2, 6), (10, 15), ((2, 3, 2, 5), (4, 4, 4))),
    "ast-matha-103": _old((4, 6), (5, 8), (2, 6), (10, 13), ((3, 7), (2, 4, 8))),
    "ast-matha-104": _old((3, 6), (5, 8), (3, 6), (9, 17), ((3, 4, 4), (2, 3, 8))),
    "ast-matha-105": _old((4, 6), (3, 8), (4, 7), (8, 21), ((4, 5), (4, 5, 6))),
    "ast-matha-106": _old((4, 6), (3, 8), (4, 7), (8, 18), ((4, 4, 4), (4, 2, 6))),
    "ast-matha-107": _old((3, 6), (5, 8), (3, 6), (9, 15), ((4, 2, 2, 4), (4, 2, 4, 2))),
    "ast-matha-108": _old((3, 6), (5, 8), (3, 6), (9, 18), ((2, 2, 4, 4), (2, 4, 2, 4))),
    "ast-matha-109": _old((3, 6), (5, 8), (3, 6), (9, 19), ((2, 2, 4, 4), (2, 2, 4, 4))),
    "ast-matha-110": _old((3, 6), (5, 8), (3, 6), (9, 22), ((4, 4, 4), (2, 4, 6))),
    "ast-mathb-101": _old((3, 6), (4, 8), (3, 8), (8, 14), ((13,), (2, 11)), multi_options=4),
    "ast-mathb-102": _old((2, 6), (5, 8), (3, 8), (8, 14), ((3, 3, 3, 3), (12,))),
    "ast-mathb-103": _old((2, 6), (5, 8), (3, 8), (8, 15), ((8, 4), (4, 4, 4))),
    "ast-mathb-104": _old((2, 6), (5, 8), (3, 8), (8, 17), ((12,), (4, 4, 4))),
    "ast-mathb-105": _old((3, 6), (5, 8), (3, 6), (9, 18), ((6, 6), (12,))),
    "ast-mathb-106": _old((3, 6), (4, 8), (3, 8), (8, 14), ((5, 8), (5, 8))),
    "ast-mathb-107": _old((3, 6), (4, 8), (3, 8), (8, 16), ((3, 4, 6), (4, 3, 6))),
    "ast-mathb-108": _old((3, 6), (4, 8), (3, 8), (8, 15), ((5, 8), (4, 3, 6))),
    "ast-mathb-109": _old((3, 6), (3, 8), (4, 8), (7, 16), ((4, 5, 4), (2, 4, 3, 4))),
    "ast-mathb-110": _old((3, 6), (4, 8), (3, 8), (8, 13), ((4, 4, 4), (4, 4, 6))),
}
# 選擇（填）題答案不用官方檔、只由解題得到的卷子 → 原因
AST_KEY_MISSING = {
    "ast-matha-107": "收到的來源檔沒有 107 數學甲的選擇（填）題答案；答案由兩位解題者各自獨立解出且一致後才填",
}
# 官方答案檔註明「均視為正確答案」的其他答案：題號 → [{列號: 劃記}]（第一組答案仍放在 answer_cells）
AST_ALT_ANSWERS = {
    "ast-matha-106": {"D": [{"16": "3", "17": "9", "18": "0"}]},
}
SCOPES = ("in", "partial", "out")
CN_BIG = "一二三四五"


def multi_partial_scores(points, n_options):
    """多選題答錯 k 個選項的得分（k＝0…n）；題本說明的部分給分都符合這條公式。"""
    return [max(0, round(points * (n_options - 2 * k) / n_options, 2)) for k in range(n_options + 1)]


def expected_ast_old_items(doc_id):
    """[(no, label, 題型, 配分)]；選填 label 是 A、B…，非選擇題是「一(1)」（沒有子題時是「一」）。"""
    lay = AST_OLD_LAYOUT.get(doc_id)
    if lay is None:
        return None
    out = []
    for typ in ("single", "multi", "fill"):
        n, pts = lay[typ]
        for i in range(n):
            no = len(out) + 1
            out.append((no, chr(ord("A") + i) if typ == "fill" else str(no), typ, pts))
    for big, subs in zip(CN_BIG, lay["constructed"]):
        for i, pts in enumerate(subs, 1):
            out.append((len(out) + 1, big if len(subs) == 1 else f"{big}({i})", "constructed", pts))
    return out


def ast_old_ids():
    return sorted(AST_OLD_LAYOUT)


def answer_key_of(doc_id):
    """卷子的 answer_key 欄位：official＝答案取自官方答案檔；solved＝只由解題得到，不是官方公布的答案。"""
    if doc_id in AST_KEY_MISSING:
        return {"status": "solved", "note": AST_KEY_MISSING[doc_id]}
    return {"status": "official", "note": None}


def ast_old_paper_layout(doc_id):
    """卷子的 paper_layout 欄位：封面與各大題說明上的卷面資訊（由 AST_OLD_LAYOUT 產生，validator 核對兩邊相同）。"""
    lay = AST_OLD_LAYOUT[doc_id]
    return {
        "exam_name": "指定科目考試",
        "part_points": list(lay["part_points"]),
        "single_each": lay["single"][1],
        "multi_each": lay["multi"][1],
        "multi_options": lay["multi_options"],
        "multi_partial_scores": multi_partial_scores(lay["multi"][1], lay["multi_options"]),
        "fill_each": lay["fill"][1],
        "answer_card_rows": list(lay["rows"]),
        "constructed_points": [list(x) for x in lay["constructed"]],
        "reference_formulas_printed": False,
    }
