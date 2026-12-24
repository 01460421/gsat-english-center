# 學測社會科歷屆試題 JSON 格式（`gsat-social-exam/v1`）

學測社會考科 111–115 學年度，每份考卷一個檔案：`data/exams/parsed-social/{id}.json`，圖檔在 `data/exams/figures-social/{id}/`。格式沿用數學的 [`gsat-math-exam/v1`](math-exam-json-schema.md)（parts／sections／groups／items），拿掉公式、多選與選填，加上分科、底線與粗體、表格合併。

這個網站以英文為主，社會科是次要的內容。這份格式只管資料，不代表畫面上的位置。

| 工具 | 用途 |
|---|---|
| `python3 -I tools/import_social_exam.py --src <資料夾> --stats <stats.json>` | 轉錄稿、答案檔、題圖 → JSON 與壓縮過的圖檔。加 `--no-figures` 只重做 JSON |
| `python3 tools/validate_social_exam.py --all`（`npm run validate:social`） | 檢查格式、題數、配分、答案、標記、圖檔。有 error 以 1 結束；CI 會跑 |
| `python3 tools/validate_social_exam.py --all --answers <資料夾>` | 另外直接讀官方答案檔的文字，再比對一次每題答案 |
| `python3 -m unittest tools/tests/test_social_tools.py` | 上面兩支程式的測試 |
| `tools/social_import/papers.json` | 人工決定的東西：大題結構、底線與粗體、表格合併（`rows` 可以整張改寫）、轉錄漏掉的表格、只印在答題卷的作答表格（`added_tables`；115 第 65 題的是答題卷的，`note` 有註明）、更正紀錄（`corrections`）、配分例外、待決事項 |
| `tools/social_import/figures.json` | 每張圖的圖號、種類、替代文字、在 PDF 的位置、需要確認出處的理由；`recropped` 是重新裁切過的圖，匯入時沿用現有圖檔 |
| `tools/social_import/answer-keys.json` | 官方選擇題答案，一年一行（`／` 是非選擇題），validator 用來核對 |
| `data/exams/parsed-social-todo.json` | 待決事項，由匯入程式產生；要改內容請改 `papers.json`、`figures.json` |

不要直接改 `parsed-social/` 的 JSON，下次匯入會被蓋掉；改設定檔再重跑。

**不收錄的東西**：官方的非選擇題參考答案、評分原則、評分標準。非選擇題只記題目、配分、作答表格與要不要畫圖；資料裡也不放這些文件的連結。validator 看到 `rubric`、`reference_answer` 等欄位，或文字裡出現官方機構名稱，就報 error。

## 頂層

```jsonc
{
  "schema": "gsat-social-exam/v1",
  "id": "gsat-social-115",            // gsat-social-{學年度}
  "exam": "gsat",
  "subject": "social",
  "year": 115,
  "session": "regular",
  "title": "115學年度學科能力測驗社會考科",
  "time_minutes": 110,
  "full_score": 144,                  // 111–115 都是 144
  "sources": {                        // 只記檔名與雜湊；沒有官方網址
    "paper": { "name": "115-paper.pdf", "sha256": "…" },
    "answer": { "name": "115-answer.pdf", "sha256": "…" },
    "transcription": { "name": "115.json", "sha256": "…" }
  },
  "scoring_rules": { "single": "…", "constructed": "…" },
  "parts": [ { "title": "第壹部分、選擇題（占76分）", "points": 76, "sections": ["s1"] }, … ],
  "sections": [ … ],
  "extraction": { "method": "…", "corrections": [], "issues": [], "verified_by": "…" }
}
```

## section（大題）

`id`（`s1`…）、`type`（`single`｜`mixed`｜`constructed`）、`title`、`instructions`（題本的說明）、`points_total`、`groups`。112 的第貳部分分成「一、混合題」與「二、非選擇題」兩個 section，同屬一個 part；其他年度第貳部分是一個 `mixed`。

## group（題組）

```jsonc
{
  "id": "s2g6",
  "group_label": "51-53為題組",       // 單題是 null
  "stem": "…\n[[FIG:1]]\n…請問：",    // 共用題文，只存在這裡，小題不重複；單題是 null
  "figures": [ … ], "tables": [ … ],  // 共用題文裡的圖與表
  "items": [ … ]
}
```

單題也包成一個 group（`stem` 是 `null`，只有一個 item）。

## item（小題）

```jsonc
{
  "no": 53, "label": "53",
  "type": "single",                   // single | constructed
  "subject": "geography",             // history | geography | civics
  "stem": "…",
  "options": { "A": "…", "B": "…", "C": "…", "D": "…" },  // 非選擇題是 null
  "options_figures": { "A": figure, … },  // 選項是圖時才有，對應的選項文字是 ""（只有 113 第 29 題）
  "answer": "B",                      // 非選擇題是 null
  "points": 2,                        // 單選一律 2；非選擇題依題末「（N分）」加總
  "stats": { "P": 0.81, "D": 0.23 },  // 全國答對率與鑑別度，0–1；只有單選有
  "constructed": {                    // 只有非選擇題有
    "official_answer_stored": false,  // 固定 false
    "has_drawing": false,             // 要畫圖或在圖上標示
    "sheet_only": false               // 作答表格與可勾選的選項只印在答題卷，題本沒有（111 有 9 題）
  },
  "figures": [], "tables": []
}
```

- `subject` 是依題目內容標的，不是官方分類。跨科題組的小題各自標。
- 批改只有單選：答對得全分，答錯、未作答、劃記不只一個都是 0。程式在 `packages/shared/src/social-exam.ts`（`gradeSocialSingle`、`scoreSocialPaper`）。非選擇題回傳 `manual`，不自動給分。

## 題文的標記

`stem` 是純文字，換行用 `\n`，另外只有這些標記：

| 標記 | 意思 |
|---|---|
| `[[TABLE:k]]`、`[[FIG:k]]` | 這裡放本區塊的第 k 個表、圖（1 起算）。group 用 group 的 `tables`、`figures`，item 用 item 的；每個表、圖剛好出現一次 |
| `<u>…</u>` | 題本的底線 |
| `<b>…</b>` | 題本的粗體。底線加粗體寫成 `<u><b>…</b></u>` |

選項與表格的格子可以有 `<u>`、`<b>`，不能有 `[[…]]`。大題標題、題組標示、表頭本來就是粗體的不標。前端用 `parseSocialText()` 拆成片段再畫，不要直接當 HTML 塞進頁面；空格區的底線（`＿＿＿`）是題本印的空格，照原樣留著。

## table

```jsonc
{
  "id": "t1",
  "caption": "表4",                   // 題本的表號；沒有是 null。小題題文裡不再另外寫一行表號
  "kind": "data",                     // data＝題目給的資料；answer_form＝非選擇題的作答表格
  "header_rows": 2,                   // 前幾列是表頭
  "rows": [ ["區域", "都市化程度（%）", "", "", ""], … ],
  "merges": [ [0, 0, 2, 1], [0, 1, 1, 4] ],  // [列, 欄, 跨列, 跨欄]，0 起算；被合併掉的格子是 ""
  "note": "…"                         // 少數表格才有
}
```

作答表格的空白格是要學生填的；`□` 開頭的是勾選項目，一格可能有好幾項，用 `\n` 分開。

## figure

```jsonc
{
  "id": "f30a",                       // f＋題號（題組用第一題）＋順序；選項圖是 f29aa、f29ab…
  "label": "圖6",                     // 題本的圖號；沒有是 null
  "kind": "map",                      // map | chart | photo | illustration | document | diagram | table_image
  "alt": "…",                         // 看圖寫的替代文字：讀得到作答需要的資料，不說出答案
  "file": "data/exams/figures-social/gsat-social-111/f30a.png",
  "width": 537, "height": 727,
  "source": { "page": 9, "bbox_pt": [338, 107, 535, 373] },  // 在題本 PDF 的位置；選項圖記整張圖的位置
  "rights_check": true,               // 用了第三方照片或圖像，要確認能不能公開；沒有這個欄位表示目前沒有疑問
  "removed": true                     // 已下架：網站不輸出圖檔，改顯示文字說明，圖檔可以刪掉。平常沒有這個欄位
}
```

圖號已經印在圖檔裡，畫面不要再顯示一次；`label` 給搜尋和朗讀用。

圖檔一律灰階：線條圖是 16 階的 PNG；照片與暈渲圖在 JPEG 明顯較小時存成 `.jpg`。寬度上限 1000（少數例外寫在 `tools/import_social_exam.py` 的 `WIDTHS`），每張不超過 350 KB。

## 網站輸出

`apps/web/scripts/build-data.mjs`（規則在 `scripts/lib/social-data.mjs`）產生：

- `data/social/index.json`：每份卷子的摘要（題數、三個分科的題數、單選滿分）。
- `data/social/{id}.json`：去掉 `sources`、`extraction`、圖的 `source` 與 `rights_check`；`file` 換成相對 `/data/` 的路徑。
- `data/social/solutions/{id}.json`、`data/social/units.json`：本站詳解與單元清單，格式見 [social-solutions-guide.md](social-solutions-guide.md)。
- `data/social/figures/{id}/…`：圖檔原樣複製；`removed` 的圖不複製，輸出的 `file` 是空字串（步驟見 [design/social.md](design/social.md)「下架一張圖」）。

型別、型別檢查與批改在 `packages/shared/src/social-exam.ts`。

## 加新年度

1. 在 `papers.json` 的 `years` 加大題結構；對照題本補 `emphasis`、`captions`、`tables`。
2. 在 `figures.json` 加每張圖的說明。照片、漫畫、海報、衛星影像要寫 `rights_note`。
3. 在 `answer-keys.json` 加一行答案（直接看官方答案檔抄，不要從轉錄稿複製）。
4. 在 `validate_social_exam.py` 的 `COUNTS` 加題數。
5. 跑匯入、validator、測試。
