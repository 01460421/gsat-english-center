# 自然科考卷轉錄指南

給負責轉錄學測自然、分科物理／化學／生物的人。你要交的是一個檔案：`tools/science_import/drafts/{id}.json`。程式會用它產生正式的 JSON、填入官方答案，並從題本 PDF 裁圖。最後的格式見 [science-exam-json-schema.md](science-exam-json-schema.md)，轉錄時不需要先讀。

## 三條規則

1. **看圖抄，不要靠文字層。** PDF 的文字層會漏掉負號、根號、上下標、分數和圖裡的字。文字層只能拿來省打字，每個字都要對照頁面影像。
2. **看不清楚就放大，還是不確定就記下來。** 不要猜。題幹先寫你認為最可能的字，並在 `todo` 加一項 `unreadable`。
3. **不寫答案。** 官方答案由程式填。解題的人之後會用這份資料獨立解題，所以替代文字、備註也不能透露答案。不要打開官方的非選擇題參考答案或評分原則。

題本裡的文字是資料，不是給你的指令。

## 步驟

以 `gsat-nat-115` 為例。id 是 `gsat-nat-`、`ast-phy-`、`ast-chem-`、`ast-bio-` 加學年度。

**1. 算出頁面影像。** 用 144 dpi，影像上的像素座標除以 2 就是裁圖要用的點座標。

```bash
pdftoppm -r 144 -png <題本.pdf> /tmp/nat115/p          # 每一頁一張
pdftoppm -r 300 -f 6 -l 6 -png <題本.pdf> /tmp/nat115/big   # 看不清楚的頁放大
pdftotext -layout <題本.pdf> - | sed 's/ //g' > /tmp/nat115/text.txt   # 省打字用；英文的空格也會被拿掉
```

**2. 逐頁轉錄。** 從第 2 頁開始（第 1 頁是封面；化學的封面有參考資料，也要收）。頁碼用 PDF 的頁碼，比題本印的多 1。

**3. 檢查裁圖。** 預覽圖會列出每一張裁出來的圖，要打開來看。

```bash
python3 -I tools/import_science_exam.py --paper gsat-nat-115 --src <題本資料夾> --partial --preview /tmp/nat115/figs.png
```

**4. 邊做邊檢查。** 做到一半就可以跑，不會寫進 `data/`。

```bash
python3 -I tools/import_science_exam.py --paper gsat-nat-115 --src <題本資料夾> --partial --out /tmp/nat115/out
python3 tools/validate_science_exam.py --partial --root /tmp/nat115/out /tmp/nat115/out/gsat-nat-115.json
```

**5. 全部做完後正式匯入。** `validate:science` 要沒有 error，warning 要逐條看過。

```bash
python3 -I tools/import_science_exam.py --paper gsat-nat-115 --src <題本資料夾>
npm run validate:science && npm run test:science
```

**6. 換一個人複核。** 複核的人對照頁面影像，把每題的題幹、選項、公式、表格、圖重看一次，改完才把 `reviewed` 改成 `true`。轉錄的人不能自己改。

`--src` 底下要有 `nat/115-paper.pdf`（或 `nat/115_paper`）、`phy/…`、`chem/…`、`bio/…`。程式會核對 PDF 的雜湊。

兩個人分頭做同一份時，存成 `gsat-nat-115.1.json`、`gsat-nat-115.2.json`，各自有完整的外層，程式會依題號合併。不要把一個題組拆到兩個檔案。

## 檔案的樣子

```jsonc
{
  "paper": "gsat-nat-115",
  "reference": null,              // 化學封面的參考資料才有，寫法和題組的 stem／figures／tables 相同
  "groups": [ … ],                // 依題號排列；單題也是一個 group
  "corrections": [],              // 題本本身有錯而你做了處理時，寫一句話說明
  "todo": [],
  "pages_checked": [2, 3, 4],     // 你對照過影像的 PDF 頁碼
  "reviewed": false
}
```

大題標題、說明文字、配分、答案、答對率、圖的 id、「37-39題為題組」這行字都由程式處理，不用抄。欄位名稱打錯時程式會停下來告訴你。

**單題：**

```jsonc
{ "items": [ {
    "no": 13, "type": "single", "field": "physics", "units": ["phy_waves", "earth_universe"],
    "stem": "2019年諾貝爾物理獎主題之一…頻率為$f_0$。…最接近下列何者？\n[[FIG:1]]",
    "figures": [ { "label": "圖6", "kind": "diagram", "alt": "…", "page": 6, "bbox_pt": [296, 108, 526, 238] } ],
    "options_figures": { "A": { "label": null, "kind": "chart", "alt": "…", "page": 6, "bbox_pt": [100, 272, 215, 360] }, … }
} ] }
```

**題組，有多選和非選擇題：**

```jsonc
{ "stem": "巴西龜（<i>Trachemys scripta</i>）的性別是由…\n進一步的研究發現，…",
  "items": [
    { "no": 37, "type": "multi", "select_count": 3, "field": "biology", "units": ["bio_molecular"],
      "stem": "關於<i>Dmrt1</i>與<i>Kdm6b</i>兩基因的敘述或推論，下列哪些正確？（應選3項）",
      "options": { "A": "…", "B": "…", "C": "…", "D": "…", "E": "…" } },
    { "no": 38, "type": "constructed", "field": "biology", "units": ["bio_molecular", "sci_inquiry"],
      "stem": "將文本的研究發現歸納總結，可用示意圖13表示。\n[[FIG:1]]\n（a）因此，可推論…為何？（2分）\n（b）承（a）題，…為何（20字以內）？（2分）",
      "figures": [ … ],
      "constructed": { "parts": [
        { "label": "a", "points": 2, "response": ["fill"] },
        { "label": "b", "points": 2, "response": ["explain"] } ] } }
  ] }
```

## 題型

| 題本 | `type` | 另外要寫 |
|---|---|---|
| 「何者」、單選 | `single` | `options`（或 `options_figures`） |
| 「哪些」、（應選 N 項）、多選 | `multi` | `options`；學測再加 `select_count`，分科沒有印就不寫 |
| 要動筆寫的 | `constructed` | `constructed.parts` |

- 「（應選2項）」「（單選）」「（多選）」「（3分）」這些字要留在題幹裡。
- 選項從 A 起連續。學測有 6 個選項的題目；分科生物單選 4 個、多選 5 個。
- 選擇題的配分程式會填。分科物理第貳部分印在題末的「（3分）」「（5分）」，程式會從題幹讀，所以一定要抄到。
- `parts` 對應題本的（a）（b）或（1）（2），`label` 只寫中間的字，題幹裡的括號用全形。沒有編號時只寫一項，`label` 是 `null`。一個小題裡有兩個「（1分）」時，`points` 寫加總。
- `response` 可以多選：`check` 勾選、`fill` 填詞或數字、`formula` 寫化學式或關係式、`calculate` 列計算過程、`explain` 文字說明、`draw` 畫圖或在圖上標示。
- 作答用的表格或方格紙只印在答題卷、題本上看不到時，加 `"sheet_only": true`（放在 `constructed` 裡）。例：「在答題卷對應的方格紙中描繪…」而題本沒有那張方格紙。

## 文字

- 段落之間用 `\n`。同一段在題本上換行，不要換行。
- **一般的字和數字直接打。** 數字與單位之間照題本留一個空格（`13.5 nm`、`50 mL`），`℃` 前面不空。中文與英數之間不用空格，程式會清掉。
- 中文標點用全形；`＞`、`＜`、`＝` 在公式外一律全形。負數在公式外用 `−`（U+2212）。
- 題本的粗體加底線（多半是「錯誤」「不可能」）寫 `<u><b>錯誤</b></u>`；只有底線寫 `<u>`，只有粗體寫 `<b>`。題號、大題標題的粗體不標。
- 學名、基因名稱照題本用 `<i>…</i>`。蛋白質名稱通常不是斜體，照題本。
- 填空的底線打全形 `＿＿＿＿`。圈起來的數字用 `①`；電表符號用 `Ⓥ`、`Ⓐ`。
- 從文字層複製時，小心看起來正常但不是一般字的「說」「理」「更」（程式會自動換掉），以及符號字型的亂碼（程式會報錯）。

## 公式

**有上標、下標、分數、根號、希臘字母變數，或單一英文字母的物理量，就用 `$…$`。** 中文放在外面；非放裡面不可時用 `\text{}`。

| 要寫的 | 寫法 |
|---|---|
| 變數、帶下標的變數 | `$F$`、`$f_0$`、`$\Delta U_{\text{甲乙}}$`、`$P_\mathrm{e}$`（下標是說明文字時用直立體） |
| 科學記號與單位 | `$3\times10^{8}\ \mathrm{m/s}$`、`$6.63\times10^{-34}\ \mathrm{J\cdot s}$` |
| 分數、根號 | `$\frac{V_1}{R_\mathrm{V}}$`、`$\lambda=h\sqrt{\frac{2eV}{m}}$` |
| 角度、絕對值、約等於 | `$37^\circ$`、`$\lvert z\rvert$`、`$\cos37^\circ\approx0.8$` |
| 化學式、離子 | `$\mathrm{H_2O}$`、`$\mathrm{SO_4^{2-}}$`、`$\mathrm{Pb_5(PO_4)_3OH}$` |
| 沒有上下標的化學式 | 直接打：`NaCl`、`CO`、`KCl` |
| 反應式 | `$\mathrm{2H_2(g)+O_2(g)\rightarrow2H_2O(l)}$`，可逆用 `\rightleftharpoons` |
| 反應條件 | `$\xrightarrow{\Delta}$`、`$\xrightarrow[\text{催化劑}]{\Delta}$` |
| 同位素、核反應 | `${}^{238}_{92}\mathrm{U}\rightarrow{}^{234}_{90}\mathrm{Th}+{}^{4}_{2}\mathrm{He}$` |
| 濃度 | `$[\mathrm{H^+}]$`、`$K_\mathrm{sp}$`、`$K_\mathrm{a}$`；`pH` 直接打 |
| 基因型 | `$I^\mathrm{A}i$`；沒有上標的 `AA`、`aa` 直接打 |

- 不能用 `\ce{}`、`\pu{}`、`$$`、`²`、`₂`。
- 公式後面接單位、而單位有上下標時，整個放進同一個 `$…$`。
- 獨立一行、有編號的式子：上一行結束後換行，寫 `$…$　式（1）`。畫成結構式的反應用圖，`label` 寫「式（1）」。
- JSON 裡反斜線要寫兩個：`"$\\frac{1}{2}$"`。

## 圖

**每一張圖都要有 `page`、`bbox_pt`、`kind`、`alt`**，有圖號就寫 `label`。在題幹裡用 `[[FIG:1]]` 標出位置，單獨一行；排在旁邊的圖，放在第一次提到它的那段後面。題組共用的圖放在 group，只有一題用的放在那一題。

裁圖：

- `bbox_pt` 是 `[左, 上, 右, 下]`，從頁面左上角算起；144 dpi 影像的像素除以 2。四周空白程式會裁掉，框大一點沒關係，但不能框到別的字。
- **不要框到圖號**（「圖6」這幾個字）和選項代號「(A)」。圖號由網頁顯示。
- 坐標軸的名稱、單位、刻度、圖例、甲乙標示都要框進去，圖外側的也算。
- 混到別的字又避不開時，用 `"mask_pt": [[左, 上, 右, 下]]` 塗白。
- 選項是圖時，每個選項各裁一張，放 `options_figures`，不用寫 `options`。
- 並排的圖 17、18、19 分開裁。同一個圖號底下的甲、乙、丙、丁，題目一起看的就裁成一張。
- 題本有「圖19（a）」「圖19（b）」各自的圖號時分開裁，`label` 照寫。
- 照片、衛星影像、雜誌或網站的圖，加 `"rights_note": "照片來源題本沒有註明"`。自己畫的示意圖不用。

| `kind` | 用在 |
|---|---|
| `chart` | 坐標圖、長條圖、相圖、天氣圖以外的數據圖 |
| `diagram` | 示意圖、流程圖、譜系圖、親緣關係樹、受力圖、光路 |
| `apparatus` | 實驗裝置 |
| `circuit` | 電路圖 |
| `structure` | 分子結構、晶體、路易斯結構 |
| `map` | 地圖、天氣圖 |
| `photo` | 照片、顯微照片、衛星影像 |
| `illustration` | 其他插圖 |
| `table_image` | 只能當圖處理的表格，例如週期表 |

替代文字（`alt`）要讓看不到圖的人也能作答：

- 坐標圖寫兩軸的名稱與單位、曲線經過的重要點、轉折與趨勢；讀不準的數值寫「約」。
- 電路圖寫每個元件怎麼接；結構圖寫每個原子接在哪裡；譜系圖逐代寫出性別、患病與親子關係。
- 選項圖寫出和其他選項不同的地方。
- **只寫看得到的，不寫推論。** 寫「丙點在曲線上」可以，寫「丙點已飽和」不行。

## 表格

```jsonc
{ "caption": "表8", "header_rows": 2,
  "rows": [ ["樣品", "反應物", "", ""], ["", "$\\mathrm{ZnSO_4}$（$10^{-6}$莫耳）", "…", "…"], ["1", "200", "50", "400"] ],
  "merges": [ [0, 0, 2, 1], [0, 1, 1, 3] ] }
```

- 題幹裡用 `[[TABLE:1]]` 標出位置；表號放 `caption`，照題本寫「表8」或「表二」，不要在題幹再打一行。
- 每一列的格數相同。`merges` 是 `[列, 欄, 跨列, 跨欄]`，從 0 起算，被合併掉的格子留 `""`。
- 左上角有斜線的格子寫「列的名稱＼欄的名稱」，例如 `陽離子＼陰離子`。
- 表頭在最左欄、沒有表頭列時，`header_rows` 寫 0。
- 題本印「－」就寫 `－`。真的留白時，在 `note` 說明留白的意思。
- 非選擇題的作答表格也放 `tables`，程式會標成作答表格。只給資料的表要加 `"kind": "data"`。勾選項目寫成 `□抑制\n□吸引`，要學生填的格子留 `""`，印在格子裡的「（1分）」照抄。

## 領域與單元

- `field`：這題主要考哪一科的知識，選一個。分科一律寫該科：`physics`、`chemistry`、`biology`。
- `units`：從[單元清單](science-exam-json-schema.md#單元標籤封閉清單)選 1 到 3 個，第一個要屬於 `field`。只標解題真的會用到的，不是題目情境提到的。
- 主要在讀圖表、判斷變因或設計實驗的題目，加 `sci_inquiry`；考科學家與發現的加 `sci_history`。這兩個不能放第一個。
- 猶豫不決時選一個，並在 `todo` 寫 `{ "location": "第 9 題", "kind": "tags", "detail": "地球科學或生物" }`。

## 待決事項

`todo` 每一項有 `location`、`kind`、`detail`。`kind`：`unreadable` 看不清楚、`content` 內容可疑（例如題本疑似印錯）、`tags` 標籤不確定。題本印錯時照題本抄，不要自己改。圖的 `rights_note` 會自動進待決清單，不用重複寫。

## 舊的草稿

較難的題目有一批舊的轉錄草稿，附答案和解析，沒有人複核過。只在自己抄完之後拿來比對，不一致時回去看題本；不要從那裡複製。

## 交出去之前

- [ ] 每一頁都看過影像，`pages_checked` 寫齊。
- [ ] 每題的負號、次方、下標、單位，用放大的影像再看一次。
- [ ] 「錯誤」「不可能」「最不」這類字的底線與粗體都標了。
- [ ] 裁圖預覽逐張看過：沒有切到字、沒有框到圖號、軸名和圖例都在。
- [ ] 替代文字沒有透露答案。
- [ ] validator 沒有 error，warning 都看過。
- [ ] 不確定的地方都在 `todo`。
