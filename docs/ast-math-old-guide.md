# 指定科目考試數學甲、數學乙（101–110）轉錄與解題指南

20 份卷子：`ast-matha-101`…`ast-matha-110`、`ast-mathb-101`…`ast-mathb-110`。指定科目考試是分科測驗的前身，舊課綱，網站放在「分科測驗」的數學甲、數學乙底下，標「舊課綱」。109 補考的數學卷不收。

欄位格式見 [`math-exam-json-schema.md`](math-exam-json-schema.md)（§指定科目考試）。111 起的分科測驗看 [`ast-math-transcription-guide.md`](ast-math-transcription-guide.md)。

## 不能做的事

- 不打開、不抄非選擇題參考答案、評分標準、試題解析。檔名像 `3-101指考數甲.pdf`、`101a數甲.pdf` 的是這一類。`math-manifest.json` 裡 `subkind: "scoring"` 只有網址，不要下載。打開檔案才發現內容是這一類時，立刻關掉、不使用，回報檔名。
- 107 數學甲：不找、不看官方選擇（填）題答案，也**不要打開它的統計檔** `data/raw/ceec/ast-matha/107/stats-*.xls`（選項分析標了正確選項）。答案只由兩位解題者得到。
- 看不清楚不猜。寫進該卷 `extraction.issues`，並在回報列出。
- 一人一卷，只改自己那一卷的檔案（下表）。不改 `tools/`、`math_exam_spec.py`、manifest、todo 檔；發現登記有錯就回報。

| 檔案 | 誰寫 |
|---|---|
| `data/exams/math-drafts/{id}.json` | 轉錄者（骨架已在版控） |
| `data/exams/figures-math/{id}/` | `crop_math_figures.py` |
| `data/exams/math-drafts/{id}.solver-a.json`、`.solver-b.json` | 解題者 A、B 各寫各的（甲 110 另有 `.solver-c.json`：A 的答案檔補存得晚，再找一位只看題本的人重解；工具不讀這個檔） |
| `data/exams/math-drafts/{id}.solution.json` | 解題者 A（詳解） |
| `data/exams/parsed-math/{id}.json`、`math-solutions/{id}.json` | 只由 `publish` 產生 |

20 卷都已發布到 `parsed-math/` 與 `math-solutions/`；之後要改內容直接改那裡的檔案，再跑兩個 validator。`python3 tools/ast_old_math.py status` 列出 20 卷各做到哪裡。

## 一、轉錄

```bash
ID=ast-matha-105
# 0. 官方檔案（data/raw 不進版控；已有就略過）。一定要加 --kind，不要抓 scoring
python3 tools/fetch_ceec_math.py fetch --exam ast-matha --exam ast-mathb --kind paper --kind answer --kind stats

# 1. 逐頁算圖，200 dpi；圖放暫存目錄。每一頁都要看，包括封面
pdftoppm -r 200 -png data/raw/ceec/ast-matha/105/paper-1.pdf <暫存目錄>/p

# 2. 直接改 data/exams/math-drafts/$ID.json（下面「每一題要做的事」）
# 3. 選填：template 用答案卡列號寫好後
python3 tools/ast_old_math.py fill $ID
# 4. 裁圖，裁完打開看
python3 -I tools/crop_math_figures.py $ID
# 5. 驗證，0 error 才交
python3 tools/validate_math_exam.py --draft data/exams/math-drafts/$ID.json --katex node_modules/katex
```

骨架已經有：題號、label、題型、配分、選項、說明文字、官方選擇題答案、`paper_layout`、`answer_key`。不用重建；`build_math_exam.py --force` 會蓋掉人工校對的內容。101 甲、101 乙、104 甲的官方 Word 檔是舊版 `.doc`，骨架是先用 LibreOffice 轉 `.docx` 再以 `--docx` 建的。

### 每一題要做的事

1. **逐字對照 PDF 影像**。Word 版和 PDF 不同時照 PDF，記在 `extraction.corrections`。正負號、上下標、撇號、向量箭頭、共軛橫線、根號範圍要放大看。
2. **選填**：題幹要剛好有一個 `[[FILL]]`；骨架沒有的（下表「缺 FILL」）自己加。`fill.template` 用**題本圈號上的列號**寫 LaTeX，例如 ⑧⑨／⑩ → `\frac{[[8]][[9]]}{[[10]]}`；座標 `(⑪, ⑫⑬, ⑭)` 而括號印在格子外面時，括號留在題幹，寫 `[[11]],[[12]][[13]],[[14]]`。`fill` 會換成本站格號、填官方答案、檢查全卷連號。要改格式就把 template 改回列號寫法再跑一次。列號要由左到右、由上到下遞增。
3. **圖**：刪掉 `[[IMG …]]`、`[[TXBX …]]`，改寫成 `figures`：`{"id":"q12","kind":"diagram","alt":"…","source":{"page":8,"bbox_pt":[左,上,右,下]}}`。`page` 是 PDF 頁碼（封面是 1），座標單位 pt、原點左上（200 dpi 影像的像素 × 0.36）。大題共用的圖放在 group。`alt` 至少 8 字，寫出點、軸、刻度、數值，讓看不到圖的人也能作答，但不寫要考生判斷的結論。
4. **表格**：用 `tables` 加 `[[TABLE:k]]`，不裁成圖。作答格在表格裡時，表格的格子寫圈號（⑫），題幹句尾放 `[[FILL]]`，template 依序列出各格。
5. **非選擇題**：`constructed.has_drawing` 改成 `true`（要求作圖）或 `false`。題末的「（4分）」留在題幹。
6. **單元** `tags.units`：照解題實際用到的觀念標，至少一個。
7. **現行範圍** `syllabus`：每題都要填，見下一節。
8. 看完全卷每一頁才寫 `extraction.verified_by: "visual-check"`。

題本的底線（專名號、強調）格式不記錄，不用處理。

### 現行範圍 `syllabus`

對照的是**現行分科測驗同一科**（數學甲對數學甲、數學乙對數學乙），不是學測。依主題挑歷屆題的「只列現行範圍」會去掉 `out`。

| scope | 什麼時候用 | reason |
|---|---|---|
| `in` | 整題都在範圍內 | `null` |
| `partial` | 只有某個選項、記號或其中一種解法超出，其餘照樣能練 | 4–80 字：哪個部分、超出什麼 |
| `out` | 要考的主題現在不考，學生可以跳過 | 4–80 字：什麼主題 |

`out` 與 `partial` 可以標該科平常不能用的單元（例如數學乙的 `conics`），`in` 不行。兩科都不用 `inequality_lp`。

| 主題 | 數學甲 | 數學乙 |
|---|---|---|
| 二次曲線的標準式、焦點 | 範圍內 | 超出 |
| 平面方程式、空間直線方程式 | 範圍內 | 超出 |
| 線性規劃 | 超出（數學乙才有） | 範圍內 |
| 幾何分布 | 範圍內 | 超出 |
| 複數的極式、棣美弗定理、$n$ 次方根 | 範圍內 | 超出（複數平面與四則仍在） |
| 微分的乘除法律、連鎖律；體積 | 範圍內 | 超出 |
| 三次以上函數的定積分 | 範圍內 | 超出（只到一次、二次函數） |
| $\cot$、$\sec$、$\csc$ | 超出 | 超出 |
| 行列式、轉移矩陣、平面線性變換、克拉瑪公式、柯西不等式 | 範圍內 | 超出 |
| 矩陣乘法、二階反方陣 | 範圍內 | 範圍內 |
| 三階以上反方陣 | 只考概念（不必算出） | 只考概念（不必算出） |
| 一般數列的極限 | 範圍內 | 超出（只有無窮等比級數與函數的極限） |
| 內插法（分點公式的原理） | 範圍內 | 範圍內 |
| 插值多項式 | 範圍內 | 超出 |
| 常態分布、球面方程式、重複組合、對數查表 | 超出 | 超出 |

數學乙的 11 年級範圍只含 A、B 兩類都有關聯的內容。矩陣、行列式、極限、內插這幾列是整批收尾時對照官方「分科測驗數學考科考試說明（114 學年度起適用）」附件的測驗範圍表（附表一至六）定的：

- 整題只考超出的主題標 `out`：106 數學乙一(1)、107 數學乙 A。
- 只有某個選項、最後一步或敘述方式超出標 `partial`：102 數學乙第 7 題、106 數學乙一(2)、108 數學乙一(2)，以及數學乙各年的一般數列極限（103 第 5 題、104 第 2 題、105 C、106 第 5 題、109 第 5 題、110 第 6 題）。

表格依格式文件 §tags.units 與已發布舊課綱詳解的判斷整理。表上沒有、又不確定的主題（例如信賴區間、外積在數學乙、三階行列式在數學乙），查 108 課綱數學領綱與現行考試說明；還是不能決定就先標 `partial`，並在 `extraction.issues` 寫明要確認什麼。

## 二、解題

轉錄完成（`--draft` 0 error）後，兩個人各自解全卷，包括非選擇題。

```bash
python3 tools/ast_old_math.py blind $ID     # 題目，沒有答案與統計；圖看 figures-math/$ID/ 與題本
```

- 只看 `blind` 的輸出、圖與題本。**不要打開草稿 JSON**（裡面有官方答案）、答案 PDF、統計檔、另一位的檔案。
- 解完先存檔，再看答案。存檔後不改；重解的經過寫在詳解的 `flags`。
- 每題都由題目條件推導。可以另寫程式驗算，不可由答案倒推。
- 解題前看過答案（包括從交接內容看到）的，要在 `flags` 用 `not_blind` 註明，詳解也不能說是獨立解題。

`{id}.solver-a.json`（B 寫 `.solver-b.json`、`"solver": "b"`）：鍵是 `blind` 印出的 `no`，全卷都要有。

```json
{"paper_id": "ast-matha-105", "solver": "a", "notes": "",
 "answers": {"1": "5", "5": ["2","3"], "8": {"8-1":"3","8-2":"1","8-3":"6"}, "12": "x=3/2"}}
```

單選是字串，多選是陣列，選填逐格寫（`1`–`9`、`0`、`-`、`±`），非選擇題寫最後答案與關鍵條件。

```bash
python3 tools/ast_old_math.py check $ID          # 兩份都存檔後才能跑
python3 -I tools/merge_math_stats.py $ID         # 併入官方答對率（需要 xlrd），同時再核對一次答案
python3 tools/ast_old_math.py solution $ID       # 詳解骨架：單元、答對率、check 已填好
```

- `check` 印出「不同」的題目：和官方不一致的人重解。重解仍不一致就保留原答案、`agree: false`，在 `flags` 說明，並回報。非選擇題官方不公布，要自己比對 A、B 兩份是否相同，再填 `check.agree`。
- **107 數學甲**：跑 `check $ID --fill`，只把 A、B 一致的題目寫進草稿；不同的題目兩人各自重解、更新自己的檔案後再跑。全部一致後才能併統計。併統計時若停下來說答案不同，代表兩人都錯：重新解那一題，不可以直接改成統計表的答案，並回報。
- 詳解寫法和 111–115 相同：`solution_md` 要有「解題關鍵」「詳解」「答案」，多選逐項說明 `(1)`…，選填提到每一格的圈號，非選擇題要有「評分重點（本站整理）」。`unit` 是中文單元名稱，`answer_display` 是最後答案。沒有官方答對率的題目自己估難度（`basis: "本站估計"`）。多選題的官方數字（P 欄）是得分率，`basis` 要寫 `官方得分率（多選）`（骨架已經填好，`tools/validate_math_solutions.py` 會檢查）。詳解不要寫 `curriculum_108`，範圍只寫在試題的 `syllabus`。超出範圍的題目在詳解裡補上需要的觀念。

```bash
python3 tools/validate_math_solutions.py data/exams/math-drafts/$ID.solution.json --katex node_modules/katex
python3 tools/ast_old_math.py publish $ID        # 兩個 validator 都過才搬檔
npm run test:data
```

發布後 commit 該卷的檔案：草稿的刪除、兩份 solver 檔、`parsed-math/`、`math-solutions/`、`figures-math/{id}/`。

## 三、各卷結構

每一卷都是 80 分鐘、滿分 100、題本不印參考公式。封面與各大題說明都逐年核對過，登記在 `tools/math_exam_spec.py` 的 `AST_OLD_LAYOUT`，卷子的 `paper_layout` 由它產生，不手改。

- 單選：答對得 6 分，答錯、未作答或多選得 0 分，不倒扣。
- 多選（5 個選項）：全對 8 分，錯 1 個 4.8 分，錯 2 個 1.6 分，其餘 0 分。
- **101 數學乙的多選只有 4 個選項**：全對 8 分，錯 1 個 4 分，其餘 0 分。
- 選填：整題全對才給分，不倒扣。第貳部分有兩大題非選擇題，配分標在題末。

「題數×配分」依序是單選、多選、選填；非選擇題列每一小題的配分。

| 卷子 | 單選 | 多選 | 選填 | 列號 | 第壹＋第貳 | 一 | 二 |
|---|---|---|---|---|---|---|---|
| 甲 101 | 5×6 | 4×8 | 2×7 | 10–15 | 76＋24 | 3、4、5 | 4、4、4 |
| 甲 102 | 4×6 | 5×8 | 2×6 | 10–15 | 76＋24 | 2、3、2、5 | 4、4、4 |
| 甲 103 | 4×6 | 5×8 | 2×6 | 10–13 | 76＋24 | 3、7 | 2、4、8 |
| 甲 104 | 3×6 | 5×8 | 3×6 | 9–17 | 76＋24 | 3、4、4 | 2、3、8 |
| 甲 105 | 4×6 | 3×8 | 4×7 | 8–21 | 76＋24 | 4、5 | 4、5、6 |
| 甲 106 | 4×6 | 3×8 | 4×7 | 8–18 | 76＋24 | 4、4、4 | 4、2、6 |
| 甲 107 | 3×6 | 5×8 | 3×6 | 9–15 | 76＋24 | 4、2、2、4 | 4、2、4、2 |
| 甲 108 | 3×6 | 5×8 | 3×6 | 9–18 | 76＋24 | 2、2、4、4 | 2、4、2、4 |
| 甲 109 | 3×6 | 5×8 | 3×6 | 9–19 | 76＋24 | 2、2、4、4 | 2、2、4、4 |
| 甲 110 | 3×6 | 5×8 | 3×6 | 9–22 | 76＋24 | 4、4、4 | 2、4、6 |
| 乙 101 | 3×6 | 4×8（4 選項） | 3×8 | 8–14 | 74＋26 | 13 | 2、11 |
| 乙 102 | 2×6 | 5×8 | 3×8 | 8–14 | 76＋24 | 3、3、3、3 | 12 |
| 乙 103 | 2×6 | 5×8 | 3×8 | 8–15 | 76＋24 | 8、4 | 4、4、4 |
| 乙 104 | 2×6 | 5×8 | 3×8 | 8–17 | 76＋24 | 12 | 4、4、4 |
| 乙 105 | 3×6 | 5×8 | 3×6 | 9–18 | 76＋24 | 6、6 | 12 |
| 乙 106 | 3×6 | 4×8 | 3×8 | 8–14 | 74＋26 | 5、8 | 5、8 |
| 乙 107 | 3×6 | 4×8 | 3×8 | 8–16 | 74＋26 | 3、4、6 | 4、3、6 |
| 乙 108 | 3×6 | 4×8 | 3×8 | 8–15 | 74＋26 | 5、8 | 4、3、6 |
| 乙 109 | 3×6 | 3×8 | 4×8 | 7–16 | 74＋26 | 4、5、4 | 2、4、3、4 |
| 乙 110 | 3×6 | 4×8 | 3×8 | 8–13 | 74＋26 | 4、4、4 | 4、4、6 |

## 四、各卷要特別看的地方

骨架是機器轉的。標「缺 FILL」的題目，Word 版讀不出作答格，照 PDF 補。

| 卷子 | 位置 |
|---|---|
| 甲 101 | `.doc` 轉檔：第 7 題、B 題的向量變成 `^{Com} _{bin}`；第 9 題有正方體圖；缺 FILL：A、B |
| 甲 102 | 第 6 題（含表）與「一」的題幹、(3)、(4) 有公式轉換失敗（`[[EQ-ERROR]]`），照 PDF 補；缺 FILL：A、B |
| 甲 103 | A 有長方體圖，B 有數字卡方格（1 2 3／8 9 4／7 6 5）；缺 FILL：A、B |
| 甲 104 | `.doc` 轉檔：第 4 題與 B 題的向量變成 `^{Com}`、`^{()}`；缺 FILL：A、B、C |
| 甲 105 | 一有圓與三角形的圖；二(1) 要作圖 |
| 甲 106 | A 有圖；二有八角錐圖。**D 題官方答案檔列了另一組也算正確的答案**，`fill` 會自動寫 `alt_answer_cells`，不要刪；詳解要說明兩組答案為什麼都對 |
| 甲 107 | 沒有官方答案（見上）；C 有圓與四邊形的圖，一有正方體圖；二(1) 要作圖 |
| 甲 108 | 第 7 題有圖 |
| 甲 109 | 向量的下標掉進箭頭（`\overrightarrow{OC1}`），改成 `\overrightarrow{OC_{1}}`；二有正方體圖，骨架把它放在二(4)，照 PDF 放到大題 |
| 甲 110 | C 有梯形圖 |
| 乙 101 | `.doc` 轉檔；多選 4 個選項；第 2 題選項 (2) 的列矩陣掉到題幹；第 7 題有長條圖；缺 FILL：A、B、C；「一」沒有子題 |
| 乙 102 | 第 2、5、6 題有表，第 5 題另有圖；「二」沒有子題 |
| 乙 103 | 缺 FILL：A、B、C；C 的作答格在矩陣裡，template 用 `\begin{bmatrix}…\end{bmatrix}` |
| 乙 104 | 第 5、7 題有表；B 有矩形圖；C 的作答格在表格裡（缺 FILL，見轉錄第 4 點）；一有兩個斜坡圖、沒有子題；二有附註的表格 |
| 乙 105 | 一的機率表被轉成公式裡的矩陣，要改成 `tables`；「二」沒有子題 |
| 乙 106 | 第 7 題有公式轉換失敗 |
| 乙 107 | 第 2 題有表；B 題的 `[[SYM Wingdings…]]` 是箭頭；二(2) 要作圖 |
| 乙 108 | 第 5、7 題有表；二(2) 要作圖 |
| 乙 109 | 第 3 題有表；第 4 題有公式轉換失敗；A 有多邊形圖，D 有圖 |
| 乙 110 | 第 1 題有圖；二有費用表；二(2) 要作圖 |

這張表是建骨架時逐頁看第貳部分、並掃描 Word 草稿的標記整理的；第壹部分的頁面影像還沒有全部看過，不保證列全。圖、表、作圖要求以題本為準。

## 五、試跑紀錄

用甲 105（圖、作圖題、四題選填）與乙 101（`.doc`、4 個選項、單題的「一」）在暫存目錄從骨架跑到 `publish`，兩個 validator 都 0 error，並在建置後的網站看過。試跑用的詳解是占位文字，沒有進版控，這兩卷仍要正式轉錄與解題。

## 六、對到單元複習

單元複習（分支 wip-units）用 `data/subjects/unit-map.json` 把歷屆題的 `tags.units` 對到 `data/subjects/{科目}/units.json`。該檔目前只有學測數學A（`ma`）、數學B（`mb`）的表，沒有分科數學甲（`mj`）、數學乙（`my`）；程式也只收 111–115 年。所以下面兩段要在整合時加進 `exams`，並由 wip-units 決定舊課綱題要不要列出（列出時依 `syllabus.scope` 去掉 `out`）。

```json
{
  "mj": {
    "limits_series": ["limit_function"], "limits_continuity": ["limit_function"], "functions": ["limit_function"],
    "derivatives": ["derivative"], "derivative_apps": ["derivative_use"],
    "integrals": ["integral"], "integral_apps": ["integral_use"],
    "conics": ["conics"], "complex_numbers": ["complex"], "equation_roots": ["complex"],
    "random_variable": ["random_variable"], "binomial": ["binomial_geometric"], "geometric_dist": ["binomial_geometric"],
    "real_numbers": ["synthesis"], "polynomial": ["synthesis"], "exp_log": ["synthesis"], "sequence": ["synthesis"],
    "logic_set": ["synthesis"], "counting": ["synthesis"], "probability": ["synthesis"], "statistics": ["synthesis"],
    "data_modeling": ["synthesis"], "trigonometry": ["synthesis"], "geometry": ["synthesis"], "coordinate_line": ["synthesis"],
    "circle": ["synthesis"], "vector_plane": ["synthesis"], "vector_space": ["synthesis"], "space_line_plane": ["synthesis"],
    "linear_system": ["synthesis"], "matrix": ["synthesis"]
  },
  "my": {
    "limits_series": ["limit_series"], "limits_continuity": ["limit_series"],
    "derivatives": ["poly_derivative"], "derivative_apps": ["poly_derivative"],
    "integrals": ["poly_integral"], "integral_apps": ["poly_integral"],
    "linear_programming": ["linear_program"], "complex_numbers": ["complex_poly"], "equation_roots": ["complex_poly"],
    "random_variable": ["random_variable"], "binomial": ["binomial"],
    "real_numbers": ["synthesis"], "polynomial": ["synthesis"], "exp_log": ["synthesis"], "functions": ["synthesis"],
    "sequence": ["synthesis"], "logic_set": ["synthesis"], "counting": ["synthesis"], "probability": ["synthesis"],
    "statistics": ["synthesis"], "data_modeling": ["synthesis"], "trigonometry": ["synthesis"], "geometry": ["synthesis"],
    "coordinate_line": ["synthesis"], "circle": ["synthesis"], "vector_plane": ["synthesis"], "vector_space": ["synthesis"],
    "linear_system": ["synthesis"], "matrix": ["synthesis"]
  }
}
```

- 標籤對不準的：數學甲的 `equation_roots` 對到 `complex`（虛根），但甲 102 第 7 題、甲 105 二(2) 考的是實根，靠同一題的其他標籤也會進到正確的單元。
- `data_modeling` 在兩科都沒有專門的單元，只能放「高一高二綜合」；數學甲的 `statistics`、`logic_set` 也一樣（101–110 沒有用到）。
- 高一高二的標籤都集中在「高一高二綜合」。要直接連到數A、數B 的單元，得先讓 `units.json` 或程式支援跨科連結。
