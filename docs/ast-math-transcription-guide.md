# 分科測驗數學甲、數學乙轉錄指南

把官方題本轉成 `data/exams/parsed-math/ast-math{a,b}-{學年度}.json`。格式見 [`math-exam-json-schema.md`](math-exam-json-schema.md)（§分科測驗、§tags.units），這裡只寫步驟和容易出錯的地方。

目前有的卷子：數學甲 111–115、數學乙 114–115。分科測驗的數學乙從 114 學年度開始考，111–113 沒有卷子，不是漏抓。101–110 是舊課綱的指定科目考試，題型與流程不同，看 [`ast-math-old-guide.md`](ast-math-old-guide.md)。

## 不能做的事

- 不打開、不抄、不存非選擇題參考答案、評分原則、試題解析。`fetch` 指令一律加 `--kind`（見下），就不會抓到 `scoring.pdf`。
- 看不清楚、無法決定的不猜：寫進 `data/exams/parsed-math-todo.json`（`status: "open"`），並在回報中列出。
- 官方選擇（填）題答案只用來填 `answer`、`answer_cells`，由 `build_math_exam.py` 從答案 PDF 讀出，不要手打。

## 步驟（以 115 數學甲為例）

```bash
# 1. 下載（data/raw 不進版控；數學乙的統計表和數學甲合併成一檔，掛在 ast-matha，兩科都要抓）
python3 tools/fetch_ceec_math.py fetch --exam ast-matha --exam ast-mathb \
  --kind paper --kind answer --kind stats --kind other

# 2. 骨架：Word 版題本＋答案 PDF → data/exams/parsed-math/ast-matha-115.json
python3 -I tools/build_math_exam.py --subject ast-a --year 115      # 數學乙用 ast-b

# 3. 逐頁算圖，200 dpi 以上（小於 200 dpi 看不清楚撇號、上橫線、向量箭頭）；圖放暫存目錄
pdftoppm -r 200 -png data/raw/ceec/ast-matha/115/paper-1.pdf <暫存目錄>/p

# 4. 人工校對（下一節）後裁圖
python3 -I tools/crop_math_figures.py ast-matha-115

# 5. 併入官方統計（需要 xlrd，裝在 venv 裡，-I 讀不到 PYTHONPATH；同時核對題號、題型與答案，不一致就停下來）
python3 -I tools/merge_math_stats.py ast-matha-115

# 6. 驗證，0 error 才算完成
python3 tools/validate_math_exam.py data/exams/parsed-math/ast-matha-115.json --katex node_modules/katex
python3 -m unittest tools/tests/test_math_ast.py
npm run test:data
```

第 2 步會拒絕覆寫已存在的檔案；加 `--force` 會蓋掉人工校對的內容。建置時會核對題數、題型與配分，和 `tools/math_exam_spec.py` 登記的不同就停下來。

## 每一題要做的事

1. **逐字對照 PDF**：題幹、選項、公式。Word 版和 PDF 不同時照 PDF，記在 `extraction.corrections`。
2. **選填**：骨架的 `template` 有 `[[?]]`。看題本的格子版面，用 `[[題號-格號]]` 寫成 LaTeX，交給 `build_math_exam.apply_cell_template(item, tpl)`，它會核對格子並算出 `answer_latex`。
   例：`\frac{\sqrt{[[15-1]]}}{[[15-2]]}`（115 甲第 15 題）、`[[15-1]]\sqrt{[[15-2]]}`（112 甲第 15 題）。
   兩個答案寫成 `a=[[…]],\ b=[[…]]`，不留中文標點。
3. **圖**：刪掉 `[[IMG …]]`、`[[TXBX …]]`，改寫成 `figures`（頁碼、`bbox_pt`、至少 8 字的 `alt`）。`alt` 要讓看不到圖的人也能作答：寫出點的位置關係、軸、刻度、標示的數值，但不寫出要考生判斷的結論。選項是圖時用 `options_figures`，選項文字留 `""`。裁完一定再看一次裁圖。
4. **表格**：用 `tables` 加 `[[TABLE:k]]`，不要裁成圖。
5. **非選擇題**：`constructed.has_drawing` 由 `null` 改成 `true`（要求在答題卷作圖）或 `false`。
6. **單元**：`tags.units` 至少一個，照解題實際用到的觀念標，不是照情境。兩科可用的標籤不同，見格式文件；例如二項分布的期望值標 `binomial`、`random_variable`。
7. 看完全卷每一頁後，寫 `extraction.verified_by: "visual-check"`。沒有看完不要寫。

## 卷面結構（核對用）

兩科都是 80 分鐘、滿分 100，每個選擇題 5 個選項。

| | 單選 | 多選 | 選填 | 第貳部分 |
|---|---|---|---|---|
| 數學甲 | 1–3，各 6 分 | 4–8，各 8 分 | 9–11，各 6 分 | 12–14、15–17 題組，24 分 |
| 數學乙 | 1–6，各 5 分 | 7–9，各 8 分 | 10–12，各 6 分 | 13–15、16–18 題組，28 分 |

第貳部分逐題（單＝單選、填＝選填、非＝非選擇）：

| 卷子 | 第一題組 | 第二題組 |
|---|---|---|
| 甲 111 | 填 2、非 4、非 6 | 非 4、非 4、非 4 |
| 甲 112 | 非 2、非 4、非 6 | 填 2、非 4、非 6 |
| 甲 113 | 非 4、非 4、非 4 | 單 2、非 4、非 6 |
| 甲 114 | 單 2、非 4、非 6 | 非 4、非 2、非 6 |
| 甲 115 | 非 2、非 4、非 6 | 填 2、非 4、非 6 |
| 乙 114 | 單 3、非 6、非 4 | 單 3、非 4、非 8 |
| 乙 115 | 單 3、非 4、非 6 | 單 3、非 6、非 6 |

116 學年度起：先看題本，把新卷子加進 `AST_MIXED`，再建骨架。結構若改變，`AST_LAYOUT` 也要依年度調整。

## 骨架常見的殘留

- 向量長度的直線 `|\overrightarrow{a}|` 有時落在 `$…$` 外面，要一起包進公式。
- 循環小數變成 `1.\,\overline{5}` 之類的寫法；多出來的 `\quad`、`\,` 要刪。
- 矩陣和行列式可能變成 `\left|…\right.`，改用 `bmatrix`、`vmatrix`，並核對每個元素的負號。
- `pdftotext` 會漏掉 $f'$ 的撇號、共軛的上橫線和向量箭頭，不能拿它當校對依據，要看圖。

## 各卷要特別看的地方

| 卷子 | 位置 |
|---|---|
| 甲 111 | 第 7 題、第 12–14 題組有圖；第 12 題是單一格，題本印⑫，骨架已寫好 `official_cells: ["12"]`，不要刪；第 10 題有強調字、第 9 題有專名號（格式不記錄強調，寫進 todo） |
| 甲 112 | 第 7 題有圖；第 11 題題幹裡的 (1)(2) 是條件，不是選項 |
| 甲 113 | 第 1、3 題有圖；第 13 題的配分標示後面還有一段註 |
| 甲 114 | 第 1、2 題有圖；第 13、14 題有強調字 |
| 甲 115 | 第 1 題有圖；第 6 題有表格；第 10 題有一格是 `±` |
| 乙 114 | 第 3 題有表格；第 5 題有圖；第 18 題要作圖（`has_drawing: true`） |
| 乙 115 | 第 6 題五個選項都是函數圖形（骨架的選項文字會是空白或 `[[IMG …]]`，改成 `""` 並填 `options_figures`）；第 9 題有圖 |

參考公式在題本最後一頁：數學甲 9 條（含二項分布與幾何分布），數學乙 8 條（只有二項分布）。

## 詳解

詳解另存 `data/exams/math-solutions/{id}.json`，獨立解題，不可看著答案倒推。還沒有詳解時 `npm run validate:math-solutions` 只列為待寫，網站顯示「詳解準備中」。
