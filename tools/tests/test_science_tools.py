"""自然科試題工具的測試：文字整理、轉錄稿匯入、裁圖、試題與詳解 validator 抓不抓得到錯。

用一份自己編的迷你考卷，不需要題本。執行：python3 -m unittest tools/tests/test_science_tools.py
裁圖測試需要 PIL 與 pdftoppm，KaTeX 測試需要 node 與 katex；沒有就略過。
"""
import copy
import contextlib
import hashlib
import io
import json
import re
import shutil
import tempfile
import unittest
import sys
from pathlib import Path

TOOLS = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(TOOLS))

import import_science_exam as imp  # noqa: E402
import science_common as common  # noqa: E402
import validate_science_exam as val  # noqa: E402
import validate_science_solutions as sols  # noqa: E402

try:
    from PIL import Image, ImageDraw
except ImportError:
    Image = None

PID = "gsat-nat-999"
SECTIONS = [
    {"part": "第壹部分、選擇題（占6分）", "title": "第壹部分、選擇題", "type": "choice", "from": 1, "to": 3, "points": 6, "choice_points": 2, "instructions": "每題2分。"},
    {"part": "第貳部分、混合題或非選擇題（占6分）", "title": "第貳部分、混合題或非選擇題", "type": "mixed", "from": 4, "to": 5, "points": 6, "choice_points": 2,
     "instructions": "選擇題每題2分，非選擇題配分標於題末。"},
]
CONF = {"title": "999學年度測試自然考科", "time_minutes": 110, "full_score": 12,
        "sources": {"paper": {"name": "nat/999-paper.pdf", "sha256": "x"}, "answer": {"name": "nat/999-answer.pdf", "sha256": "y"}}, "sections": SECTIONS}
CFG = common.Config(papers={PID: CONF}, keys={PID: "B CE AF BD ／"}, stats={PID: {"1": [0.5, 0.4], "2": [0.4, 0.3], "3": [0.3, 0.2], "4": [0.6, 0.1]}})
FIG = {"label": "圖1", "kind": "chart", "alt": "橫軸是時間、縱軸是速度的折線圖，從原點直線上升。", "page": 1, "bbox_pt": [50, 50, 200, 150]}


def draft():
    opts = lambda n: {k: f"選項{k}" for k in "ABCDEF"[:n]}  # noqa: E731
    return {
        "paper": PID, "reference": None, "corrections": [], "todo": [], "pages_checked": [1, 2], "reviewed": True,
        "groups": [
            {"items": [{"no": 1, "type": "single", "field": "physics", "units": ["phy_kinematics"], "stem": "如圖1，加速度為 $a$ 時，下列何者正確？\n[[FIG:1]]",
                        "options": opts(5), "figures": [dict(FIG)]}]},
            {"stem": "表1 是 $\\mathrm{H_2O}$ 的資料。\n[[TABLE:1]]", "tables": [{"caption": "表1", "rows": [["", "甲"], ["溫度（℃）", "25"]]}], "items": [
                {"no": 2, "type": "multi", "field": "chemistry", "units": ["chem_states", "sci_inquiry"], "select_count": 2, "stem": "下列哪些正確？（應選 2 項）", "options": opts(5)},
                {"no": 3, "type": "multi", "field": "earth_science", "units": ["earth_ocean"], "select_count": 2, "stem": "下列哪些正確？（應選2項）", "options": opts(6)}]},
            {"stem": "<i>Homo sapiens</i>是一個物種。", "items": [
                {"no": 4, "type": "multi", "field": "biology", "units": ["bio_evolution"], "select_count": 2, "stem": "下列哪些<u><b>錯誤</b></u>？（應選2項）", "options": opts(5)},
                {"no": 5, "type": "constructed", "field": "biology", "units": ["bio_molecular"], "stem": "回答下列問題。\n（a）寫出名稱。（1分）\n（b）畫圖並說明。（3分，20字以內）",
                 "constructed": {"sheet_only": True, "parts": [{"label": "a", "points": 1, "response": ["fill"]}, {"label": "b", "points": 3, "response": ["draw", "explain"]}]}}]},
        ],
    }


def png(width=30, height=20):
    """最小的假圖檔：只有檔頭，夠讀寬高。"""
    return b"\x89PNG\r\n\x1a\n" + b"\0\0\0\rIHDR" + width.to_bytes(4, "big") + height.to_bytes(4, "big")


class TextTest(unittest.TestCase):
    def test_clean_text(self):
        self.assertEqual(common.clean_text("加 熱 100 mL 的 水 至 30 ℃ 。"), "加熱100 mL的水至30℃。")
        self.assertEqual(common.clean_text("質量 $m = 2\\ \\mathrm{kg}$ 的球"), "質量$m = 2\\ \\mathrm{kg}$的球")
        self.assertEqual(common.clean_text("Homo sapiens 的\u00a0說理"), "Homo sapiens的說理")

    def test_points(self):
        self.assertEqual(common.stem_points("（a）（1分）說明（2分，20字以內）（擇一打勾，1分）"), 4)
        self.assertEqual(common.stem_points("（反應60分鐘）（應選2項）"), 0)

    def test_split_math(self):
        self.assertEqual(common.split_math("甲$a<b$乙"), [(False, "甲"), (True, "a<b"), (False, "乙")])
        self.assertIsNone(common.split_math("甲$a"))

    def test_numbers(self):
        self.assertEqual([val.number(x) for x in ("7", "二", "十", "十二", "二十一")], [7, 2, 10, 12, 21])


class ConfigTest(unittest.TestCase):
    """真正的設定檔：題數、配分、答案字串要彼此對得上。"""

    def test_papers_and_keys(self):
        cfg = common.Config()
        self.assertEqual(len(cfg.papers), 53)  # 111–115 四科 20 份；101–110 與 109 補考的物理、化學、生物 33 份
        self.assertEqual(set(cfg.papers), set(cfg.keys))
        for pid, conf in cfg.papers.items():
            key, last = cfg.key(pid), 0
            for s in conf["sections"]:
                self.assertEqual(s["from"], last + 1, pid)
                last = s["to"]
                nos = range(s["from"], s["to"] + 1)
                kinds = {"constructed" if key[n] == "／" else "single" if len(key[n].split("|")[0]) == 1 else "multi" for n in nos}
                if s["type"] in ("single", "multi"):
                    # 多選題可能只有一個正確選項（103 生物第 25 題）
                    self.assertLessEqual(kinds, {s["type"]} if s["type"] == "single" else {"single", "multi"}, (pid, s["title"]))
                elif s["type"] == "choice":
                    self.assertNotIn("constructed", kinds, pid)
                each = s["choice_points"]
                if isinstance(each, dict):
                    self.assertEqual(sum(each["single" if len(key[n]) == 1 else "multi"] for n in nos), s["points"], pid)
                elif s["type"] != "mixed":
                    self.assertEqual((s["to"] - s["from"] + 1) * each, s["points"], pid)
                if s.get("items"):
                    self.assertEqual([i["no"] for i in s["items"]], list(nos), pid)
                    self.assertEqual(sum(i["points"] for i in s["items"]), s["points"], pid)
                    self.assertEqual(len({i["label"] for i in s["items"]}), len(s["items"]), pid)
                    self.assertNotIn("-", "".join(i["label"] for i in s["items"]))  # 單元練習的網址用「-」切年度與題號
            self.assertEqual(last, len(key), pid)
            self.assertEqual(sum(s["points"] for s in conf["sections"]), conf["full_score"], pid)
            stats = cfg.stats.get(pid)
            if stats:
                self.assertEqual({int(n) for n in stats}, {n for n, k in key.items() if k != "／"}, pid)

    def test_old_papers(self):
        """101–110：每份都登記了來源、課程、非選擇題的子題；題本印的多選得分和本站公式相同。"""
        cfg = common.Config()
        old = [p for p in cfg.papers if cfg.old(p)]
        want = {f"ast-{s}-{y}" for s in ("phy", "chem", "bio") for y in [*map(str, range(101, 111)), "109r"]}
        self.assertEqual(set(old), want)
        self.assertEqual(sum(common.paper_session(p) == "makeup" for p in old), 3)
        for pid in old:
            conf = cfg.papers[pid]
            self.assertEqual("（補考）" in conf["title"], pid.endswith("r"))
            for src in conf["sources"].values():
                self.assertRegex(src["sha256"], "^[0-9a-f]{64}$")
                self.assertEqual("補考" in src["name"], pid.endswith("r"), pid)
            self.assertTrue(conf["sections"][-1]["items"], pid)
            for s in conf["sections"]:
                self.assertNotRegex(s["instructions"], r"\s|說明：", pid)
                if s["type"] == "mixed":
                    continue
                self.assertIn(f"第{s['from']}題至第{s['to']}題", s["instructions"])
                self.assertEqual(s["type"] != "single", "partial_credit" in s, pid)
                if pc := s.get("partial_credit"):
                    self.assertEqual(pc, [round(pc[0] * (5 - 2 * k) / 5, 2) for k in range(3)], pid)
                    self.assertIn(f"答錯1個選項者，得{pc[1]}分；答錯2個選項者，得{pc[2]}分", s["instructions"], pid)
            special = {str(n) for n, k in cfg.key(pid).items() if "|" in k or k == "*"}
            self.assertEqual(special, set(cfg.notes.get(pid, {})), pid)
        self.assertEqual(sum(len(v) for v in cfg.notes.values()), 4)

    def test_paper_ids(self):
        self.assertEqual(common.paper_meta("ast-bio-109r"), ("ast", "biology", 109))
        self.assertIsNone(common.paper_meta("ast-bio-109x"))
        self.assertEqual((common.paper_session("ast-bio-109r"), common.paper_session("ast-bio-109")), ("makeup", "regular"))

    def test_units(self):
        fields = common.read_json(Path(common.CONFIG) / "units.json")["fields"]
        self.assertEqual(set(fields), {*common.FIELDS, "common"})
        ids = [u for us in fields.values() for u in us]
        self.assertEqual(len(ids), len(set(ids)))

    def test_committed_papers_match_drafts(self):
        """只改 parsed-science 沒改轉錄稿的話，重跑匯入會把修正蓋掉。"""
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = imp.main(["--all", "--check"])
        self.assertEqual(code, 0, out.getvalue())


class PaperCase(unittest.TestCase):
    """在暫存資料夾匯入迷你考卷（圖檔是假的）。"""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = cls.tmp.name
        folder = Path(cls.root) / common.FIGURES_REL / PID
        folder.mkdir(parents=True)
        (folder / "f1a.png").write_bytes(png())
        cls.good = cls.build(draft())

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    @classmethod
    def build(cls, d, partial=False):
        return imp.Importer(CFG, cls.root).paper(PID, d, partial)

    def items(self, paper):
        return {i["no"]: i for s in paper["sections"] for g in s["groups"] for i in g["items"]}


class ImportTest(PaperCase):
    def test_result(self):
        q = self.items(self.good)
        self.assertEqual((q[1]["answer"], q[2]["answer"], q[3]["answer"], q[5]["answer"]), ("B", ["C", "E"], ["A", "F"], None))
        self.assertEqual([q[n]["points"] for n in range(1, 6)], [2, 2, 2, 2, 4])
        self.assertEqual(q[1]["stats"], {"P": 0.5, "D": 0.4})
        self.assertEqual((q[1]["figures"][0]["id"], q[1]["figures"][0]["width"]), ("f1a", 30))
        self.assertEqual(q[5]["constructed"]["has_drawing"], True)
        self.assertEqual([p["points"] for p in self.good["parts"]], [6, 6])
        self.assertEqual(self.good["sections"][0]["groups"][1]["group_label"], "2-3題為題組")

    def test_stops_on_bad_draft(self):
        def fails(pattern, change, partial=False):
            d = draft()
            change(d["groups"])
            with self.assertRaisesRegex(SystemExit, pattern):
                self.build(d, partial)

        fails("官方答案檔這題是 single", lambda g: g[0]["items"][0].update(type="multi"))
        fails("不認識的欄位", lambda g: g[0]["items"][0].update(anwser="B"))
        fails("缺 \\[1\\]", lambda g: g.pop(0))
        fails("缺 page", lambda g: g[0]["items"][0]["figures"][0].pop("page"))

    def test_split_drafts_merge(self):
        d = draft()
        a, b = {**d, "groups": d["groups"][1:], "pages_checked": [2]}, {**d, "groups": d["groups"][:1], "pages_checked": [1]}
        with tempfile.TemporaryDirectory() as td:
            for n, x in ((1, a), (2, b)):
                Path(td, f"{PID}.{n}.json").write_text(json.dumps(x), encoding="utf-8")
            merged = imp.load_draft(PID, td)
        self.assertEqual([q["no"] for g in merged["groups"] for q in g["items"]], [1, 2, 3, 4, 5])
        self.assertEqual(merged["pages_checked"], [1, 2])

    def test_removed_figure(self):
        d = draft()
        d["groups"][0]["items"][0]["figures"][0].update(removed=True, rights_note="照片來源不明")
        fig = self.items(self.build(d))[1]["figures"][0]
        self.assertEqual((fig["file"], fig["removed"], fig["rights_check"]), ("", True, True))


@unittest.skipUnless(Image and shutil.which("pdftoppm"), "需要 PIL 與 pdftoppm")
class CropTest(unittest.TestCase):
    def test_crop(self):
        with tempfile.TemporaryDirectory() as td:
            pdf = Path(td) / "nat" / "999-paper.pdf"
            pdf.parent.mkdir()
            page = Image.new("L", (600, 800), 255)  # 72 dpi：一個像素就是一點
            pen = ImageDraw.Draw(page)
            pen.rectangle([100, 100, 200, 160], fill=0)
            pen.rectangle([150, 170, 160, 175], fill=0)
            page.save(pdf, "PDF", resolution=72)
            sha = hashlib.sha256(pdf.read_bytes()).hexdigest()
            self.assertEqual(imp.find_pdf([td], "nat/999-paper.pdf", sha), str(pdf))
            with self.assertRaises(SystemExit):
                imp.find_pdf([td], "nat/999-paper.pdf", "0")
            c = imp.Cropper(str(pdf))
            im = c.crop("t", {"page": 1, "bbox_pt": [80, 80, 220, 200], "mask_pt": [[140, 165, 170, 180]]})
            self.assertAlmostEqual(im.width, 101 * imp.DPI / 72 + 2 * imp.PAD, delta=6)
            self.assertAlmostEqual(im.height, 61 * imp.DPI / 72 + 2 * imp.PAD, delta=6)
            self.assertEqual(c.encode(im, False)[0], ".png")
            for box in ([300, 300, 400, 400], [200, 80, 100, 200], [80, 80, 9000, 200]):
                with self.assertRaises(SystemExit):
                    c.crop("t", {"page": 1, "bbox_pt": box})


class ValidateTest(PaperCase):
    def check(self, change=lambda q, p: None, **kw):
        paper = copy.deepcopy(self.good)
        change(self.items(paper), paper)
        return val.validate(paper, root=self.root, cfg=CFG, **kw)

    def assertError(self, pattern, change, **kw):
        errors = "\n".join(self.check(change, **kw).errors)
        self.assertRegex(errors, pattern)

    def test_good(self):
        r = self.check(answers={1: "B", 2: "CE", 3: "AF", 4: "BD", 5: "／"})
        self.assertEqual((r.errors, r.warnings), ([], []))

    def test_answers(self):
        self.assertError("第 1 題答案 C，answer-keys.json 是 B", lambda q, p: q[1].update(answer="C"))
        self.assertError("第 2 題答案 CE，官方答案檔 是 CD", lambda q, p: None, answers={1: "B", 2: "CD", 3: "AF", 4: "BD", 5: "／"})
        self.assertError("依字母排序", lambda q, p: q[2].update(answer=["E", "C"]))

    def test_select_count(self):
        self.assertError("應選 3 項，官方答案有 2 項", lambda q, p: q[2].update(stem="哪些正確？（應選3項）", select_count=3))
        self.assertError("select_count 是 None", lambda q, p: q[2].update(select_count=None))

    def test_text(self):
        for text, pattern in (
            ("質量$m 的球是多少", "不成對"), ("速度為 v_{0} 的球", "公式外有 LaTeX"), ("面積 3 m² 的板子", "上下標字元"),
            ("若 a<b 則如何", "全形"), ("<sub>2</sub>的下標", "不允許的標籤"), ("<i>Homo sapiens 是人", "沒有收尾"),
            ("反應 $\\ce{H2O}$ 為何", "mhchem"), ("設 $v_甲$ 為何", "text"), ("怪字\uf067在這裡", "亂碼"), ("依圖9回答問題", "提到圖9"),
        ):
            with self.subTest(text=text):
                self.assertError(pattern, lambda q, p: q[4].update(stem=text))

    def test_math_with_less_than_is_fine(self):
        r = self.check(lambda q, p: q[4].update(stem="若 $a<b$ 且 $c>d$，$v_{\\text{甲}}$ 為何？哪些錯誤？（應選2項）"))
        self.assertEqual(r.errors, [])

    def test_surface_distance_is_not_a_table(self):
        for text in ("衛星距離地表500公里。", "甲、乙、丙分別代表三種粒子。", "圖中符號分別代表四種激素。"):
            with self.subTest(text=text):
                r = self.check(lambda q, p, t=text: q[1].update(stem=t + q[1]["stem"]))
                self.assertEqual(r.errors, [])
        self.assertError("提到表9", lambda q, p: q[1].update(stem="依表9回答。" + q[1]["stem"]))

    def test_units_and_field(self):
        self.assertError("不在清單", lambda q, p: q[1]["tags"].update(units=["physics"]))
        self.assertError("不屬於 physics", lambda q, p: q[1]["tags"].update(units=["chem_atomic", "phy_kinematics"]))

    def test_constructed(self):
        self.assertError("parts 配分加總 3", lambda q, p: q[5]["constructed"]["parts"][1].update(points=2))
        self.assertError("找不到小題「（c）」", lambda q, p: q[5]["constructed"]["parts"][1].update(label="c"))
        self.assertError("不能收錄", lambda q, p: q[5]["constructed"].update(rubric="…"))
        self.assertError("不能用的字詞", lambda q, p: q[5].update(stem=q[5]["stem"] + "參考答案"))

    def test_structure(self):
        self.assertError("題號應該是 1 到 3", lambda q, p: p["sections"][0]["groups"].pop())
        self.assertError("缺大題", lambda q, p: p["sections"].pop())
        self.assertError("標記", lambda q, p: q[1].update(stem="下列何者正確？"))
        self.assertError("寬高", lambda q, p: q[1]["figures"][0].update(width=1))
        self.assertError("資料表有空格", lambda q, p: p["sections"][0]["groups"][1]["tables"][0]["rows"][1].__setitem__(1, ""))

    def test_partial(self):
        d = draft()
        d["groups"] = d["groups"][1:2]
        r = val.validate(self.build(d, partial=True), root=self.root, cfg=CFG, partial=True)
        self.assertEqual(r.errors, [])

    def test_answer_text(self):
        self.assertEqual(val.parse_answers("題號 答案\n 1   B   21   ACE\n 2   BE  38   ／\n"), {1: "B", 21: "ACE", 2: "BE", 38: "／"})

    @unittest.skipUnless(shutil.which("node") and common.find_katex(), "需要 node 與 katex")
    def test_katex(self):
        jobs = []
        r = self.check(lambda q, p: q[4].update(stem=q[4]["stem"] + "$\\frac{1}{$"), jobs=jobs)
        self.assertTrue(common.run_katex(jobs, common.find_katex()))
        self.assertRegex("\n".join(r.errors), "KaTeX 無法排版")
        good, jobs = common.Report("t"), []
        for tex in ("{}^{238}_{92}\\mathrm{U}\\rightarrow{}^{234}_{90}\\mathrm{Th}+{}^{4}_{2}\\mathrm{He}", "\\mathrm{SO_4^{2-}}",
                    "\\mathrm{N_2(g)+3H_2(g)\\rightleftharpoons 2NH_3(g)}", "\\xrightarrow{\\Delta}", "I^{\\mathrm{A}}i", "v_{\\text{甲}}"):
            jobs.append((good, tex, tex))
        common.run_katex(jobs, common.find_katex())
        self.assertEqual(good.errors, [])


class SolutionTest(PaperCase):
    def solution(self):
        out = []
        for no, q in self.items(self.good).items():
            ans = "".join(q["answer"]) if q["answer"] else None
            p = (q.get("stats") or {}).get("P")
            out.append({
                "no": no, "type": q["type"], "key_idea": "先看圖表，再用 $a=\\frac{F}{m}$。", "steps": ["第一步先列式。"],
                "options": {k: {"select": k in ans, "reason": "因為敘述如此。"} for k in q["options"]} if ans else None,
                "parts": None if ans else [{"label": "a", "points": 1, "answer": "甲", "scoring_points": [{"points": 1, "text": "寫出甲"}]},
                                           {"label": "b", "points": 3, "answer": "乙圖", "scoring_points": [{"points": 2, "text": "畫對"}, {"points": 1, "text": "說明"}]}],
                "common_mistake": None, "difficulty": {"level": "進階練習", "official_p": p, "basis": "官方答對率" if p else "本站估計"},
                "check": {"official": ans, "solver_a": ans or "甲", "solver_b": ans or "甲", "agree": True}, "flags": []})
        return {"schema": common.SOLUTIONS_SCHEMA, "paper_id": PID, "note": "本站自撰詳解。", "items": out}

    def errors(self, change=lambda q, s: None, **kw):
        s = self.solution()
        change({x["no"]: x for x in s["items"]}, s)
        return "\n".join(sols.validate(s, self.good, **kw).errors)

    def test_good(self):
        self.assertEqual(self.errors(), "")

    def test_errors(self):
        for pattern, change in (
            ("理由選的是 C，官方答案是 B", lambda q, s: (q[1]["options"]["B"].update(select=False), q[1]["options"]["C"].update(select=True))),
            ("每個選項都要有理由", lambda q, s: q[3]["options"].pop("F")),
            ("scoring_points 加總要等於 3", lambda q, s: q[5]["parts"][1]["scoring_points"].pop()),
            ("agree 和實際比對結果不同", lambda q, s: q[2]["check"].update(solver_b="CD")),
            ("要在 flags 說明", lambda q, s: q[2]["check"].update(solver_b="CD", agree=False)),
            ("由小到大", lambda q, s: q[2].update(disputed=["C", "B"])),
            ("由小到大", lambda q, s: q[1].update(disputed=["Z"])),
            ("要有一項 owner_review", lambda q, s: q[1].update(disputed=["B"])),
            ("disputed 漏了", lambda q, s: (q[2]["check"].update(solver_b="CD", agree=False), q[2].update(disputed=["A"], flags=[{"severity": "owner_review", "detail": "官方答案有爭議。"}]))),
            ("非選擇題不能有 disputed", lambda q, s: q[5].update(disputed=["A"])),
            ("official_p 應該是 0.5", lambda q, s: q[1]["difficulty"].update(official_p=0.9)),
            ("不能出現「評分原則」", lambda q, s: q[5].update(common_mistake="依評分原則會扣分")),
            ("缺題 \\[5\\]", lambda q, s: s["items"].pop()),
            ("不成對", lambda q, s: q[1].update(key_idea="用 $F=ma 來算這一題")),
        ):
            with self.subTest(pattern=pattern):
                self.assertRegex(self.errors(change), pattern)
        self.assertEqual(self.errors(lambda q, s: s["items"].pop(), partial=True), "")

    def test_disputed_without_disagreement(self):
        """兩位解題者都和官方相同，也可以標出有爭議的選項。"""
        flag = [{"severity": "owner_review", "detail": "這個選項也說得通。"}]
        self.assertEqual(self.errors(lambda q, s: q[1].update(disputed=["A"], flags=flag)), "")


OLD = "ast-bio-109r"
OLD_CONF = {
    "title": "109學年度指定科目考試（補考）生物考科", "time_minutes": 80, "full_score": 19, "curriculum": "pre108",
    "sources": {"paper": {"name": "bio/109/甲（補考）.pdf", "sha256": "x"}, "answer": {"name": "bio/109/乙（補考）.pdf", "sha256": "y"}},
    "sections": [
        {"part": "第壹部分：選擇題（占13分）", "title": "一、單選題", "type": "single", "from": 1, "to": 2, "points": 2, "choice_points": 1, "instructions": "一"},
        {"part": "第壹部分：選擇題（占13分）", "title": "二、多選題", "type": "multi", "from": 3, "to": 5, "points": 6, "choice_points": 2, "instructions": "二"},
        {"part": "第壹部分：選擇題（占13分）", "title": "三、閱讀題", "type": "choice", "from": 6, "to": 7, "points": 5, "choice_points": {"single": 2, "multi": 3}, "instructions": "三"},
        {"part": "第貳部分：非選擇題（占6分）", "title": "第貳部分：非選擇題", "type": "mixed", "from": 8, "to": 10, "points": 6, "choice_points": None, "instructions": "四",
         "items": [{"no": 8, "label": "一、1", "points": 2}, {"no": 9, "label": "一、2", "points": 2}, {"no": 10, "label": "二", "points": 2}]},
    ],
}
OLD_CFG = common.Config(papers={OLD: OLD_CONF}, keys={OLD: "* A|B D BE|ABE AC C C ／ ／ ／"}, stats={}, notes={OLD: {"1": "無答案", "2": "都給分", "4": "都給分"}})


def old_draft():
    def q(no, n, **kw):
        return {"items": [{"no": no, "type": "single" if n == 4 else "multi", "field": "biology", "units": ["bio_cell"], "out_of_syllabus": None,
                           "stem": f"第{no}題的敘述，下列何者正確？", "options": {k: f"選項{k}" for k in "ABCDE"[:n]}, **kw}]}

    def c(no, label, stem):
        return {"no": no, "label": label, "type": "constructed", "field": "biology", "units": ["bio_cell"], "out_of_syllabus": None, "stem": stem,
                "constructed": {"parts": [{"label": None, "points": 2, "response": ["fill"]}]}}

    return {"paper": OLD, "reference": None, "corrections": [], "todo": [], "pages_checked": [1], "reviewed": True, "groups": [
        q(1, 4), q(2, 4), q(3, 5), q(4, 5, out_of_syllabus="現行課程沒有教嗅球的構造。"), q(5, 5), q(6, 5), q(7, 4),
        {"stem": "根據下列敘述回答問題（每一子題2分，共4分）：", "items": [c(8, "一、1", "寫出它的名稱。"), c(9, "一、2", "寫出它的功能。（2分）")]},
        {"items": [c(10, "二", "寫出甲、乙各是什麼。（各1分）")]}]}


class OldPaperTest(unittest.TestCase):
    """101–110 的考卷：大題與子題編號、單選多選不同分、特別公布的給分、超出現行課程的標記。"""

    def build(self, change=lambda q, d: None):
        d = old_draft()
        change({i["no"]: i for g in d["groups"] for i in g["items"]}, d)
        with tempfile.TemporaryDirectory() as td:
            return imp.Importer(OLD_CFG, td).paper(OLD, d)

    def errors(self, change=lambda q, p: None):
        p = self.build()
        change({i["no"]: i for s in p["sections"] for g in s["groups"] for i in g["items"]}, p)
        return val.validate(p, cfg=OLD_CFG)

    def test_import(self):
        p = self.build()
        q = {i["no"]: i for s in p["sections"] for g in s["groups"] for i in g["items"]}
        self.assertEqual((p["year"], p["session"], p["curriculum"]), (109, "makeup", "pre108"))
        self.assertEqual((q[1]["answer"], q[1]["grading"]), (None, {"void": True, "note": "無答案"}))
        self.assertEqual((q[2]["answer"], q[2]["grading"]["accepted"]), ("A", ["A", "B"]))
        self.assertEqual((q[3]["type"], q[3]["answer"]), ("multi", ["D"]))
        self.assertEqual(q[4]["grading"]["accepted"], [["B", "E"], ["A", "B", "E"]])
        self.assertEqual([(q[n]["type"], q[n]["points"]) for n in (6, 7)], [("multi", 3), ("single", 2)])
        self.assertEqual([q[n]["label"] for n in (7, 8, 9, 10)], ["7", "一、1", "一、2", "二"])
        self.assertEqual([g["group_label"] for g in p["sections"][-1]["groups"]], ["第一大題", None])
        self.assertEqual([n for n in q if "out_of_syllabus" in q[n]], [4])

    def test_valid(self):
        r = self.errors()
        self.assertEqual(r.errors, [])
        self.assertRegex("\n".join(r.warnings), "第 10 題（二）：題幹印的配分加總 1")

    def test_import_stops(self):
        for pattern, change in (
            ("缺 out_of_syllabus", lambda q, d: q[5].pop("out_of_syllabus")),
            ("null 或理由", lambda q, d: q[5].update(out_of_syllabus=True)),
            ("label 應該是「一、2」", lambda q, d: q[9].update(label="一、3")),
            ("label 應該是「二」", lambda q, d: q[10].pop("label")),
            ("一個大題放一個 group", lambda q, d: d["groups"][-2]["items"].append(d["groups"].pop()["items"][0])),
        ):
            with self.subTest(pattern=pattern), self.assertRaisesRegex(SystemExit, pattern):
                self.build(change)

    def test_validator(self):
        for pattern, change in (
            ("answer 要是 null", lambda q, p: q[1].update(answer="A")),
            ("answer-keys.json 是 \\*", lambda q, p: (q[1].pop("grading"), q[1].update(answer="A"))),
            ("第一種和 answer 相同", lambda q, p: q[2]["grading"].update(accepted=["B", "A"])),
            ("notes 不同", lambda q, p: q[2]["grading"].update(note="別的")),
            ("每題 3 分", lambda q, p: q[6].update(points=2)),
            ("登記這個子題 2 分", lambda q, p: q[8].update(points=3)),
            ("6 到 80 個字", lambda q, p: q[4].update(out_of_syllabus="沒教")),
            ("session 應該是 makeup", lambda q, p: p.update(session="regular")),
            ("curriculum 和 papers.json", lambda q, p: p.pop("curriculum")),
            ("group_label 應該是「第一大題」", lambda q, p: p["sections"][-1]["groups"][0].update(group_label="8-9題為題組")),
        ):
            with self.subTest(pattern=pattern):
                self.assertRegex("\n".join(self.errors(change).errors), pattern)

    def test_new_papers_cannot_be_marked(self):
        d = draft()
        d["groups"][0]["items"][0]["out_of_syllabus"] = "現行課程沒有教。"
        with self.assertRaisesRegex(SystemExit, "只有 101–110"):
            imp.Importer(CFG, "/nonexistent").paper(PID, d)

    def test_todo_files_are_per_paper(self):
        """一人做一份時，匯入舊考卷不能改到別份或共用的待決清單。"""
        with tempfile.TemporaryDirectory() as td:
            root, saved = Path(td), (imp.Config, imp.PARSED, imp.TODO, imp.TODO_OLD, imp.ROOT)
            (root / "drafts").mkdir()
            d = old_draft()
            d["todo"] = [{"location": "第 1 題", "kind": "content", "detail": "樣本"}]
            (root / "drafts" / f"{OLD}.json").write_text(json.dumps(d), encoding="utf-8")
            imp.Config, imp.PARSED, imp.TODO, imp.TODO_OLD, imp.ROOT = lambda: OLD_CFG, str(root / "p"), str(root / "todo.json"), str(root / "todo"), td
            try:
                args = ["--paper", OLD, "--drafts", str(root / "drafts")]
                with contextlib.redirect_stdout(io.StringIO()):
                    self.assertEqual(imp.main([*args, "--check"]), 1)
                    self.assertEqual(imp.main([*args, "--no-figures"]), 0)
                    self.assertEqual(imp.main([*args, "--check"]), 0)
            finally:
                imp.Config, imp.PARSED, imp.TODO, imp.TODO_OLD, imp.ROOT = saved
            self.assertFalse((root / "todo.json").exists())
            self.assertEqual(len(json.loads((root / "todo" / f"{OLD}.json").read_text(encoding="utf-8"))["items"]), 1)

    def test_solutions(self):
        def solve(no, chosen, solver, flags=()):
            q = next(i for s in self.build()["sections"] for g in s["groups"] for i in g["items"] if i["no"] == no)
            x = {"no": no, "type": q["type"], "key_idea": "先看題目問的是哪個構造。", "steps": ["逐項判斷敘述。"], "parts": None, "common_mistake": None,
                 "options": {k: {"select": k in chosen, "reason": "因為敘述如此。"} for k in q["options"]},
                 "difficulty": {"level": "進階練習", "official_p": None, "basis": "本站估計"},
                 "check": {"official": sols.official(q), "solver_a": solver, "solver_b": solver, "agree": True},
                 "flags": [{"severity": "resolved", "detail": f} for f in flags]}
            r = common.Report("t")
            sols.check_solution(r, x, q, [])
            return "\n".join(r.errors)

        why = ["官方兩種答案都給分，因為敘述可以有兩種解讀。"]
        self.assertEqual([solve(1, "C", "C", why), solve(1, "", "無", why), solve(2, "B", "B", why), solve(4, "ABE", "ABE", why)], ["", "", "", ""])
        self.assertRegex(solve(2, "B", "B"), "要在 flags 說明原因")
        self.assertRegex(solve(2, "C", "C", why), "官方答案是 A|B")


class DocsTest(unittest.TestCase):
    def test_guide_lists_every_unit(self):
        text = (TOOLS.parent / "docs" / "science-exam-json-schema.md").read_text(encoding="utf-8")
        listed = set(re.findall(r"^\| `((?:phy|chem|bio|earth|sci)_\w+)` \|", text, re.M))
        self.assertEqual(listed, set(common.Config().unit_field))


if __name__ == "__main__":
    unittest.main()
