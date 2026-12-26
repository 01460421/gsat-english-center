# 英文歷屆試題詳解寫作指南（`gsat-english-solutions/v1`）

一份考卷一個檔案：`data/exams/english-solutions/{paper-id}.json`，例如 `gsat-115.json`。試題格式見 [exam-json-schema.md](exam-json-schema.md)。詳解是本站自己寫的，讀者是英文 5 級分左右的高中生。

只寫選擇題：詞彙、綜合測驗、文意選填、篇章結構、閱讀，以及混合題裡的單選與多選。填空、簡答、表格、中譯英、作文不寫，檢查程式會擋。

| 工具 | 用途 |
|---|---|
| `python3 -I tools/english_blind.py sheet gsat-115 --template 作答.json` | 印出沒有答案的題目卷，並產生空白作答檔 |
| `python3 -I tools/english_blind.py compare gsat-115 作答.json` | 核對；只說哪幾題不同，不說官方答案。重解後仍不同才加 `--show` |
| `python3 -I tools/english_blind.py record gsat-115 a 作答.json` | 把作答寫進詳解檔的解題紀錄（第二位解題者用 `b`） |
| `npm run validate:english-solutions` | 檢查所有詳解檔，有 error 以 1 結束 |
| `python3 -I tools/validate_english_solutions.py --all --require gsat-115` | 這一卷全部寫完時用：檔案要在，而且 `status` 是 `complete`。`--require` 可重複 |
| `python3 -m unittest tools/tests/test_english_solutions.py` | 上面兩個程式的測試 |

## 步驟

1. **先解題，再看答案。** 用 `sheet` 印題目卷，答案填進作答檔（單選填 `"B"`，多選填 `"ADE"`）。不要直接打開 `data/exams/parsed/` 的檔案：裡面有答案，也有非選擇題的評分說明與參考答案，那些內容不看、不抄、不引用。
2. **核對。** `compare` 說不同的題目，只看題目重解一次。仍不同才用 `--show`，並加一筆 `owner_review` flag，不要倒過來替官方答案找理由。
3. **寫詳解。** `check` 先寫 `{ "official": null, "solver_a": null, "solver_b": null, "status": "pending", "note": null }`，寫好後用 `record` 填入。
4. **另一個人獨立再解一次。** 他只拿題目卷，不看詳解、不看前一位的答案。解完用 `record … b` 記下。
5. 跑檢查程式。全卷寫完、兩人都解過，才把檔案的 `status` 改成 `complete`。

`record` 會在兩人都和官方相同、而且沒有待處理的 flag 時，把那一題改成 `passed`。**只有 `passed` 與 `resolved` 的題目會出現在網站上。**

解題紀錄裡的 `sha` 是解題時看到的文字（選文、圖表文字、選項庫、題幹、選項）的雜湊。這些文字之後改了一個字，檢查程式就會要求重解。

## 檔案

```jsonc
{
  "schema": "gsat-english-solutions/v1",
  "paper_id": "gsat-115",
  "status": "partial",          // 全部寫完、複核完才改成 complete
  "items": [
    {
      "label": "3",             // 題號，和試題檔的 label 相同；依題本順序排列
      "skill": "word_meaning",  // 考的能力，見下表
      "tested": "從句尾的 applicants（應徵者）反推：什麼東西會吸引人來應徵？",
      "evidence": [
        { "where": "stem", "quote": "attracted more than a dozen well-qualified applicants", "option": null, "note": "吸引了十幾位條件很好的應徵者。" }
      ],
      "reason": "……所以選 vacancy（職缺、空缺）。……",
      "wrong_options": [ { "options": ["A"], "why": "career 是一個人長期從事的職業或生涯。……" } ],
      "check": {
        "official": "B",
        "solver_a": { "answer": "B", "sha": "…" },
        "solver_b": null,
        "status": "pending",    // passed、resolved、pending
        "note": null
      },
      "flags": []               // [{ "severity": "resolved | needs_check | owner_review", "detail": "…" }]
    }
  ]
}
```

每一欄都要有。文字都是純文字，不用 HTML 或 Markdown。

### `skill`

| 大題 | 可以用的值 |
|---|---|
| 詞彙、綜合測驗、文意選填、句子配合 | `word_meaning` 詞義、`collocation` 搭配詞、`phrase` 片語、`connective` 轉折詞、`grammar` 文法、`word_form` 詞性、`discourse` 上下文邏輯 |
| 篇章結構 | `pronoun_reference` 代名詞指涉、`lexical_cohesion` 詞彙銜接、`transition_word` 轉折詞、`topic_sentence` 主題句、`contrast` 對比、`example` 舉例、`elaboration` 補充說明、`enumeration` 列舉、`summary` 總結、`chronology` 時間順序、`other` |
| 閱讀、混合題 | `main_idea` 主旨、`detail` 細節、`inference` 推論、`vocab_in_context` 字義推測、`reference` 指涉、`purpose` 寫作目的、`tone_attitude` 語氣態度、`structure` 文章結構、`chart_reading` 圖表判讀、`sequencing` 順序、`title` 標題、`not_mentioned` 未提及、`application` 應用、`synthesis` 統整 |

和試題標註不同時只會警告。頁面顯示的是試題標註，`skill` 不會輸出；不同時要弄清楚哪一個才對。

### `evidence`

- `quote` 要和原文一字不差，包括彎引號 `’`、破折號與大小寫；不能切斷單字，不能跨段（分成兩筆）。`<u>`、`<b>` 標記去掉，空格寫成 `[[14]]`。
- `where`：`stem` 題幹、`passage` 選文、`part:A` 多篇文本的其中一篇（題本沒有標代號的，照順序寫 `part:1`、`part:2`，和頁面的分頁相同）、`figure` 圖表文字、`option:B` 選項本身。
- `note` 說明這句話的意思，或它為什麼是線索，不必逐字翻譯。
- `option`：這句是用來判斷哪個選項的就寫代號，否則 `null`。
- 詞彙題至少引用題幹；其他大題至少引用選文或圖表一次；篇章結構還要引用正確選項裡接得上的字；多選題每個正確選項都要有自己的證據。
- 只留關鍵的一兩句，不要整段貼上。

### `tested`、`reason`、`wrong_options`

- `tested`：一句話說出「看什麼線索、做什麼判斷」，不要只寫「考單字」。
- `reason`：從線索一步一步接到答案，最後說出答案的意思。值得記的用法（例如 `have yet to`）寫在這裡。
- `wrong_options`：每個錯誤選項剛好說明一次。先說這個選項的意思，再說放進這一句哪裡不對。容易上當的選項，說出它為什麼看起來像對的。只寫「不符文意」不算說明。
- 單選、多選每個選項各一行。文意選填、篇章結構這類共用選項庫的題目，理由相同的選項可以合寫，例如 `{ "options": ["A", "B", "J"], "why": "這三個是動詞……" }`。同一個字有兩種詞性（例如 `delay`、`risk`、`function`）要分開說明。
- 共用選項庫的題目不要說出別格的答案：學生可能還在做那一格。
- 沒有證據的事不要寫，例如「很多人選 (A)」。

### 用字

用學生看得懂的繁體中文，句子短一點。不寫考試機構名稱、評分文字、內部代碼，也不寫有老師審查過。

## 範例

`data/exams/english-solutions/gsat-115.json` 是品質的標準：詞彙第 3、8 題，綜合測驗第 14、17 題，文意選填第 23、26 題，篇章結構第 31、33 題，閱讀第 37、42 題，混合題第 49 題（115 年的混合題只有這一題是選擇題）。

## 網站怎麼用

`apps/web/scripts/lib/english-solutions-data.mjs` 把可以公開的題目輸出成 `/data/exams/solutions/{id}.json`，並在考卷檔加上題數 `site_solutions`。學生看答案或交卷後才下載；沒有任何詳解的考卷不會下載。畫面是 `features/exams/components/SiteSolution.tsx`，歷屆試題頁和歷屆卷模擬考的檢討都會顯示。
