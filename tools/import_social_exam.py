#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把學測社會科 111–115 的轉錄稿整理成 `gsat-social-exam/v1`（docs/social-exam-json-schema.md）。

  python3 -I tools/import_social_exam.py --src /path/to/soc100 --stats /path/to/stats.json
  python3 -I tools/import_social_exam.py --src … --stats … --year 115 --no-figures

--src 底下要有 past/{year}.json（逐題轉錄）、past/fig/*.png（題圖）、papers/{year}-answer.txt（官方選擇題答案）。
人工決定的東西放在 tools/social_import/：
  papers.json   大題結構、底線與粗體、表格合併、轉錄漏掉的表格、更正紀錄、配分例外、待決事項
  figures.json  每張圖的圖號、種類、替代文字、在 PDF 的位置、需要確認出處的理由

輸出：data/exams/parsed-social/{id}.json、data/exams/figures-social/{id}/*、data/exams/parsed-social-todo.json。
只有這支程式需要 PIL（壓圖）；檢查用 tools/validate_social_exam.py，不需要另外裝套件。

不收：官方非選擇題參考答案、評分原則、評分標準。非選擇題只有題目、配分與作答表格。
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(ROOT, "tools", "social_import")
PARSED = os.path.join(ROOT, "data", "exams", "parsed-social")
FIGURES = os.path.join(ROOT, "data", "exams", "figures-social")
TODO = os.path.join(ROOT, "data", "exams", "parsed-social-todo.json")

SCHEMA = "gsat-social-exam/v1"
SUBJECTS = {"歷史": "history", "地理": "geography", "公民": "civics"}
CJK = r"\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef"
MARK = re.compile(r"\[\[(TABLE|FIG):(\d+)\]\]")
FULL_SCORE = 144
TIME_MINUTES = 110
MAX_WIDTH = 1000
# 例外寬度：三張並排的影像與四格地圖縮到 1000 會看不清楚標記；雜訊多的照片縮小一點，檔案才不會太大
WIDTHS = {"111-36a": 1300, "115-57a": 1200, "112-36a": 700, "115-19a": 800, "115-45a": 640, "114-24a": 800}
# 113 第 29 題的四個選項印在同一張圖裡，切成四張（左、上、右、下，單位是來源圖的像素）
OPTION_CROPS = {"113-29a": {"A": (100, 0, 560, 365), "B": (700, 0, 1110, 365),
                            "C": (100, 367, 560, 735), "D": (700, 367, 1110, 735)}}


def read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(path, value):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(value, f, ensure_ascii=False, indent=1)
        f.write("\n")


def sha256(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def clean_text(s):
    """去掉中文與英數之間的排版空格、行尾空白；英文單字之間的空格保留。"""
    s = s.replace("\r", "").replace("\u00a0", " ")
    s = re.sub(rf"(?<=[{CJK}])[ \t]+(?=[0-9A-Za-z(])", "", s)
    s = re.sub(rf"(?<=[0-9A-Za-z)%])[ \t]+(?=[{CJK}])", "", s)
    s = re.sub(r"[ \t]+\n", "\n", s)
    return s.strip()


def stem_points(stem):
    """非選擇題配分：題幹括號裡的「N分」加總（「2分，25字內」算 2）；同一個括號只算第一個。"""
    total = 0
    for inner in re.findall(r"（([^（）]*)）", stem):
        if m := re.search(r"(?<![0-9])(\d+)分", inner):
            total += int(m.group(1))
    return total


def parse_answers(text):
    """官方答案檔（表格轉文字）：一列有幾組「題號 答案」；非選擇題是「／」。"""
    out = {}
    for line in text.splitlines():
        for no, ans in re.findall(r"(?<!\d)(\d{1,2})\s+([A-D]|／|/)(?=\s|$)", line):
            if out.setdefault(int(no), ans.replace("/", "／")) != ans.replace("/", "／"):
                raise SystemExit(f"答案檔第 {no} 題出現兩種答案")
    return out


def split_markers(text):
    """拿掉標記前單獨一行的「表N」，換成 captions；回傳 (文字, {表格序: 表號})。"""
    captions = {}

    def take(m):
        captions[int(m.group(2))] = m.group(1)
        return f"\n[[TABLE:{m.group(2)}]]"

    return re.sub(r"\n(表\d+)\n\[\[TABLE:(\d+)\]\]", take, text), captions


def reindex(text, tables, figures):
    """文字裡用到的表與圖重新從 1 編號；回傳 (文字, 用到的表, 用到的圖)。"""
    used = {"TABLE": [], "FIG": []}
    src = {"TABLE": tables, "FIG": figures}

    def sub(m):
        kind, k = m.group(1), int(m.group(2))
        if not 1 <= k <= len(src[kind]):
            raise SystemExit(f"標記超出範圍：{m.group(0)}")
        if k not in used[kind]:
            used[kind].append(k)
        return f"[[{kind}:{used[kind].index(k) + 1}]]"

    out = MARK.sub(sub, text)
    return out, [(k, tables[k - 1]) for k in used["TABLE"]], [figures[k - 1] for k in used["FIG"]]


class Images:
    """壓圖：一律灰階；線條圖用 16 階 PNG，照片與暈渲圖在 PNG 很大時改用 JPEG。"""

    def __init__(self, src, enabled):
        self.src, self.enabled = src, enabled
        if enabled:
            from PIL import Image, ImageChops
            self.Image, self.Chops = Image, ImageChops

    def trim(self, im):
        box = self.Chops.difference(im, self.Image.new("L", im.size, 255)).point(lambda v: 255 if v > 24 else 0).getbbox()
        if not box:
            return im
        x0, y0, x1, y1 = box
        return im.crop((max(0, x0 - 6), max(0, y0 - 6), min(im.width, x1 + 6), min(im.height, y1 + 6)))

    def save(self, name, out_dir, fig_id, crop=None, photo=False):
        im = self.Image.open(os.path.join(self.src, name + ".png")).convert("L")
        im = self.trim(im.crop(crop) if crop else im)
        cap = WIDTHS.get(name, MAX_WIDTH)
        if im.width > cap:
            im = im.resize((cap, round(im.height * cap / im.width)), self.Image.LANCZOS)
        png = io.BytesIO()
        # 16 階剛好是 PNG 的 4 位元灰階
        pal = im.point(lambda v: (v + 8) // 17).convert("P")
        pal.putpalette([c for i in range(16) for c in (i * 17,) * 3])
        pal.save(png, "PNG", optimize=True, bits=4)
        jpg = io.BytesIO()
        im.save(jpg, "JPEG", quality=72, optimize=True, progressive=True)
        n_png, n_jpg = len(png.getvalue()), len(jpg.getvalue())
        use_jpg = n_jpg < n_png if photo else (n_png > 120_000 and n_jpg < n_png * 0.7)
        ext, data = (".jpg", jpg.getvalue()) if use_jpg else (".png", png.getvalue())
        path = os.path.join(out_dir, fig_id + ext)
        os.makedirs(out_dir, exist_ok=True)
        with open(path, "wb") as f:
            f.write(data)
        return path, im.width, im.height


class Importer:
    def __init__(self, src, stats, figures):
        self.src = src
        self.cfg = read_json(os.path.join(CONFIG, "papers.json"))
        self.figs = read_json(os.path.join(CONFIG, "figures.json"))["figures"]
        self.stats = read_json(stats)["soc"]
        self.images = Images(os.path.join(src, "past", "fig"), figures)
        self.used_figs, self.used_fixes = set(), set()

    def fixes(self, at, text, where):
        """套用底線、粗體與文字修正；find 找不到或出現不只一次就停下來。"""
        for kind in ("emphasis", "text_fixes"):
            for i, fix in enumerate(self.cfg[kind]):
                if fix["at"] != at or fix["find"] not in text or fix.get("where", where) != where:
                    continue
                if text.count(fix["find"]) != 1:
                    raise SystemExit(f"{at}：修正的文字出現不只一次：{fix['find']}")
                text = text.replace(fix["find"], fix["replace"])
                self.used_fixes.add((kind, i))
        return text

    def figure(self, pid, name, option=None):
        """name 是來源圖檔名（不含 .png），例如 113-29a。"""
        key = f"{name}#{option}" if option else name
        cfg = self.figs[key]
        self.used_figs.add(key)
        fig_id = "f" + name.split("-")[1] + (option.lower() if option else "")
        out_dir = os.path.join(FIGURES, pid)
        if cfg.get("removed"):
            return self.removed_figure(pid, fig_id, cfg)
        if self.images.enabled and not cfg.get("recropped"):
            crop = OPTION_CROPS[name][option] if option else None
            photo = cfg["kind"] in ("photo", "illustration", "document")
            path, w, h = self.images.save(name, out_dir, fig_id, crop, photo)
        else:
            old = [f for f in (os.path.join(out_dir, fig_id + e) for e in (".png", ".jpg")) if os.path.exists(f)]
            if not old:
                raise SystemExit(f"{pid} 沒有 {fig_id} 的圖檔" + ("（重新裁切的圖要留在版控裡）" if cfg.get("recropped") else "，請拿掉 --no-figures"))
            path, w, h = old[0], 0, 0
            if self.images.enabled:
                with self.images.Image.open(path) as im:
                    w, h = im.size
        out = {"id": fig_id, "label": cfg["label"], "kind": cfg["kind"], "alt": cfg["alt"],
               "file": os.path.relpath(path, ROOT).replace(os.sep, "/"), "width": w, "height": h,
               "source": {"page": cfg["page"], "bbox_pt": cfg["bbox_pt"]}}
        if cfg.get("rights_note"):
            out["rights_check"] = True
        return out

    def removed_figure(self, pid, fig_id, cfg):
        """已下架的圖：不重新產生圖檔，檔名與寬高沿用上一次的輸出。"""
        old = {f["id"]: f for f in all_figures(read_json(os.path.join(PARSED, pid + ".json")))}[fig_id]
        out = {"id": fig_id, "label": cfg["label"], "kind": cfg["kind"], "alt": cfg["alt"],
               "file": old["file"], "width": old["width"], "height": old["height"],
               "source": {"page": cfg["page"], "bbox_pt": cfg["bbox_pt"]}, "removed": True}
        if cfg.get("rights_note"):
            out["rights_check"] = True
        return out

    def table(self, at, k, new_k, rows, caption, answer_form):
        """k 是轉錄稿裡的序號（設定檔用這個），new_k 是輸出的序號。"""
        key = f"{at}#{k}"
        cfg = self.cfg["tables"].get(key) or self.cfg["tables"].get(f"{at}#{new_k}") or {}
        rows = [[self.fixes(at, clean_text(c), "tables") for c in row] for row in cfg.get("rows", rows)]
        out = {"id": f"t{new_k}", "caption": caption or self.cfg["captions"].get(key),
               "kind": "answer_form" if answer_form else "data", "header_rows": cfg.get("header_rows", 1), "rows": rows}
        for field in ("merges", "note"):
            if field in cfg:
                out[field] = cfg[field]
        return out

    def block(self, at, pid, text, tables, figures, answer_form):
        """一段文字（題組共用題文或小題題幹）連同用到的表與圖。"""
        text, captions = split_markers(clean_text(text))
        text = self.fixes(at, text, "stem")
        text, used_tables, used_figs = reindex(text, tables, figures)
        return (text.strip(),
                [self.table(at, k, i, rows, captions.get(k), answer_form) for i, (k, rows) in enumerate(used_tables, 1)],
                [self.figure(pid, name) for name in used_figs])

    def item(self, year, pid, q):
        no, at = q["no"], f"{year}-{q['no']}"
        names = [os.path.basename(f)[:-4] for f in q["figs"]]
        single = q["type"] == "single"
        text, source = q["stem"], list(q["tables"])
        for i, add in enumerate(self.cfg["added_tables"]):
            if add["at"] == at:
                source.append(add["rows"])
                text += f"\n[[TABLE:{len(source)}]]"
                self.used_fixes.add(("added_tables", i))
        stem, tables, figures = self.block(at, pid, text, source, names, not single)
        out = {"no": no, "label": str(no), "type": "single" if single else "constructed",
               "subject": SUBJECTS[q["subject"]], "stem": stem, "options": None, "answer": None,
               "points": 2 if single else self.cfg["points"].get(at) or stem_points(stem)}
        if single:
            out["options"] = {k: self.fixes(at, clean_text(v), "options") for k, v in q["options"].items()}
            out["answer"] = q["answer"]
            crops = [n for n in names if n in OPTION_CROPS]
            if crops:
                out["options"] = {k: "" for k in q["options"]}
                out["options_figures"] = {k: self.figure(pid, crops[0], k) for k in q["options"]}
            s = self.stats[str(year)][str(no)]
            out["stats"] = {"P": round(s["P"] / 100, 4), "D": round(s["D"] / 100, 4)}
        else:
            out["constructed"] = {"official_answer_stored": False, "has_drawing": at in self.cfg["drawing"],
                                  "sheet_only": at in self.cfg["sheet_only"]}
        out["figures"], out["tables"] = figures, tables
        return out

    def paper(self, year):
        pid = f"gsat-social-{year}"
        src_file = os.path.join(self.src, "past", f"{year}.json")
        questions = read_json(src_file)
        if [q["no"] for q in questions] != list(range(1, len(questions) + 1)):
            raise SystemExit(f"{year}：題號不連續")
        answer_file = os.path.join(self.src, "papers", f"{year}-answer.txt")
        with open(answer_file, encoding="utf-8") as f:
            answers = parse_answers(f.read())
        for q in questions:
            want = answers.get(q["no"])
            if want != (q["answer"] if q["type"] == "single" else "／"):
                raise SystemExit(f"{year} 第 {q['no']} 題：轉錄答案 {q['answer']} 與官方答案檔 {want} 不同")
        if len(answers) != len(questions):
            raise SystemExit(f"{year}：答案檔 {len(answers)} 題，轉錄 {len(questions)} 題")

        sections, parts = [], []
        for si, sec in enumerate(self.cfg["years"][str(year)]["sections"], 1):
            groups, last = [], None
            for q in questions[sec["from"] - 1:sec["to"]]:
                if q["group"] is None or q["group"] != last:
                    groups.append({"id": f"s{si}g{len(groups) + 1}", "group_label": None, "stem": None,
                                   "figures": [], "tables": [], "items": []})
                    if q["group"] is not None:
                        g = groups[-1]
                        names = [os.path.basename(f)[:-4] for f in q["figs"]]
                        g["stem"], g["tables"], g["figures"] = self.block(f"{year}-{q['no']}", pid, q["group"], q["tables"], names, False)
                last = q["group"]
                groups[-1]["items"].append(self.item(year, pid, q))
            for g in groups:
                if g["stem"] is not None:
                    g["group_label"] = f"{g['items'][0]['no']}-{g['items'][-1]['no']}為題組"
            total = sum(i["points"] for g in groups for i in g["items"])
            if total != sec["points"]:
                raise SystemExit(f"{year} s{si}：配分加總 {total}，題本寫 {sec['points']}")
            title = sec.get("title") or sec["part"].split("（")[0]
            sections.append({"id": f"s{si}", "type": sec["type"], "title": title, "instructions": sec["instructions"],
                             "points_total": total, "groups": groups})
            if not parts or parts[-1]["title"] != sec["part"]:
                parts.append({"title": sec["part"], "points": 0, "sections": []})
            parts[-1]["points"] += total
            parts[-1]["sections"].append(f"s{si}")
        return {
            "schema": SCHEMA, "id": pid, "exam": "gsat", "subject": "social", "year": year, "session": "regular",
            "title": f"{year}學年度學科能力測驗社會考科", "time_minutes": TIME_MINUTES, "full_score": FULL_SCORE,
            "sources": {
                "paper": {"name": f"{year}-paper.pdf", "sha256": sha256(os.path.join(self.src, "papers", f"{year}-paper.pdf"))},
                "answer": {"name": f"{year}-answer.pdf", "sha256": sha256(os.path.join(self.src, "papers", f"{year}-answer.pdf"))},
                "transcription": {"name": f"{year}.json", "sha256": sha256(src_file)},
            },
            "scoring_rules": {
                "single": "各題答對者，得該題的分數；答錯、未作答或劃記多於一個選項者，該題以零分計算。",
                "constructed": "非選擇題配分標於題末，本站不自動給分。",
            },
            "parts": parts, "sections": sections,
            "extraction": {
                "method": "依題本影像逐題轉錄，再由 tools/import_social_exam.py 整理結構",
                "corrections": self.cfg["corrections"].get(str(year), []),
                "issues": [],
                "verified_by": "PDF 文字層逐字比對、官方選擇題答案逐題比對、題圖人工檢視",
            },
        }

    def todo(self, years):
        items = list(self.cfg["todo"])
        for key, fig in self.figs.items():
            if fig.get("rights_note"):
                year, rest = key.split("-", 1)
                items.append({"id": f"gsat-social-{year}", "location": f"f{rest}", "kind": "figure_rights",
                              "status": "resolved" if fig.get("removed") else "open",
                              "detail": f"{fig['label'] or '（無圖號）'}：{fig['rights_note']}。" + ("已下架。" if fig.get("removed") else "")})
        return {
            "description": "學測社會科（111–115）結構化資料的待決事項。能依題本確定的已直接修正；這裡只列需要人判斷、或之後才做的事。",
            "fields": {
                "id": "考卷 id；* 表示全部 5 卷",
                "location": "題號、圖的 id 或欄位名稱",
                "kind": "answer_area（作答區只印在答題卷）｜content（內容或來源待補）｜stats（官方統計不完整）｜tags（分科待確認）｜figure_rights（題本使用第三方照片或圖像，公開前要確認能不能使用）",
                "status": "open｜deferred（排到後續階段）｜resolved",
            },
            "items": items,
        }


def main():
    ap = argparse.ArgumentParser(description="學測社會科轉錄稿 → gsat-social-exam/v1")
    ap.add_argument("--src", required=True, help="轉錄稿與題本的資料夾（past/、papers/）")
    ap.add_argument("--stats", required=True, help="全國答對率 stats.json")
    ap.add_argument("--year", type=int, action="append", help="只做某一年（可重複）")
    ap.add_argument("--no-figures", action="store_true", help="不重壓圖片（沿用既有圖檔與尺寸）")
    a = ap.parse_args()
    imp = Importer(a.src, a.stats, not a.no_figures)
    years = a.year or [int(y) for y in imp.cfg["years"]]
    for year in years:
        paper = imp.paper(year)
        path = os.path.join(PARSED, paper["id"] + ".json")
        if a.no_figures:
            keep_sizes(paper, path)
        write_json(path, paper)
        items = [i for s in paper["sections"] for g in s["groups"] for i in g["items"]]
        print(f"{paper['id']}：{len(items)} 題，單選 {sum(i['type'] == 'single' for i in items)}")
    if not a.year:
        unused = [k for k in imp.figs if k not in imp.used_figs]
        for kind in ("emphasis", "text_fixes", "added_tables"):
            unused += [f"{f['at']} {f.get('find', kind)}" for i, f in enumerate(imp.cfg[kind]) if (kind, i) not in imp.used_fixes]
        if unused:
            raise SystemExit("設定檔有沒用到的項目：" + "、".join(unused))
        write_json(TODO, imp.todo(years))
    return 0


def all_figures(paper):
    for s in paper["sections"]:
        for g in s["groups"]:
            yield from g["figures"]
            for i in g["items"]:
                yield from i["figures"]
                yield from (i.get("options_figures") or {}).values()


def keep_sizes(paper, path):
    """--no-figures：寬高沿用上一次的輸出。"""
    old = {f["id"]: f for f in all_figures(read_json(path))}
    for f in all_figures(paper):
        f["width"], f["height"] = old[f["id"]]["width"], old[f["id"]]["height"]


if __name__ == "__main__":
    sys.exit(main())
