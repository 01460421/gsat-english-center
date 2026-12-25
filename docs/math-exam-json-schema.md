# 數學歷屆試題 JSON 格式（`gsat-math-exam/v1`）

108 課綱學測**數學A、數學B**（111 學年度起）、**舊課綱學測數學**（100–110 學年度，網站標示「舊課綱」）、**分科測驗數學甲**（111 起）、**數學乙**（114 起）與**指定科目考試數學甲、數學乙**（101–110，舊課綱）每份考卷一個檔案：`data/exams/parsed-math/{id}.json`。圖檔在 `data/exams/figures-math/{id}/`。格式沿用英文題庫 [`gsat-exam/v1.1`](exam-json-schema.md) 的慣例（id、sources、parts／sections／groups、extraction），但題型、答案與公式的寫法依數學需要重新設計。

| 工具 | 用途 |
|---|---|
| `python3 tools/fetch_ceec_math.py discover｜fetch｜verify` | 下載官方檔案，清單在 `data/exams/math-manifest.json` |
| `python3 -I tools/docx_math_draft.py <paper.docx>` | Word 版題本 → 草稿（MathType 公式轉 LaTeX，見 `tools/mathtype_latex.py`） |
| `python3 -I tools/build_math_exam.py --subject a --year 115` | 草稿＋答案 PDF → JSON 骨架（不覆寫已校對檔，除非 `--force`）；舊課綱用 `--subject old`（見 §舊課綱），分科測驗用 `ast-a`／`ast-b`（見 §分科測驗） |
| `tools/math_exam_spec.py` | 考科、id、單元標籤與分科測驗卷面結構的登記表（各工具共用；與 `packages/shared/src/math-exam.ts` 的一致性由 `tools/tests/test_math_ast.py` 檢查） |
| `python3 -I tools/crop_math_figures.py --all` | 依 JSON 裡每張圖的頁碼與 bbox 從 PDF 裁圖 |
| `python3 -I tools/merge_math_stats.py --all` | 官方答對率／鑑別度、選項分析 → 每題 `stats`（`--old` 舊課綱、`--new` 數A／數B、`--ast` 分科測驗） |
| `python3 tools/validate_math_exam.py --all [--katex <node_modules/katex>]` | 檢查格式；`--katex` 另以 KaTeX 實際排版每一段公式。有 error 以 1 結束 |
| `python3 tools/ast_old_math.py status｜fill｜blind｜check｜solution｜publish` | 指定科目考試（101–110）從草稿 `data/exams/math-drafts/` 到發布的逐卷工具，步驟見 [`ast-math-old-guide.md`](ast-math-old-guide.md) |
| `data/exams/parsed-math-todo.json` | 看過原卷後仍待決的事項 |

**不收錄的東西**：大考中心的非選擇題**參考答案**、**評分原則**、**試題解析**都受著作權保護（見 [`docs/research/10-math-gsat.md`](research/10-math-gsat.md) §6）。JSON 只記錄非選擇題「是什麼題型、幾分、有沒有作圖」，不存官方答案；validator 看到 `scoring_notes`、`reference_answer`、`rubric` 等欄位就報 error。

## 檔名與 id

| 考科 | id | exam | subject | era | 例 |
|---|---|---|---|---|---|
| 數學A | `gsat-matha-{學年度}` | `gsat` | `math_a` | `108課綱` | `gsat-matha-115` |
| 數學B | `gsat-mathb-{學年度}` | `gsat` | `math_b` | `108課綱` | `gsat-mathb-115` |
| 學測數學（舊課綱，100–110） | `gsat-math-{學年度}` | `gsat` | `math` | `舊課綱` | `gsat-math-110` |
| 指定科目考試數學甲、數學乙（101–110） | `ast-matha-{學年度}`、`ast-mathb-{學年度}` | `ast` | `ast_math_a`、`ast_math_b` | `舊課綱` | `ast-matha-105` |
| 分科測驗數學甲（111 起） | `ast-matha-{學年度}` | `ast` | `ast_math_a` | `108課綱` | `ast-matha-115` |
| 分科測驗數學乙（114 起） | `ast-mathb-{學年度}` | `ast` | `ast_math_b` | `108課綱` | `ast-mathb-115` |

舊課綱每年只有一次學測（100–110 都沒有補考卷），所以 id 不帶 session。

## 頂層

```jsonc
{
  "schema": "gsat-math-exam/v1",
  "id": "gsat-matha-115",
  "exam": "gsat",                    // gsat（學測）| ast（分科測驗）
  "subject": "math_a",               // math_a | math_b | math（舊課綱）| ast_math_a（數學甲）| ast_math_b（數學乙）
  "era": "108課綱",                  // 108課綱（111 起）| 舊課綱（100–110）；網站以此標示「舊課綱」
  "year": 115,
  "session": "regular",
  "title": "115學年度學科能力測驗數學A考科",
  "time_minutes": 100,
  "full_score": 100,
  "sources": {
    "paper": "data/raw/ceec/gsat-matha/115/paper-1.pdf",
    "paper_word": ["data/raw/ceec/gsat-matha/115/paper-2.docx"],
    "answer": ["data/raw/ceec/gsat-matha/115/answer.pdf"],      // 選擇（填）題答案
    "answer_sheet": ["data/raw/ceec/gsat-matha/115/other.pdf"],  // 答題卷（混合題作答區）
    "stats": ["data/raw/ceec/gsat-matha/115/stats-1.xls", "..."],
    "scoring_not_stored": ["data/raw/ceec/gsat-matha/115/scoring.pdf"]  // 只記路徑，內容不收錄
  },
  "scoring_rules": { "single": "…", "multi": "…", "fill": "…" },  // 題本封面的計分方式，逐字
  "parts": [ { "title": "第壹部分、選擇（填）題（占85分）", "points": 85, "instructions": null, "sections": ["s1","s2","s3"] }, … ],
  "sections": [ … ],
  "reference_formulas": [ "1. 首項為$a$，公差為$d$的等差數列前$n$項之和為$S=\\frac{n(2a+(n-1)d)}{2}$", … ],
  "extraction": {
    "method": "…",
    "corrections": [ "第5題 stem：Word 版「…」→ 依 PDF 改為「…」（原因）" ],
    "issues": [],
    "verified_by": "visual-check"
  }
}
```

`era` 必填，validator 檢查與 id、year 一致。頂層不得有底線開頭的欄位（建置暫存，例如舊課綱骨架的 `_fill_key`）。

`sources` 的路徑都在 `data/raw/`（不進版控），要對得上 `data/exams/math-manifest.json`。`extraction.corrections` 記錄「Word 版與 PDF 不同、依 PDF 改」的每一處；`verified_by: "visual-check"` 表示每一頁都以 pdftoppm 算圖逐題看過。

## section（大題）

| 欄位 | 說明 |
|---|---|
| `id` | `s1`、`s2`… |
| `type` | `single`（單選）、`multi`（多選）、`fill`（選填）、`mixed`（第貳部分「混合題或非選擇題」）。舊課綱的第貳部分「選填題」本身就是一個 `fill` 大題（title 同部分標題） |
| `title`、`instructions` | 題本原文 |
| `points_total` | 大題配分；validator 檢查等於小題配分合計 |
| `groups` | 題組；單題也包成一個 group |

## group（題組）

```jsonc
{
  "id": "s4g1",
  "group_label": "18-20題為題組",   // 題本印的題組標示；單題為 null
  "stem": "坐標空間中有一平行六面體$PQRS-ABCD$，如圖所示。…",  // 題組共用文字；單題為 null
  "figures": [ /* figure */ ],
  "tables": [ /* table */ ],
  "items": [ /* item */ ]
}
```

## item（小題）

```jsonc
{
  "no": 13, "label": "13",
  "type": "fill",                 // single | multi | fill | constructed
  "stem": "…則該教師有碩士學位的條件機率為[[FILL]]。（化為最簡分數）",
  "options": null,                // single／multi：{"1": "…", …, "5": "…"}；其他 null
  "answer": null,                 // single："2"；multi：["3","4"]（遞增）；fill／constructed：null
  "points": 5,
  "fill": {                       // 只有 fill
    "cells": ["13-1", "13-2", "13-3"],
    "template": "\\frac{[[13-1]]}{[[13-2]][[13-3]]}",
    "answer_cells": {"13-1": "9", "13-2": "1", "13-3": "0"},
    "answer_latex": "\\frac{9}{10}"
  },
  "constructed": { "official_answer_stored": false, "has_drawing": false },  // 只有 constructed
  "figures": [], "tables": [],
  "options_figures": { },         // 選擇題的選項是圖時：{"1": figure, …}，對應選項文字為 ""
  "tags": { "units": ["probability"] },
  "stats": { "P": 0.38, "Ph": 0.82, "Pl": 0.02, "D": 0.8 }   // 官方統計，見 §stats（可省略）
}
```

### 題型

| type | 題本名稱 | 答案 | 計分（題本封面，111 起） |
|---|---|---|---|
| `single` | 單選題 | 選項代號字串 | 答對得全分，其餘 0 分 |
| `multi` | 多選題 | 選項代號陣列，遞增 | n 個選項各自判定，答錯 k 個得 $\frac{n-2k}{n}$ 倍分數，低於 0 或全未作答以 0 計 |
| `fill` | 選填題 | 見 `fill` | 每格都對才給分，答錯不倒扣 |
| `constructed` | 非選擇題 | 不存（官方參考答案受著作權保護） | 依評分原則給分；本專案不收錄 |

混合題（`section.type = "mixed"`）裡的小題各自用上面四種 type；例如 112 數B 第 18 題是 3 分的選填題，111 數B 第 18 題是 5 分的單選題。題幹結尾的「（單選題，3分）」照錄。

### 選填題 `fill`

- 答題卷每一格可劃 `0`–`9`、`-`、`±`；`answer_cells` 就是官方答案檔每一格的值（validator 只接受這 12 種）。
- `template` 是答案的版面：LaTeX，格子寫成 `[[題號-格號]]`。例如帶分數 `[[16-1]]\sqrt{[[16-2]]}`、小數 `[[13-1]].[[13-2]]`、比 `[[13-1]]:[[13-2]]:[[13-3]]`、整條方程式 `x+[[16-1]][[16-2]]y+[[16-3]][[16-4]]z=[[16-5]]`、兩個答案 `a=[[14-1]],\ b=\frac{[[14-2]]}{[[14-3]]}`。template 是看題本影像後人工寫的。
- `answer_latex` = 把 `answer_cells` 代入 template 的結果（validator 檢查一致）。負號格直接代入，所以可能出現 `+-6` 這種寫法——這是劃記內容的忠實呈現，顯示給學生時可再化簡。
- 題幹用 `[[FILL]]` 標出作答格在句中的位置（恰好一個）。

### 舊課綱（`era: "舊課綱"`，100–110）

| 項目 | 寫法 |
|---|---|
| 題型 | 只有 `single`、`multi`、`fill`；沒有混合題與非選擇題（滿分 100 全部機器計分） |
| 大題 | 第壹部分「選擇題」下有「一、單選題」「二、多選題」；第貳部分「選填題」是一個 `fill` 大題 |
| 題號 | 選擇題 `no`＝`label`＝"1"…；選填題 `label` 是題本的 **A、B、C…**，`no` 接在選擇題後面連號（例如 110 年 A＝14）。這也是官方答對率表上選填題的題號 |
| 選填格 | `cells` 照一般規則寫 `"{no}-k"`；另加 **`fill.official_cells`**：每一格在題本與答案卡上的**列號**（⑭⑮… → `["14","15"]`），與 `cells` 一一對應。全卷連號，從第一個選填題的 `no` 開始，到大題說明「列號（14–32）」的最後一列（validator 檢查） |
| 計分 | `scoring_rules` 取自各大題「說明」的計分句，逐字。100–110 的多選題都是「全對 5 分、錯 1 個 3 分、錯 2 個 1 分、其餘 0 分」，與 §題型的 $\frac{n-2k}{n}$（$n=5$）結果相同；選填題「每題完全答對給 5 分，答錯不倒扣」 |
| 題本 | 100–102 官方 Word 檔是舊版 `.doc`：用 LibreOffice headless（獨立設定目錄、在只放該檔的目錄裡）轉 `.docx`，再 `build_math_exam.py --subject old --year 100 --docx 轉出的.docx`；`extraction.method` 會註明 |

骨架流程：`build_math_exam.py --subject old` 把全卷選填答案（列號→劃記）暫放在頂層 `_fill_key`，選填題的 template 留空。看過 PDF 後，用列號寫 template（例如 C 題 `\frac{[[19]]}{[[20]][[21]]}`），交給 `apply_official_template()` 轉成 `[[16-1]]…` 並填好 `official_cells`、`answer_cells`、`answer_latex`；全部選填題處理完呼叫 `finalize_old_fill()`，它檢查列號與答案檔完全一致後刪掉 `_fill_key`。

### 非選擇題 `constructed`

只存題幹、配分與 `has_drawing`（題目要求在答題卷作圖區作圖時為 true）。`official_answer_stored` 固定是 `false`。P2 的詳解由本專案另外撰寫並獨立驗算（見 `docs/design/math.md`）。

### 分科測驗（`exam: "ast"`，數學甲、數學乙）

題本封面與各大題說明（111–115 數學甲、114–115 數學乙，7 份都逐頁看過）。兩科都是 80 分鐘、滿分 100，選擇題都是 5 個選項，機器計分 78 分、非選擇題 22 分。

| | 數學甲 | 數學乙 |
|---|---|---|
| 單選 | 第 1–3 題，每題 6 分 | 第 1–6 題，每題 5 分 |
| 多選 | 第 4–8 題，每題 8 分 | 第 7–9 題，每題 8 分 |
| 選填 | 第 9–11 題，每題 6 分 | 第 10–12 題，每題 6 分 |
| 第貳部分 | 第 12–14、15–17 題兩個題組，24 分 | 第 13–15、16–18 題兩個題組，28 分 |

- **多選部分給分**：與學測同一條公式。8 分題錯 1 個選項得 4.8 分、錯 2 個得 1.6 分、錯 3 個以上或全未作答 0 分；分數可能有一位小數。
- **第貳部分逐題的題型與配分每年不同**，登記在 `tools/math_exam_spec.py` 的 `AST_MIXED`；建置與 validator 都逐題比對。新年度的卷子要先看題本補這張表。
- 混合題組裡的選填偶爾只有一格，題本把格子印成**題號的圈號**（111 數學甲第 12 題的⑫）：`cells: ["12-1"]`、`official_cells: ["12"]`。這是分科測驗唯一會寫 `official_cells` 的情形。
- 骨架留給人填的欄位：`tags.units` 為 `[]`、`constructed.has_drawing` 為 `null`、template 可能有 `[[?]]`。沒填完 validator 會報 error。
- 轉錄步驟與各年容易看錯的地方：[`docs/ast-math-transcription-guide.md`](ast-math-transcription-guide.md)。

### 指定科目考試（`exam: "ast"`、`era: "舊課綱"`，101–110）

分科測驗的前身。沒有混合題；第貳部分是兩大題非選擇題。轉錄與解題步驟見 [`ast-math-old-guide.md`](ast-math-old-guide.md)，逐卷結構登記在 `tools/math_exam_spec.py` 的 `AST_OLD_LAYOUT`，validator 逐題核對。和分科測驗不同的欄位：

| 欄位 | 寫法 |
|---|---|
| section `type` | 依序 `single`、`multi`、`fill`、`constructed`（第貳部分） |
| `label` | 選填是 A、B、C…；非選擇題是「一(1)」，大題沒有子題時是「一」。`no` 全卷連號，和官方答對率表的題號相同 |
| `fill.official_cells` | 每一格的答案卡列號（圈號），接在多選題號後面連號 |
| `fill.alt_answer_cells` | 官方答案檔另外列為正確的答案，每一組的鍵同 `cells`；只有 106 數學甲 D 題有 |
| item `syllabus` | `{"scope": "in"｜"partial"｜"out", "reason": null｜"…"}`：這一題在不在現行分科測驗同一科的範圍；後兩種要用 4–80 字說明超出什麼。`partial`、`out` 可以標該科範圍外的單元。網站的依主題挑歷屆題可以不列 `out` |
| `answer_key` | `{"status": "official"｜"solved", "note"}`。`solved`＝答案只由兩位解題者得到，不是官方公布的（107 數學甲）；這時 `sources` 沒有 `answer`，詳解的 `check.official` 是 `null` |
| `paper_layout` | 封面與大題說明的卷面資訊：考試名稱、兩部分配分、每題分數、多選選項數與部分給分、列號範圍、非選擇題配分、沒有印參考公式 |
| `reference_formulas` | 固定 `[]` |

多選的部分給分照 §題型的公式：5 個選項是 8／4.8／1.6／0 分；101 數學乙只有 4 個選項，是 8／4／0 分。詳解檔不寫 `curriculum_108`（那是學測舊課綱卷用的），範圍以試題檔的 `syllabus` 為準。

## stats（官方試題統計）

`item.stats` 由 `tools/merge_math_stats.py` 從官方「答對率及鑑別度表」與「選擇題選項分析」產生（不手改；重跑會覆寫）。所有比率是 0–1 的小數（原表整數百分比 ÷ 100），原表空白為 `null`。

| 欄位 | 意義 |
|---|---|
| `P` | 全體到考考生答對率；**多選題是得分率**（Σ得分 ÷（人數 × 題分）） |
| `Ph`、`Pl` | 高分組（總分前 33%）、低分組（後 33%）答對率（多選題為得分率） |
| `D` | 鑑別度 `Ph − Pl`（可為負） |
| `T` | 多選題全對率（只有多選題有） |
| `options` | 單選／多選題：全體考生畫記各選項的比例（多選題各選項獨立，加總不是 1） |
| `omit` | 單選／多選題：全體考生未作答比例 |

合併時交叉檢查：表上「*」（多選）與 `type` 一致、題號與卷內 `no` 一致、選項分析標示的正確選項等於 `answer`；不一致就停下來不寫檔。

數學A／B（111 起）：官方表是各科合併檔，只掛在 manifest 的 `gsat-matha` 下一次，工作表「數學A」「數學B」；表上只有選擇（填）題（第 1–18 題，含混合題組裡的單選與選填），**非選擇題沒有 `stats`**。分科測驗相同：合併檔只掛在 `ast-matha` 下，工作表「數學甲」「數學乙」。本站詳解 `data/exams/math-solutions/` 的 `difficulty.official_p` 取自同一張表的 P，`validate_math_solutions.py` 檢查兩邊相等。

## 文字與公式

1. **公式一律是 LaTeX，包在 `$…$` 裡**（行內）。中文、全形標點放在公式外；公式裡必要的中文用 `\text{}`。
2. **以 KaTeX 為準**：所有 `$…$`、`fill.template`（格子換成 `\boxed{}`）、`fill.answer_latex` 都要能被 KaTeX 0.16 以 `throwOnError` 排版（`validate_math_exam.py --katex`）。
3. 常用寫法：向量 `\overrightarrow{AB}`、線段長 `\overline{AB}`、三角形 `\Delta ABC`（題本以 Δ 排版）、矩陣 `\begin{bmatrix}…\end{bmatrix}`、行列式 `\begin{vmatrix}…\end{vmatrix}`、聯立 `\begin{cases}…\end{cases}`、增廣矩陣 `\left[\begin{array}{ccc|c}…\end{array}\right]`、數列 `\langle a_{n}\rangle`、組合 `C_{12}^{24}`（上標為 n）。
4. **逐字**：中文照題本；Word 版與 PDF 不同時以 PDF 為準，並記在 `extraction.corrections`。純排版差異（例如某些單字母變數在 Word 版是一般文字）不改，列在 todo。
5. **位置標記**：題幹中只允許 `[[FILL]]`（選填作答格）與 `[[TABLE:k]]`（第 k 個表格出現的位置）。其他 `[[…]]` 是草稿殘留，validator 報 error。
6. 文字不可有 Tab、不換行空白（U+00A0）、零寬字元等；前後不留空白。

## figure（圖）

```jsonc
{
  "id": "f18",                    // 卷內唯一；檔名就是 {id}.png
  "kind": "diagram",              // diagram | graph | chart | table_image | photo | illustration | other
  "alt": "平行六面體 PQRS−ABCD 示意圖：…",   // 完整的文字描述（給螢幕報讀與 AI 解題用），至少 8 字
  "source": { "page": 7, "bbox_pt": [380, 425, 535, 512] },  // PDF 頁碼（從 1 起，含封面）與 PDF 點座標，原點左上
  "file": "data/exams/figures-math/gsat-matha-115/f18.png",
  "width": 309, "height": 166
}
```

- 圖一律從**官方 PDF** 裁切（不是 Word 檔裡的圖片），200 dpi、裁掉四周空白、16 階灰階 PNG。重跑 `crop_math_figures.py` 會得到位元組相同的檔案。
- 題目中的標籤（A、B、P、θ…）在 PDF 裡常是另外的文字物件，bbox 要把它們包進去。
- 矩形裁不乾淨（圖框裡混到題幹文字）時，可在 `source` 加 `mask_pt: [[x0, top, x1, bottom], …]`，裁圖時把這些區塊塗白。
- 圖放在所屬題組（`group.figures`，題組共用）或小題（`item.figures`）；選項是圖時放 `item.options_figures`。

## table（表）

```jsonc
{ "caption": null, "rows": [["", "藍", "綠"], ["1號", "2", "4"], ["2號", "3", "$k$"]], "note": "…" }
```

第一列通常是表頭；空格是 `""`。合併儲存格、斜線格（不適用）寫在 `note`。表格裡的公式同樣用 `$…$`。

## tags.units（單元，封閉集合）

依 108 課綱數學領綱 10 年級必修與 11 年級 A／B 類（考試說明附件一）歸納，一題可有多個：

| 值 | 範圍（領綱條目） |
|---|---|
| `real_numbers` | 實數、絕對值、指數根式、科學記號與誤差、邏輯（N-10-1～5、N-10-7） |
| `polynomial` | 式的運算、除法原理、一次至三次函數、多項式不等式（A-10-1～2、F-10-1～3） |
| `exp_log` | 常用對數、指數與對數律、指對數函數與成長模型（N-10-4、A-11A-4、F-11A-4、F-11B-2） |
| `sequence` | 數列、級數、遞迴（N-10-6） |
| `counting` | 有系統的計數、排列組合（D-10-3） |
| `probability` | 古典機率、期望值、條件機率、貝氏定理、獨立事件（D-10-4、D-11A-1～3、D-11B-1～2） |
| `statistics` | 一維／二維數據分析、迴歸、標準化（D-10-2） |
| `trigonometry` | 廣義角、三角比、正餘弦定理、和差角、三角函數圖形與疊合、週期模型、弧度（G-10-5～7、G-11A-5、F-11A-1～2、F-11B-1、N-11A-1、N-11B-1） |
| `coordinate_line` | 坐標平面、直線方程式、對稱（G-10-1～2、G-10-4） |
| `circle` | 圓方程式、圓與直線（G-10-3～4） |
| `conics` | 圓錐截痕、圓錐曲線（S-11B-2） |
| `vector_plane` | 平面向量、內積、面積與行列式（G-11A-1、G-11A-4、G-11A-6、G-11B-1～2） |
| `vector_space` | 空間坐標、空間向量、外積、三階行列式（G-11A-2～3、G-11A-7～8、G-11B-4） |
| `space_line_plane` | 空間概念、平面方程式、空間直線（S-11A-1、G-11A-9～10） |
| `matrix` | 矩陣運算、反方陣、平面線性變換（A-11A-3、F-11A-3、A-11B-1） |
| `linear_system` | 線性方程組、高斯消去、矩陣表達（A-11A-1～2） |
| `inequality_lp` | 二元一次不等式與區域（G-10-2） |
| `geometry` | 平面／立體幾何推理、比例（G-11B-3、S-11B-1） |
| `functions` | 函數圖形的一般性質、平移伸縮 |
| `logic_set` | 集合、文氏圖、列聯表（D-10-1、D-11B-2） |
| `data_modeling` | 以情境建立數學模型（單點透視、成長率、週期現象等跨單元應用） |

### 12 年級單元（只用於分科測驗）

依領綱 12 年級加深加廣選修數學甲、數學乙。學測卷用到這些標籤時 validator 報 error。

| 值 | 範圍（領綱條目） | 數學甲 | 數學乙 |
|---|---|:-:|:-:|
| `complex_numbers` | 複數平面、四則與絕對值；數學甲另含極式、棣美弗定理、$n$ 次方根（N-12甲-3、N-12乙-1） | ○ | ○ |
| `equation_roots` | 虛根成對、代數基本定理（A-12甲-1、A-12乙-2） | ○ | ○ |
| `limits_series` | 數列的極限、夾擠、無窮等比級數、循環小數（N-12甲-1～2；數學乙只有無窮等比級數 N-12乙-2） | ○ | ○ |
| `limits_continuity` | 函數的極限、連續、介值定理、夾擠定理（F-12甲-2、F-12乙-2） | ○ | ○ |
| `derivatives` | 導數定義、切線、微分公式；數學甲另含乘除法律與連鎖律（F-12甲-3～4、F-12乙-3～4） | ○ | ○ |
| `derivative_apps` | 單調性、凹凸與反曲點、極值與最佳化、一次估計；數學乙的邊際意涵（F-12甲-4、F-12乙-4） | ○ | ○ |
| `integrals` | 黎曼和、反導函數、定積分、微積分基本定理（F-12甲-5～6、F-12乙-5；數學乙限一次與二次函數） | ○ | ○ |
| `integral_apps` | 平均值、面積、位移與總變化量；數學甲的體積（切片、旋轉體），數學乙的總量與剩餘意涵（F-12甲-7、F-12乙-6） | ○ | ○ |
| `random_variable` | 離散型隨機變數的期望值、變異數、標準差、獨立性（D-12甲-1、D-12乙-1） | ○ | ○ |
| `binomial` | 重複試驗、二項分布（D-12甲-2、D-12乙-2） | ○ | ○ |
| `geometric_dist` | 幾何分布（D-12甲-2） | ○ | |
| `linear_programming` | 線性規劃、目標函數的平行直線系（A-12乙-1） | | ○ |

沿用原有標籤的 12 年級內容：二次曲線標準式與橢圓參數式（G-12甲-1）用 `conics`；函數的奇偶、凹凸、反函數與合成（F-12甲-1、F-12乙-1）用 `functions`。

不能用的標籤：

- 兩科都不用 `inequality_lp`（名稱混了不等式與線性規劃）：線性規劃用 `linear_programming`，其他不等式依內容用 `polynomial`、`real_numbers`、`coordinate_line`。
- 數學乙不用 `conics`、`geometric_dist`、`space_line_plane`：不在測驗範圍。空間概念用 `geometry`，空間坐標用 `vector_space`。

單元標籤是本專案標註，不是官方資料；P4（AI 題庫）用來做「單元 × 難度」的抽題。

## 校對流程（每一份考卷）

1. `fetch_ceec_math.py fetch` 下載；`build_math_exam.py` 產生骨架。
2. `pdftoppm -r 90` 算出每一頁，逐題對照骨架的題幹、選項、公式（矩陣、上下標、負號、根號範圍要特別看），選填格式框寫成 `template`。可疑的公式放大到 250 dpi 再看。
3. 圖：用 pdfplumber 列出頁面上的影像與向量物件決定 bbox，裁切後再看一次裁圖。
4. `validate_math_exam.py --all --katex …` 沒有 error 才算完成。
5. 無法依 PDF 決定的事寫進 `data/exams/parsed-math-todo.json`，不要猜。
6. `merge_math_stats.py` 併入官方統計（同時核對答案）。
