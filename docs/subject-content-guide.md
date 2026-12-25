# 各科單元內容：格式與寫作標準

每個單元兩個檔案（單元代碼在 `data/subjects/{科目}/units.json`，不要改代碼與名稱；`skills` 由寫手填 6–12 個技能）：

1. `data/subjects/{科目}/review/{單元}.json`：單元複習（`gsat-unit-review/v1`）
2. `data/subjects/{科目}/bank-src/{單元}.json`：原創題庫（`gsat-bank-src/v1`），`en`、`zw` 不用寫題庫；`en` 可以加寫起步短題（見下）

圖放 `data/subjects/{科目}/figures/{單元}/*.svg`，由程式依數值畫，不手描；畫完要轉成圖片親眼看過。

## 單元複習
```jsonc
{ "schema":"gsat-unit-review/v1","subject":"ph","unit":"newton",
  "overview":"這個單元在學什麼、為什麼會考（2–4 句）",
  "exam_focus":"實際怎麼考、常見題型；只寫看過試卷確認的事",
  "prerequisites":["先備能力：不會的話要先補什麼"],
  "skills":[{"id":"free_body","name":"畫受力圖"}],           // 6–12 個，和 units.json 一致
  "key_points":[{"title":"…","body":"…","points":["…"],"skill":"free_body","figure":null,
                 "table":{"head":["…"],"rows":[["…"]]}}],     // 8–14 個；table 沒有就寫 null
  "essentials":[{"term":"牛頓第二定律","formula":"$\\sum \\vec F=m\\vec a$","meaning":"…","condition":"適用條件或例外"}], // ≥10；沒有公式的寫 null
  "examples":[{"stem":"…","figure":null,"steps":["…"],"answer":"…","takeaway":"…","skill":"…"}],  // ≥4，由易到難
  "mistakes":[{"wrong":"學生會怎麼想","why":"為什麼會這樣錯","right":"正確想法"}],   // ≥6
  "self_check":[{"q":"…","a":"…","why":"…","skill":"…"}],     // ≥12，30 秒內能答的短問答
  "last_minute":["考前一分鐘看的重點"],                        // 5–8 條
  "sources":["查證過的來源網址或教材類別"] }
```
## 題庫
```jsonc
{ "schema":"gsat-bank-src/v1","subject":"ph","unit":"newton","groups":[
  {"key":"b01","tier":"basic","stem":null,"figures":[],"tables":[],"items":[
    {"no":1,"type":"single","stem":"…","options":{"A":"…","B":"…","C":"…","D":"…"},"answer":"C",
     "skills":["free_body"],"est_p":0.72,"steps":["…"],
     "option_notes":{"A":"選這個的人想成…","B":"…","C":"為什麼對","D":"…"},"mistake":"…",
     "hints":["第一層：看哪裡","第二層：用哪一條規則、關係或方法決定","第三層：具體的第一步"],
     "check":"怎麼驗算的（程式、代回、第二種方法）"}]}]}
```
- `tier`：`basic`（預估得分率 ≥0.60）、`advanced`（0.30–0.60）、`top`（<0.30）。**每一級至少 12 題**（小題數），其中每單元至少 3 個題組（同一段資料 2–3 題）。
- `type`：`single`（`answer` 是一個代號）；`multi`（`answer` 是代號陣列，每個選項都要能明確判斷真假）；`fill`（`"fill":{"template":"\\frac{\\square}{\\square}","cells":["9","5"]}`，只有數學科，每格 0–9、−、±）；`short`（`"accepted":["…"]`，答案唯一且短）；`constructed`（`"model_answer"` 與 `"self_check":["…"]`，每單元 1–3 題）。
- `hints`：每一題都剛好三層，手寫題也一樣（檢查程式會擋）。提示不可以說出、翻譯或換句話說出答案，也不可以把錯的選項逐一排除到只剩一個。
- 選項數照該科真題：國綜、社會 4 個（A–D）；自然、物理、化學、生物、數學 5 個（數學代號用 1–5，其他 A–E）。真題不同時照真題。
- 題型比例照該科真題。正解位置要分散。不出現「以上皆是」。
- 圖：`{"src":"figures/{單元}/f1.svg","alt":"不洩漏答案的說明"}`；題幹裡用 `[[FIG:1]]`、`[[TABLE:1]]` 標位置。
### 英文的起步短題（`data/subjects/en/bank-src/{單元}.json`）
- 英文單元的題目由 `data/bank/v1` 的題組轉來，閱讀類的基礎題都是整篇文章。`reading_main`、`reading_detail`、`word_forms` 另有起步短題：一句、兩句或 70 字以內的一小段，字彙以第 1–4 級為準，格式同上，只有 `basic`，題組代號 `s01` 起。
- 這些題**加在**原本轉來的題後面，**不取代**原本的題；單元頁與家教的建置都要兩邊一起讀。不放進 `data/bank/v1`，所以不會進模考與題庫練習。
- 每個錯誤選項都寫理由；填字題（`short`）沒有選項，把常見的錯誤字形寫在 `mistake`。
## 文字
- 公式與化學式用 `$…$`（KaTeX 能排版）；化學式寫 `$\mathrm{H_2SO_4}$`；單位用正體 `\mathrm`。中文不放進公式，必要時用 `\text{}`。強調用 `**粗體**`，不用 HTML。
- 用學生聽得懂的話，先講結論再講理由。名詞、符號照台灣教科書與 108 課綱。不寫「非常重要」這類空話。
- 只寫原創題與原創說明。不得抄或只換數字改寫歷屆題、模考、課本、講義。國文引用只能用著作權已過期的作品或自己寫的短文；歷史史料要真實並寫出處，不可編造引文、數據或研究。
- 情境資料若為虛構，題幹要看得出是假設情境。
- 爭議的歷史與政治用中性文字；法律與制度用現行規定，寫明查證日期。
## 檢查
```
node tools/validate_subject_content.mjs {科目} {單元}            # 格式、題數、公式、圖檔
node tools/validate_subject_content.mjs --blind {科目} {單元}    # 印出沒有答案的題目，給驗算者
node tools/validate_subject_content.mjs --compare {科目} {單元} 答案.json   # {"b01#1":"C","a02#1":["A","D"],"t03#1":"9,5"}
```
驗算者一定先用 `--blind` 自己做完全部題目、存好答案，才可以打開題庫檔。
