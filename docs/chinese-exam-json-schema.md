# 學測國綜歷屆試題的資料格式

- 試題：`gsat-chinese-exam/v1`，放在 `data/exams/parsed-chinese/{id}.json`，圖在 `data/exams/figures-chinese/{id}/`。
- 本站詳解：`gsat-chinese-solutions/v1`，放在 `data/exams/chinese-solutions/{id}.json`。
- 考卷 id：`gsat-chinese-{年}`，例如 `gsat-chinese-115`。

| 檔案 | 用途 |
|---|---|
| `tools/chinese_import/papers.json` | 每份考卷的大題結構、配分、說明、題本與答案 PDF 的雜湊 |
| `tools/chinese_import/answer-keys.json` | 官方選擇題答案，「／」是非選擇題 |
| `tools/chinese_import/stats.json` | 官方答對率與鑑別度 |
| `tools/chinese_import/rights.json` | 選文的著作權登記與站主的決定 |
| `tools/chinese_import/units.json` | 單元清單的副本，來源是 `data/subjects/zh/units.json` |
| `tools/chinese_import/drafts/{id}.json` | 人工轉錄稿，要改內容改這裡（寫法見 `docs/chinese-transcription-guide.md`） |
| `tools/import_chinese_exam.py` | 轉錄稿 → 試題 JSON 與圖 |
| `tools/validate_chinese_exam.py`、`tools/validate_chinese_solutions.py` | 檢查 |
| `data/exams/chinese-passages.json` | 每篇選文的作者、作品、作者在世與否，人工維護 |
| `data/exams/chinese-unpublish.jsonl` | 網站不顯示的選文，一行一篇 |
| `tools/chinese_passages_doc.py` | 檢查上面兩個檔案，產生 `docs/design/chinese-passages.md` |
| `packages/shared/src/chinese-exam.ts` | 型別、文字標記、批改 |

```bash
npm run import:chinese -- --paper gsat-chinese-115 --src /path/to/papers   # 找 {src}/zh/115-paper.pdf
npm run validate:chinese              # 和轉錄稿同步 + 內容檢查
npm run validate:chinese-solutions
npm run test:chinese
```

`parsed-chinese/` 與 `parsed-chinese-todo.json` 是產生的檔案，不要直接改。

## 不收的東西

官方的非選擇題參考答案、評分原則與譯文都不打開、不抄、不存。非選擇題只有題目、配分、字數限制與作答欄位；`constructed.official_answer_stored` 一定是 `false`。validator 看到 `rubric`、`reference_answer` 這類欄位，或「評分原則」等字詞，會當成錯誤。

## 計分（照題本封面，111–115 年相同）

- **單選**：答對得該題的分數；答錯、未作答或劃記多於一個選項，0 分。
- **多選**：n 個選項各自判定。全部答對得全分；答錯 k 個得該題分數的 (n − 2k)/n；低於 0 或全部未作答，0 分。國綜多選題 4 分、5 個選項：

  | 答錯的選項數 | 0 | 1 | 2 | 3 以上 | 全部空白 |
  |---|---|---|---|---|---|
  | 得分 | 4 | 2.4 | 0.8 | 0 | 0 |

  該選沒選、不該選卻選，都算答錯一個。封面寫「至少有一個正確選項」，所以多選題的答案可以只有一個；題型看大題，不看答案的字數。
- **非選擇題**：不自動給分，只列配分。

程式是 `gradeChineseSingle`、`gradeChineseMulti`、`gradeChineseItem`、`scoreChinesePaper`。

## 試題

```
paper
├ schema, id, exam "gsat", subject "chinese", year, session, title, time_minutes 90, full_score 100
├ sources          題本與答案檔的檔名、雜湊
├ scoring_rules    single、multi、constructed 的說明文字
├ parts[]          { title「第壹部分、選擇題（占76分）」, points, sections[] }
├ sections[]       { id, type single｜multi｜mixed, title, instructions, points_total, groups[] }
│  └ groups[]      { id, heading, group_label, intro, passages[], items[] }
├ rights[]         這份考卷的著作權登記（抄自 rights.json）
└ extraction       { method, corrections, pages_checked, reviewed }
```

### 題組

| 欄位 | 內容 |
|---|---|
| `heading` | 「第一題（占8分）」（111、112 年的混合題）；沒有是 `null` |
| `group_label` | 「6-8為題組」；單題是 `null` |
| `intro` | 「閱讀下文，回答6-8題。」；單題是 `null` |
| `passages` | 共用的選文，照題本順序 |

單題不共用選文；它自己的選文放在 `item.passages`。

### 選文 `passage`

| 欄位 | 內容 |
|---|---|
| `id` | 題組的選文是 `p` 加第一題題號加 a、b、c（`p32b`）；單題的是 `q` 加題號（`q28a`） |
| `label` | 甲、乙、丙…；沒有是 `null` |
| `title` | 題本印的標題；沒有是 `null` |
| `kind` | `prose` 白話、`classical` 文言、`poem` 古典詩詞曲、`modern_poem` 現代詩、`drama` 戲曲劇本、`dialogue` 對話、`info` 介紹、公告、法規、圖表 |
| `before` | 印在哪一題之前。113、115 年的混合題會把乙文印在第 32 題後面，這時是 33 |
| `boxed` | 有沒有加框 |
| `paragraphs` | 見下表 |
| `notes` | 註釋框：`{ term, text }`；一段說明（作者簡介、背景）的 `term` 是 `null` |
| `source.printed` | 題本印的出處，不含外層括號；沒印是 `null` |
| `public_domain` | 著作權已屆滿或不受保護的理由；否則 `null`，並在 `rights.json` 登記 |
| `rights` | 登記編號 |
| `figures`、`tables` | 文中用 `[[FIG:k]]`、`[[TABLE:k]]` 標位置，各出現一次 |
| `removed` | 已下架時是 `true`，內容、註釋、圖、表都是空的，出處保留 |

段落 `paragraphs[]`：`{ n, kind, text, speaker? }`

| kind | 內容 |
|---|---|
| `p` | 一般段落。**只有它有段號 `n`**，題目說「第三段」就是 `n` 3 |
| `quote` | 縮排的引文，不算段 |
| `verse` | 分行的詩，用換行分行，一節一塊 |
| `heading` | 小標題 |
| `speech` | 對話、賓白，`speaker` 是說話者 |
| `list` | 條列 |

### 段落與行的指稱 `refs`

題幹或選項提到「第三段」「倒數第二段」「末段」「文末」「第四行」時，每一處一筆：

```json
{ "text": "第三段", "passage": "p6a", "paragraph": 3, "line": null }
```

- 倒數的說法換成正數。行號是整篇 `verse` 從頭數的第幾行。
- `passage` 是 `null`：指的是題本沒收的文章（「由全篇的首段來看」），或那一篇已下架。
- 匯入程式在只有一篇可能時自動填；不只一篇就停下來，要在轉錄稿寫明。
- 畫面用 `findChineseRef` 找到要標出來的段落。
- 111–115 年的題本沒有印行號；`line` 是留給詩歌題的。
- 題幹提到畫底線處時，選文或選項一定要有 `<u>` 或 `<w>`，不然檢查不過。

### 文字標記

任何文字都可以用，由 `parseChineseText` 切開，不經過 HTML：

| 標記 | 意思 |
|---|---|
| `<u>…</u>` | 底線 |
| `<w>…</w>` | 波浪底線 |
| `<b>…</b>`、`<i>…</i>` | 粗體、斜體 |
| `<box>…</box>` | 行內方框 |
| `<small>…</small>` | 曲的襯字等小字 |
| `[[BLANK]]`、`[[BLANK:甲]]` | 要填的空格；底線上印著甲、①、（1）時寫進去 |
| `[[CHAR:⿰女冒]]` | 還沒有電腦字碼的字，用部件描述 |
| `[[PASSAGE:k]]` | 題幹裡放 `item.passages` 第 k 篇的位置 |
| `[[TABLE:k]]`、`[[FIG:k]]` | 表、圖的位置 |

空的方框或底線放全形空格：115 年第 8 題用 `<box>　</box>` 和 `<w>　　</w>` 代稱兩段文字。□□ 照原樣寫。

### 題目 `item`

| 欄位 | 內容 |
|---|---|
| `no`、`label` | 題號 |
| `type` | `single`、`multi`、`constructed` |
| `stem` | 題幹。非選擇題的小題「（1）」「（2）」連同「（占2分，作答字數：10字以內。）」照題本寫在一起 |
| `passages`、`notes` | 只屬於這一題的選文與註釋框 |
| `options` | 單選 A–D，多選 A–E；非選擇題 `null` |
| `options_header` | 選項排成表格時的欄名，例如 `["甲","乙"]`；每個選項用「｜」分成一樣多格 |
| `options_figures` | 選項是圖時用，選項文字留空 |
| `answer` | `"C"`、`["B","E"]`；非選擇題 `null` |
| `points` | 配分 |
| `tags.units` | 1 到 3 個單元，第一個是主要的 |
| `stats` | `{ P, D }`：答對率（多選是得分率）與鑑別度，0–1；只有選擇題有 |
| `refs` | 見上 |
| `figures`、`tables` | 圖、表 |
| `rights`、`removed_options` | 選項引用受保護文字時的登記編號、已下架的選項 |

非選擇題多一個 `constructed`：

```json
{
  "official_answer_stored": false,
  "sheet_only": false,
  "parts": [
    { "label": "1", "points": 2, "limit_text": "作答字數：10字以內", "limit": 10, "no_copy": false,
      "slots": [{ "label": null, "kind": "text", "limit": null, "points": null, "options": null, "pick": null }] },
    { "label": "2", "points": 4, "limit_text": "作答字數：①、②各15字以內", "limit": null, "no_copy": false,
      "slots": [{ "label": "①", "kind": "text", "limit": 15, "points": null, "options": null, "pick": null },
                { "label": "②", "kind": "text", "limit": 15, "points": null, "options": null, "pick": null }] },
    { "label": "3", "points": 2, "limit_text": null, "limit": null, "no_copy": false,
      "slots": [{ "label": null, "kind": "check", "limit": null, "points": null, "options": { "甲": "甲文", "乙": "乙文" }, "pick": 1 }] }
  ]
}
```

- `limit_text` 照抄題幹；`limit` 是合計（「合計40字以內」），`slots[].limit` 是各格（「各10字以內」）。
- `no_copy`：題本寫「不可抄錄原文」。
- `kind: "check"` 是勾選（□甲文　□乙文），`pick` 是要勾幾個。勾選也屬於非選擇題，不存官方答案、不自動批改。111–115 年沒有出現，先備好格式。
- `slots[].points` 只有題本寫「各占2分」時才填，加總等於小題配分。一份配分分在兩格時（113 年第 33 題的「大腦」）寫在第一格，另一格留 `null`。
- 字數用 `chineseAnswerLength` 算：空白不算、標點照算。題本沒有說明標點怎麼算，這是本站採較嚴的算法。
- `sheet_only`：作答表格只印在答題卷，題本沒有。

混合題裡的選擇題題末印「（占2分，單選題）」，照樣留在題幹。

### 圖與表

圖：`{ id, label, kind, alt, file, width, height, source: { page, bbox_pt, mask_pt? }, rights_check?, removed? }`。`kind` 是 `photo`、`illustration`、`diagram`、`chart`、`calligraphy`（書法、女書、碑文）、`table_image`。`alt` 要寫出作答需要的資料。每張圖不超過 350 KB。

表：`{ id, caption, kind, header_rows, rows, merges?, note? }`。`merges` 是 `[列, 欄, 跨列, 跨欄]`，從 0 起算，被合併的格子是空字串；資料表有空格時在 `note` 說明。`kind: "answer_form"` 是作答表格。

## 單元

| 代號 | 名稱 |
|---|---|
| `glyph_sound` | 字音字形字義 |
| `words_idioms` | 詞語、成語與應用 |
| `grammar_rhetoric` | 語法、修辭與文意銜接 |
| `classical_core` | 文言推薦選文 |
| `classical_unseen` | 課外文言 |
| `poetry_classical` | 古典詩詞曲 |
| `prose_fiction` | 白話散文與小說 |
| `poetry_modern` | 現代詩 |
| `info_text` | 知識性文本與圖表 |
| `culture_practical` | 文化常識與應用文 |
| `mixed_short` | 混合題與簡答 |

清單以 `data/subjects/zh/units.json` 為準；工具、型別、這張表都有測試比對。那個檔案還不在分支上時，比對的是工具的副本。

## 著作權登記

國綜的選文多半是在世或過世不久的作者寫的。每一篇選文都要交代，二選一：

1. 已屆滿或不受保護：在轉錄稿寫 `public_domain` 的理由，例如「唐代作品」「作者1943年過世」。
2. 其他：在 `tools/chinese_import/rights.json` 登記一筆。

```json
{
  "id": "r115-01",
  "targets": ["p6a"],
  "authors": [{ "name": "游旨价", "role": "作者" }],
  "work": "《通往世界的植物——臺灣高山植物的時空旅史》",
  "printed": "改寫自游旨价《通往世界的植物——臺灣高山植物的時空旅史》",
  "status": "protected",
  "decision": "undecided",
  "note": null
}
```

- `targets`：整篇 `p9a`；一篇裡的一塊 `p9a:2`（文章引用別人的詩；數字是 `paragraphs` 的第幾塊，從 1 起）；一個選項 `q28:D`。
- `status`：`protected` 是作者權利還在；`confirm` 是題本沒印出處、譯者不明，或年限要再查，`note` 寫要確認什麼。
- `printed` 照抄題本，只統一間隔號「‧」與破折號「——」；匯入後會和選文的 `source.printed` 核對。
- `decision` 由站主決定：`undecided`（照常顯示）、`keep`、`remove`。

`npm run validate:chinese` 會擋下沒有交代的選文。看全部登記：`python3 tools/validate_chinese_exam.py --rights`。還沒決定的也會列進 `parsed-chinese-todo.json`（`text_rights`）。

年限先用「作者過世後 50 年，到年底為止」判斷。延長為 70 年的討論一直都有，用「已屆滿」當理由之前，要查全國法規資料庫的現行著作權法。這裡只整理事實，能不能用由站主決定。

### 下架一筆

1. 把 `rights.json` 那一筆的 `decision` 改成 `remove`。
2. `npm run import:chinese -- --all --no-figures`（不需要題本 PDF）。
3. `npm run validate:chinese`，commit。

那一篇、那一塊或那個選項的文字會變成空的，`removed` 是 `true`；整篇下架時註釋、表與圖檔一起移除。其他題目、答案、計分與詳解都不變，畫面改顯示「選文已移除，請看官方試題」。轉錄稿也在 repo 裡：要連原始碼一起清掉時，把轉錄稿那一篇的文字換成「（已移除）」；git 歷史要不要清由站主決定。詳解裡的短引文不會自動移除，要另外看。

只要網站不顯示、不動試題檔時，用下架清單：在 `data/exams/chinese-unpublish.jsonl` 加一行，見 [design/chinese.md](design/chinese.md)「下架一篇選文」。

### 選文清單

`chinese-passages.json` 的 `papers.{卷子}.{篇章}`：

| 欄位 | 說明 |
| --- | --- |
| `authors` | `name`、`role`（作者、譯者、整理者…）；不知道是空陣列 |
| `work` | 作品名；不知道是 `null` |
| `filled_in` | 作者或作品題本沒有印，是本站依內容補的。畫面等這篇的題目都看過答案才顯示，並寫明是補註 |
| `note` | 給讀者看的說明；沒有是 `null` |

作者的生卒年集中放在同一個檔案的 `people`。查不到就寫待確認，不要猜。試題檔的每一篇都要有一筆，少了 `npm run validate:chinese` 與建置都會停。改完執行 `python3 tools/chinese_passages_doc.py` 重新產生清單。

建置（`apps/web/scripts/lib/chinese-data.mjs`）輸出 `public/data/chinese/`：選文多 `credit`（上面四個欄位），題目多 `level`（詳解檔的難度）；`sources`、`extraction`、著作權登記與解題核對紀錄不輸出。

第三方照片與插圖用圖的 `rights_note` 與 `removed`，做法和社會科相同。

## 本站詳解

```json
{
  "schema": "gsat-chinese-solutions/v1",
  "paper_id": "gsat-chinese-115",
  "note": "本站自撰，僅供參考。",
  "passages": [
    { "passage": "p22a", "translation": ["每一塊一段的語譯"], "glossary": [{ "term": "志", "meaning": "記述" }] }
  ],
  "items": [
    {
      "no": 6, "type": "single",
      "key_idea": "先分清楚每一段在談什麼，再看選項。",
      "evidence": [{ "passage": "p6a", "paragraph": 3, "quote": "學者於是推測", "point": "這一句後面才談到分布的原因。" }],
      "options": { "A": { "select": false, "reason": "……" } },
      "parts": null,
      "common_mistake": null,
      "difficulty": { "level": "進階練習", "official_p": 0.55, "basis": "官方答對率" },
      "check": { "official": "D", "solver_a": "D", "solver_b": "D", "agree": true, "independent": true, "note": null },
      "flags": []
    }
  ]
}
```

| 欄位 | 規則 |
|---|---|
| `passages` | 著作權已屆滿的文言與詩詞曲，每篇都要有本站自譯的語譯，和 `paragraphs` 一塊對一段。作者權利還在的選文**不可以**語譯或改寫全文 |
| `evidence` | 至少一項。`quote` 要和原文一字不差；作者權利還在的選文一次引 40 字以內。題幹、選項或課本知識的 `passage` 是 `null` |
| `options` | 每個選項都寫理由；`select` 是要不要選（問「不適當」時，敘述錯的才要選），合起來就是官方答案 |
| `parts` | 非選擇題：`{ label, points, answers: [{ label, text, checked }], scoring_points: [{ points, text }] }`。`answers` 和試題的 `slots` 一格對一格；短答寫 `text`，勾選寫 `checked`。示範作答不能超過題本的字數；`no_copy` 時不能連續照抄 10 個字。`scoring_points` 是本站自擬，加總等於配分 |
| `common_mistake` | 沒有值得提醒的是 `null` |
| `difficulty` | `level`：穩定基礎、進階練習、超越頂標。`official_p` 抄試題的 `stats.P`；沒有時是 `null`，`basis` 寫「本站估計」 |
| `check` | 兩個人各自獨立解題，先寫答案再對官方答案。`agree` 要和實際結果相同；非選擇題的 `solver_a`、`solver_b` 寫各自的要點。`independent`：真的有另一個人沒看過任何答案、只看原卷解出同樣的結果才是 `true`，網頁只有這時才寫「已由第二次獨立解題核對」；看過答案後才釐清的是 `false`，原因寫在 `flags`。`note`：獨立解題的人都答錯時，寫給學生看的一兩句說明，會顯示在詳解；沒有是 `null` |
| `flags` | 不一致時一定要寫。`resolved` 是查清楚了，`owner_review` 要站主看 |

詳解獨立解題，不看著答案倒推。和官方答案不同就重解，仍然不同就寫進 `flags`。不收官方的非選擇題資料，也不寫考試機構、廠商或模型的名稱。
