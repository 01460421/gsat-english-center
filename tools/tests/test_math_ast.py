"""分科測驗 數學甲／數學乙（ast-matha-*、ast-mathb-*）的格式、卷面結構與工具測試。

執行：python3 -m unittest tools/tests/test_math_ast.py
"""
import copy
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

TOOLS = Path(__file__).resolve().parent.parent
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))

import build_math_exam as bme  # noqa: E402
import docx_math_draft as dd  # noqa: E402
import fetch_ceec_math as fcm  # noqa: E402
import math_exam_spec as spec  # noqa: E402
import merge_math_stats as mms  # noqa: E402
import validate_math_exam as vme  # noqa: E402

TS = (ROOT / "packages" / "shared" / "src" / "math-exam.ts").read_text(encoding="utf-8")


def make_paper(doc_id):
    """依登記的卷面結構造一份內容是假的、格式正確的卷子。"""
    subject, year = spec.parse_id(doc_id)
    lay, cfg = spec.AST_LAYOUT[subject], spec.SUBJECTS[subject]
    items = []
    for no, typ, pts in spec.expected_ast_items(doc_id):
        it = {"no": no, "label": str(no), "type": typ, "stem": "求$x$。", "options": None, "answer": None,
              "points": pts, "figures": [], "tables": [], "tags": {"units": ["derivatives"]}}
        if typ in ("single", "multi"):
            it["options"] = {str(k): f"${k}$" for k in range(1, 6)}
            it["answer"] = "2" if typ == "single" else ["2", "4"]
        elif typ == "fill":
            it["stem"] = "則$x=$[[FILL]]。"
            it["fill"] = {"cells": [f"{no}-1"], "template": f"[[{no}-1]]", "answer_cells": {f"{no}-1": "3"},
                          "answer_latex": "3"}
        else:
            it["constructed"] = {"official_answer_stored": False, "has_drawing": False}
        items.append(it)
    sections, at = [], 0
    for typ, n, pts in lay["part1"]:
        sections.append({"id": f"s{len(sections) + 1}", "type": typ, "title": typ, "instructions": None,
                         "points_total": n * pts,
                         "groups": [{"id": f"s{len(sections) + 1}g{i + 1}", "group_label": None, "stem": None,
                                     "figures": [], "tables": [], "items": [items[at + i]]} for i in range(n)]})
        at += n
    groups = []
    for gi, nos in enumerate(lay["groups"], 1):
        groups.append({"id": f"s4g{gi}", "group_label": f"{nos[0]}-{nos[-1]}題為題組", "stem": "已知$x$。",
                       "figures": [], "tables": [], "items": [it for it in items if it["no"] in nos]})
    sections.append({"id": "s4", "type": "mixed", "title": "第貳部分", "instructions": None,
                     "points_total": lay["part_points"][1], "groups": groups})
    return {"schema": spec.SCHEMA, "id": doc_id, "exam": "ast", "subject": subject, "era": "108課綱", "year": year,
            "session": "regular", "title": cfg["title"].format(year=year), "time_minutes": 80, "full_score": 100,
            "sources": {"paper": "p.pdf", "answer": ["a.pdf"]}, "scoring_rules": {},
            "parts": [{"title": "第壹部分", "points": lay["part_points"][0], "instructions": None,
                       "sections": ["s1", "s2", "s3"]},
                      {"title": "第貳部分", "points": lay["part_points"][1], "instructions": None, "sections": ["s4"]}],
            "sections": sections, "reference_formulas": [],
            "extraction": {"method": "test", "issues": []}}


def item(doc, no):
    return next(it for s in doc["sections"] for g in s["groups"] for it in g["items"] if it["no"] == no)


def errors(doc, name=None):
    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / f"{name or doc['id']}.json"
        p.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
        return vme.validate(str(p), []).errors


class SpecTest(unittest.TestCase):
    def test_every_registered_paper_adds_up(self):
        for doc_id in spec.AST_MIXED:
            subject, _ = spec.parse_id(doc_id)
            lay = spec.AST_LAYOUT[subject]
            self.assertEqual(sum(n * p for _, n, p in lay["part1"]), lay["part_points"][0])
            self.assertEqual(sum(p for _, p in spec.AST_MIXED[doc_id]), lay["part_points"][1], doc_id)
            self.assertEqual(sum(p for _, _, p in spec.expected_ast_items(doc_id)), 100)
            nos = [n for g in lay["groups"] for n in g]
            self.assertEqual(nos, [n for n, _, _ in spec.expected_ast_items(doc_id)][-6:])

    def test_parse_id(self):
        self.assertEqual(spec.parse_id("ast-matha-111"), ("ast_math_a", 111))
        self.assertEqual(spec.parse_id("gsat-math-110"), ("math", 110))
        for bad in ("ast-math-111", "ast-110", "gsat-mathc-115", "ast-matha-111\n", None):
            self.assertIsNone(spec.parse_id(bad))

    def test_same_lists_as_typescript(self):
        def ts_list(name):
            body = re.search(rf"export const {name} = \[(.*?)\]", TS, re.S).group(1)
            return re.findall(r"^\s*'([a-z0-9_]+)'|'([a-z0-9_]+)'", re.sub(r"//.*", "", body), re.M)
        flat = lambda name: [a or b for a, b in ts_list(name)]  # noqa: E731
        self.assertEqual(flat("MATH_UNITS"), list(spec.UNITS))
        self.assertEqual(flat("MATH_GRADE12_UNITS"), list(spec.GRADE12_UNITS))
        self.assertEqual(set(flat("MATH_SUBJECTS")), set(spec.SUBJECTS))
        for subject in spec.AST_SUBJECTS:
            body = re.search(rf"^  {subject}: \[(.*?)\]", TS, re.M).group(1)
            self.assertEqual(set(re.findall(r"'(\w+)'", body)), set(spec.UNITS_OUT_OF_SCOPE[subject]))
            self.assertIn(f"{subject}: '{spec.SUBJECTS[subject]['label']}'", TS)

    def test_units_documented(self):
        doc = (ROOT / "docs" / "math-exam-json-schema.md").read_text(encoding="utf-8")
        for u in spec.UNITS:
            self.assertIn(f"| `{u}` |", doc)


class AstValidatorTest(unittest.TestCase):
    def test_well_formed_papers_pass(self):
        for doc_id in spec.AST_MIXED:
            self.assertEqual(errors(make_paper(doc_id)), [], doc_id)

    def check(self, doc, pattern):
        got = errors(doc)
        self.assertTrue(any(re.search(pattern, e) for e in got), got)

    def test_structure_mistakes_are_reported(self):
        d = make_paper("ast-matha-115")
        d["time_minutes"] = 100
        self.check(d, "time_minutes 應為 80")
        d = make_paper("ast-matha-115")
        item(d, 12)["points"], item(d, 13)["points"] = 4, 2  # 合計不變，逐題比對才抓得到
        self.check(d, "第12題: 題號／題型／配分")
        d = make_paper("ast-mathb-115")
        d["sections"][1]["groups"].pop()
        self.check(d, "題數 17 ≠ 題本 18")
        d = make_paper("ast-matha-115")
        d["exam"] = "gsat"
        self.check(d, "exam 與 id 不符")

    def test_mathb_starts_in_114_and_unregistered_year(self):
        d = make_paper("ast-mathb-114")
        d.update(id="ast-mathb-113", year=113)
        self.check(d, "沒有 113 學年度的數學乙")
        d.update(id="ast-mathb-116", year=116)
        self.check(d, "AST_MIXED 還沒有這份卷子")

    def test_units_follow_the_paper_scope(self):
        d = make_paper("ast-mathb-115")
        item(d, 1)["tags"]["units"] = ["geometric_dist"]
        self.check(d, "幾何分布（D-12甲-2）只在數學甲")
        d = make_paper("ast-matha-115")
        item(d, 1)["tags"]["units"] = ["linear_programming"]
        self.check(d, "只在數學乙")
        item(d, 1)["tags"]["units"] = []
        self.check(d, "沒有 tags.units")

    def test_grade12_units_are_not_for_gsat(self):
        d = json.loads((ROOT / "data/exams/parsed-math/gsat-matha-115.json").read_text(encoding="utf-8"))
        self.assertEqual(errors(d), [])
        item(d, 1)["tags"]["units"] = ["derivatives"]
        self.check(d, "12 年級單元只用於分科測驗")

    def test_single_cell_official_label(self):
        d = make_paper("ast-matha-111")
        item(d, 12)["fill"]["official_cells"] = ["12"]
        self.assertEqual(errors(d), [])
        item(d, 12)["fill"]["official_cells"] = ["14"]
        self.check(d, "official_cells 只用於")
        d = make_paper("ast-matha-111")
        fill = item(d, 9)["fill"]
        fill.update(cells=["9-1", "9-2"], template="[[9-1]][[9-2]]", answer_cells={"9-1": "1", "9-2": "4"},
                    answer_latex="14", official_cells=["9"])
        self.check(d, "official_cells 只用於")

    def test_unfinished_skeleton_is_rejected(self):
        d = make_paper("ast-matha-115")
        item(d, 13)["constructed"]["has_drawing"] = None
        self.check(d, "has_drawing 應為")
        d = make_paper("ast-matha-115")
        item(d, 1)["stem"] = "[[IMG media/image6.png]]如圖"
        self.check(d, "不合法的標記")
        d = make_paper("ast-matha-115")
        item(d, 9)["fill"]["template"] = "[[?]]"
        self.check(d, "template 的格子與 cells 不一致")
        d = make_paper("ast-matha-115")
        del item(d, 1)["options"]["5"]
        self.check(d, "應有 5 個選項")

    def test_repo_ast_papers_pass(self):
        for p in sorted((ROOT / "data/exams/parsed-math").glob("ast-*.json")):
            self.assertEqual(vme.validate(str(p), []).errors, [], p.name)


class AstBuilderTest(unittest.TestCase):
    def test_boxes_to_fill(self):
        self.assertEqual(bme.boxes_to_fill("距離為$[[BOX ]]$。"), ("距離為[[FILL]]。", "[[?]]"))
        self.assertEqual(bme.boxes_to_fill("則$a=[[BOX ]]$，$b=[[BOX ]]$。"), ("則[[FILL]]。", "a=[[?]]，b=[[?]]"))
        self.assertEqual(bme.boxes_to_fill("沒有格子$x$"), ("沒有格子$x$", None))

    def test_apply_cell_template(self):
        it = {"no": 15, "fill": {"cells": ["15-1", "15-2"], "answer_cells": {"15-1": "6", "15-2": "6"}}}
        bme.apply_cell_template(it, r"\frac{\sqrt{[[15-1]]}}{[[15-2]]}")
        self.assertEqual(it["fill"]["answer_latex"], r"\frac{\sqrt{6}}{6}")
        with self.assertRaises(ValueError):
            bme.apply_cell_template(it, "[[15-1]]")

    def test_points_tag_before_a_note(self):
        m = bme.AST_TAG_RX.search("皆為$60^{\\circ}$。（非選擇題，4分） （註：令夾角為$\\alpha$）")
        self.assertEqual((m.group(1), m.group(2)), ("非選擇題", "4"))
        self.assertTrue(bme.PAGE_NOTE_RX.fullmatch("[[TXBX 背面還有試題]]"))
        self.assertFalse(bme.PAGE_NOTE_RX.fullmatch("[[TXBX A | B | C]]"))

    def test_structure_check(self):
        d = make_paper("ast-mathb-115")
        bme.check_ast_structure(d)
        bad = copy.deepcopy(d)
        item(bad, 14)["points"] = 6
        with self.assertRaises(ValueError):
            bme.check_ast_structure(bad)

    def test_mtextra_arrow_in_eq_field(self):
        arrow = dd.sym_char("MT Extra", "0086")
        self.assertEqual(dd.field_to_text(rf" EQ \o(\s\up 9({arrow}),AQ)", "", []), r"$\overrightarrow{AQ}$")


class AstSourcesTest(unittest.TestCase):
    def test_list_titles(self):
        self.assertEqual(fcm.ast_exam_of("115學年度分科測驗－數學甲"), "ast-matha")
        self.assertEqual(fcm.ast_exam_of("114學年度分科測驗－數學乙"), "ast-mathb")
        self.assertEqual(fcm.ast_exam_of("110學年度指定科目考試－數學甲"), "ast-matha")
        for other in ("109學年度指定科目考試（補考）－數學甲", "115學年度分科測驗－物理", "115學年度分科測驗－公民與社會"):
            self.assertIsNone(fcm.ast_exam_of(other))

    def test_manifest_has_every_registered_paper(self):
        items = json.loads((ROOT / "data/exams/math-manifest.json").read_text(encoding="utf-8"))["items"]
        for doc_id in spec.AST_MIXED:
            exam, year = doc_id.rsplit("-", 1)
            subs = {it["subkind"] for it in items if it["exam"] == exam and it["year"] == int(year)}
            self.assertLessEqual({"paper", "paper_word", "answer", "answer_sheet", "scoring"}, subs, doc_id)
        for it in items:  # 評分原則只列網址，不得轉載
            if it["exam"].startswith("ast-") and it["subkind"] == "scoring":
                self.assertIs(it.get("republish"), False)
                self.assertIsNone(it.get("sha256"))

    def test_stats_sheets(self):
        self.assertEqual(mms.SOURCES["ast_math_a"], ("ast-matha", "數學甲"))
        self.assertEqual(mms.SOURCES["ast_math_b"], ("ast-matha", "數學乙"))


if __name__ == "__main__":
    unittest.main()
