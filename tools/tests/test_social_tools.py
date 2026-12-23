"""社會科試題工具的測試：匯入的文字處理、validator 抓不抓得到錯。只用標準函式庫。

執行：python3 -m unittest tools/tests/test_social_tools.py
"""
import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

TOOLS = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(TOOLS))

import import_social_exam as imp  # noqa: E402
import validate_social_exam as val  # noqa: E402

PARSED = Path(val.PARSED)


class ImportTextTest(unittest.TestCase):
    def test_clean_text(self):
        self.assertEqual(imp.clean_text("2024 年，台積電 IC 設計（3 分）\n"), "2024年，台積電IC設計（3分）")
        self.assertEqual(imp.clean_text("the United States"), "the United States")

    def test_stem_points(self):
        self.assertEqual(imp.stem_points("寫出論據（1分），並說明（2分，40字內）。"), 3)
        self.assertEqual(imp.stem_points("為何？（3分，25字內）【左欄勾錯不計分】"), 3)
        self.assertEqual(imp.stem_points("沒有配分"), 0)

    def test_captions_and_reindex(self):
        text, caps = imp.split_markers("如表3。\n表3\n[[TABLE:2]]\n[[FIG:2]]")
        self.assertEqual((text, caps), ("如表3。\n[[TABLE:2]]\n[[FIG:2]]", {2: "表3"}))
        out, tables, figs = imp.reindex(text, ["共用", "自己的"], ["a", "b"])
        self.assertEqual(out, "如表3。\n[[TABLE:1]]\n[[FIG:1]]")
        self.assertEqual((tables, figs), ([(2, "自己的")], ["b"]))
        with self.assertRaises(SystemExit):
            imp.reindex("[[FIG:3]]", [], ["a"])

    def test_answer_file(self):
        text = "題號 答案 題號 答案\n 1   B   21   ／\n 2   C   22   A\n"
        want = {1: "B", 2: "C", 21: "／", 22: "A"}
        self.assertEqual(imp.parse_answers(text), want)
        self.assertEqual(val.parse_answers(text), want)
        with self.assertRaises(SystemExit):
            imp.parse_answers("1 B\n1 C")


class ConfigSyncTest(unittest.TestCase):
    """只改 parsed-social 沒改 tools/social_import 的話，重跑匯入會把修正蓋掉。"""

    def test_config_matches_output(self):
        config = Path(imp.CONFIG)
        figs = json.loads((config / "figures.json").read_text(encoding="utf-8"))["figures"]
        papers = json.loads((config / "papers.json").read_text(encoding="utf-8"))
        seen = set()
        for year in papers["years"]:
            paper = json.loads((PARSED / f"gsat-social-{year}.json").read_text(encoding="utf-8"))
            self.assertEqual(paper["extraction"]["corrections"], papers["corrections"].get(year, []))
            for fig in imp.all_figures(paper):
                key = f"{year}-{fig['id'][1:]}"
                key = key if key in figs else f"{key[:-1]}#{key[-1].upper()}"
                cfg = figs[key]
                seen.add(key)
                self.assertEqual((fig["alt"], fig["label"], fig["source"]["bbox_pt"]), (cfg["alt"], cfg["label"], cfg["bbox_pt"]), key)
                self.assertEqual(fig.get("removed", False), cfg.get("removed", False), key)
        self.assertEqual(seen, set(figs))


class ValidateTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.keys = json.loads(Path(val.KEYS).read_text(encoding="utf-8"))["keys"]
        cls.good = json.loads((PARSED / "gsat-social-115.json").read_text(encoding="utf-8"))

    def errors(self, change=lambda paper: None):
        paper = copy.deepcopy(self.good)
        change(paper)
        return "\n".join(val.validate(paper, keys=self.keys).errors)

    @staticmethod
    def item(paper, no):
        return next(i for s in paper["sections"] for g in s["groups"] for i in g["items"] if i["no"] == no)

    def test_good(self):
        self.assertEqual(self.errors(), "")

    def test_wrong_key(self):
        def change(p):
            it = self.item(p, 1)
            it["answer"] = "A" if it["answer"] != "A" else "B"
        self.assertIn("第 1 題答案", self.errors(change))

    def test_missing_question(self):
        self.assertIn("題數", self.errors(lambda p: p["sections"][0]["groups"].pop(0)))

    def test_points(self):
        self.assertIn("配分加總", self.errors(lambda p: self.item(p, 65).update(points=4)))

    def test_forbidden(self):
        self.assertIn("不能收錄", self.errors(lambda p: self.item(p, 65).update(rubric="…")))
        self.assertIn("不能用的字詞", self.errors(lambda p: p.update(title="大考中心試題")))
        self.assertIn("不能有選項", self.errors(lambda p: self.item(p, 65).update(answer="減少")))

    def test_repeated_passage(self):
        def change(p):
            g = next(g for s in p["sections"] for g in s["groups"] if g["stem"])
            g["items"][0]["stem"] = g["stem"] + g["items"][0]["stem"]
        self.assertIn("重複了題組的題文", self.errors(change))

    def test_markup(self):
        for bad, message in (("<i>甲</i>", "不允許的標籤"), ("<u>甲", "沒有收尾"), ("<u><b>甲</u></b>", "沒有對應的開頭"), ("甲\u00a0", "空白字元")):
            with self.subTest(bad):
                self.assertIn(message, self.errors(lambda p: self.item(p, 1).update(stem="下列何者正確" + bad)))
        self.assertIn("對不上", self.errors(lambda p: self.item(p, 1).update(stem="下列何者正確？\n[[FIG:1]]")))

    def test_figure(self):
        def fig(p):
            return next(f for f in imp.all_figures(p))
        self.assertIn("alt 太短", self.errors(lambda p: fig(p).update(alt="地圖")))
        self.assertIn("寬高應該是", self.errors(lambda p: fig(p).update(width=1)))

    def test_removed_figure(self):
        """下架一張圖：原檔可以刪掉；圖檔還在時只提醒。其他欄位照樣檢查。"""
        fig = next(imp.all_figures(copy.deepcopy(self.good)))

        def check(root=val.ROOT, **change):
            rep = val.Report("t")
            val.check_figure(rep, "題", {**fig, **change}, "gsat-social-115", root, set())
            return "\n".join(rep.errors), "\n".join(rep.warnings)
        with tempfile.TemporaryDirectory() as empty:
            self.assertIn("找不到圖檔", check(empty)[0])
            self.assertIn("找不到圖檔", check(empty, removed=False)[0])
            self.assertEqual(check(empty, removed=True), ("", ""))
            self.assertIn("alt 太短", check(empty, removed=True, alt="地圖")[0])
        errors, warnings = check(removed=True)
        self.assertEqual(errors, "")
        self.assertIn("圖檔還在", warnings)
        self.assertIn("removed 只能是", check(removed="yes")[0])

    def test_import_keeps_removed_figure(self):
        """重跑匯入：已下架的圖不重新產生，待決清單標成已處理。"""
        old = next(f for f in imp.all_figures(self.good) if f.get("rights_check"))
        importer = object.__new__(imp.Importer)
        cfg = {k: old[k] for k in ("label", "kind", "alt")} | {"page": 1, "bbox_pt": [0, 0, 1, 1], "rights_note": "出處不明", "removed": True}
        key = f"115-{old['id'][1:]}"
        importer.figs, importer.used_figs, importer.cfg = {key: cfg}, set(), {"todo": []}
        out = importer.figure("gsat-social-115", key)
        self.assertEqual((out["removed"], out["rights_check"], out["file"], out["width"]), (True, True, old["file"], old["width"]))
        self.assertEqual(importer.used_figs, {key})
        item = importer.todo([115])["items"][0]
        self.assertEqual((item["location"], item["status"]), (old["id"], "resolved"))
        self.assertIn("已下架", item["detail"])

    def test_table_merges(self):
        rep = val.Report("t")
        val.check_table(rep, "表", {"kind": "data", "header_rows": 1, "caption": None, "rows": [["甲", "乙"], ["1", "2"]], "merges": [[0, 0, 1, 2]]})
        self.assertIn("被合併的格子要是空字串", "\n".join(rep.errors))

    def test_todo_lists_every_rights_check(self):
        """要確認出處的圖都列在待決清單，反過來也是。"""
        flagged = set()
        for f in PARSED.glob("*.json"):
            paper = json.loads(f.read_text(encoding="utf-8"))
            flagged |= {(paper["id"], g["id"]) for g in imp.all_figures(paper) if g.get("rights_check")}
        todo = json.loads(Path(imp.TODO).read_text(encoding="utf-8"))["items"]
        self.assertEqual(flagged, {(t["id"], t["location"]) for t in todo if t["kind"] == "figure_rights"})


if __name__ == "__main__":
    unittest.main()
