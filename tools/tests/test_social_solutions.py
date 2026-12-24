"""社會科詳解檢查程式的測試，並檢查 docs/social-solutions-guide.md 的範例。只用標準函式庫。

執行：python3 -m unittest tools/tests/test_social_solutions.py
"""
import contextlib
import copy
import datetime as dt
import io
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

TOOLS = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(TOOLS))

import validate_social_solutions as val  # noqa: E402

TODAY = dt.date(2026, 12, 24)
UNITS = val.load_units()
GUIDE = (TOOLS.parent / "docs" / "social-solutions-guide.md").read_text(encoding="utf-8")
EXAMPLES = {(pid, int(no)): json.loads(body) for pid, no, body in
            re.findall(r"<!-- example: (\S+) (\d+) -->\n```json\n(.*?)\n```", GUIDE, re.S)}


def paper(pid):
    return json.loads((Path(val.PARSED) / f"{pid}.json").read_text(encoding="utf-8"))


PAPERS = {pid: paper(pid) for pid in {p for p, _ in EXAMPLES}}


def run(items, pid="gsat-social-115", status="partial", **kw):
    r = val.Report(pid)
    d = {"schema": val.SCHEMA, "paper_id": pid, "status": status, "items": items}
    kw.setdefault("today", TODAY)
    return val.validate_data(d, PAPERS[pid], UNITS, r, **kw)


class UnitsTest(unittest.TestCase):
    def test_list(self):
        data = json.loads(Path(val.UNITS).read_text(encoding="utf-8"))["units"]
        self.assertEqual(len({u["id"] for u in data}), len(data))
        self.assertEqual({u["subject"] for u in data}, val.SUBJECTS)
        prefix = {"history": "his", "geography": "geo", "civics": "civ"}
        for u in data:
            self.assertRegex(u["id"], rf"^{prefix[u['subject']]}\.[A-Z][a-z]?(-4)?$")
            self.assertEqual(u["stage"], "junior" if u["id"].endswith("-4") else "senior")
            self.assertIn(f"| `{u['id']}` | {u['theme']}{'（國中）' if u['stage'] == 'junior' else ''} | {u['name']} |", GUIDE)


class GuideTest(unittest.TestCase):
    def test_two_examples_per_subject(self):
        kinds = sorted((x["subject"], x["type"]) for x in EXAMPLES.values())
        self.assertEqual(kinds, [(s, t) for s in sorted(val.SUBJECTS) for t in ("constructed", "single")])

    def test_examples_valid(self):
        for (pid, no), x in EXAMPLES.items():
            with self.subTest(pid=pid, no=no):
                self.assertEqual(x["no"], no)
                self.assertEqual(run([x], pid).errors, [])

    def test_examples_match_files(self):
        for (pid, no), x in EXAMPLES.items():
            items = json.loads((Path(val.SOLS) / f"{pid}.json").read_text(encoding="utf-8"))["items"]
            with self.subTest(pid=pid, no=no):
                self.assertEqual(x, next(i for i in items if i["no"] == no))


class ValidatorTest(unittest.TestCase):
    def bad(self, no, change, expect, **kw):
        x = copy.deepcopy(EXAMPLES[("gsat-social-115", no)])
        change(x)
        errors = run([x], **kw).errors
        self.assertTrue(any(expect in e for e in errors), f"{expect!r} 不在 {errors}")

    def test_single(self):
        self.bad(8, lambda x: x.pop("takeaway"), "缺欄位")
        self.bad(8, lambda x: x.update(extra=1), "多出欄位")
        self.bad(8, lambda x: x.update(subject="civics"), "subject")
        self.bad(8, lambda x: x.update(units=["his.Zz"]), "social-units.json")
        self.bad(8, lambda x: x.update(units=["geo.Ac"]), "主要單元")
        self.bad(8, lambda x: x.update(answer_display="B"), "answer_display 應為 A")
        self.bad(8, lambda x: x["wrong_options"].pop(), "應該剛好說明")
        self.bad(8, lambda x: x["wrong_options"][0].update(option="A"), "應該剛好說明")
        self.bad(8, lambda x: x["wrong_options"][0].update(why="不對"), "太短")
        self.bad(8, lambda x: x["reading"].pop(), "沒有說明怎麼讀 ['item.t1']")
        self.bad(8, lambda x: x["reading"][0].update(ref="group.t1"), "ref 'group.t1' 不對")
        self.bad(8, lambda x: x.update(reasoning=x["reasoning"][:1]), "至少兩步")
        self.bad(8, lambda x: x.update(self_check=["有沒有看清楚題目的要求？"]), "self_check 是 []")

    def test_text_rules(self):
        self.bad(8, lambda x: x.update(takeaway="根據大考中心公布的說明，這一題要這樣判斷。"), "禁止字詞")
        self.bad(8, lambda x: x.update(takeaway="看表格時要<b>先看單位</b>，再看變化的方向。"), "純文字")
        self.bad(8, lambda x: x.update(common_mistake="這題很多考生會誤選 D，因為沒有看清楚表格。"), "選項分析")

    def test_wrong_types_do_not_crash(self):
        for key in EXAMPLES[("gsat-social-115", 46)]:
            for value in (None, 1, "x", [1], {"a": 1}, [[]]):
                for no in (8, 46):
                    x = copy.deepcopy(EXAMPLES[("gsat-social-115", no)])
                    x[key] = value
                    with self.subTest(key=key, value=value):
                        run([x])

    def test_nested_wrong_types_are_errors(self):
        self.bad(46, lambda x: x["model_answer"]["parts"][1].update(limit=[30]), "型別不對")
        self.bad(8, lambda x: x["check"].update(status=[]), "型別不對")
        self.bad(8, lambda x: x["check"].update(solver_a=["A"]), "型別不對")

    def test_constructed(self):
        part = lambda x, k: x["model_answer"]["parts"][k]  # noqa: E731
        self.bad(46, lambda x: part(x, 1).update(text="兩" * 31), "超過 30 字")
        self.bad(46, lambda x: part(x, 1).update(limit=None), "沒有寫在任何一格")
        self.bad(46, lambda x: part(x, 1).update(limit=50), "題目沒有「50字內」")
        self.bad(46, lambda x: part(x, 1).update(points=1), "配分合計 3")
        self.bad(46, lambda x: part(x, 0).update(text="亞歷山大東征"), "不在作答表格")
        self.bad(46, lambda x: part(x, 0).update(kind="text"), "kind 是 choice")
        self.bad(46, lambda x: x["wrong_options"].pop(), "應該剛好說明")
        self.bad(46, lambda x: x.update(self_check=x["self_check"][:1]), "至少兩點")
        self.bad(54, lambda x: x.update(model_answer=None), "應該是物件")

    def test_drawing(self):
        x = copy.deepcopy(EXAMPLES[("gsat-social-115", 54)])
        x["no"] = 63
        self.assertTrue(any("drawing" in e for e in run([x]).errors))

    def test_check(self):
        def ck(**kw):
            return lambda x: x["check"].update(kw)
        self.bad(8, ck(official="B"), "check.official")
        self.bad(8, ck(solver_b=None), "兩位解題者都要有結果")
        self.bad(8, ck(status="passed", solver_b="B"), "status 不能是 passed")
        self.bad(8, ck(status="pending", solver_b="B"), "flags 要說明")
        self.bad(8, ck(status="resolved", solver_b="B"), "flags 要有一筆 resolved")
        self.bad(46, ck(official="勾選第二項"), "check.official")
        self.bad(8, lambda x: (x["check"].update(solver_b="A", status="passed"),
                               x["flags"].append({"severity": "needs_check", "detail": "年代還沒有查證完成"})), "status 應為 pending")
        x = copy.deepcopy(EXAMPLES[("gsat-social-115", 8)])
        x["check"].update(solver_b="B", status="resolved")
        x["flags"] = [{"severity": "resolved", "detail": "第二位看錯1742年的數字，重看表格後同意A。"}]
        self.assertEqual(run([x]).errors, [])

    def test_time_sensitive(self):
        fact = {"claim": "某國不是某組織的會員國", "as_of": "2026-01-01", "review_by": "2026-12-01", "source": "該組織官方網站"}
        x = copy.deepcopy(EXAMPLES[("gsat-social-115", 8)])
        x["time_sensitive"] = [fact]
        r = run([x])
        self.assertEqual(r.errors, [])
        self.assertTrue(any("已到期" in w for w in r.warnings))
        self.assertTrue(any("已到期" in e for e in run([x], fail_overdue=True).errors))
        for change, expect in (({"review_by": "2029-01-01"}, "兩年之內"), ({"as_of": "2027-01-01", "review_by": "2027-06-01"}, "在未來"),
                               ({"as_of": "2026-02-30"}, "YYYY-MM-DD"), ({"source": ""}, "空白")):
            self.bad(8, lambda y, c=change: y.update(time_sensitive=[{**fact, **c}]), expect)

    def test_file_status(self):
        a, b = EXAMPLES[("gsat-social-115", 8)], EXAMPLES[("gsat-social-115", 20)]
        self.assertTrue(any("重複" in e for e in run([a, a]).errors))
        self.assertTrue(any("排列" in e for e in run([b, a]).errors))
        self.assertTrue(any("不在試題" in e for e in run([{"no": 99}, 3]).errors))
        self.assertTrue(any("缺 63 題" in w for w in run([a, b]).warnings))
        pending = copy.deepcopy(a)
        pending["check"].update(solver_b=None, status="pending")
        errors = run([pending, b], status="complete").errors
        self.assertTrue(any("缺 63 題" in e for e in errors))
        self.assertTrue(any("pending" in e for e in errors))

    def test_main(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(val, "SOLS", tmp):
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(val.main(["--all"]), 0)
                self.assertEqual(val.main(["--all", "--require-complete"]), 1)
                f = Path(tmp) / "gsat-social-115.json"
                f.write_text("{", encoding="utf-8")
                self.assertEqual(val.main(["--all"]), 1)
                f.write_text(json.dumps({"schema": val.SCHEMA, "paper_id": "gsat-social-115", "status": "partial",
                                         "items": [EXAMPLES[("gsat-social-115", 8)]]}), encoding="utf-8")
                self.assertEqual(val.main(["--all"]), 0)


if __name__ == "__main__":
    unittest.main()
