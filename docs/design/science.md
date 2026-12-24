# 自然歷屆試題頁面（/science）

學測自然 111–115 年 289 題，全部有本站詳解。資料格式看 [science-exam-json-schema.md](../science-exam-json-schema.md)，轉錄看 [science-transcription-guide.md](../science-transcription-guide.md)。

## 頁面

| 網址 | 內容 |
|---|---|
| `/science` | 各年度卷子、依單元練習；有兩個以上考科有資料時才出現考科切換（`?subject=physics`） |
| `/science/{卷子 id}` | 一份卷子：練習模式或考試模式 |
| `/science/units/{考科}/{單元}` | 歷年同一個單元的題目，直接開始練習；題號從 1 重新編，後面寫原本的年度與題號 |

三種畫面共用 `features/science/ScienceSession.tsx`（篩選、作答、交卷、成績）。

## 決定

- **多選題部分給分**：照題本說明，n 個選項、答錯 k 個得 `(n−2k)/n` 題分，低於 0 或沒作答為 0。n 是該題的選項數（112 年第 6、8 題有六個選項）。
- **非選擇題自評**：請學生寫在紙上，看答案後逐項勾本站的給分點。自評分數另外列，不和選擇題加在一起。示範作答與給分點是本站寫的，不放官方參考答案與評分原則。
- **全國平均**：由官方公布的逐題得分率乘配分加總，只算選擇題，畫面寫「約」。
- **每個選項**：只標哪個是答案，不另外寫「對、錯」。題目問「何者錯誤」時，答案是敘述錯誤的選項，標成「對」會誤導；敘述對不對寫在理由裡。
- **領域、單元、難度**是本站標的，不是官方分類，篩選列有寫。
- **公式排版**在開始作答後才下載，列表頁不下載。詳解在第一次看答案或交卷後才下載。
- 作答與自評只存在這台裝置：`gsat-science-attempt:v1:{id}`、`gsat-science-self:v1:{id}`。
- 單元代號是 `packages/shared/src/science-exam.ts` 的固定清單，還沒和基礎能力的單元內容對照。

## 加分科物理、化學、生物

1. 照轉錄指南匯入卷子與詳解（`ast-phy-115` 這種 id）。
2. 建置。列表頁會自己出現考科切換、卷子與單元；名稱寫在 `features/science/subjects.ts`。
3. 還沒有資料的考科不會出現在任何地方，網址直接打 `?subject=physics` 時顯示學測自然。
4. 題本封面的參考資料（化學的原子量等）寫在卷子的 `reference`，頁面會收在卷首。

## 下架一張圖

1. `tools/science_import/drafts/{id}.json` 的那張圖加 `"removed": true`，重跑匯入。
2. 刪掉 `data/exams/figures-science/{id}/` 裡的那個檔案。
3. 跑 `npm run validate:science`、建置、部署。

結果：建置不輸出那張圖，頁面在原位置顯示「圖片已移除，請看官方試題」與圖的文字說明。目前沒有下架任何圖。
