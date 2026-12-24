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
數學乙從 114 學年度才有（111–113 只考數學甲）。
"""
from __future__ import annotations

import re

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
    "ast_math_a": {"exam": "ast", "prefix": "ast-matha", "era": "108課綱", "year_min": 111,
                   "label": "數學甲", "title": "{year}學年度分科測驗數學甲考科",
                   "stats_exam": "ast-matha", "stats_sheet": "數學甲"},
    "ast_math_b": {"exam": "ast", "prefix": "ast-mathb", "era": "108課綱", "year_min": 114,
                   "label": "數學乙", "title": "{year}學年度分科測驗數學乙考科",
                   "stats_exam": "ast-matha", "stats_sheet": "數學乙"},
}
AST_SUBJECTS = ("ast_math_a", "ast_math_b")
_BY_PREFIX = {c["prefix"]: s for s, c in SUBJECTS.items()}
ID_RX = re.compile(r"((?:gsat|ast)-math[ab]?)-(\d{3})")


def parse_id(doc_id):
    """'ast-matha-115' → ('ast_math_a', 115)；不認得的 id 回 None。"""
    m = ID_RX.fullmatch(doc_id or "") if isinstance(doc_id, str) else None
    if not m or m.group(1) not in _BY_PREFIX:
        return None
    return _BY_PREFIX[m.group(1)], int(m.group(2))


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
