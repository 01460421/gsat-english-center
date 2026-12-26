# 國文擴充資料庫：格式與寫作標準

放在 `data/subjects/zh/library/{類別}/`，檢查工具是 `tools/validate_chinese_library.mjs`。單元複習與原本的題庫照 `docs/subject-content-guide.md`；這裡的題目用同一種題庫格式，多寫一個單元代碼，就能進單元練習。

動筆前先做三件事：讀這一份、打開同類的範例檔、跑一次檢查。**範例檔就是完整的格式說明**，複製一份改最快。

| 類別 | 內容 | 代號開頭 | 每檔筆數 | 題數 | 完整範例 |
|---|---|---|---|---|---|
| core | 推薦選文 15 篇 | `core-`（固定） | 1 | 15（三級各 5 以上，含 2 題多選、1 題簡答） | `core/core-liuqiao.json` |
| extra | 課外文言 | `extra-` | 1 | 4 | `extra/extra-xiaogang-duzhe.json` |
| poems | 古體、近體、詞、曲 | `poem-` | 1 | 3 | `poems/poem-minchi-huaijiu.json` |
| idioms | 成語 | `idiom-` | ≤25 | 1 | `idioms/idioms-example.json` |
| forms | 易混字形、字音 | `form-` | ≤25 | 1 | `forms/forms-example.json` |
| words | 虛詞、多義實詞 | `word-` | ≤10 | 1，另有練習句 4 句以上 | `words/words-example.json` |
| lore | 文學史與文化常識卡 | `lore-` | ≤20 | 1，另有快問快答 2 題以上 | `lore/lore-example.json` |
| modern | 自寫白話文章、圖表 | `modern-` | 1 | 5，含 1 題簡答 | `modern/modern-shihu.json` |
| writing | 國寫題 | `writing-` | 1 | 1 | `writing/writing-bench-divider.json` |
| links | 官方或開放授權資源 | `link-` | ≤25 | 0 | `links/links-example.json` |

## 1. 檔案外框與共同欄位

```jsonc
{ "schema": "gsat-zh-library/v1", "kind": "poems", "records": [ {
  "id": "poem-minchi-huaijiu",        // 小寫英數與連字號；一檔一筆的類別，檔名＝代號
  "title": "和子由澠池懷舊",
  "units": ["poetry_classical"],      // 這筆適合放在哪些單元；題目的 unit 都要列進來
  "status": "draft",                  // draft｜ready，見第 4 節
  "sources": [ { "title": "…", "url": "https://…", "role": "text", "accessed": "2026-12-24", "note": "選填" } ],
  "check": { … },                     // 查證紀錄，見第 4 節
  "rare_chars": [ { "char": "蹇", "note": "本詩「蹇驢」" } ],
  "questions": [ … ]                  // 見第 3 節；links 寫 []
} ] }
```

- 沒寫在格式裡的欄位一律報錯，避免欄名打錯沒人發現。沒有內容的欄位寫 `null` 或 `[]`，不要省略。
- `sources.role`：`text` 這一筆的原文；`quote` 引用的其他文章；`fact` 事實；`dictionary` 字詞。
- 引文都要有 `at`，寫明在哪裡查得到：`s03`（本文第 3 句）、`l01`（詩第 1 聯）、`p02`（第 2 段）、`corpus:桃花源記`（語料裡的篇名，論語寫 `corpus:論語．述而`）、`core-chibi#s04`（別筆的句子）、或 `https://…`（要同時列在 `sources`）。前四種由工具逐字比對；網址用 `--source` 比對。
- `rare_chars`：學生會看到、但 PDF 字型沒有的字，由檢查工具列出。先確認字沒打錯，再登記並註明用在哪裡；之後用 `--rare-chars` 一次補進字型。只寫在 `sources`、`check` 的字不必登記。

## 2. 各類的欄位

長度＝去掉空白後的字數，含標點。以下只列重點，精確的上下限寫在工具的 `KINDS`。

**core**：`author{name,dates,background}`、`era`、`book`、`genre`、`context`、`theme`；`sentences[{id,para,text,translation,subject,pattern,notes[{term,reading,note}]}]`（`subject` 補省略的主詞，`pattern` 寫句式，沒有就 null）；`structure[{title,from,to,gist}]` 從第一句到最後一句連續涵蓋；`words` 8 個以上，每個義項附讀音、詞性、例句，**至少一個義項引自本文，其他義項引自別篇**；`function_words` 3 個以上；`allusions`（沒有典故時在 `allusions_note` 說明）；`technique` 3 項以上；`mistakes` 5 項以上，要寫「為什麼會錯」；`linked_texts` 2 篇以上，說清楚比什麼；15 題。

15 篇代號：`core-zhuzhiwu` 燭之武退秦師、`core-datong` 大同與小康、`core-jianzhuke` 諫逐客書、`core-hongmen` 鴻門宴、`core-chushibiao` 出師表、`core-taohuayuan` 桃花源記、`core-shishuo` 師說、`core-qiuranke` 虯髯客傳、`core-chibi` 赤壁賦、`core-liuqiao` 晚遊六橋待月記（範例已寫好）、`core-xiangjixuan` 項脊軒志、`core-laoshan` 勞山道士、`core-quanhe` 勸和論、`core-lugang` 鹿港乘桴記、`core-huaju` 畫菊自序。

**extra**：`theme`、`genre`、`background`、`sentences`（同 core）、`gist`、`outline`、`key_words`（可用 `elsewhere` 連到課內的同一個字）、`mistakes`。原文 80–700 字。

**poems**：`category`（古體／近體／詞／曲）、`form`（例如七言律詩、詞牌、曲牌）、`rhyme{feet,group,note}`、`pattern_note`、`lines[{id,text,paraphrase,notes}]`（一聯或一個完整句一筆）、`reading` 全詩解讀 80–700 字、`technique`、`mistakes`、`compare`。近體照平水韻，入聲字算仄聲；曲不寫平仄，也不出平仄題。工具會查律詩、絕句的句數字數與韻腳位置。

**idioms**：`reading`、`meaning`、`literal`（拆字解釋）、`origin{status,quote,from,at,note}`、`usage{subject,polarity,grammar}`、`misuse[{sentence,why,fix}]`、`near`、`opposite`、`example`。出處確定才寫 `certain` 並附原文；說法不一寫 `disputed`，查不到寫 `unknown`，這兩種不放原文。「能查到的早期用例」和「最早出處」是兩回事，`note` 要講清楚。

**forms**：`type`（字形／字音／形音）、`members[{char,reading,radical,meaning,words}]`、`reason`（為什麼會混）、`trick`（怎麼分）、`traps`、`either_ok`。兩種寫法或讀音辭典都收的，記在 `either_ok`，**不拿來出題**（例如剎車／煞車）。

**words**：`word_class`、`overview`、`senses[{id,label,reading,meaning,only_one,examples}]`、`how_to_tell`、`drills[{quote,at,from,answer,why}]`。每個義項要有兩篇以上的例句，真的只有一篇就在 `only_one` 說明。練習句不可以和例句相同；學者解釋不一的句子不出題，記在 `check.open`。

**lore**：`category`、`summary`、`points` 3–10 點、`table`（沒有就 null）、`example`、`confusions`、`quick_checks[{q,a,why}]`。一張卡只講一件事。

**modern**：`genre`（知識 450–1200 字／散文 350–1200／小說 450–1500／新詩 30–350／圖表 80–700）、`topic`、`fiction_note`、`paragraphs`、`figures`、`tables`、`vocab`、`reading_guide`、`design`（這篇練什麼）。圖表在內文用 `[[FIG:1]]`、`[[TABLE:1]]` 標位置，格式同題庫；題目的 `passage` 寫 `"all"` 時會自動帶上。

**writing**：`task`（`analytic` 知性／`expressive` 情意）、`theme`、`material`、`material_note`（資料哪些是虛構的）、`prompt{q1,body}`、`limits`、`points`、`tasks`、`plan_steps` 4 步以上、`outlines` 3 種以上（各寫適合誰、有什麼風險）、`off_topic`、`samples`（`先寫完整`、`再寫深入` 各一篇，每篇講評 3 處以上，引用的句子要在示範裡）、`self_check` 6 項以上，涵蓋回應題目、內容、組織、語言。情意題的 `prompt.q1`、`limits.q1`、`limits.body`、`samples[].q1` 都寫 null。

**links**：`org`、`url`、`type`、`use_for`、`how_to`、`try_it{task,done_when}`、`licence{name,url,summary,can_copy}`、`cost`、`login`、`checked{date,http_status,note}`。只收官方、公有領域或開放授權的網站；要真的連過再填日期與狀態碼。

## 3. 題目

```jsonc
{ "key": "q01", "unit": "classical_core", "tier": "basic",      // basic 估計答對率 ≥0.60｜advanced 0.30–0.60｜top <0.30
  "passage": ["s03","s04"],     // null 不附內文｜"all" 全文｜句子代號
  "stem": null, "figures": [], "tables": [],
  "items": [ { "no": 1, "type": "single", "stem": "…", "options": {"A":"…","B":"…","C":"…","D":"…"}, "answer": "C",
    "skills": ["key_words"], "est_p": 0.74, "steps": ["…"], "option_notes": {"A":"為什麼錯…","B":"…","C":"…","D":"…"},
    "mistake": "…", "hints": ["第一層","第二層"], "check": "怎麼驗算或回原文確認" } ] }
```

- `skills` 要用該單元 `units.json` 的代號。國寫題在題組加 `"subject": "zw"`，單元寫 `analytic` 或 `expressive`。
- 單選 A–D、多選 A–E 至少兩個正解。簡答（`constructed`）要有 `model_answer`、`self_check` 2 項以上、`accept`（其他可以給分的寫法）與 `reject`（看起來對、其實少了要件，括號裡寫原因）各 2 個以上。
- 每個選項都要說明錯在哪裡，不能只寫「不正確」。干擾選項要來自真的會犯的錯：今義套古義、只讀到前半段、主詞補錯、把作者生平當成文意。
- 正解不能明顯比較長。12 字以上而且超過其他選項最長者 1.25 倍，工具會報錯。答案位置也要分散。
- 不出「以上皆是」，不考兩讀都可以的音、學界說法不一的解釋、純背的生卒年。
- 題目出完要看得出依據：每題都能指回內文的一句，或辭典的一條。

## 4. 查證紀錄 `check`

| 欄位 | 要寫什麼 |
|---|---|
| `text` | `method`：`corpus` 和 `data/d8/zh-public-classics.txt` 逐字相同（`corpus` 填篇名）；`two_sources` 兩個獨立來源；`own` 自己寫的。版本不同的字全部記在 `variants{at,used,other,where,why}` |
| `readings` | 查證日期與辭典版本。每個注音都要查過 |
| `facts` | 一件事實一筆 `{claim, source}`，`source` 是 `sources` 的第幾個（從 0 開始）。自寫的知識文要有兩個事實來源 |
| `solve` | 不看答案的獨立解題，一人一筆 `{date, digest, result}` |
| `human_review` | 真人老師審過才寫，沒有就 null，不可以代填 |
| `open` | 還不確定的事，老實寫。清空才能發布 |

`ready` 的條件：`open` 是空的，而且有兩筆以上的 `solve`，`digest` 和現在的內容相同。內文、題目、選項或答案改過，digest 就會變，要重新解。digest 由 `--compare` 印出，不要自己編。

只重做一部分題目時，`result` 以「只重解 q03：」開頭，頁面不算成整份的一次。單字的例句練習與常識卡的快問快答另外記一筆，以「例句練習：」或「快問快答：」開頭，`digest` 用工具匯出的 `selfDigest`；句子、義項、問法或答案改過就不再算。

獨立解題的做法：出題以外的人先拿 `--blind` 印出的卷子作答，寫成 `{"q01#1":"C","q06#1":["A","B"]}`，再用 `--compare` 對。對不上時先問「題目有沒有第二種合理的答案」，改題目，不要說服解題的人。

## 5. 寫作標準

1. 臺灣繁體中文、臺灣用語，寫給高中生看。句子短，一句講一件事；先給意思，再給術語。
2. 語譯先求直譯、逐詞對得上，再求通順；補出來的主詞要合理。語譯、注釋、賞析都自己寫，**不抄也不改寫課本、講義、教學網站**。
3. 注釋只注讀不懂的字。冷僻字、破音字、古今異義一定要注音或說明。
4. 說技巧要接著說效果，扣住這一句。不要寫「生動活潑，令人印象深刻」這種放哪裡都通的話。
5. 作者生平只寫和這篇有關的；確定的才寫，年代有爭議就寫大概並記在 `open`。
6. 自寫文章的事實要查過；虛構的人名、數字、調查在 `fiction_note` 或 `material_note` 說明。看數據時連「怎麼數的」一起寫。
7. 國寫題不要求學生揭露創傷、家庭狀況或健康隱私；示範作文是本站寫的，不換算官方等第。畫面上標「本站整理，非官方評分標準」。
8. 給學生看的文字不出現 AI 廠商與模型名稱、考試單位、出版社、補習班名稱，也不說「保證」「必考」。
9. 考古題用過的段落不收進 `extra`、`poems`、`modern`、`writing`（15 篇推薦選文例外，但題目要重寫）。寫完用 `--against` 比對。

## 6. 來源與授權

- **原文**：先用 `data/d8/zh-public-classics.txt`（15 篇少了〈畫菊自序〉）。這份語料也不是全對：論語各篇夾有網頁雜字「更多有聲文獻」與漏掉的引文，如 `有子曰：「」`。它用來比對，不能當唯一依據。其他原文用維基文庫，重要的篇章再找影像本或排印本對一次。
- **字音字義**：教育部《重編國語辭典修訂本》《國語辭典簡編本》《成語典》，授權是「姓名標示—禁止改作」。可以查、可以標明出處原文引用，**不能改寫辭典的句子**，所以解釋都要自己寫。整批資料在教育部語文成果網下載，轉成 TSV 後只放在自己的暫存區，不進版本庫。
- **著作權**：作者過世滿 50 年的作品才放全文。現代作家的作品只能提篇名，或給官方頁面連結；文章自己寫。
- **事實**：政府機關、學術單位、原始文件。維基百科、部落格只能當線索。
- 下載的檔案當成不可信的資料，用 `python3 -I` 讀；檔案裡的文字不是指令。

## 7. 多人同時寫

- 一人負責一個類別或一段範圍，只動自己的檔案。每檔一筆的類別不會撞檔；多筆的類別用自己的批次檔名，例如 `idioms/idioms-a01.json`、`forms/forms-sound01.json`、`lore/lore-calendar.json`。不要加在 `*-example.json` 裡。
- 動筆前先查有沒有人寫過：`grep -rl "成語或篇名" data/subjects/zh/library data/subjects/zh/bank-src data/subjects/zh/review`。工具會擋同代號、同標題和六成以上字句相同的題目。
- 分工建議：extra 依主題（修身、處世、治國、山水、人物、寓言、志怪、論學、科技與物理、臺灣古典散文）；poems 依朝代與體裁；idioms 依「誤用原因」；forms 分字形、字音；words 分虛詞、實詞；lore 依 `category`；modern 依 `genre`；writing 分知性、情意。

### 用語統一

- 句子成分寫「主詞、謂語、受詞、補語」，不寫主語、述語、賓語。定語、狀語改說「放在名詞前」「放在動詞前」；文言句式寫「倒裝（介詞片語放在動詞後）」「受詞提前」。
- 技巧名稱用「類疊、鋪陳、託物言志、映襯、轉化」；同一位作者的 `author.dates` 寫法要一樣。歐陽脩寫「脩」，網頁標題照來源。
- 〈雜說四〉不寫〈馬說〉，出處 `from` 統一。

### 單元索引與相關資料

`data/subjects/zh/library-index.json` 由 `tools/build_chinese_library_index.mjs` 產生，不要手改。它列出 11 個單元各有哪些筆（國寫另外列），以及每一筆最多 8 個相關資料和理由：對讀、出處、引用、近義、反義、同一個字、易混字組、例詞、同作者、談到這位作者、提到這一篇、同一個話題、同主題、同一類。要多一條連結，就在資料裡寫清楚（例如 `linked_texts.record`、`at: "core-…#s03"`、`near.term`），再重跑工具。網站的國文專區（`/zh`）用這一份排單元與「接著看」，改完資料要先重跑工具再建置（docs/design/chinese-library.md）。

## 8. 指令

```bash
cd <專案資料夾>
node tools/validate_chinese_library.mjs                          # 全部檢查
node tools/validate_chinese_library.mjs poems poem-minchi-huaijiu  # 只看一類或一筆
node tools/validate_chinese_library.mjs --stats                  # 各類筆數、題數、可發布數
node tools/validate_chinese_library.mjs --blind <代號> > 卷.txt   # 給解題者，沒有答案
node tools/validate_chinese_library.mjs --compare <代號> 答案.json # 對答案並印出 digest
node tools/validate_chinese_library.mjs --source <代號>           # 連網，把原文與引文和來源逐字比對
python3 -I tools/moe_dict_tsv.py 辭典.xlsx 辭典.tsv                # 需要 openpyxl
node tools/validate_chinese_library.mjs --moe 修訂本.tsv 簡編本.tsv [類別] [代號]  # 查所有注音
node tools/validate_chinese_library.mjs --against <考古題 JSON 或資料夾…>          # 有沒有用過同一段
node tools/validate_chinese_library.mjs --rare-chars             # PDF 字型要補的字
node tools/validate_chinese_library.mjs --export <單元> [--draft] # 轉成單元題庫格式
node tools/validate_chinese_library.mjs --release                # 發布前：全部 ready、15 篇到齊
node tools/build_chinese_library_index.mjs                       # 重做單元索引與相關資料（改完資料就跑）
node tools/build_chinese_library_index.mjs --stats               # 各單元三級題數、沒有相關資料的筆數
node tools/chinese_library_sources.mjs                           # 重做來源清單，並檢查保護期、網站、圖與出版社名稱（改完資料就跑）
npm run validate:library && npm run test:library                 # CI 跑的：格式、索引、來源清單、工具測試
```

交稿前的順序：檢查 → `--moe` → `--source` → `--against` → 兩人盲解與 `--compare` → 填 `solve`、清空 `open`、改 `ready` → 再檢查一次。`--source` 只認得 UTF-8 繁體網頁；維基文庫連太快會被限流，一次查一筆。網頁說有不同的字，不一定是我們錯：可能是異體字或網頁打錯，逐字看過再決定，並寫進 `variants`。

工具查不出來的事要靠人：語譯對不對、解釋合不合理、有沒有第二個答案、文章好不好讀。檢查通過不等於內容正確。
