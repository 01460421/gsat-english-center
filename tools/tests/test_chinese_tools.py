"""國綜試題工具的測試：文字整理、轉錄稿匯入、段落指稱、著作權登記與下架、裁圖、試題與詳解 validator 抓不抓得到錯。

用一份自己編的迷你考卷，不需要題本。執行：python3 -m unittest tools/tests/test_chinese_tools.py
裁圖測試需要 PIL 與 pdftoppm；沒有就略過。
"""
import contextlib
import copy
import hashlib
import io
import json
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

TOOLS = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(TOOLS))

import chinese_common as common  # noqa: E402
import chinese_passages_doc as passages_doc  # noqa: E402
import import_chinese_exam as imp  # noqa: E402
import validate_chinese_exam as val  # noqa: E402
import validate_chinese_solutions as sols  # noqa: E402

try:
    from PIL import Image, ImageDraw
except ImportError:
    Image = None

PID = "gsat-chinese-999"
P2 = "第貳部分、混合題或非選擇題（占10分）"
SECTIONS = [
    {"part": "第壹部分、選擇題（占8分）", "title": "一、單選題（占4分）", "type": "single", "from": 1, "to": 2, "points": 4, "choice_points": 2, "instructions": "每題2分。"},
    {"part": "第壹部分、選擇題（占8分）", "title": "二、多選題（占4分）", "type": "multi", "from": 3, "to": 3, "points": 4, "choice_points": 4, "instructions": "每題4分。"},
    {"part": P2, "title": P2, "type": "mixed", "from": 4, "to": 6, "points": 10, "choice_points": 2, "instructions": "選擇題每題2分，非選擇題配分標於題末。"},
]
CONF = {"title": "999學年度測試", "time_minutes": 90, "full_score": 18,
        "sources": {"paper": {"name": "zh/999-paper.pdf", "sha256": "x"}, "answer": {"name": "zh/999-answer.pdf", "sha256": "y"}}, "sections": SECTIONS}


def entry(no, targets, author, printed, status="protected", decision="undecided", note=None):
    return {"id": f"r999-{no:02d}", "targets": targets, "authors": [{"name": author, "role": "作者"}] if author else [], "work": None,
            "printed": printed, "status": status, "decision": decision, "note": note}


RIGHTS = [
    entry(1, ["p1a"], "王小明", "改寫自王小明〈河邊的樹〉"),
    entry(2, ["p1a:2"], "李小華", "李小華〈雨〉"),
    entry(3, ["q3:B"], "陳小美", "陳小美"),
    entry(4, ["p4b"], None, None, "confirm", note="題本沒有印出處"),
]
FIG = {"label": None, "kind": "photo", "alt": "一棵大樹長在河岸邊，樹幹向左傾斜，水面有倒影。", "page": 1, "bbox_pt": [50, 50, 200, 150]}


def config(rights=None):
    return common.Config(papers={PID: CONF}, keys={PID: "B C B ／ ／ D"}, stats={PID: {"1": [0.5, 0.4], "2": [0.4, 0.3], "3": [0.3, 0.2], "6": [0.6, 0.1]}},
                         units=["prose_fiction", "classical_unseen", "mixed_short"], rights={PID: copy.deepcopy(RIGHTS if rights is None else rights)})


def draft():
    def opts(n):
        return {k: f"敘述{k}" for k in "ABCDE"[:n]}
    return {
        "paper": PID, "corrections": [], "todo": [], "pages_checked": [1, 2], "reviewed": True,
        "groups": [
            {"intro": "閱讀下文，回答1-2題。", "passages": [{
                "kind": "prose", "source": {"printed": "改寫自王小明〈河邊的樹〉"}, "notes": [{"term": "倒影", "text": "水面映出的影子。"}], "figures": [dict(FIG)],
                "paragraphs": ["河邊有一棵樹。[[FIG:1]]", "李小華〈雨〉寫道：「雨落在<w>樹的肩上</w>。」", {"kind": "quote", "text": "這是縮排的引文。"}, "樹沒有說話，唉。"]}],
             "items": [
                {"no": 1, "type": "single", "units": ["prose_fiction"], "stem": "上文第二段畫底線處的意思，最適當的是：", "options": opts(4)},
                {"no": 2, "type": "single", "units": ["prose_fiction"], "stem": "上文末段的「唉」，<u><b>不適當</b></u>的解讀是：", "options_header": ["甲", "乙"],
                 "options": {k: f"讚嘆{k}｜惋惜{k}" for k in "ABCD"}}]},
            {"items": [{"no": 3, "type": "multi", "units": ["classical_unseen"], "stem": "依據下文，敘述適當的是：\n[[PASSAGE:1]]", "options": {**opts(5), "B": "陳小美說的一句話"},
                        "passages": [{"kind": "classical", "boxed": True, "paragraphs": ["宋人有<u>耕者</u>，田中有株。"], "public_domain": "先秦作品", "source": {"printed": "《韓非子》"}}]}]},
            {"heading": "第一題（占10分）", "intro": "閱讀甲、乙文，回答4-6題。", "passages": [
                {"label": "甲", "kind": "poem", "public_domain": "唐代作品", "paragraphs": [{"kind": "verse", "text": "床前明月光\n疑是地上霜"}]},
                {"label": "乙", "kind": "dialogue", "before": 5, "paragraphs": [{"kind": "speech", "speaker": "丙生", "text": "你看[[BLANK:甲]]了嗎？"}]}],
             "items": [
                {"no": 4, "type": "constructed", "units": ["mixed_short"], "stem": "回答下列問題：\n（1）甲詩第二行寫什麼？（占2分，作答字數：10字以內，不可抄錄原文。）\n（2）勾選並說明。（占4分，作答字數：①5字以內；②10字以內。）",
                 "constructed": {"parts": [
                     {"label": "1", "points": 2, "limit_text": "作答字數：10字以內，不可抄錄原文", "limit": 10, "no_copy": True},
                     {"label": "2", "points": 4, "limit_text": "作答字數：①5字以內；②10字以內",
                      "slots": [{"label": "勾選", "kind": "check", "options": {"甲": "甲文", "乙": "乙文"}, "pick": 1}, {"label": "①", "limit": 5}, {"label": "②", "limit": 10}]}]}},
                {"no": 5, "type": "constructed", "units": ["mixed_short"], "stem": "乙文怎麼說？（占2分）", "constructed": {"parts": [{"points": 2}]}},
                {"no": 6, "type": "single", "units": ["mixed_short"], "stem": "最適當的是：（占2分，單選題）", "options": opts(4)}]},
        ],
    }


class Box:
    """暫存的 repo 根目錄，圖檔先放一張假的。"""

    def __init__(self, test, rights=None, change=None):
        self.root = Path(tempfile.mkdtemp())
        test.addCleanup(shutil.rmtree, self.root)
        self.fig = self.root / common.FIGURES_REL / PID / "p1aa.png"
        self.fig.parent.mkdir(parents=True)
        self.fig.write_bytes(b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR" + (30).to_bytes(4, "big") + (20).to_bytes(4, "big") + b"\0" * 9)
        self.cfg, self.draft = config(rights), draft()
        if change:
            change(self.draft)

    def paper(self, partial=False):
        return imp.Importer(self.cfg, str(self.root)).paper(PID, self.draft, partial)

    def errors(self, paper, **kw):
        return val.validate(paper, root=str(self.root), cfg=self.cfg, **kw).errors


def items(paper):
    return {i["no"]: i for i in common.all_items(paper)}


class CommonTest(unittest.TestCase):
    def test_clean_text(self):
        self.assertEqual(common.clean_text("下 列 MBTI 的 文 句 (改寫自 甲•乙─丙) "), "下列MBTI的文句（改寫自甲‧乙——丙）")
        self.assertEqual(common.clean_text("<box>　</box>的口吻"), "<box>　</box>的口吻")
        self.assertEqual(common.clean_text("To be or not to be"), "To be or not to be")
        self.assertEqual(common.clean_text("①　夫人 與"), "①　夫人與")
        self.assertEqual(common.clean_text("回答：\n(1) 能成為"), "回答：\n（1）能成為")

    def test_refs(self):
        self.assertEqual(common.find_refs("上文第三段畫底線處，倒數第二段、最後一段、甲文第2段與第四行、第三段"),
                         [("第三段", None, 3, None), ("倒數第二段", None, -2, None), ("最後一段", None, -1, None), ("甲文第2段", "甲", 2, None), ("第四行", None, None, 4)])

    def test_printed_points(self):
        self.assertEqual(common.printed_points("（占2分）（①占 2 分；②占2分）"), (6, False))
        self.assertEqual(common.printed_points("（各占2分）"), (0, True))

    def test_config_is_consistent(self):
        """設定檔：配分、題數、答案數、統計、登記。"""
        cfg = common.Config()
        for pid, conf in cfg.papers.items():
            secs, key = conf["sections"], cfg.key(pid)
            self.assertEqual(sum(s["points"] for s in secs), 100)
            self.assertEqual(len(key), secs[-1]["to"])
            self.assertEqual({str(n) for n, a in key.items() if a != "／"}, set(cfg.stats[pid]))
            for s in secs:
                self.assertIn(f"占{s['points']}分", s["title"])
                for n in range(s["from"], s["to"] + 1):
                    if s["type"] == "single":
                        self.assertRegex(key[n], "^[A-D]$")
                    elif s["type"] == "multi":
                        self.assertRegex(key[n], "^A?B?C?D?E?$")
        r = common.Report("rights")
        val.check_register(r, cfg)
        self.assertEqual(r.errors, [])
        self.assertEqual(set(cfg.rights), set(cfg.papers))

    def test_unit_list_has_one_source(self):
        """單元清單只有一份來源：data/subjects/zh/units.json；工具的副本、型別檔、文件都要相同。"""
        mine = common.read_json(TOOLS / "chinese_import" / "units.json")
        source = TOOLS.parent / "data" / "subjects" / "zh" / "units.json"
        if source.exists():
            self.assertEqual([(u["code"], u["name"]) for u in mine["units"]], [(u["code"], u["name"]) for u in common.read_json(source)["units"]])
        ts = (TOOLS.parent / "packages" / "shared" / "src" / "chinese-exam.ts").read_text(encoding="utf-8")
        doc = (TOOLS.parent / "docs" / "chinese-exam-json-schema.md").read_text(encoding="utf-8")
        for u in mine["units"]:
            self.assertIn(f"{u['code']}: '{u['name']}'", ts)
            self.assertIn(f"| `{u['code']}` | {u['name']} |", doc)


class ImportTest(unittest.TestCase):
    def test_paper(self):
        box = Box(self)
        paper = box.paper()
        self.assertEqual(box.errors(paper), [])
        it = items(paper)
        self.assertEqual(it[3]["type"], "multi")  # 多選題大題只有一個正確選項，仍是多選
        self.assertEqual(it[3]["answer"], ["B"])
        self.assertEqual(it[1]["refs"], [{"text": "第二段", "passage": "p1a", "paragraph": 2, "line": None}])
        self.assertEqual(it[2]["refs"][0]["paragraph"], 3)  # 縮排引文不算段
        self.assertEqual(it[4]["refs"], [{"text": "甲詩第二行", "passage": "p4a", "paragraph": None, "line": 2}])
        self.assertEqual([p["points"] for p in paper["parts"]], [8, 10])
        self.assertEqual([p["before"] for p in paper["sections"][2]["groups"][0]["passages"]], [4, 5])
        self.assertEqual(paper["sections"][0]["groups"][0]["passages"][0]["rights"], ["r999-01", "r999-02"])
        self.assertEqual(it[3]["rights"], ["r999-03"])

    def test_wrong_drafts_stop(self):
        def bad(change):
            with self.assertRaises(imp.DraftError) as e:
                Box(self, change=change).paper()
            return str(e.exception)
        self.assertIn("不認識的欄位", bad(lambda d: d["groups"][0]["items"][0].update(answer="B")))
        self.assertIn("官方答案檔", bad(lambda d: d["groups"][0]["items"][0].update(type="multi")))
        self.assertIn("不知道指哪一篇", bad(lambda d: d["groups"][0]["items"][0].update(stem="上文第九段的意思是：")))
        self.assertIn("找不到", bad(lambda d: d["groups"][0]["items"][0].update(refs=[{"text": "第八段"}])))
        self.assertIn("缺 [3]", bad(lambda d: d["groups"].pop(1)))
        self.assertIn("rights.json 的標的", bad(lambda d: d["groups"][2]["passages"].pop(1)))

    def test_manual_ref_to_text_outside_the_paper(self):
        def change(d):
            q = d["groups"][2]["items"][1]
            q.update(stem="由全篇的首段來看，乙文怎麼說？（占2分）", refs=[{"text": "首段", "passage": None}])
        box = Box(self, change=change)
        paper = box.paper()
        self.assertEqual(items(paper)[5]["refs"], [{"text": "首段", "passage": None, "paragraph": None, "line": None}])
        self.assertEqual(box.errors(paper), [])

    def test_split_drafts_merge(self):
        with tempfile.TemporaryDirectory() as td:
            d = draft()
            for i, groups in ((2, d["groups"][:1]), (1, d["groups"][1:])):
                Path(td, f"{PID}.{i}.json").write_text(json.dumps({**d, "groups": groups, "pages_checked": [i], "reviewed": i == 1}), encoding="utf-8")
            out = imp.load_draft(PID, td)
        self.assertEqual([g["items"][0]["no"] for g in out["groups"]], [1, 3, 4])
        self.assertEqual((out["pages_checked"], out["reviewed"]), ([1, 2], False))

    @unittest.skipUnless(Image and shutil.which("pdftoppm"), "需要 PIL 與 pdftoppm")
    def test_crop(self):
        with tempfile.TemporaryDirectory() as td:
            page = Image.new("L", (600, 800), 255)
            ImageDraw.Draw(page).rectangle([150, 150, 300, 250], fill=0)
            pdf = Path(td, "zh", "999-paper.pdf")
            pdf.parent.mkdir()
            page.save(pdf, "PDF", resolution=72)
            sha = hashlib.sha256(pdf.read_bytes()).hexdigest()
            self.assertEqual(imp.find_pdf([td], "zh/999-paper.pdf", sha), str(pdf))
            with self.assertRaises(imp.DraftError):
                imp.find_pdf([td], "zh/999-paper.pdf", "0" * 64)
            cut = imp.Cropper(str(pdf)).crop("t", {"page": 1, "bbox_pt": [100, 100, 400, 400]})
            self.assertAlmostEqual(cut.width / cut.height, 150 / 100, delta=0.05)
            with self.assertRaises(imp.DraftError):
                imp.Cropper(str(pdf)).crop("t", {"page": 1, "bbox_pt": [400, 400, 500, 500]})


class TakedownTest(unittest.TestCase):
    def remove(self, *ids):
        rows = copy.deepcopy(RIGHTS)
        for e in rows:
            if e["id"] in ids:
                e["decision"] = "remove"
        box = Box(self, rows)
        paper = box.paper()
        self.assertEqual(box.errors(paper), [])
        return box, paper

    def test_whole_passage(self):
        box, paper = self.remove("r999-01")
        p = paper["sections"][0]["groups"][0]["passages"][0]
        self.assertTrue(p["removed"])
        self.assertEqual((p["paragraphs"], p["notes"], p["figures"]), ([], [], []))
        self.assertFalse(box.fig.exists())
        text = json.dumps(paper["sections"], ensure_ascii=False)
        self.assertNotIn("河邊有一棵樹", text)
        self.assertIn("耕者", text)  # 其他篇章不變
        self.assertEqual(p["source"]["printed"], "改寫自王小明〈河邊的樹〉")

    def test_one_paragraph(self):
        _, paper = self.remove("r999-02")
        rows = paper["sections"][0]["groups"][0]["passages"][0]["paragraphs"]
        self.assertEqual([bool(p.get("removed")) for p in rows], [False, True, False, False])
        self.assertEqual(rows[1]["text"], "")

    def test_one_option(self):
        _, paper = self.remove("r999-03")
        self.assertEqual(items(paper)[3]["options"]["B"], "")
        self.assertEqual(items(paper)[3]["removed_options"], ["B"])
        self.assertEqual(items(paper)[3]["answer"], ["B"])

    def test_check_does_not_delete_files(self):
        box = Box(self, [dict(e, decision="remove") for e in RIGHTS])
        i = imp.Importer(box.cfg, str(box.root))
        i.checking = True
        i.paper(PID, box.draft)
        self.assertTrue(box.fig.exists())


class ValidateTest(unittest.TestCase):
    def expect(self, message, change, **kw):
        box = Box(self)
        paper = box.paper()
        change(paper)
        self.assertRegex("\n".join(box.errors(paper, **kw)), message)

    def test_catches_mistakes(self):
        p1 = lambda p: p["sections"][0]["groups"][0]["passages"][0]  # noqa: E731
        q = lambda n: lambda p: items(p)[n]  # noqa: E731
        cases = [
            ("answer-keys.json 是 B", lambda p: q(1)(p).update(answer="A")),
            ("沒有寫 public_domain", lambda p: q(3)(p)["passages"][0].update(public_domain=None)),
            ("只能擇一", lambda p: p1(p).update(public_domain="作者過世很久")),
            ("和 rights.json 的", lambda p: p1(p)["source"].update(printed="改寫自王大明〈河邊的樹〉")),
            ("在這裡找不到", lambda p: p1(p)["paragraphs"][1].update(text="<w>雨</w>")),
            ("rights 要列出", lambda p: p1(p).update(rights=[])),
            ("rights 和 rights.json 不同", lambda p: p.update(rights=[])),
            ("removed 不一致", lambda p: p1(p).update(removed=True, paragraphs=[])),
            ("沒有標 <u> 或 <w>", lambda p: p1(p)["paragraphs"][1].update(text="李小華〈雨〉寫道")),
            ("refs 應該依序列出", lambda p: q(1)(p).update(refs=[])),
            ("只有 3 段", lambda p: q(1)(p)["refs"][0].update(paragraph=4)),
            ("n 只算 kind 是 p", lambda p: p1(p)["paragraphs"][2].update(n=3)),
            ("標籤沒有收尾", lambda p: q(1)(p).update(stem="上文第二段畫底線處的<u>意思是：")),
            ("沒有對應的開頭", lambda p: q(1)(p)["options"].update(A="意思</b>")),
            ("不允許的標籤", lambda p: q(1)(p)["options"].update(A="<em>意思</em>")),
            ("半形標點", lambda p: q(1)(p)["options"].update(A="意思,很多")),
            ("排版空格", lambda p: q(1)(p)["options"].update(A="意 思")),
            (r"空格要寫成", lambda p: q(1)(p)["options"].update(A="意＿＿思")),
            ("拆開的圈號", lambda p: q(1)(p)["options"].update(A="○1正確")),
            ("造字或亂碼", lambda p: q(1)(p)["options"].update(A="意\ue001思")),
            (r"\[\[PASSAGE:k\]\] 標記", lambda p: q(3)(p).update(stem="依據下文，敘述適當的是：")),
            ("這 5 個選項", lambda p: q(3)(p)["options"].pop("E")),
            ("分成一樣多格", lambda p: q(2)(p)["options"].update(A="讚嘆")),
            ("不能有選項、答案", lambda p: q(4)(p).update(answer="A")),
            ("不能收錄官方", lambda p: q(4)(p).update(rubric="x")),
            ("不能用的字詞", lambda p: q(4)(p).update(stem=q(4)(p)["stem"] + "參考答案")),
            ("在 limit_text 裡找不到", lambda p: q(4)(p)["constructed"]["parts"][0].update(limit=12)),
            ("limit_text 要照抄", lambda p: q(4)(p)["constructed"]["parts"][0].update(limit_text="作答字數：10 字")),
            ("no_copy 和題幹不一致", lambda p: q(4)(p)["constructed"]["parts"][1].update(no_copy=True) or q(4)(p).update(
                stem=q(4)(p)["stem"].replace("，不可抄錄原文", "")) or q(4)(p)["constructed"]["parts"][0].update(limit_text="作答字數：10字以內")),
            ("題本印的配分加總", lambda p: q(5)(p).update(stem="乙文怎麼說？（占3分）")),
            ("pick 是要勾幾個", lambda p: q(4)(p)["constructed"]["parts"][1]["slots"][0].update(pick=3)),
            ("單元不在清單", lambda p: q(1)(p)["tags"].update(units=["nope"])),
            ("標題寫 10 分", lambda p: p["sections"][2]["groups"][0].update(heading="第一題（占10分）") or q(5)(p).update(points=3)),
            ("before 不能往回", lambda p: p["sections"][2]["groups"][0]["passages"].reverse()),
            ("找不到圖檔", lambda p: p1(p)["figures"][0].update(file=f"{common.FIGURES_REL}/{PID}/p1aa.jpg")),
            ("出處要放 source", lambda p: p1(p)["paragraphs"][3].update(text="樹沒有說話。（王小明〈河邊的樹〉）")),
        ]
        for message, change in cases:
            with self.subTest(message):
                self.expect(message, change)
        self.expect("官方答案檔 是 D", lambda p: None, answers={**config().key(PID), 1: "D"})

    def test_each_points(self):
        """「各占2分」不能直接加總，要用每格配分核對；一份配分可以分在兩格。"""
        def change(d):
            d["groups"][2]["items"][1].update(stem="寫出路徑。（「感官」與「大腦」各占1分，作答字數：三處各10字以內。）", constructed={"parts": [{
                "points": 2, "limit_text": "作答字數：三處各10字以內",
                "slots": [{"label": "感官", "limit": 10, "points": 1}, {"label": "大腦一", "limit": 10, "points": 1}, {"label": "大腦二", "limit": 10}]}]})
        box = Box(self, change=change)
        paper = box.paper()
        self.assertEqual((items(paper)[5]["points"], box.errors(paper)), (2, []))
        items(paper)[5]["constructed"]["parts"][0]["slots"][0]["points"] = 2
        self.assertIn("各格配分加總", "\n".join(box.errors(paper)))

    def test_partial(self):
        box = Box(self, change=lambda d: d["groups"].pop(1))
        paper = box.paper(partial=True)
        self.assertEqual(box.errors(paper, partial=True), [])
        self.assertTrue(box.errors(paper))

    def test_register(self):
        def errors(**change):
            r = common.Report("x")
            val.check_register(r, config([dict(RIGHTS[0], **change)]))
            return "\n".join(r.errors)
        self.assertEqual(errors(), "")
        self.assertIn("decision", errors(decision="yes"))
        self.assertIn("protected 要有作者", errors(authors=[]))
        self.assertIn("targets", errors(targets=["p1"]))
        self.assertIn("note", errors(status="confirm"))
        self.assertIn("整理成", errors(printed="甲•乙"))

    def test_answer_text(self):
        self.assertEqual(val.parse_answers("  1   C   21   A\n 12  ／  25  BE\n"), {1: "C", 21: "A", 12: "／", 25: "BE"})


def solution(paper):
    def choice(it):
        return {k: {"select": k in it["answer"], "reason": "和原文的意思對照。"} for k in it["options"]}
    evidence = {1: [{"passage": "p1a", "paragraph": 2, "quote": "樹的肩上", "point": "把樹寫成有肩膀的人。"}],
                2: [{"passage": "p1a", "paragraph": 3, "quote": "唉", "point": "感嘆樹的沉默。"}],
                3: [{"passage": "q3a", "paragraph": 1, "quote": "田中有株", "point": "說明樹樁的位置。"}],
                4: [{"passage": "p4a", "paragraph": None, "quote": "疑是地上霜", "point": "把月光看成霜。"}],
                5: [{"passage": "p4b", "paragraph": None, "quote": "了嗎", "point": "是一個問句。"}],
                6: [{"passage": None, "paragraph": None, "quote": None, "point": "課本學過的觀念。"}]}
    parts = {4: [{"label": "1", "points": 2, "answers": [{"label": None, "text": "月光像霜一樣白", "checked": None}], "scoring_points": [{"points": 2, "text": "寫出月光與霜"}]},
                 {"label": "2", "points": 4, "answers": [{"label": "勾選", "text": None, "checked": ["甲"]}, {"label": "①", "text": "思鄉", "checked": None}, {"label": "②", "text": "看見月亮", "checked": None}],
                  "scoring_points": [{"points": 2, "text": "勾選正確"}, {"points": 2, "text": "說明理由"}]}],
             5: [{"label": None, "points": 2, "answers": [{"label": None, "text": "他在發問", "checked": None}], "scoring_points": [{"points": 2, "text": "寫出發問"}]}]}
    out = []
    for no, it in items(paper).items():
        con, p, key = it["type"] == "constructed", (it.get("stats") or {}).get("P"), "".join(it["answer"] or "") or None
        out.append({"no": no, "type": it["type"], "key_idea": "先找出題目問的那一段。", "evidence": evidence[no], "options": None if con else choice(it),
                    "parts": parts[no] if con else None, "common_mistake": None,
                    "difficulty": {"level": "穩定基礎", "official_p": p, "basis": "本站估計" if p is None else "官方答對率"},
                    "check": {"official": key, "solver_a": key or "要點相同", "solver_b": key or "要點相同", "agree": True, "independent": True, "note": None}, "flags": []})
    return {"schema": common.SOLUTIONS_SCHEMA, "paper_id": PID, "note": "本站自撰。", "items": out, "passages": [
        {"passage": "q3a", "translation": ["宋國有個種田的人，田裡有一截樹樁。"], "glossary": [{"term": "株", "meaning": "露在地面的樹樁。"}]},
        {"passage": "p4a", "translation": ["床前灑滿月光，看起來像地上結了霜。"], "glossary": []}]}


class SolutionTest(unittest.TestCase):
    def errors(self, change=None, rights=None, **kw):
        paper = Box(self, rights).paper()
        sol = solution(paper) if rights is None else solution(Box(self).paper())
        if change:
            change(sol)
        return "\n".join(sols.validate(sol, paper, **kw).errors)

    def test_ok(self):
        self.assertEqual(self.errors(), "")

    def test_still_ok_after_takedown(self):
        """選文下架以後，詳解不必跟著改也能通過。"""
        self.assertEqual(self.errors(rights=[dict(e, decision="remove") for e in RIGHTS]), "")

    def test_catches_mistakes(self):
        q = lambda n: lambda s: s["items"][n - 1]  # noqa: E731
        cases = [
            ("引文和 p1a第 2 段的原文不同", lambda s: q(1)(s)["evidence"][0].update(quote="樹的手上")),
            ("沒有第 9 段", lambda s: q(1)(s)["evidence"][0].update(paragraph=9)),
            ("這一題沒有篇章", lambda s: q(1)(s)["evidence"][0].update(passage="p4a")),
            ("理由選的是 A", lambda s: q(1)(s)["options"]["A"].update(select=True) or q(1)(s)["options"]["B"].update(select=False)),
            ("每個選項都要有理由", lambda s: q(1)(s)["options"].pop("D")),
            ("題本限 10 字", lambda s: q(4)(s)["parts"][0]["answers"][0].update(text="月光照在地上看起來像霜一樣白")),
            ("checked 要從", lambda s: q(4)(s)["parts"][1]["answers"][0].update(checked=["甲", "乙"])),
            ("scoring_points 加總", lambda s: q(5)(s)["parts"][0]["scoring_points"][0].update(points=1)),
            ("不能提供語譯", lambda s: s["passages"].append({"passage": "p1a", "translation": ["一", "二", "三", "四"], "glossary": []})),
            ("缺語譯", lambda s: s["passages"].pop()),
            ("選文裡的詞", lambda s: s["passages"][0]["glossary"][0].update(term="兔")),
            ("agree 和實際", lambda s: q(1)(s)["check"].update(solver_b="A")),
            ("要在 flags 說明", lambda s: q(1)(s)["check"].update(solver_b="A", agree=False)),
            ("要在 flags 說明原因", lambda s: q(1)(s)["check"].update(independent=False)),
            ("independent 應該是 false", lambda s: q(1)(s).update(flags=[{"severity": "resolved", "detail": "第二位解題者先看到答案，不算獨立解題。"}])),
            ("official_p 應該是 0.5", lambda s: q(1)(s)["difficulty"].update(official_p=0.9)),
            ("不能出現", lambda s: q(1)(s).update(key_idea="依據大考中心的說法來判斷。")),
            ("缺題", lambda s: s["items"].pop()),
        ]
        for message, change in cases:
            with self.subTest(message):
                self.assertRegex(self.errors(change), message)

    def test_no_copy(self):
        self.assertEqual(sols.copied("他說疑是地上霜而已", "床前明月光疑是地上霜", 5), "疑是地上霜")
        self.assertIsNone(sols.copied("月光像霜", "床前明月光疑是地上霜", 5))


class RepoTest(unittest.TestCase):
    def test_commands_run(self):
        """現有資料通過檢查；還沒有轉錄稿時也要能跑。"""
        for main, args in ((imp.main, ["--all", "--check"]), (val.main, ["--all", "-q"]), (val.main, ["--rights"]), (sols.main, ["--all", "-q"]), (passages_doc.main, ["--check"])):
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                code = main(args)
            self.assertEqual(code, 0, out.getvalue())

    def test_docs_example_is_valid(self):
        """文件裡的轉錄稿範例可以匯入，而且通過檢查。"""
        guide = (TOOLS.parent / "docs" / "chinese-transcription-guide.md").read_text(encoding="utf-8")
        example = json.loads(re.search(r"<!-- example -->\n```json\n(.*?)\n```", guide, re.S).group(1))
        with tempfile.TemporaryDirectory() as td:
            Path(td, f"{example['paper']}.json").write_text(json.dumps(example), encoding="utf-8")
            pid, cfg = example["paper"], common.Config()
            paper = imp.Importer(cfg, td).paper(pid, imp.load_draft(pid, td), partial=True)
            r = val.validate(paper, root=td, cfg=cfg, partial=True)
        self.assertEqual(r.errors, [])


if __name__ == "__main__":
    unittest.main()
