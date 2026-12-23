# 社會歷屆試題：決定紀錄

- 2026-12-23 站主：匯入 111–115 年 326 題；英文仍是主力，社會放在英文、數學之後。
- 2026-12-23 站主：原卷裡可能屬於第三方的照片**照樣放上網站**。圖檔保留原卷印出的出處文字；清單仍要整理留存，有人要求下架時可以逐張移除（移除後該題改顯示「圖片已移除，請看官方試題」）。
- 這一版沒有詳解；非選擇題不放官方參考答案與評分原則。

## 下架一張圖

有人要求下架時，一次處理一張，其他圖與題目不變：

1. `tools/social_import/figures.json`：在那張圖加 `"removed": true`（重跑匯入時才不會又產生圖檔）。
2. `data/exams/parsed-social/{id}.json`：在同一張圖加 `"removed": true`，其他欄位不動。兩邊不同步時 `tools/tests/test_social_tools.py` 會失敗。
3. 刪掉 `data/exams/figures-social/{id}/` 裡的那個檔案。不刪也不會放上網站，但 `npm run validate:social` 會提醒。
4. `data/exams/parsed-social-todo.json`：那張圖有 `figure_rights` 的話，`status` 改成 `resolved`、`detail` 最後加「已下架。」（重跑匯入會產生相同的內容）。
5. 跑 `npm run validate:social`、`python3 -m unittest tools/tests/test_social_tools.py`、建置，然後部署。

結果：建置不輸出那張圖，頁面在原位置顯示「圖片已移除，請看官方試題」與圖的說明（`alt`），沒有放大鈕。說明是本站寫的文字；對方連說明也不同意時，另外改 `alt`。

部署後，舊網址要等快取過期才完全讀不到；git 歷史裡仍有舊檔，要一併清除時由站主決定。目前沒有下架任何圖。

## 介面

- 側邊欄的社會有自己的圖示（`social`），和「歷屆試題」分得開。
