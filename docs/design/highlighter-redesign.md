# 螢光筆改版：全站外觀與導覽

> 2026-12-23。站主要求「Ui請重新優化」，看過三個方向後說「都可以」，採用推薦的「螢光筆」，並加入「答案卡」方向的圓圈選項與題號列。
> 本文取代 css-overhaul.md 與 desktop-polish.md 裡的外觀規格（顏色、卡片、按鈕形狀、側邊欄分組、頁首、底部導覽）；兩份文件的無障礙、捲動、位移、列印與焦點規則仍然有效。
> 只改 `apps/web`。不改 API、資料格式、路由網址、localStorage 的鍵與同意書版本。

## 1. 原則

1. **每個畫面只有一個螢光筆標記**，標在「現在該看的地方」：下一件事、正在問的空格、答案、文章裡被問到的詞、作答中的考卷。導覽、按鈕、標章都不用。沒有該標的東西就不標。
2. **階層靠大小、字重、留白與填色**，不靠框線。框線只留給輸入框、核取方塊、還沒選的選項；同類的列用 1px 分隔線。不再有「白底加細框的卡片牆」：需要分塊時用留白或 `--fill` 淡底。
3. **一頁一個實心主要按鈕**。其他動作是文字連結或淡底按鈕。
4. **進頁面就能開始做**：頁首只有標題（手機 28px、桌機 30px 左右）與必要的分頁；沒有圖示方塊，說明最多一行，長說明收進「說明」揭露或移到頁尾。
5. **AI 標示**：每一則 AI 內容旁邊一行灰色小字「AI 產生，僅供參考」（批改是「AI 批改，僅供參考」），同一塊內容不重複。揭露一定看得到，不能只放在揭露裡。黃色只留給真正的警告。出題來源與審核狀態照原本的規則寫，但用灰字。

## 2. Token

| 角色 | 淺色 | 深色 |
|---|---|---|
| bg／surface | `#ffffff` | bg `#121315`、surface `#1a1c1f` |
| surface-2（淡底） | `#eff1f2` 左右 | `#24272b` |
| fg／primary（實心按鈕、連結字） | `#121315` | `#f0f1f2` |
| on-primary | `#ffffff` | `#121315` |
| primary-soft（選中的淡底） | `#e6e9eb` 左右 | `#2b2f34` |
| muted | `#5a5e64` | `#a4a9b0` |
| line／line-strong | `#dcdee1`／`#7b8087` | `#34383d`／`#7d838b` |
| mark（新，螢光筆） | `#8ae3fb` | `#186f8c` |
| progress（新，只給進度條與圖表主色） | `#0b6f91` | `#5cc3e4` |
| ok／ok-soft、bad／bad-soft | `#176c39`／`#e2f3e8`、`#b0261d`／`#fbe8e6` | `#76d79a`／`#183324`、`#ff9c92`／`#40201d` |

- 沿用既有的 token 名稱改值，新增 `mark`、`progress`。文字對比 ≥ 4.5:1，控制項邊界 ≥ 3:1；`lib/tokens.test.ts` 照樣守門（螢光筆上的字也要驗）。
- `primary` 變成墨色後，**連結要有底線**（不能只靠顏色分辨）；選中狀態要有字重、填色或圖示，不能只差一點灰。
- 圓角：按鈕、輸入框 8–12px，不再用膠囊當按鈕；圓形只給選項字母、頭像、題號。
- 英文試題（題幹、選項、選文）用系統襯線字 `Georgia, 'Times New Roman', 'Noto Serif', serif`（新的 `font-exam`）；中文與介面維持無襯線。數學與社會題目維持無襯線。
- 螢光筆元件 `Mark`：單行用微斜邊的色塊，會換行的英文用平的底色（`box-decoration-break: clone`）；高對比模式（forced-colors）與列印要看得到（底線）。
- 圖示、manifest、theme-color 跟著換成墨色。

## 3. 導覽

**桌機側邊欄 7 項**（第 6 項「基礎能力」與它的子項見 one-study.md §4.1）（可收合成圖示欄，記憶狀態沿用）：

1. 首頁 `/`
2. 學習聊天 `/chat`（學習助手 `/assistant` 在開關打開時是它的子項）
3. 單字 `/words`（有到期的字時顯示數量）
4. 題型練習：題庫練習 `/practice`、詞彙題、綜合測驗、文意選填、篇章結構、閱讀測驗、混合題
5. 寫作：寫作練習 `/writing`、中譯英 `/translation`、英文作文 `/composition`、國寫範文（開關打開時）
6. 歷屆試題：英文 `/exams`、數學 `/math`、國文 `/chinese`、社會 `/social`、自然 `/science`、模擬考 `/mock`（和頁面上的分頁同一份 `EXAM_TABS`，順序不會不同）

有子項的按一下展開，目前頁所在的那組自動展開。底部：帳號列（頭像、暱稱、AI 點數）與選單（設定、關於、主題、鍵盤快捷鍵）；未登入時是登入按鈕，主題等工具仍找得到。鍵盤、焦點與 aria 行為照現有標準。

**手機底部 5 項**：首頁、聊天、單字、題型練習（`/practice`）、歷屆試題（`/exams`）。沒有「更多」。
- 頂端列只有品牌（或返回）與頭像；頭像開選單：帳號、設定、關於、主題，學習助手開關打開時也在這裡。未登入時是「登入」與同一個選單鈕。
- `/practice` 是題型練習的入口頁：六種題型＋難度，下面是「寫作」一組（中譯英、英文作文、寫作紀錄…）。
- `/exams`、`/math`、`/chinese`、`/social`、`/science`、`/mock` 頁首共用一列分頁（英文、數學、國文、社會、自然、模擬考），桌機也有。
- 對話裡（`/chat/:id`）不顯示底部導覽，左上返回對話列表。
- **每一個既有頁面都要到得了**，測試要列舉 `PAGES` 逐一驗證。

**桌機的內容置中**（2026-12-24 改，取代原本「左緣只有一條、x=296」）：內容在側邊欄右邊的空間裡置中，左右留白相等；只有三種寬度（作答 46rem、一般 59rem、左右對照 82rem），同一組的頁寬度相同，換分頁時左右緣都不動。規則、路由表與量測在 [desktop-polish.md](desktop-polish.md) §9。

## 4. 主要畫面

- **首頁**：小字「小明，今天先做這件事」→ 大標題（手機約 34px、桌機 44px 左右，太長可換行）螢光筆標數量或名稱 → 主要按鈕；「接著做」最多三列（未完成的考卷有進度條）；登入後「寫作批改」最近幾筆；提問框手機固定在底部導覽上方、桌機在標題下。順序沿用 `computeNextSteps`。移除「全部功能」清單。未登入、第一次來、沒有到期單字都要有像樣的標題與下一步。學習進度的累計數字移到題庫練習與單字頁，不能消失。
- **聊天**：對話為主。設定收成輸入框旁一行（例：「英文・引導・不參考錯題」），按了開面板；面板裡保留完整的隱私說明文字（參考我的錯題、接著問這一題各送出什麼）。「接著問這一題」是否附上題目，送出前必須看得到、可取消。新對話時先看到輸入框與三個例句。
- **作答**（題庫、歷屆、模擬考、社會、數學）：選項一欄排列、圓圈字母（選了塗滿墨色），作答後對的列綠底、錯的列紅底，並有文字與圖示（不只靠顏色）；工具列有題號列（已答塗滿、目前一題加粗框、點了跳題，題數多時收進面板）、用時、已答、交卷。桌機左文右題各自捲動沿用現有工作區。五種作答頁用同一條工具列 `AttemptBar`（`features/exams/components/`）：桌機一行（數學、社會、自然的題號多，題號列自己一行）、手機兩行（用時、已答、交卷｜題號列）；工具列的左右緣和題目相同，題號列看得到幾題就幾題；按「已答 n／N」打開全部題號。開始作答後頁首縮成一行短名稱；社會的篩選在手機收進面板。
- **題型頁**（`/reading` 等）：手機只有一個標題，難度是標題右邊的按鈕（打開面板），題組說明收在「題組說明」，出處與 AI 標示留在外面；進頁面就看得到文章。
- **題庫練習**（`/practice`）：最上面是下一步（上次做到一半的，或答對率最低的題型）＋螢光筆＋實心按鈕；下面每個題型三個等寬的難度按鈕，做過的才寫進度。
- **歷屆試題**：上次作答中的一份在最上面；四個分頁是同一家人：頁首都寫「歷屆試題」（科目由分頁寫，讀屏的 h1 多一段「：學測數學」），清單一份一列、大的年度數字；英文依 111–115、94–110、83–93 分段；桌機保留表格的排序與欄位。
- **寫作、學習助手、單字、帳號、設定、關於、隱私權**：依 §1 改；批改結果先看到總分與「先改這三個」。

## 5. 不能退步的事

手機目標 ≥ 44px；介面字 ≥ 14px、標籤 ≥ 12px；320–430 與 1024–1920 無水平溢出；手機 CLS ≤ 0.05；axe 無違規；深色與淺色都驗；鍵盤操作、焦點不丟失、`prefers-reduced-motion`；列印與 PDF 講義不變；既有功能、文字揭露、錯誤與空白狀態都在。文案不出現新的「大考中心」、AI 廠商或模型名稱（隱私權頁既有的揭露除外）。

## 6. 頁面團隊使用指南

共用層已經換好外觀：舊的 class 常數與元件名稱都還在，頁面不改也不會壞。頁面要做的是**重新安排內容**，並把手寫的樣式換成下面的元件。元件都在 `src/components/ui/`（頁首與列表區塊在 `src/components/`）。

### 6.1 選哪一個

| 要做的事 | 用 | 重點 |
| --- | --- | --- |
| 頁首 | `PageHeader`（`ModulePage.tsx`）：`page, actions, tabs, summary` | 說明 30 字以內顯示一行，更長自動收進「說明」；`summary={null}` 就沒有。`/exams`、`/math`、`/chinese`、`/social`、`/science`、`/mock` 自動帶 `ExamTabs`，不要自己再放 |
| 一段內容 | `Section`（`Card.tsx`）：`title, aside, note, divided, level` | 段與段之間一條線；頁面第一段給 `divided={false}` |
| 同類的東西一列一個 | `Rows`＋`Row`：`to, title, note, end, start` | 考卷、題型、批改紀錄。整列是連結時給 `to`；`end` 放進度或分數。分組標題用 `rowsGroupCls` |
| 淡底小區塊 | `Card variant="callout"` 或 `calloutCls` | 空白狀態、出處。一頁兩三塊就好，不要排成牆 |
| 螢光筆 | `Mark`：`run` | **一個畫面最多一處**；會換行的英文給 `run`。導覽、按鈕、標章不用 |
| 按鈕 | `btn(variant, size)`／`Button` | `primary` 每頁一個；其他動作 `secondary`（淡底）、`ghost` 或 `link`（底線文字）；刪除 `danger-ghost`，最後確認 `danger` |
| 進度 | `ProgressBar`：`value, max, label, tone, className` | 旁邊一定要有數字；數字已經寫出來時不給 `label`；用完了給 `tone="bad"` |
| 選項 | `OptionList`＋`OptionRow`：`type, name, value, letter, checked, onChange, result, disabled, exam, resultText` | `result`：`correct`（選對）、`wrong`（選錯）、`missed`（沒選到的答案）、`neutral`。中文、數學、社會給 `exam={false}` |
| 作答工具列 | `AttemptBar`、`ClockFace`、`SubmitButton`、`ConfirmSubmit` | 作答頁都用這一條，不要自己排；大題多時下面接 `SectionTabs`（名稱＋已答／題數） |
| 題號 | `QuestionStrip`：`items, currentId, onSelect, wrap` | `AttemptBar` 已經包好。狀態：還沒答、已答；交卷後答對、答錯、部分給分、未作答 |
| 單選（設定、模式、題型） | `Check card type="radio"` 放在 `choiceListCls` 裡；選項很短時用 `segmentCls` | 一列一個、沒有外框，選中整列淡底、圓圈和作答選項同一種 |
| 有長說明的 AI 頁首 | `IntroHeader` | 手機只留標題與 AI 說明，用途收進「說明」；AI 說明不收 |
| 考卷列 | `PaperRow`、`ResumePaper`（`features/math/components/PaperList.tsx`） | 英文（手機）、數學、社會共用；模擬考多了按鈕與 PDF，外觀相同；上次做到一半的一份用 `ResumePaper` |
| AI 標示 | `AiNote`：`kind="content"｜"grading"`、children | 同一塊內容一行，直接看得到；不要再疊 AI 標章與 Alert |
| 標章 | `Badge tone` | 一列最多一個；黃色（`warn`）只給真正的警告 |
| 設定類頁面的一段 | `SideSection`：`title, aside, live` | 桌機標題在左欄、內容在右欄。帳號、AI 申請、設定、關於、條款 |
| 提示 | `Alert tone`：`info`、`warn`、`error`、`success`、`ai` | 出錯加 `role="alert"` |
| 分頁、切換、篩選 | `SubNav`／`tabCls`；`segmentCls`；`ChoiceChip`／`chipCls`；`tierTileCls` | 換頁是 `SubNav`，同頁切換是 segment，篩選是 chip |
| 看一下就關的面板 | `Sheet`：`title, onClose, actions, children` | 手機從底部升起、桌機置中。設定、題號一覽、篩選 |
| 確認 | `Dialog` | 刪除、交卷、離開 |
| 收起來的說明 | `Disclosure variant="inline"｜"block"` | 隱私與 AI 揭露可以收起細節，但入口的文字要說清楚是什麼 |
| 表單 | `Field`＋`Input`／`Textarea`／`Select`、`Check` | 外框只留給輸入框、勾選框與還沒選的選項 |

### 6.2 token 與字級

- 顏色：`text-fg`、`text-muted`、`bg-bg`、`bg-surface-2`（淡底）、`bg-primary-soft`（選中）、`border-line`（分隔線）、`border-line-strong`（輸入框）、`text-ok/bad`＋`bg-ok-soft/bad-soft`、`bg-progress`。`primary` 現在是墨色：**只改文字顏色看不出是連結**，內文連結要有底線（沒有底色與外框的 `text-primary` 由 `index.css` 自動加底線）。
- 字級：首頁大標題 `text-hero lg:text-hero-lg`；頁標題由 `PageHeader` 處理；段落標題 `text-section`；列標題 `text-card`；內文 `text-body`；輔助 `text-meta`；標籤 `text-xs`（12px，最小）。英文試題 `font-exam`＋`lang="en"`。
- 圓角：按鈕、輸入框 `rounded-control`，列與導覽 `rounded-nav`，面板 `rounded-card`。`rounded-full` 只留給頭像、選項字母與題號的圓圈、進度條。
- 黏在手機底部的東西用 `bottom-(--bottom-nav-h)`；沒有底部導覽的頁（`/chat/:id`）與桌機會自動變成 0。

### 6.3 導覽資料（`src/modules.ts`）

- `/practice` **必須** render `practiceHubGroups(flags)`（`flags` 來自 `usePageFeatureFlags()`）的每一組每一項，手機才到得了各題型、寫作與國寫範文；`modules.test.ts` 用同一份資料驗證每一頁都到得了，入口頁自己的測試要確認這些連結真的有畫出來。
- `SIDEBAR_NAV`、`PHONE_TABS`、`EXAM_TABS`、`MENU_PAGES`、`PHONE_MENU_PAGES` 由導覽使用；新增頁面時一起改。舊的 `NAV_GROUPS` 已刪除。
- 手機到各題型只有 `/practice` 這條路，所以題庫索引讀不到時，錯誤提示下面照樣列出六個題型頁（`DataErrorBoundary` 的 `after`）。
- 頁面要把東西放進手機頂端列時用 `useTopBarSlot()`（`components/nav/topBarSlot.ts`）加 portal；目前只有 `/chat/:id` 用（標題、對話列表、開新對話）。

### 6.4 看到就換

| 現有寫法 | 換成 |
| --- | --- |
| `rounded-card｜rounded-2xl border border-line bg-surface` 的卡片 | `Section`、`Rows`，或淡底 callout |
| 兩三欄的卡片格（題型、考卷、寫作入口） | `Rows` |
| `rounded-full` 的按鈕、篩選、標章 | `btn()`、`chipCls()`、`Badge` |
| `rounded-xl bg-primary-soft text-primary` 的圖示方塊 | 拿掉；需要圖示時直接放 20px 圖示 |
| `hover:border-primary` 的可點卡片 | `Row to` 或 `cardLinkCls` |
| 自己寫的 radio 外框選項 | `OptionRow` |
| 黃底的「AI 出題，通過自動檢查，還沒有老師審查」 | 一行 `AiNote`，驗證說明接在後面；文字不能消失 |
| 標題下的長段說明 | `PageHeader` 的 `summary`，或移到頁尾 |
| 返回連結 `text-muted hover:text-primary` | `btn('link', 'sm')`＋左箭頭 |

### 6.5 交出去之前

390、1280 兩種寬度與兩種主題各截一次圖並打開看；一頁只有一個實心按鈕、最多一處螢光筆；目標、字級、溢出、焦點照 §5。

## 7. 實作結果

§1–§5 的畫面都已完成：首頁、聊天、單字、題型練習、歷屆試題、模擬考、數學、社會、寫作、學習助手、帳號、設定、後台、關於與條款。

### 7.1 和規格不同或補充的地方

- **螢光筆**：用在首頁、上次做到一半的那一份（題型練習、歷屆、數學、模擬考）、每日學習、測驗的答案、批改結果與聊天題目卡，各一處。沒有「現在該看的地方」的頁面就沒有。閱讀文章裡題目問到的詞，一篇有兩個時會標兩處。
- **實心按鈕**：桌機首頁有兩個，一個是大標題旁的主要動作，一個是提問框的送出（圖示）。
- **對話頁的頂端列**：手機只有一列：返回、對話標題、對話列表、開新對話。對話列表從底部的面板打開。登入後這一列沒有頭像，返回列表就有。
- **桌機目標大小**：按鈕 36–40px、題號 40px、工具列的小控制項至少 24px；44px 只要求手機。
- **題名**：手機底部寫「題型練習」，頁標題與側邊欄子項是「題庫練習」（§3 原本就是這樣）。
- **選項的原生輸入框**是 `sr-only`，文字才能反白複製；Playwright 要點整列，用 `tests/support/options.ts` 的 `chooseOption()`。

### 7.2 沒有做的

- 後台三個請求都失敗時，錯誤提示比載入中的佔位矮，頁面會往上縮（只有站主看得到）。
- 學習助手、國寫範文、作文範文的 AI 說明在手機是兩行：揭露的文字不刪減，所以沒有縮成一行。
- 題目出自授權模擬題時，出處要完整寫出來（手機約三行），文章的第一行會比本站題組低約 70px。
- 文章裡的空格按鈕在手機高 34px、例句出處連結高 24px，屬於行內目標，沒有放大到 44px。
- 手機螢幕鍵盤打開時的版面只在模擬的瀏覽器看過，沒有用真的手機測。

### 7.3 檢查方式

`apps/web/tests/visual/theme/`：63 個頁面狀態 × 360、390、1280 × 淺色、深色，量溢出、字級、目標、CLS 與 axe（WCAG 2.x A／AA）。用法寫在 `theme.config.ts` 檔頭。
