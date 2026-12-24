#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把自然科轉錄稿整理成 `gsat-science-exam/v1`（docs/science-exam-json-schema.md），並從題本 PDF 裁圖。

  python3 -I tools/import_science_exam.py --paper gsat-nat-115 --src /path/to/papers
  python3 -I tools/import_science_exam.py --paper gsat-nat-115 --src … --preview /tmp/figs.png   # 只看裁圖
  python3 -I tools/import_science_exam.py --all --no-figures     # 不碰圖，只重做 JSON（不需要 PDF）
  python3 -I tools/import_science_exam.py --all --check          # 輸出和轉錄稿不同步就以 1 結束

輸入（轉錄方法見 docs/science-transcription-guide.md）：
  tools/science_import/drafts/{id}.json   轉錄稿；分頭做時可以拆成 {id}.1.json、{id}.2.json…，會依題號合併
  tools/science_import/papers.json        每份考卷的大題結構、配分、PDF 雜湊
  tools/science_import/answer-keys.json   官方選擇題答案（轉錄稿不寫答案，由這裡填入）
  tools/science_import/stats.json         官方答對率與鑑別度
  --src                                   題本資料夾，找 {src}/{nat|phy|chem|bio}/{年}-paper.pdf（或 {年}_paper）

輸出：data/exams/parsed-science/{id}.json、data/exams/figures-science/{id}/*、data/exams/parsed-science-todo.json。
裁圖需要 pdftoppm 與 PIL；--no-figures、--check 只用標準函式庫。

不收：官方非選擇題參考答案、評分原則。非選擇題只有題目、配分、作答方式與作答表格。
"""
from __future__ import annotations

import argparse
import glob
import hashlib
import io
import os
import shutil
import subprocess
import sys
import tempfile

# python3 -I 不會把這個資料夾放進 sys.path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from science_common import (DRAFTS, EXAM_SCHEMA, FIGURES_REL, PARSED, ROOT, Config, clean_text, dump, image_size,  # noqa: E402
                            paper_meta, read_json, stem_points, write_json)

TODO = os.path.join(ROOT, "data", "exams", "parsed-science-todo.json")
DPI = 250
PAD = 6
MAX_WIDTH = 1000
SCORING = {
    "single": "每題有$n$個選項，其中只有一個是正確或最適當的選項。各題答對者，得該題的分數；答錯、未作答或劃記多於一個選項者，該題以零分計算。",
    "multi": "每題有$n$個選項，其中至少有一個是正確的選項。各題之選項獨立判定，所有選項均答對者，得該題全部的分數；"
             "答錯$k$個選項者，得該題$\\frac{n-2k}{n}$的分數；但得分低於零分或所有選項均未作答者，該題以零分計算。",
    "constructed": "非選擇題配分標於題末，本站不自動給分。",
}
DRAFT_KEYS = {"paper", "transcriber_note", "reference", "groups", "corrections", "todo", "pages_checked", "reviewed"}
GROUP_KEYS = {"label", "stem", "figures", "tables", "items"}
ITEM_KEYS = {"no", "type", "field", "units", "stem", "options", "options_figures", "select_count", "points", "constructed", "figures", "tables"}
FIG_KEYS = {"label", "kind", "alt", "page", "bbox_pt", "mask_pt", "rights_note", "max_width", "photo", "removed"}
TABLE_KEYS = {"caption", "kind", "header_rows", "rows", "merges", "note"}
CONSTRUCTED_KEYS = {"sheet_only", "parts"}


class DraftError(SystemExit):
    pass


def known(at, value, keys):
    """轉錄稿寫錯欄位名稱時停下來，不要默默丟掉。"""
    if not isinstance(value, dict):
        raise DraftError(f"{at}：應該是物件")
    if set(value) - keys:
        raise DraftError(f"{at}：不認識的欄位 {sorted(set(value) - keys)}，可以用的是 {sorted(keys)}")


def load_draft(pid, folder=DRAFTS):
    """{id}.json 或 {id}.*.json；拆開的檔案依第一題的題號合併。"""
    files = sorted(glob.glob(os.path.join(folder, f"{pid}.json")) + glob.glob(os.path.join(folder, f"{pid}.*.json")))
    if not files:
        raise DraftError(f"{pid}：沒有轉錄稿")
    out = {"paper": pid, "reference": None, "groups": [], "corrections": [], "todo": [], "pages_checked": [], "reviewed": True}
    for path in files:
        d, name = read_json(path), os.path.basename(path)
        known(name, d, DRAFT_KEYS)
        if d.get("paper") != pid:
            raise DraftError(f"{name}：paper 應該是 {pid}")
        if d.get("reference") is not None:
            if out["reference"] is not None:
                raise DraftError(f"{name}：參考資料重複")
            out["reference"] = d["reference"]
        for k in ("groups", "corrections", "todo", "pages_checked"):
            out[k] += d.get(k) or []
        out["reviewed"] = out["reviewed"] and d.get("reviewed") is True
    for g in out["groups"]:
        known(f"{pid} 題組", g, GROUP_KEYS)
        if not g.get("items"):
            raise DraftError(f"{pid}：有題組沒有題目")
    out["groups"].sort(key=lambda g: g["items"][0]["no"])
    out["pages_checked"] = sorted(set(out["pages_checked"]))
    return out


def find_pdf(sources, name, sha256):
    """在 --src 找題本；雜湊要和 papers.json 相同。"""
    folder, file = name.split("/")
    year = file.split("-")[0]
    for src in sources:
        for rel in (name, f"{folder}/{year}_paper", file, f"{year}_paper"):
            path = os.path.join(src, rel)
            if os.path.isfile(path):
                with open(path, "rb") as f:
                    if hashlib.sha256(f.read()).hexdigest() == sha256:
                        return path
    raise DraftError(f"找不到題本 {name}（或雜湊和 papers.json 不同），請檢查 --src")


class Cropper:
    """從題本 PDF 裁圖：250 dpi、灰階、裁掉四周空白；線條圖存 16 階 PNG，照片在 JPEG 較小時存 JPEG。"""

    def __init__(self, pdf):
        from PIL import Image, ImageChops, ImageDraw
        self.Image, self.Chops, self.Draw = Image, ImageChops, ImageDraw
        self.pdf, self.pages = pdf, {}

    def page(self, no):
        if no not in self.pages:
            with tempfile.TemporaryDirectory() as td:
                base = os.path.join(td, "p")
                subprocess.run([shutil.which("pdftoppm") or "pdftoppm", "-r", str(DPI), "-f", str(no), "-l", str(no), "-gray", "-png",
                                "-singlefile", self.pdf, base], check=True, timeout=180, capture_output=True)
                self.pages[no] = self.Image.open(base + ".png").convert("L")
        return self.pages[no]

    def crop(self, at, fig):
        try:
            page = self.page(fig["page"])
        except (subprocess.CalledProcessError, FileNotFoundError) as e:
            raise DraftError(f"{at}：第 {fig['page']} 頁算不出來（{e}）") from e
        s = DPI / 72
        x0, y0, x1, y1 = (round(v * s) for v in fig["bbox_pt"])
        if not (0 <= x0 < x1 <= page.width + 2 and 0 <= y0 < y1 <= page.height + 2):
            raise DraftError(f"{at}：bbox_pt 超出頁面或順序不對，應該是 [左, 上, 右, 下]，單位是點：{fig['bbox_pt']}")
        im = page.copy()
        for m in fig.get("mask_pt") or []:
            self.Draw.Draw(im).rectangle([round(v * s) for v in m], fill=255)
        im = im.crop((x0, y0, min(x1, page.width), min(y1, page.height)))
        box = self.Chops.difference(im, self.Image.new("L", im.size, 255)).point(lambda v: 255 if v > 24 else 0).getbbox()
        if not box:
            raise DraftError(f"{at}：裁出來是空白，請檢查 page 與 bbox_pt")
        im = im.crop((max(0, box[0] - PAD), max(0, box[1] - PAD), min(im.width, box[2] + PAD), min(im.height, box[3] + PAD)))
        cap = fig.get("max_width") or MAX_WIDTH
        if im.width > cap:
            im = im.resize((cap, round(im.height * cap / im.width)), self.Image.LANCZOS)
        return im

    def encode(self, im, photo):
        png, jpg = io.BytesIO(), io.BytesIO()
        pal = im.point(lambda v: (v + 8) // 17).convert("P")
        pal.putpalette([c for i in range(16) for c in (i * 17,) * 3])
        pal.save(png, "PNG", optimize=True, bits=4)
        im.save(jpg, "JPEG", quality=75, optimize=True, progressive=True)
        a, b = png.getvalue(), jpg.getvalue()
        use_jpg = len(b) < len(a) if photo else (len(a) > 120_000 and len(b) < len(a) * 0.7)
        return (".jpg", b) if use_jpg else (".png", a)


class Importer:
    def __init__(self, cfg=None, root=ROOT):
        self.cfg, self.root = cfg or Config(), root
        self.cropper, self.pid = None, ""

    def figure(self, at, fig_id, fig):
        at = f"{at} 圖 {fig_id}"
        known(at, fig, FIG_KEYS)
        for k in ("kind", "alt", "page", "bbox_pt"):
            if k not in fig:
                raise DraftError(f"{at}：缺 {k}")
        out = {"id": fig_id, "label": clean_text(fig["label"]) if fig.get("label") else None, "kind": fig["kind"], "alt": clean_text(fig["alt"])}
        folder = os.path.join(self.root, FIGURES_REL, self.pid)
        if fig.get("removed"):
            out.update(file="", width=0, height=0)
        else:
            if self.cropper:
                photo = fig.get("photo", fig["kind"] in ("photo", "illustration"))
                ext, data = self.cropper.encode(self.cropper.crop(at, fig), photo)
                os.makedirs(folder, exist_ok=True)
                with open(os.path.join(folder, fig_id + ext), "wb") as f:
                    f.write(data)
                other = os.path.join(folder, fig_id + (".png" if ext == ".jpg" else ".jpg"))
                if os.path.exists(other):
                    os.remove(other)
            path = next((p for p in (os.path.join(folder, fig_id + e) for e in (".png", ".jpg")) if os.path.exists(p)), None)
            if not path:
                raise DraftError(f"{at}：沒有圖檔，請拿掉 --no-figures 重跑一次")
            ext, w, h = image_size(path)
            out.update(file=f"{FIGURES_REL}/{self.pid}/{fig_id}{ext}", width=w, height=h)
        out["source"] = {"page": fig["page"], "bbox_pt": fig["bbox_pt"]}
        if fig.get("mask_pt"):
            out["source"]["mask_pt"] = fig["mask_pt"]
        if fig.get("rights_note"):
            out["rights_check"] = True
        if fig.get("removed"):
            out["removed"] = True
        return out

    def block(self, at, prefix, b, kind="data"):
        """題文連同自己的圖與表。圖的 id 是 prefix 加 a、b、c…。"""
        tables = []
        for i, t in enumerate(b.get("tables") or [], 1):
            known(f"{at} 表 {i}", t, TABLE_KEYS)
            out = {"id": f"t{i}", "caption": clean_text(t["caption"]) if t.get("caption") else None, "kind": t.get("kind", kind),
                   "header_rows": t.get("header_rows", 1), "rows": [[clean_text(c) for c in row] for row in t["rows"]]}
            for k in ("merges", "note"):
                if t.get(k):
                    out[k] = t[k]
            tables.append(out)
        figures = [self.figure(at, prefix + "abcdefghijklmnop"[i], f) for i, f in enumerate(b.get("figures") or [])]
        return clean_text(b["stem"]) if b.get("stem") else None, figures, tables

    def item(self, q, sec):
        no = q.get("no")
        at = f"{self.pid} 第 {no} 題"
        known(at, q, ITEM_KEYS)
        key = self.cfg.key(self.pid).get(no)
        want = "constructed" if key == "／" else "single" if key and len(key) == 1 else "multi"
        if q.get("type") != want:
            raise DraftError(f"{at}：轉錄稿寫 {q.get('type')}，但官方答案檔這題是 {want}")
        stem, figures, tables = self.block(at, f"f{no}", q, "answer_form" if want == "constructed" else "data")
        out = {"no": no, "label": str(no), "type": want, "field": q.get("field"), "stem": stem or "", "options": None, "answer": None}
        if want == "constructed":
            c = q.get("constructed") or {}
            known(f"{at} constructed", c, CONSTRUCTED_KEYS)
            parts = [{"label": p.get("label"), "points": p.get("points"), "response": p.get("response")} for p in c.get("parts") or []]
            out["points"] = q.get("points") or stem_points(out["stem"])
            out["tags"] = {"units": q.get("units") or []}
            out["constructed"] = {"official_answer_stored": False, "has_drawing": any("draw" in (p["response"] or []) for p in parts),
                                  "sheet_only": bool(c.get("sheet_only")), "parts": parts}
        else:
            pics = q.get("options_figures")
            options = q.get("options") or {k: "" for k in pics or {}}
            out["options"] = {k: clean_text(v) for k, v in options.items()}
            if pics:
                out["options_figures"] = {k: self.figure(at, f"o{no}{k.lower()}", f) for k, f in pics.items()}
            if want == "multi":
                out["select_count"] = q.get("select_count")
            out["answer"] = list(key) if want == "multi" else key
            out["points"] = q.get("points") or sec["choice_points"] or stem_points(out["stem"])
            out["tags"] = {"units": q.get("units") or []}
            s = (self.cfg.stats.get(self.pid) or {}).get(str(no))
            if s:
                out["stats"] = {"P": s[0], "D": s[1]}
        out["figures"], out["tables"] = figures, tables
        return out

    def group(self, gid, g, sec):
        nos = [q.get("no") for q in g["items"]]
        stem, figures, tables = self.block(f"{self.pid} 題組 {nos[0]}–{nos[-1]}", f"g{nos[0]}", g)
        label = g.get("label") or (f"{nos[0]}-{nos[-1]}題為題組" if stem is not None else None)
        return {"id": gid, "group_label": label, "stem": stem, "figures": figures, "tables": tables, "items": [self.item(q, sec) for q in g["items"]]}

    def paper(self, pid, draft, partial=False):
        self.pid = pid
        meta, conf = paper_meta(pid), self.cfg.papers[pid]
        exam, subject, year = meta
        nos = [q.get("no") for g in draft["groups"] for q in g["items"]]
        total = conf["sections"][-1]["to"]
        if not partial and nos != list(range(1, total + 1)):
            missing = sorted(set(range(1, total + 1)) - set(nos))
            raise DraftError(f"{pid}：題號要從 1 到 {total} 各一次；缺 {missing}，重複 {sorted({n for n in nos if nos.count(n) > 1})}")
        sections, parts, used = [], [], 0
        for si, sec in enumerate(conf["sections"], 1):
            mine = [g for g in draft["groups"] if sec["from"] <= g["items"][0]["no"] and g["items"][-1]["no"] <= sec["to"]]
            used += len(mine)
            if not mine:
                continue
            groups = [self.group(f"s{si}g{i}", g, sec) for i, g in enumerate(mine, 1)]
            points = sum(i["points"] for g in groups for i in g["items"])
            sections.append({"id": f"s{si}", "type": sec["type"], "title": sec["title"], "instructions": sec["instructions"],
                             "points_total": points, "groups": groups})
            if not parts or parts[-1]["title"] != sec["part"]:
                parts.append({"title": sec["part"], "points": 0, "sections": []})
            parts[-1]["points"] += points
            parts[-1]["sections"].append(f"s{si}")
        if used != len(draft["groups"]):
            raise DraftError(f"{pid}：有題組跨越兩個大題")
        reference = None
        if draft["reference"]:
            known(f"{pid} 參考資料", draft["reference"], {"stem", "figures", "tables"})
            stem, figures, tables = self.block(f"{pid} 參考資料", "r", draft["reference"])
            reference = {"stem": stem, "figures": figures, "tables": tables}
        return {
            "schema": EXAM_SCHEMA, "id": pid, "exam": exam, "subject": subject, "year": year, "session": "regular",
            "title": conf["title"], "time_minutes": conf["time_minutes"], "full_score": conf["full_score"],
            "sources": conf["sources"], "scoring_rules": SCORING, "reference": reference, "parts": parts, "sections": sections,
            "extraction": {
                "method": "看題本影像逐題轉錄，再由 tools/import_science_exam.py 整理結構、填入官方選擇題答案並裁圖",
                "corrections": draft["corrections"], "pages_checked": draft["pages_checked"], "reviewed": draft["reviewed"],
            },
        }


def draft_figures(draft):
    """（位置, 圖）：轉錄稿裡的每一張圖，封面參考資料也算。"""
    for g in [draft["reference"] or {}, *draft["groups"]]:
        first = (g.get("items") or [{}])[0].get("no")
        for f in g.get("figures") or []:
            yield f"題組 {first}" if first else "參考資料", f
        for q in g.get("items") or []:
            for f in q.get("figures") or []:
                yield f"第 {q['no']} 題", f
            for k, f in (q.get("options_figures") or {}).items():
                yield f"第 {q['no']} 題({k})", f


def preview(draft, cropper, path):
    """把轉錄稿裡的圖全部裁出來排成一張，檢查有沒有裁到字、少一塊。"""
    from PIL import Image, ImageDraw
    cells = [(at, f, cropper.crop(at, f)) for at, f in draft_figures(draft) if not f.get("removed")]
    if not cells:
        raise DraftError("轉錄稿裡沒有圖")
    width, x, y, row, place = 1600, 0, 0, 0, []
    for at, f, im in cells:
        im = im.resize((im.width * 45 // 100 or 1, im.height * 45 // 100 or 1))
        if x and x + im.width + 20 > width:
            x, y, row = 0, y + row, 0
        place.append((x, y, at, f, im))
        x, row = x + max(im.width, 150) + 20, max(row, im.height + 40)
    sheet = Image.new("L", (width, y + row), 255)
    pen = ImageDraw.Draw(sheet)
    for i, (x, y, at, f, im) in enumerate(place, 1):
        sheet.paste(im, (x + 4, y + 22))
        pen.rectangle([x + 2, y + 20, x + im.width + 6, y + im.height + 24], outline=150)
        pen.text((x + 4, y + 5), f"#{i} p{f['page']} {f['bbox_pt']}", fill=0)
        print(f"#{i} {at} {f.get('label') or '（無圖號）'} 第 {f['page']} 頁")
    sheet.save(path)


def todo_file(pids, folder=DRAFTS):
    items = []
    for pid in pids:
        draft = load_draft(pid, folder)
        for t in draft["todo"]:
            known(f"{pid} todo", t, {"location", "kind", "detail", "status"})
            items.append({"id": pid, "status": "open", **t})
        for at, f in draft_figures(draft):
            if f.get("rights_note"):
                items.append({"id": pid, "status": "resolved" if f.get("removed") else "open", "location": at, "kind": "figure_rights",
                              "detail": f"{f.get('label') or '（無圖號）'}：{f['rights_note']}"})
    return {
        "description": "自然科結構化資料的待決事項，由 tools/import_science_exam.py 從轉錄稿收集；要改請改 tools/science_import/drafts/。",
        "fields": {"location": "題號或欄位", "status": "open｜resolved",
                   "kind": "unreadable（題本看不清楚）｜content（內容可疑）｜tags（領域或單元待確認）｜figure_rights（第三方照片或圖像，公開前要確認能不能用）"},
        "items": items,
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description="自然科轉錄稿 → gsat-science-exam/v1")
    ap.add_argument("--paper", action="append", default=[], help="考卷 id，例如 gsat-nat-115、ast-phy-114（可重複）")
    ap.add_argument("--all", action="store_true", help="所有有轉錄稿的考卷")
    ap.add_argument("--src", action="append", default=[], help="題本資料夾（可重複）")
    ap.add_argument("--no-figures", action="store_true", help="沿用既有圖檔")
    ap.add_argument("--check", action="store_true", help="不寫檔，只比對輸出和轉錄稿是否同步")
    ap.add_argument("--partial", action="store_true", help="轉錄到一半：只處理已經有的題目，寫到 --out，不寫進 data/")
    ap.add_argument("--drafts", default=DRAFTS, help="轉錄稿資料夾（預設 tools/science_import/drafts）")
    ap.add_argument("--out", help="--partial 的輸出資料夾")
    ap.add_argument("--preview", help="只把圖裁出來排成一張 PNG，不寫其他檔案")
    a = ap.parse_args(argv)
    if a.partial and not a.out and not a.preview:
        ap.error("--partial 要用 --out 指定輸出資料夾")
    if a.out and not a.partial:
        ap.error("--out 只能和 --partial 一起用")
    cfg = Config()
    have = sorted({".".join(os.path.basename(p).split(".")[:1]) for p in glob.glob(os.path.join(a.drafts, "*.json"))})
    pids = have if a.all else a.paper
    if not pids and not a.all:
        ap.error("請用 --paper 指定考卷，或用 --all")
    if a.preview and len(pids) != 1:
        ap.error("--preview 一次看一份考卷")
    stale = []
    for pid in pids:
        if pid not in cfg.papers:
            raise DraftError(f"papers.json 沒有 {pid}")
        draft = load_draft(pid, a.drafts)
        imp = Importer(cfg, os.path.abspath(a.out) if a.out else ROOT)
        if a.preview or not (a.no_figures or a.check):
            src = cfg.papers[pid]["sources"]["paper"]
            imp.cropper = Cropper(find_pdf(a.src, src["name"], src["sha256"]))
        if a.preview:
            preview(draft, imp.cropper, a.preview)
            continue
        paper = imp.paper(pid, draft, a.partial)
        path = os.path.join(a.out if a.out else PARSED, pid + ".json")
        if a.check:
            old = open(path, encoding="utf-8").read() if os.path.exists(path) else ""
            if old != dump(paper):
                stale.append(path)
            continue
        write_json(path, paper)
        items = [i for s in paper["sections"] for g in s["groups"] for i in g["items"]]
        print(f"{pid}：{len(items)} 題（單選 {sum(i['type'] == 'single' for i in items)}、多選 {sum(i['type'] == 'multi' for i in items)}、"
              f"非選擇 {sum(i['type'] == 'constructed' for i in items)}）")
    if a.preview or a.partial:
        return 0
    todo = todo_file(have, a.drafts)
    if a.check:
        if have and (not os.path.exists(TODO) or open(TODO, encoding="utf-8").read() != dump(todo)):
            stale.append(TODO)
        for p in stale:
            print(f"和轉錄稿不同步，請重跑匯入：{os.path.relpath(p, ROOT)}")
        print(f"檢查 {len(pids)} 份轉錄稿")
        return 1 if stale else 0
    write_json(TODO, todo)
    return 0


if __name__ == "__main__":
    sys.exit(main())
