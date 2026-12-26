#!/usr/bin/env python3
"""單字資料的修補表：把 data/vocab/patches.json 套到 data/vocab/lexicon.json。

為什麼需要：`tools/build_vocab.py build` 要的原始檔（data/raw/vocab-sources）不進版控，不是每台機器都有；
而 ECDICT 的中文釋義與 Tatoeba 例句有些不適合高中生（露骨、自傷、政治口號）、有些意思排錯或寫錯。
修正全部寫在 patches.json，這支程式可以重跑：套第二次結果不變。build_vocab.py 組好輸出後會呼叫同一個 apply()，
所以日後重建也不會退回舊內容。

用法
  python3 tools/patch_vocab.py          # 套用並寫回 lexicon.json
  python3 tools/patch_vocab.py --check  # 只檢查：lexicon.json 還沒套用、或結果有禁用字詞／錯字，結束碼 1

patches.json 的欄位（格式 gsat-vocab-patches/v1）
  terms             [{from, to, in, except}]：中文錯字與大陸用語的字串取代。in＝"glosses"、"examples" 或兩者；
                    except＝不取代的例句編號（tatoeba_id）
  glosses           entry_id → [{pos, text}]：本站重寫的釋義行，排在最前面。條目原有的行裡，詞性同類
                    （n.／pl.、v.／vt.／vi.…）而且原本會顯示的，換成這裡的寫法；其餘詞性與專業領域的行保留
  promote           entry_id → 原文字串：這一行已經寫得好，只是排在別的詞性後面，搬到最前面
  forms、ipa        entry_id → 要改的欄位值
  first_sense       entry_id → WordNet synset_id：把這個義項搬到最前面，英文釋義改用它（原本的第一個義項和中文意思對不上，
                    例如 airline 的「輸送壓縮空氣的軟管」）。定義文字不改，出處不變
  drop_senses       entry_id → [synset_id]：拿掉整個義項（連同它的同義詞）
  drop_sense_text   定義以這些文字開頭的義項，從所有條目拿掉（性行為、髒話、廁所俚語）；條目只剩這一個義項時保留
  drop_related      同義詞、反義詞裡不可以出現的字（粗話、歧視用語）
  hide_en_def       [entry_id]：沒有一個義項對得上中文（多半是介系詞、連接詞），英文釋義留空，不顯示
  drop_gloss_parts  「其他詞性與專業領域」的行裡，含這些文字的義項不要（舊作業系統的指令說明等）
  remove_examples   tatoeba_id → 不採用的理由：這一句從所有條目拿掉
  unlink_examples   entry_id → [tatoeba_id]：這一句沒有用到這個字（人名、地名、另一個同形字），只從這個條目拿掉
  first_example     entry_id → tatoeba_id：把這一句排到第一句
                    全部例句的翻譯另外統一標點（tidy_zh）
  example_zh        tatoeba_id → 中文翻譯（原翻譯有錯）。CC BY 2.0 FR 要求說明改過，所以同時標 zh_converted
  site_examples     entry_id → [{en, zh}]：本站寫的例句。存在條目的 site_examples 欄位，不混進 Tatoeba 的 examples
  banned            en、zh：例句不可以出現的字詞（正規表示式）；allow＝逐句看過、可以保留的例句編號
  wrong_text        中文欄位不可以出現的錯字與大陸用語
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEXICON = ROOT / "data/vocab/lexicon.json"
PATCHES = ROOT / "data/vocab/patches.json"
FORMAT = "gsat-vocab-patches/v1"

POS_CLASS = {
    "n.": "n", "pl.": "n", "v.": "v", "vt.": "v", "vi.": "v", "a.": "a", "adj.": "a", "s.": "a",
    "ad.": "ad", "adv.": "ad", "r.": "ad", "aux.": "aux", "prep.": "prep", "conj.": "conj", "pron.": "pron",
    "art.": "art", "num.": "num", "int.": "int", "interj.": "int",
}


def load_patches(path: Path = PATCHES) -> dict:
    p = json.loads(path.read_text(encoding="utf-8"))
    if p.get("format") != FORMAT:
        raise SystemExit(f"{path} 的格式不是 {FORMAT}")
    return p


def pos_class(pos: str | None) -> str | None:
    return POS_CLASS.get(pos, pos) if pos else None


def dedupe_senses(text: str) -> str:
    """取代用語後可能出現重複義項（奶油, 黃油 → 奶油, 奶油），留第一個。括號裡的逗號不切。"""
    if text.count("(") != text.count(")") or "(" in text:
        return text
    for sep in (", ", "; "):
        if sep in text:
            items = []
            for it in text.split(sep):
                if it.strip() and it not in items:
                    items.append(it)
            text = sep.join(items)
    return text


def replace_terms(text: str, terms: list[dict], where: str, sid: int | None = None) -> str:
    for t in terms:
        if where in t["in"] and t["from"] in text and sid not in t.get("except", ()):
            text = text.replace(t["from"], t["to"])
    return text


_CJK = "\u3400-\u9fff"
_WIDE = str.maketrans(",?!;:", "，？！；：")


def tidy_zh(zh: str, en: str) -> str:
    """例句翻譯的標點統一成臺灣的全形寫法：引號、逗號、句號、多餘空格，句尾漏掉的標點照英文補上。"""
    t = re.sub("[\u200b\u200c\u200d\ufeff]", "", zh).strip()
    if t.count('"') % 2 == 0:
        t = re.sub(r'"([^"]*)"', r"「\1」", t)
    t = t.replace("“", "「").replace("”", "」")
    t = re.sub(rf"(?<=[{_CJK}」）》])\s*([,?!;:])\s*(?!\d)", lambda m: m.group(1).translate(_WIDE), t)
    t = re.sub(rf"(?<=[{_CJK}」）》])\s*\.(?=\s*(?:$|[{_CJK}」]))", "。", t)
    t = re.sub(rf"(?<=[{_CJK}，。？！；：、「」（）《》])\s+(?=[{_CJK}，。？！；：、「」（）《》])", "", t)
    t = re.sub(r"[。.]{3,}(?=[^\d]|$)", "……", t)
    if re.search(rf"[{_CJK}A-Za-z0-9]$", t) and en.rstrip()[-1:] in (".", "?", "!"):
        t += {".": "。", "?": "？", "!": "！"}[en.rstrip()[-1]]
    return t


def patch_glosses(e: dict, patches: dict) -> None:
    terms = patches["terms"]
    for z in e["zh"]:
        new = replace_terms(z["text"], terms, "glosses")
        if new != z["text"]:
            z["text"] = dedupe_senses(new)
    for v in e.get("variant_info") or []:
        v["zh"] = [dedupe_senses(replace_terms(z, terms, "glosses")) for z in v["zh"]]
    front = patches["promote"].get(e["entry_id"])
    if front is not None:
        hit = [z for z in e["zh"] if z["text"] == front]
        if not hit:
            raise SystemExit(f"promote：{e['entry_id']} 沒有「{front}」這一行")
        hit[0]["match"] = True
        e["zh"] = hit[:1] + [z for z in e["zh"] if z is not hit[0]]
    own = patches["glosses"].get(e["entry_id"])
    if own:
        classes = {pos_class(g["pos"]) for g in own}
        lines = [{"pos": g["pos"], "text": g["text"], "match": True, "source": "site"} for g in own]
        # 沒標詞性的行（多半是好幾個詞性混在一起）也由本站的寫法取代
        rest = [z for z in e["zh"] if z.get("source") != "site"
                and not (z["match"] and not z.get("domain") and pos_class(z.get("pos")) in classes | {None})]
        e["zh"] = lines + rest


def drop_parts(text: str, parts: list[str]) -> str:
    """拿掉含指定文字的義項；整行都不要時回傳空字串。DOS 指令說明裡面有逗號，從那裡到行尾整段拿掉。"""
    if "DOS" in parts:
        text = re.sub(r"[;,]?\s*DOS.*$", "", text)
    if not any(p in text for p in parts):
        return text
    return ", ".join(t for t in re.split(r"[,;]\s*", text) if not any(p in t for p in parts))


def patch_other_glosses(e: dict, patches: dict) -> None:
    parts = patches["drop_gloss_parts"]
    out = []
    for z in e["zh"]:
        if not z["match"]:
            text = drop_parts(z["text"], parts)
            if not text:
                continue
            z["text"] = text
        out.append(z)
    e["zh"] = out


def patch_senses(e: dict, patches: dict) -> None:
    """英文釋義與同義詞：WordNet 的義項不照常用程度排，第一個常常不是這個字考試用的意思。"""
    eid = e["entry_id"]
    wn = e.get("wordnet")
    if wn:
        drop = set(patches["drop_senses"].get(eid, ()))
        texts = tuple(patches["drop_sense_text"])
        related = set(patches["drop_related"])
        kept = [s for s in wn["senses"]
                if s["synset_id"] not in drop and not re.sub(r"^\([^)]*\) ", "", s["definition"]).startswith(texts)]
        senses = kept or wn["senses"][:1]
        for s in senses:
            s["synonyms"] = [r for r in s["synonyms"] if r["word"].lower() not in related]
        wn["antonyms"] = [r for r in wn["antonyms"] if r["word"].lower() not in related]
        first = patches["first_sense"].get(eid)
        if first is not None:
            if all(s["synset_id"] != first for s in senses):
                raise SystemExit(f"first_sense：{eid} 沒有義項 {first}")
            senses.sort(key=lambda s: s["synset_id"] != first)
        wn["senses"], wn["sense_count"] = senses, len(senses)
        if e["en_def_source"] == "oewn":
            e["en_def"] = senses[0]["definition"]
    if eid in patches["hide_en_def"]:
        e["en_def"] = e["en_def_source"] = None


def patch_examples(e: dict, patches: dict) -> None:
    remove = patches["remove_examples"]
    unlink = set(patches["unlink_examples"].get(e["entry_id"], ()))
    out = []
    for x in e["examples"]:
        sid = x["tatoeba_id"]
        if str(sid) in remove or sid in unlink:
            continue
        zh = patches["example_zh"].get(str(sid)) or replace_terms(x["zh"], patches["terms"], "examples", sid)
        zh = tidy_zh(zh, x["en"])
        if zh != x["zh"]:
            x = {**x, "zh": zh, "zh_converted": True}
        out.append(x)
    first = patches["first_example"].get(e["entry_id"])
    if first is not None:
        if all(x["tatoeba_id"] != first for x in out):
            raise SystemExit(f"first_example：{e['entry_id']} 沒有例句 {first}")
        out.sort(key=lambda x: x["tatoeba_id"] != first)
    e["examples"] = out


def apply(entries: list[dict], patches: dict) -> None:
    """就地修改 entries。冪等：對已經修補過的資料再套一次，結果相同。"""
    ids = {e["entry_id"] for e in entries}
    for key in ("glosses", "promote", "forms", "ipa", "unlink_examples", "first_example", "site_examples",
                "first_sense", "drop_senses", "hide_en_def"):
        unknown = sorted(set(patches[key]) - ids)
        if unknown:
            raise SystemExit(f"patches.json 的 {key} 有詞彙表沒有的條目：{unknown[:5]}")
    for e in entries:
        eid = e["entry_id"]
        patch_glosses(e, patches)
        patch_other_glosses(e, patches)
        patch_senses(e, patches)
        if eid in patches["forms"]:
            e["forms"].update(patches["forms"][eid])
        if eid in patches["ipa"]:
            e["ipa"] = patches["ipa"][eid]
            e["ipa_source"] = {"source": "site"}
        patch_examples(e, patches)
        site = patches["site_examples"].get(eid)
        e.pop("site_examples", None)
        if site:
            e["site_examples"] = [{"en": x["en"], "zh": x["zh"]} for x in site]


def problems(entries: list[dict], patches: dict) -> list[str]:
    """修補後仍不該出現的內容：禁用例句、錯字、大陸用語。"""
    en_re = re.compile(patches["banned"]["en"], re.I)
    zh_re = re.compile(patches["banned"]["zh"])
    allow = set(patches["banned"]["allow"])
    wrong = patches["wrong_text"]
    out = []
    for e in entries:
        eid = e["entry_id"]
        rows = [(x["tatoeba_id"], x["en"], x["zh"]) for x in e["examples"]]
        rows += [(None, x["en"], x["zh"]) for x in e.get("site_examples", ())]
        for sid, en, zh in rows:
            m = en_re.search(en) or zh_re.search(zh)
            if m and sid is None and m.group(0).lower().startswith(e["word"].lower()):
                m = None  # 本站例句：命中的就是條目本身（sex、suicide、torture 這些字），句子是本站寫的中性用法
            if m and sid not in allow:
                out.append(f"{eid}：例句 {sid or '本站'} 有禁用字詞「{m.group(0)}」：{en}／{zh}")
            out += [f"{eid}：例句 {sid or '本站'} 的翻譯有「{w}」：{zh}" for w in wrong if w in zh]
        texts = [z["text"] for z in e["zh"]] + [z for v in e.get("variant_info") or [] for z in v["zh"]]
        out += [f"{eid}：釋義有「{w}」：{t}" for t in texts for w in wrong if w in t]
    return out


def dump(entries: list[dict]) -> str:
    """和 build_vocab.py 寫 lexicon.json 的格式相同：一筆一行。"""
    return "[\n" + ",\n".join(json.dumps(e, ensure_ascii=False) for e in entries) + "\n]\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="套用 data/vocab/patches.json")
    ap.add_argument("--check", action="store_true", help="只檢查，不寫檔")
    args = ap.parse_args()
    patches = load_patches()
    before = LEXICON.read_text(encoding="utf-8")
    entries = json.loads(before)
    apply(entries, patches)
    after = dump(entries)
    bad = problems(entries, patches)
    for b in bad[:40]:
        print(b, file=sys.stderr)
    if len(bad) > 40:
        print(f"…共 {len(bad)} 項", file=sys.stderr)
    if args.check:
        if after != before:
            print("lexicon.json 還沒套用 patches.json，請執行 python3 tools/patch_vocab.py", file=sys.stderr)
        return 1 if bad or after != before else 0
    LEXICON.write_text(after, encoding="utf-8")
    print(f"已套用：重寫釋義 {len(patches['glosses'])} 筆、改排序 {len(patches['promote'])} 筆、"
          f"換英文釋義 {len(patches['first_sense'])} 筆、拿掉例句 {len(patches['remove_examples'])} 句、本站例句 {sum(map(len, patches['site_examples'].values()))} 句")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
