"""指定科目考試 數學甲、數學乙（ast-math{a,b}-101…110）的格式、建檔、逐卷工具與登記測試。

執行：python3 -m unittest tools/tests/test_math_ast_old.py
"""
import contextlib
import io
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

TOOLS = Path(__file__).resolve().parent.parent
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))

import ast_old_math as aom  # noqa: E402
import build_math_exam as bme  # noqa: E402
import fetch_ceec_math as fcm  # noqa: E402
import math_exam_spec as spec  # noqa: E402
import merge_math_stats as mms  # noqa: E402
import validate_math_exam as vme  # noqa: E402
import validate_math_solutions as vms  # noqa: E402

A107 = "ast-matha-107"


def make_old_paper(doc_id):
    """依登記的卷面結構造一份內容是假的、格式正確的卷子（107 數學甲也填了答案，等於兩位解題者一致之後）。"""
    subject, year = spec.parse_id(doc_id)
    lay = spec.AST_OLD_LAYOUT[doc_id]
    row = lay["rows"][0]
    n_rows, n_fill = lay["rows"][1] - row + 1, lay["fill"][0]
    sections = [{"id": f"s{i}", "type": t, "title": t, "instructions": None, "points_total": 0, "groups": []}
                for i, t in enumerate(("single", "multi", "fill", "constructed"), 1)]
    fills = 0
    for no, label, typ, pts in spec.expected_ast_old_items(doc_id):
        it = {"no": no, "label": label, "type": typ, "stem": "求$x$。", "options": None, "answer": None, "points": pts,
              "figures": [], "tables": [], "tags": {"units": ["polynomial"]}, "syllabus": {"scope": "in", "reason": None}}
        sec = next(s for s in sections if s["type"] == typ)
        sec["points_total"] += pts
        big = label[0] if typ == "constructed" else None
        if big is None or not sec["groups"] or sec["groups"][-1]["group_label"] != big:
            sec["groups"].append({"id": f"{sec['id']}g{len(sec['groups']) + 1}", "group_label": big, "stem": None,
                                  "figures": [], "tables": [], "items": []})
        sec["groups"][-1]["items"].append(it)
        if typ in ("single", "multi"):
            n = lay["multi_options"] if typ == "multi" else 5
            it["options"] = {str(k): f"${k}$" for k in range(1, n + 1)}
            it["answer"] = "2" if typ == "single" else ["2", "4"]
        elif typ == "fill":
            fills += 1
            n = n_rows // n_fill + (1 if n_fill - fills < n_rows % n_fill else 0)
            it["stem"] = "則$x=$[[FILL]]。"
            it["fill"] = {}
            bme.apply_official_template(it, "".join(f"[[{row + i}]]" for i in range(n)),
                                        {str(row + i): "3" for i in range(n)})
            row += n
            alts = spec.AST_ALT_ANSWERS.get(doc_id, {}).get(label)
            if alts:
                it["fill"]["alt_answer_cells"] = [dict(zip(it["fill"]["cells"], (a[r] for r in it["fill"]["official_cells"])))
                                                  for a in alts]
        else:
            it["constructed"] = {"official_answer_stored": False, "has_drawing": False}
    sources = {"paper": "p.pdf", "answer": ["a.pdf"]}
    if doc_id in spec.AST_KEY_MISSING:
        del sources["answer"]
    return {"schema": spec.SCHEMA, "id": doc_id, "exam": "ast", "subject": subject, "era": "舊課綱", "year": year,
            "session": "regular", "title": spec.title_of(subject, year), "time_minutes": 80, "full_score": 100,
            "sources": sources, "answer_key": spec.answer_key_of(doc_id),
            "paper_layout": spec.ast_old_paper_layout(doc_id), "scoring_rules": {},
            "parts": [{"title": "第壹部分", "points": lay["part_points"][0], "instructions": None,
                       "sections": ["s1", "s2", "s3"]},
                      {"title": "第貳部分", "points": lay["part_points"][1], "instructions": None, "sections": ["s4"]}],
            "sections": sections, "reference_formulas": [],
            "extraction": {"method": "test", "issues": [], "verified_by": "visual-check"}}


def item(doc, label):
    return next(it for it in aom.items_of(doc) if it["label"] == label)


def errors(doc, draft=False):
    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / f"{doc['id']}.json"
        p.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
        return vme.validate(str(p), [], draft).errors


def unsolved(doc):
    """107 數學甲還沒解題時的樣子。"""
    for it in aom.items_of(doc):
        it["answer"] = None
        if it["type"] == "fill":
            it["fill"].update(answer_cells={}, answer_latex=None)
    return doc


def answers(doc, **over):
    out = {}
    for it in aom.items_of(doc):
        out[str(it["no"])] = "x=1" if it["type"] == "constructed" else (
            {c: "3" for c in it["fill"]["cells"]} if it["type"] == "fill" else "2" if it["type"] == "single" else ["2", "4"])
    out.update(over)
    return out


class LayoutTest(unittest.TestCase):
    def test_twenty_papers_add_up_to_100(self):
        want = [f"ast-math{s}-{y}" for s in "ab" for y in range(101, 111)]
        self.assertEqual(spec.ast_old_ids(), want)
        for doc_id in want:
            lay = spec.AST_OLD_LAYOUT[doc_id]
            items = spec.expected_ast_old_items(doc_id)
            self.assertEqual(sum(p for *_, p in items), 100, doc_id)
            self.assertEqual(sum(p for _, _, t, p in items if t == "constructed"), lay["part_points"][1], doc_id)
            # 答案卡列號接在多選題後面
            self.assertEqual(lay["rows"][0], lay["single"][0] + lay["multi"][0] + 1, doc_id)
            self.assertGreaterEqual(lay["rows"][1] - lay["rows"][0] + 1, lay["fill"][0], doc_id)

    def test_partial_credit(self):
        self.assertEqual(spec.multi_partial_scores(8, 5)[:4], [8, 4.8, 1.6, 0])
        self.assertEqual(spec.multi_partial_scores(8, 4)[:3], [8, 4, 0])
        self.assertEqual([i for i in spec.ast_old_ids() if spec.AST_OLD_LAYOUT[i]["multi_options"] != 5], ["ast-mathb-101"])

    def test_labels(self):
        self.assertEqual([x[1] for x in spec.expected_ast_old_items("ast-mathb-101")],
                         ["1", "2", "3", "4", "5", "6", "7", "A", "B", "C", "一", "二(1)", "二(2)"])

    def test_era_and_title(self):
        self.assertEqual(spec.title_of("ast_math_a", 105), "105學年度指定科目考試數學甲考科")
        self.assertEqual(spec.title_of("ast_math_a", 111), "111學年度分科測驗數學甲考科")

    def test_manifest_registers_every_paper(self):
        items = json.loads((ROOT / "data/exams/math-manifest.json").read_text(encoding="utf-8"))["items"]
        for doc_id in spec.ast_old_ids():
            exam, year = doc_id.rsplit("-", 1)
            mine = [it for it in items if it["exam"] == exam and it["year"] == int(year)]
            by = {k: [it for it in mine if it["subkind"] == k] for k in ("paper", "paper_word", "answer", "scoring")}
            for k in ("paper", "paper_word"):
                self.assertTrue(by[k] and all(it.get("sha256") for it in by[k]), (doc_id, k))
            self.assertEqual(len(by["answer"]), 1, doc_id)
            self.assertIs(bool(by["answer"][0].get("sha256")), doc_id not in spec.AST_KEY_MISSING, doc_id)
            for it in by["scoring"]:  # 非選擇題參考答案只列網址：沒有下載過，所以沒有雜湊
                self.assertFalse(it.get("sha256"), doc_id)
                self.assertIs(it.get("republish"), False)
            self.assertFalse([it for it in mine if "補考" in json.dumps(it, ensure_ascii=False)], doc_id)

    def test_list_titles_skip_makeup(self):
        self.assertEqual(fcm.ast_exam_of("109學年度指定科目考試－數學乙"), "ast-mathb")
        self.assertIsNone(fcm.ast_exam_of("109學年度指定科目考試（補考）－數學乙"))


class ValidatorTest(unittest.TestCase):
    def check(self, doc, pattern, draft=False):
        got = errors(doc, draft)
        self.assertTrue(any(re.search(pattern, e) for e in got), got)

    def test_well_formed_papers_pass(self):
        for doc_id in spec.ast_old_ids():
            self.assertEqual(errors(make_old_paper(doc_id)), [], doc_id)

    def test_structure(self):
        d = make_old_paper("ast-matha-105")
        d["era"] = "108課綱"
        self.check(d, "era 與 id 不符")
        d = make_old_paper("ast-matha-105")
        d["paper_layout"]["fill_each"] = 6
        self.check(d, "paper_layout 與")
        d = make_old_paper("ast-matha-105")
        item(d, "一(1)")["points"], item(d, "一(2)")["points"] = 5, 4
        self.check(d, r"第一\(1\)題: 題號／label／題型／配分")
        d = make_old_paper("ast-matha-105")
        item(d, "B")["fill"]["official_cells"][0] = "9"
        self.check(d, "列號應為 8–21 連號")
        d = make_old_paper("ast-matha-105")
        d["reference_formulas"] = ["$x$"]
        self.check(d, "沒有印參考公式")
        d = make_old_paper("ast-mathb-101")
        item(d, "4")["options"]["5"] = "$5$"
        self.check(d, "應有 4 個選項")
        d = make_old_paper("ast-matha-105")
        d["extraction"]["verified_by"] = None
        self.check(d, "verified_by 必填")
        self.assertEqual(errors(d, draft=True), [])

    def test_syllabus(self):
        d = make_old_paper("ast-mathb-105")
        del item(d, "1")["syllabus"]
        self.check(d, "syllabus 應為")
        d = make_old_paper("ast-mathb-105")
        item(d, "1")["syllabus"] = {"scope": "out", "reason": None}
        self.check(d, "4–80 字")
        item(d, "1")["tags"]["units"] = ["conics"]
        item(d, "1")["syllabus"]["reason"] = "二次曲線標準式只在數學甲"
        self.assertEqual(errors(d), [])
        item(d, "1")["syllabus"] = {"scope": "in", "reason": None}  # 範圍內的題目不能標範圍外的單元
        self.check(d, "單元 conics 不能用在這個考科")

    def test_word_leftovers(self):
        for bad in ("$AB^{Com}$", "$\\overrightarrow{OC1}$", "[[IMG media/image1.png]]", "則為○8。"):
            d = make_old_paper("ast-matha-104")
            item(d, "1")["stem"] = bad
            self.assertTrue(errors(d), bad)

    def test_key_missing_paper(self):
        d = unsolved(make_old_paper(A107))
        self.assertEqual(errors(d, draft=True), [])
        self.assertTrue(errors(d))
        d = make_old_paper(A107)
        d["answer_key"] = {"status": "official", "note": None}
        self.check(d, "answer_key 應為")
        d = unsolved(make_old_paper("ast-matha-106"))
        self.assertTrue(errors(d, draft=True))  # 其他卷有官方答案，草稿也要填

    def test_alternate_answers(self):
        d = make_old_paper("ast-matha-106")
        del item(d, "D")["fill"]["alt_answer_cells"]
        self.check(d, "alt_answer_cells 應為")

    def test_repo_drafts_build_from_the_same_layout(self):
        for p in sorted(Path(spec.DRAFT_DIR).glob("ast-math[ab]-???.json")):
            d = json.loads(p.read_text(encoding="utf-8"))
            self.assertEqual([(i["no"], i["label"], i["type"], i["points"]) for i in aom.items_of(d)],
                             spec.expected_ast_old_items(d["id"]), p.name)
            self.assertEqual(d["paper_layout"], spec.ast_old_paper_layout(d["id"]))
            if d["id"] in spec.AST_KEY_MISSING:
                self.assertNotIn("_fill_key", d)
                self.assertNotIn("answer", d["sources"])


class BuilderTest(unittest.TestCase):
    def test_sections(self):
        lines = ["第壹部分：選擇題（單選題、多選題及選填題共占74分）", "一、單選題（占18分）", "說明：第1題至第3題，每題有5個選項。"]
        opts = [f"({k}) 選項{k}" for k in range(1, 6)]
        for n in (1, 2, 3):
            lines += [f"{n}. 第{n}題題幹"] + opts
        lines += ["二、多選題（占32分）", "說明：第4題至第7題，每題有4個選項。"]
        for n in (4, 5, 6, 7):
            lines += [f"{n}. 第{n}題題幹"] + opts[:4]
        lines += ["三、選填題（占24分）", "說明：1.第A至C題，將答案畫記。", "2.每題完全答對給8分。"]
        lines += ["A. 則$x=$○8○9。", "B. 則$y$", "C. 則$z$", "第貳部分：非選擇題（占26分）", "說明：本部分共有二大題。",
                  "一. 試求(1)的值。（13分）", "二. 共同題幹", "(1) 甲（2分）", "(2) 乙（11分）"]
        parts, secs = bme.ast_old_sections(lines, "ast-mathb-101")
        got = [(i["no"], i["label"], i["type"], i["points"]) for s in secs for g in s["groups"] for i in g["items"]]
        self.assertEqual(got, spec.expected_ast_old_items("ast-mathb-101"))
        self.assertEqual([p["points"] for p in parts], [74, 26])
        self.assertEqual(secs[3]["groups"][1]["stem"], "共同題幹")
        self.assertEqual(len(secs[1]["groups"][0]["items"][0]["options"]), 4)
        self.assertEqual(secs[2]["groups"][0]["items"][0]["fill"]["template"].count("[["), 2)

    def test_join_letter_ops(self):
        f = bme.join_letter_ops
        self.assertEqual(f({"a": [r"\operatorname{c}\operatorname{o}\operatorname{s}\,x"]}), {"a": [r"\cos\,x"]})
        self.assertEqual(f(r"\operatorname{s}\operatorname{i}\operatorname{n}x"), r"\sin x")
        self.assertEqual(f(r"\operatorname{P}(A)"), r"\operatorname{P}(A)")

    def test_stats_sheet_alias_and_unsolved_guard(self):
        self.assertEqual(mms.SHEET_ALIASES, {"數學甲": "數甲", "數學乙": "數乙"})
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / f"{A107}.json"
            p.write_text(json.dumps(unsolved(make_old_paper(A107)), ensure_ascii=False), encoding="utf-8")
            with mock.patch.object(spec, "paper_path", return_value=str(p)), \
                    mock.patch.object(mms, "read_oa", side_effect=AssertionError("不該讀選項分析")):
                with self.assertRaisesRegex(SystemExit, "還有選擇題沒有答案"):
                    mms.merge(A107)


class DraftToolTest(unittest.TestCase):
    def templated(self, doc_id):
        """選填題還是「列號 template」的草稿。"""
        d = make_old_paper(doc_id)
        key = {}
        for it in aom.items_of(d):
            if it["type"] == "fill":
                f = it["fill"]
                key.update(zip(f["official_cells"], f["answer_cells"].values()))
                it["fill"] = {"cells": [], "official_cells": [], "answer_cells": {}, "answer_latex": None,
                              "template": "".join(f"[[{r}]]" for r in f["official_cells"])}
        if doc_id not in spec.AST_KEY_MISSING:
            d["_fill_key"] = key
        return d

    def test_fill(self):
        for doc_id in ("ast-matha-106", "ast-mathb-101"):
            d = self.templated(doc_id)
            self.assertEqual(aom.fill(d), [])
            self.assertEqual(d, make_old_paper(doc_id))
            self.assertEqual(aom.fill(d), [])  # 重跑不變
            self.assertEqual(d, make_old_paper(doc_id))

    def test_fill_can_be_redone_and_reports_what_is_left(self):
        d = self.templated("ast-mathb-101")
        item(d, "B")["fill"]["template"] = "[[?]]"
        self.assertEqual(aom.fill(d), ["B"])
        self.assertIn("_fill_key", d)
        item(d, "B")["fill"]["template"] = r"\frac{[[10]]}{[[11]]}"
        self.assertEqual(aom.fill(d), [])
        self.assertEqual(item(d, "B")["fill"]["answer_latex"], r"\frac{3}{3}")
        item(d, "B")["fill"]["template"] = "[[10]][[11]]"  # 改格式：不用原來的 _fill_key
        self.assertEqual(aom.fill(d), [])
        self.assertEqual(item(d, "B")["fill"]["answer_latex"], "33")
        item(d, "B")["fill"]["template"] = "[[10]]"
        with self.assertRaises(SystemExit):
            aom.fill(d)

    def test_fill_without_official_key(self):
        d = self.templated(A107)
        self.assertEqual(aom.fill(d), [])
        self.assertTrue(all(it["fill"]["cells"] and not it["fill"]["answer_cells"]
                            for it in aom.items_of(d) if it["type"] == "fill"))

    def test_blind_text_has_no_answers(self):
        d = make_old_paper("ast-matha-106")
        for i, it in enumerate(aom.items_of(d)):
            it["stats"] = {"P": 0.4321}
            if it["type"] == "fill":
                it["fill"]["answer_cells"] = {c: "7" for c in it["fill"]["cells"]}
                it["fill"]["answer_latex"] = "777"
        text = aom.blind(d)
        for secret in ("0.4321", "777", "answer", "['2', '4']"):
            self.assertNotIn(secret, text)
        self.assertIn("第 一(1) 題", text)

    def test_check_against_official_key(self):
        d = make_old_paper("ast-matha-106")
        cells = item(d, "D")["fill"]["cells"]
        alt = dict(item(d, "D")["fill"]["alt_answer_cells"][0])
        no = str(item(d, "D")["no"])
        lines, redo = aom.check(d, answers(d, **{no: alt}), answers(d))
        self.assertEqual(redo, [])  # 官方列的其他答案也算對
        lines, redo = aom.check(d, answers(d, **{"1": "3", no: dict.fromkeys(cells, "9")}), answers(d))
        self.assertEqual(redo, [1, int(no)])

    def test_check_fills_107_only_when_both_agree(self):
        d = unsolved(make_old_paper(A107))
        _, redo = aom.check(d, answers(d), answers(d, **{"2": "5"}), do_fill=True)
        self.assertEqual(redo, [2])
        self.assertIsNone(item(d, "2")["answer"])
        self.assertEqual(item(d, "1")["answer"], "2")
        _, redo = aom.check(d, answers(d), answers(d), do_fill=True)
        self.assertEqual((redo, d), ([], make_old_paper(A107)))

    def test_solver_file_mistakes(self):
        d = make_old_paper("ast-mathb-101")
        with tempfile.TemporaryDirectory() as td:
            def write(ans, who="a", pid=None):
                (Path(td) / f"{d['id']}.solver-a.json").write_text(json.dumps(
                    {"paper_id": pid or d["id"], "solver": who, "answers": ans}), encoding="utf-8")
            self.assertIsNone(aom.load_solver(td, d, "a"))
            write(answers(d))
            self.assertEqual(aom.load_solver(td, d, "a"), answers(d))
            write(answers(d), who="b")
            self.assertRaises(SystemExit, aom.load_solver, td, d, "a")
            for no, bad in (("1", ["2"]), ("4", "24"), ("4", ["5"]), ("8", "33"), ("11", "")):
                write(answers(d, **{no: bad}))
                with self.assertRaisesRegex(SystemExit, f"no {no}"):
                    aom.load_solver(td, d, "a")
            short = answers(d)
            del short["3"]
            write(short)
            with self.assertRaisesRegex(SystemExit, "缺 no 3"):
                aom.load_solver(td, d, "a")

    def test_multi_basis_is_score_rate(self):
        self.assertEqual([aom.basis_of(k, p) for k, p in (("multi", 0.5), ("multi", None), ("single", 0.5), ("fill", 0.5), ("constructed", None))],
                         ["官方得分率（多選）", "本站估計", "官方答對率", "官方答對率", "本站估計"])

    def test_solution_skeleton_and_validator(self):
        for doc_id, official in (("ast-matha-106", "2"), (A107, None)):
            d = make_old_paper(doc_id)
            item(d, "1")["stats"] = {"P": 0.45}
            sol = aom.solution_skeleton(d, answers(d), answers(d))
            first = sol["items"][0]
            self.assertEqual(first["check"], {"official": official, "solver_a": "2", "solver_b": "2", "agree": True})
            self.assertEqual(first["difficulty"], {"level": "進階練習", "official_p": 0.45, "basis": "官方答對率"})
            self.assertIsNone(sol["items"][-1]["check"]["agree"])  # 非選擇題要人看
            for x, it in zip(sol["items"], aom.items_of(d)):
                x.update(unit="多項式", answer_display="$1$", solution_md="**解題關鍵**：甲\n\n**詳解**\n\n"
                         + "".join(f"({k})" for k in it["options"] or {}) + "\n\n**答案**：乙\n\n**評分重點**：丙")
                x["check"]["agree"] = True
                x["difficulty"]["level"] = "進階練習"
            with tempfile.TemporaryDirectory() as td, mock.patch.object(spec, "DRAFT_DIR", td):
                for name, doc in ((f"{doc_id}.json", d), (f"{doc_id}.solution.json", sol)):
                    (Path(td) / name).write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
                path = str(Path(td) / f"{doc_id}.solution.json")
                self.assertEqual(vms.validate(path, []).errors, [])
                sol["items"][0]["difficulty"]["basis"] = "官方得分率（多選）"
                Path(path).write_text(json.dumps(sol, ensure_ascii=False), encoding="utf-8")
                self.assertIn("basis 應為「官方答對率」", "".join(vms.validate(path, []).errors))
                sol["items"][0]["difficulty"]["basis"] = "官方答對率"
                sol["items"][0]["curriculum_108"] = {"gsat_scope": "in", "outside_topic": None}
                Path(path).write_text(json.dumps(sol, ensure_ascii=False), encoding="utf-8")
                self.assertTrue(vms.validate(path, []).errors)

    def test_publish_refuses_unfinished_draft(self):
        d = unsolved(make_old_paper(A107))
        with tempfile.TemporaryDirectory() as td:
            (Path(td) / f"{A107}.json").write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
            (Path(td) / f"{A107}.solution.json").write_text('{"items": []}', encoding="utf-8")
            with self.assertRaisesRegex(SystemExit, "解題者 A、解題者 B、答案、統計"):
                aom.publish(A107, td)
            with self.assertRaisesRegex(SystemExit, "正式的草稿資料夾"):
                aom.main(["--dir", td, "publish", A107])

    def test_status_lists_every_paper(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            aom.main(["status"])
        self.assertEqual(len(out.getvalue().splitlines()), 20)


if __name__ == "__main__":
    unittest.main()
