# -*- coding: utf-8 -*-
"""英文詳解的檢查程式與解題卷（tools/validate_english_solutions.py、tools/english_blind.py）。"""
import contextlib
import copy
import io
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import english_blind as blind  # noqa: E402
import english_solutions_common as c  # noqa: E402
import validate_english_solutions as v  # noqa: E402

SECRET = "機密評分文字"


def question(label, mode, answer, options=None, stem=None, **kw):
    return {"no": int(label), "label": label, "mode": mode, "stem": stem, "options": options, "answer": answer,
            "accepted_answers": None, "scoring_notes": SECRET, "stats": {"correct_rate": 0.4321}, "tags": {"key_phrase": "隱藏標註"}, **kw}


def group(questions, passage=None, bank=None, parts=None):
    return {"passage": passage, "passage_parts": parts, "figures": [], "options_bank": bank, "questions": questions}


def raw_paper():
    return {"id": "gsat-999", "title": "測試卷", "sections": [
        {"type": "vocabulary", "title": "詞彙", "instructions": None, "groups": [group([
            question("1", "single_choice", "B", {"A": "hasty", "B": "tight", "C": "routine"}, "She has a ______ schedule today.")])]},
        {"type": "word_bank", "title": "選填", "instructions": None, "groups": [group(
            [question("2", "bank_choice", "A"), question("3", "bank_choice", "C")],
            "Taking a <u>short nap</u> is [[2]] good, and it [[3]] memory.", {"A": "often", "B": "slowly", "C": "helps"})]},
        {"type": "mixed", "title": "混合", "instructions": None, "groups": [group(
            [question("4", "fill_in_blank", SECRET, stem="Fill in."),
             question("5", "multi_select", ["A", "B"], {"A": "Shop one", "B": "Shop two", "C": "Shop three"}, "Which shops?")],
            parts=[{"label": "A", "title": "Shop one", "text": "It sells old lamps."}, {"label": "B", "title": "Shop two", "text": "It sells green goods."}])]},
    ]}


def record(raw, label, answer):
    paper = c.public_paper(raw)
    sha = next(c.question_sha(g, q) for _, g, q in c.choice_questions(paper) if q["label"] == label)
    return {"official": answer, "solver_a": {"answer": answer, "sha": sha}, "solver_b": {"answer": answer, "sha": sha}, "status": "passed", "note": None}


def solutions(raw):
    def item(label, answer, skill, evidence, wrong):
        return {"label": label, "skill": skill, "tested": "看前後文的線索判斷要選哪個字", "evidence": evidence,
                "reason": "這一句的前後文說得很清楚，所以只有這個選項的意思放進去才通順。",
                "wrong_options": [{"options": o, "why": why} for o, why in wrong], "check": record(raw, label, answer), "flags": []}

    def ev(where, quote, option=None):
        return {"where": where, "quote": quote, "option": option, "note": "這句話就是判斷的線索。"}
    return {"schema": v.SCHEMA, "paper_id": "gsat-999", "status": "complete", "items": [
        item("1", "B", "word_meaning", [ev("stem", "schedule today")], [(["A"], "hasty 是匆促的，不能拿來形容行程很滿。"), (["C"], "routine 是例行的，意思和這一句不合。")]),
        item("2", "A", "discourse", [ev("passage", "Taking a short nap is [[2]] good")], [(["B", "C"], "一個是方式、一個是動詞，都不能放在這個位置。")]),
        item("3", "C", "grammar", [ev("passage", "it [[3]] memory")], [(["A", "B"], "這兩個都是副詞，但是這一格缺少動詞。")]),
        item("5", "AB", "application", [ev("part:A", "It sells old lamps.", "A"), ev("part:B", "sells green goods", "B")], [(["C"], "第三家店沒有賣題目要的任何一樣東西。")]),
    ]}


class ValidateTest(unittest.TestCase):
    def setUp(self):
        self.raw = raw_paper()
        self.sols = solutions(self.raw)

    def errors(self, require=False):
        return v.validate_data(self.sols, self.raw, v.Report("t"), require).errors

    def assertError(self, pattern):
        self.assertRegex("\n".join(self.errors()), pattern)

    def test_complete_file_passes(self):
        self.assertEqual(self.errors(require=True), [])

    def test_quote_must_be_verbatim(self):
        for quote, pattern in [("schedule Today", "一字不差"), ("chedule today", "切斷了單字"), (" schedule today", "前後不能有空白"), ("today", "至少兩個")]:
            with self.subTest(quote=quote):
                self.sols["items"][0]["evidence"][0]["quote"] = quote
                self.assertError(pattern)

    def test_quote_from_another_question_is_rejected(self):
        self.sols["items"][0]["evidence"][0].update(where="passage", quote="Taking a short nap")
        self.assertError("where 這一題沒有")

    def test_every_wrong_option_exactly_once(self):
        wrong = self.sols["items"][0]["wrong_options"]
        saved = copy.deepcopy(wrong)
        wrong.pop()
        self.assertError("應該剛好說明 \\['A', 'C'\\]")
        wrong[:] = saved + [{"options": ["A"], "why": "這一行又把第一個選項說明了一次。"}]
        self.assertError("重複說明")
        wrong[:] = [{"options": ["A", "C"], "why": "兩個選項寫在同一行裡面，單選題不行。"}]
        self.assertError("各寫一行")

    def test_multi_select_needs_evidence_for_each_answer(self):
        self.sols["items"][3]["evidence"].pop()
        self.assertError("每個正確選項都要有自己的證據.*'B'")

    def test_missing_question_fails_when_complete(self):
        self.sols["items"].pop(1)
        self.assertError("缺 1 題：2")
        self.sols["status"] = "partial"
        self.assertEqual(self.errors(), [])
        self.assertIn("必須全部完成", "\n".join(self.errors(require=True)))

    def test_open_questions_are_not_allowed(self):
        self.sols["items"].insert(3, {**copy.deepcopy(self.sols["items"][3]), "label": "4"})
        self.assertError("第 4 題是非選擇題")

    def test_changed_question_text_invalidates_the_solve(self):
        self.raw["sections"][0]["groups"][0]["questions"][0]["options"]["C"] = "lazy"
        self.assertError("第 1 題：check.solver_a 解的是舊的題目文字")

    def test_second_solver_required(self):
        self.sols["items"][0]["check"]["solver_b"] = None
        self.assertError("兩位解題者都要有結果")

    def test_disagreement_cannot_pass(self):
        self.sols["items"][0]["check"]["solver_b"]["answer"] = "C"
        self.assertError("status 不能是 passed")

    def test_wording(self):
        item = self.sols["items"][0]
        for text, pattern in [("這是評分標準裡寫的理由，所以要選這個選項才對。", "不能給學生看"), ("这个选项放进去才通順，其他選項都不通順，所以選它。", "簡體字"),
                              ("這一句的前後文說得很清楚，所以要選 <b>tight</b> 才對。", "純文字")]:
            with self.subTest(text=text):
                item["reason"] = text
                self.assertError(pattern)

    def test_bank_items_do_not_give_away_other_blanks(self):
        self.sols["items"][1]["wrong_options"][0]["why"] = "這個選項是第 3 題的答案，所以不能選。"
        self.assertError("不要說出別格的答案")

    def test_accepted_option_is_not_wrong(self):
        q = self.raw["sections"][0]["groups"][0]["questions"][0]
        q["accepted_answers"] = ["A"]
        self.sols["items"][0]["wrong_options"].pop(0)
        self.assertEqual(self.errors(), [])

    def test_real_files(self):
        self.assertEqual(v.main(["--all", "-q"]), 0)


class BlindTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.saved = c.PARSED, c.SOLS
        self.addCleanup(lambda: (setattr(c, "PARSED", self.saved[0]), setattr(c, "SOLS", self.saved[1])))
        c.PARSED, c.SOLS = self.dir.name, os.path.join(self.dir.name, "sols")
        os.mkdir(c.SOLS)
        self.write(os.path.join(c.PARSED, "gsat-999.json"), raw_paper())
        self.answers = os.path.join(self.dir.name, "a.json")

    def write(self, path, data):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)

    def run_cmd(self, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = blind.main(list(args))
        return code, out.getvalue()

    def solve(self, **answers):
        data = c.load_json(self.answers)
        for label, a in answers.items():
            data["answers"][label.strip("q")]["answer"] = a
        self.write(self.answers, data)

    def test_sheet_hides_keys(self):
        _, sheet = self.run_cmd("sheet", "gsat-999", "--template", self.answers)
        self.assertIn("(B) tight", sheet)
        for hidden in (SECRET, "0.4321", "隱藏標註", "Fill in."):
            self.assertNotIn(hidden, sheet)
        self.assertEqual({k: a["answer"] for k, a in c.load_json(self.answers)["answers"].items()}, {"1": "", "2": "", "3": "", "5": ""})

    def test_compare_names_only_the_question_until_show(self):
        self.run_cmd("sheet", "gsat-999", "--template", self.answers)
        self.solve(q1="A", q2="A", q5="ba")
        code, out = self.run_cmd("compare", "gsat-999", self.answers)
        self.assertEqual(code, 1)
        self.assertIn("相同 2 題，不同 1 題，沒作答 1 題", out)
        self.assertNotIn("官方 B", out)
        self.assertIn("官方 B", self.run_cmd("compare", "gsat-999", self.answers, "--show")[1])

    def test_stale_answers_are_rejected(self):
        self.run_cmd("sheet", "gsat-999", "--template", self.answers)
        self.solve(q1="B")
        raw = raw_paper()
        raw["sections"][0]["groups"][0]["questions"][0]["stem"] = "He has a ______ schedule."
        self.write(os.path.join(c.PARSED, "gsat-999.json"), raw)
        with self.assertRaisesRegex(SystemExit, "改過"):
            self.run_cmd("compare", "gsat-999", self.answers)

    def test_record_passes_only_after_both_solvers(self):
        sols = solutions(raw_paper())
        for x in sols["items"]:
            x["check"] = {"official": None, "solver_a": None, "solver_b": None, "status": "pending", "note": None}
        path = os.path.join(c.SOLS, "gsat-999.json")
        self.write(path, sols)
        self.run_cmd("sheet", "gsat-999", "--template", self.answers)
        self.solve(q1="B", q2="A", q3="C", q5="AB")
        self.run_cmd("record", "gsat-999", "a", self.answers)
        self.assertEqual({x["check"]["status"] for x in c.load_json(path)["items"]}, {"pending"})
        self.solve(q1="A")
        self.run_cmd("record", "gsat-999", "b", self.answers)
        self.assertEqual([x["check"]["status"] for x in c.load_json(path)["items"]], ["pending", "passed", "passed", "passed"])


if __name__ == "__main__":
    unittest.main()
