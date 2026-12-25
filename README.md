# 學測英文中心（GSAT English Center）

為台灣高中生打造的學測英文備考與能力提升網頁 App。

## 規劃中的模組

- **單字**：大考中心《高中英文參考詞彙表》Level 1–6（主力 3–5）、間隔重複複習、多元測驗、同義詞／多義詞／搭配詞／片語／例句、歷屆出現頻率與重要度、一鍵查 Cambridge 辭典
- **詞彙題、綜合測驗（克漏字）、文意選填、篇章結構**：從英文文章自動出題，三種難度（穩定基礎／進階練習／超越頂標），依大考中心出題模式設計
- **閱讀測驗與混合題**：以聯合國 SDGs 為主題，含圖表、表格、多文本與一般長文
- **中譯英與英文作文**：歷屆題目彙整、仿真命題、詳解與範文，手寫作文拍照後由 AI 辨識並依大考中心評分原則批改
- **歷屆試題庫**：英文學測 83–115、指考 91–110 學年度；數學學測 100–115、指考與分科測驗 101–115；國綜、社會、自然學測 111–115；物理、化學、生物 101–115 學年度

## 架構

參考 [Project SEKAI 資源中心](https://github.com/01460421/project-sekai-center)：前端部署在 Vercel，後端使用 Cloudflare Worker 與 D1，GitHub Actions 負責資料管線；AI 使用 Claude API。

詳細規格與研究文件見 [`docs/`](docs/)。

## 開發

### 需求

- **Node.js 22**（版本寫在 `.nvmrc`；最低 22.22.0，這是 React Router 8 的要求）與隨附的 npm。
- **Python 3**：只有 `tools/` 的資料腳本需要（題庫檢查只用標準函式庫）。
- 本機開發**不需要 Cloudflare 帳號**：`wrangler dev` 會用 `apps/api/.wrangler/` 下的本機模擬 D1。

### 安裝

```bash
nvm use            # 或自行安裝 Node 22
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # 選用：之後接 AI、登入時才需要填值（.dev.vars 不會進版控）
```

### 本機開發

```bash
npm run dev        # 同時啟動前端 http://localhost:5173 與 Worker http://127.0.0.1:8787
npm run dev:web    # 只啟動前端（首頁會顯示「後端未連線」，其他頁面不受影響）
npm run dev:api    # 只啟動 Worker
```

前端一律用相對路徑呼叫 `/api/*`、`/auth/*`，由 Vite 的 `server.proxy` 轉到 `wrangler dev`。瀏覽器看到的是同源，不必處理 CORS，之後 host-only 的 session cookie 也才送得出去（理由見 `docs/research/05-sekai-center-patterns.md` §1.3）。

### 前端資料檔（單字、歷屆試題）

單字與歷屆試題模組不需要後端：`apps/web/scripts/build-data.mjs`（Node 22 內建模組，零依賴）把 `data/vocab/lexicon.json`、`data/exams/stats/word-frequency.json`、`data/exams/parsed/*.json`、`data/exams/manifest.json` 轉成靜態 JSON，輸出到 `apps/web/public/data/`（不進版控，Vite 建置時原樣複製到 `dist/data/`）。

- `npm run dev`、`npm run build` 會透過 `predev`／`prebuild` 自動執行；改了 `data/` 想立刻更新，執行 `npm run build:data -w @gsat/web`。
- 輸出：`meta.json`（資料版本＝輸入檔與腳本的內容雜湊、筆數、各檔大小）、`vocab/index.json`（全部條目的精簡索引，gzip 後必須小於 300 KB，超過會讓建置失敗）、`vocab/L1.json`…`L6.json`（各級完整條目）、`exams/index.json`（考卷摘要）、`exams/{id}.json`（完整考卷）。
- 前端的型別與載入函式在 `apps/web/src/data/`（`vocab.ts`、`exams.ts`、`client.ts`）；改輸出格式時兩邊要一起改，改完跑 `npm run check:data -w @gsat/web`（約 15 秒）：把實際輸出的 JSON 寫成帶型別註記的 TypeScript 交給 tsc，確認每一筆都符合 UI 用的那份型別。腳本本身以 JSDoc 標型別，`npm run typecheck` 會用 `checkJs` 一起檢查。
- 不輸出的內容：詞彙資料中 ECDICT 的 Oxford／Collins 欄位（只當內部特徵，04 文件 §7.4）；試題的 `sources`（內部路徑，改成大考中心官方檔案網址 `official_files`）、`extraction`（解析紀錄）與 `scoring_notes`（評分原則全文受著作權保護、不轉載，04 文件 §4）。
- **中譯英不含官方參考譯文**（站主決定 D8，`docs/ROADMAP.md` 決策表）：`mode` 為 `translation` 的小題刪掉 `answer`、`accepted_answers`、`answer_segments`、`answer_variants`、`answer_is_composite`。靜態檔任何人都能直接下載，所以不是只在畫面上藏起來，而是資料檔本身就沒有；作答頁看完作答後只顯示「本題官方參考譯文請見大考中心評分原則」並連到官方檔案。選擇題的代號答案、混合題填充／簡答的官方答案照常輸出。原始資料 `data/exams/parsed/` 不變（之後只在後端當 AI 批改的參考）。
- 腳本會檢查輸出契約（例句一定有作者與連結、試題是 `gsat-exam/v1.1`、`word-frequency.json` 和 `lexicon.json` 對得上…），不符就以錯誤結束並指出是哪個檔案、哪一題。寫檔前還會直接檢查要輸出的 `exams/*.json`：中譯英小題含上述任一欄位，或原始資料裡的官方譯文整句出現在輸出的任何地方（例如被搬進新欄位），建置就失敗。

### 檢查與測試

| 指令 | 內容 |
|---|---|
| `npm run typecheck` | 所有 workspace 的 `tsc`（strict） |
| `npm run lint` | 目前等同 `typecheck` |
| `npm test` | Vitest：共用型別的型別守衛與小工具、Worker 的 CORS／Origin 檢查、前端元件與路由。只測程式碼，不讀 `data/` |
| `npm run build` | 先產生前端資料檔（`prebuild`，見上一節），再 Vite 建置前端；`wrangler deploy --dry-run` 打包 Worker（不會部署） |
| `npm run test:e2e` | 先建置前端，再用 Playwright 在桌機（1280×900）與手機（375×667，另外在 320px 再檢查一次溢出）尺寸跑全部路由的煙霧測試：無 console error、標題正確、沒有水平捲動、手機導覽可用 |
| `npm run validate:exams` | 檢查 `data/exams/parsed/*.json` 是否符合 `gsat-exam/v1`（`docs/exam-json-schema.md`） |
| `npm run test:data` | 拿 `data/` 的實際 JSON（歷屆試題、詞彙表）檢查能不能安全地當成 `@gsat/shared` 的型別使用 |

- 第一次在自己的電腦跑煙霧測試前，先執行 `npx playwright install chromium`（CI 會自動安裝）。如果環境已預裝版本不同的 Chromium（例如 `/opt/pw-browsers`），`apps/web/playwright.config.ts` 會自動改用它，也可以用環境變數 `PLAYWRIGHT_CHROMIUM_PATH` 指定執行檔。
- 煙霧測試用 `page.route` 假造後端，不需要啟動 `wrangler dev`。
- CI（`.github/workflows/ci.yml`）在 push 到 main 與每個 PR 執行上面全部項目，分成兩個 job：`app` 看程式碼（typecheck、test、build、煙霧測試），`exams` 只看資料（`validate:exams`、`test:data`）。題庫由另一條流程陸續寫入，資料有錯不會蓋掉程式碼的檢查結果，反之亦然。例外是 `app` 的 build：前端資料檔在 `prebuild` 由 `data/vocab`、`data/exams` 產生，資料不符合前端契約時 build 會失敗（typecheck、test 在它之前，結果不受影響）。

### 套件版本

- 套件版本用 npm 上的最新穩定版，並提交 `package-lock.json`；CI 與 Vercel 都用 `npm ci` 照 lockfile 安裝。wrangler 鎖定確切版本（`apps/api/package.json`），因為 `compatibility_date` 的上限取決於它附帶的 workerd。
- 根目錄 `package.json` 的 `overrides`（JSON 不能寫註解，理由記在這裡）：上游套件把有漏洞的版本寫死，用 overrides 換成修補版。上游更新依賴後就可以拿掉，拿掉前先跑 `npm audit` 確認。
  - `sharp`：wrangler 依賴的 miniflare 固定用 0.35.4，有 librsvg 的高風險漏洞（GHSA-wq5f-xc86-pv6w），0.35.5 修正。
  - `shell-quote`：concurrently 固定用 1.9.0，有命令注入漏洞（GHSA-pqg4-j6r4-53mv，critical），1.12.0 修正。

### 目錄結構

```
apps/
  web/                 前端：Vite＋React＋TypeScript＋React Router＋Tailwind CSS v4
    src/modules.ts       全站頁面清單（導覽列、首頁卡片、路由表、煙霧測試共用同一份）
    src/pages/           各頁面（除首頁外都按需載入）
    src/components/      版面（側邊欄／底部導覽）、後端狀態、主題切換
    src/lib/             API 呼叫、主題設定
    src/data/            前端靜態資料（單字、歷屆試題）的型別與載入函式（fetch＋記憶體快取＋錯誤處理）
    scripts/build-data.mjs  由 data/ 產生 public/data/ 的資料管線（predev／prebuild 自動執行）
    public/              PWA manifest 與圖示（service worker 之後再做）；public/data/ 是產生的資料檔，不進版控
    tests/smoke.spec.ts  Playwright 煙霧測試
  api/                 後端：Cloudflare Worker（Hono）＋D1
    src/app.ts           路由與中介層（CORS、非 GET 的 Origin 檢查、統一錯誤格式）
    migrations/          D1 遷移檔（wrangler d1 migrations；命名規則見該目錄的 README）
    test/                Worker 測試（直接呼叫 app.request()，不需要 wrangler）
    wrangler.toml        Worker 設定（D1 綁定、ALLOWED_ORIGINS、自訂網域範例）
packages/
  shared/              前後端共用型別：題目 JSON（gsat-exam/v1）、詞彙表條目、API 回應格式
data/                  題庫與詞彙資料（data/raw/ 不進版控）
docs/                  研究與規格文件
tools/                 資料處理腳本（Python）
vercel.json            Vercel 部署設定（前端）
```

### 部署

前端部署到 **Vercel**，後端是 **Cloudflare Worker＋D1**。完整的帳號與設定清單見 `docs/research/05-sekai-center-patterns.md` §4。

**1. Worker（Cloudflare）**

建議用 GitHub Actions 自動部署（`.github/workflows/worker-deploy.yml`）：在 repo 的 Settings → Secrets and variables → Actions 加上 `CLOUDFLARE_API_TOKEN`（「Edit Cloudflare Workers」範本＋D1: Edit）與 `CLOUDFLARE_ACCOUNT_ID`，之後 main 上 `apps/api` 有變動就會自動建立／找到 D1、套用遷移、部署並檢查 `/api/health`。還沒設定 secrets 時 workflow 只會略過。

也可以在自己的電腦手動部署：

```bash
npx wrangler login
npx wrangler d1 create gsat-english          # 把輸出的 database_id 填進 apps/api/wrangler.toml
npm run db:migrate:remote -w @gsat/api       # 套用遷移（目前還沒有遷移檔，可先略過）
npx wrangler secret put ANTHROPIC_API_KEY    # 機密一律用 secret put；接上 AI、登入功能時才需要
npm run deploy -w @gsat/api                  # 部署後網址是 https://gsat-english-api.<帳號子網域>.workers.dev
```

部署前把 `apps/api/wrangler.toml` 的 `ALLOWED_ORIGINS` 裡的 `REPLACE_WITH_VERCEL_PROJECT` 換成 Vercel 專案的網址。這份清單會跟著部署到正式環境，所以刻意不放 localhost；本機開發經 Vite proxy 是同源請求，不需要它（理由寫在 `wrangler.toml`）。

**2. 前端（Vercel）**

1. 在 Vercel 匯入這個 GitHub repo，Root Directory 保持 repo 根目錄；安裝、建置指令與輸出目錄都寫在 `vercel.json`，不必在後台另外設定。
2. `vercel.json` 的 `/api`、`/auth` 轉到 `https://gsat-english-api.gsat-english.workers.dev`（workers.dev 帳號子網域 `gsat-english`）。換 Cloudflare 帳號或子網域時要一起改，否則 `/api`、`/auth` 會轉到不存在的網址，首頁會顯示「後端未連線」。

`vercel.json` 的設定與理由：

- **rewrites**：`/api/*`、`/auth/*` 反向代理到 Worker。買網域前 `*.vercel.app` 與 `*.workers.dev` 彼此跨站，cookie 登入行不通，代理後瀏覽器看起來是同源。其餘路徑 SPA fallback 到 `/index.html`，但**排除 `/assets/` 與 `/data/`**：重新部署後舊的 chunk 檔名已不存在，應該回 404，而不是回 HTML 讓瀏覽器當成 JavaScript 執行；前端的錯誤邊界會提示使用者重新整理。`/data/` 下的資料檔同理，找不到時回 404，`src/data/client.ts` 才能顯示「找不到資料檔」而不是 JSON 解析錯誤。資料檔名不帶雜湊，沿用 HTML 的 `max-age=0, must-revalidate`（每次以 ETag 重新驗證，部署後立刻拿到新版）。
- **headers**：`X-Content-Type-Options: nosniff`、`Referrer-Policy`、`X-Frame-Options`、`Permissions-Policy`。其中 `camera=(self)` 是為了在網頁內直接開相機拍手寫作文（`camera=()` 會讓 `getUserMedia()` 被拒絕）；麥克風、定位、付款都關閉。`/assets/*` 的檔名帶內容雜湊，給一年 `immutable` 快取；HTML 每次重新驗證，部署後才會立刻拿到新版。
- **ignoreCommand**：只有前端會用到的路徑有變動才重新建置；`exit 0` 代表略過。清單是 `apps/web`、`packages`、`vercel.json`、根目錄的 `package*.json`，以及前端資料檔的來源 `data/vocab`、`data/exams`（`parsed`、`stats`、`manifest.json` 等）、AI 題庫 `data/bank/v1` 與題組引用的事實單 `data/bank/facts`（閱讀、混合題的「參考資料」從事實單產生）、題庫的主題規劃 `data/bank/topic-plan*.json`、下架清單 `data/unpublish.jsonl`、題目來源登記 `data/sources.json` 與出版社題組 `data/publisher`（`apps/web/scripts/build-data.mjs` 讀這些檔案；只改 `data/sources.json` 的 `active`＝某個出版社來源的緊急停用，也要觸發重建）。清單最多 256 字（Vercel 的上限），`apps/web/scripts/vercel-ignore.test.ts` 檢查長度與每個輸入路徑都在清單裡。其他資料（`data/curriculum`、`data/exams/gsat-spec.json`、`data/exams/normalize-todo.json`）與研究文件更新很頻繁，改了不必重建。之後 `build-data.mjs` 若開始讀新的路徑，要一起加進這個清單。
- 還沒實測的部分（05 文件 §1.3）：經 Vercel 代理時 `Set-Cookie` 能否原樣傳回、長時間的 AI 請求會不會逾時。
- Vercel 的預覽部署每次網址不同，不在 `ALLOWED_ORIGINS` 裡，預覽站送出的 POST 會被 Worker 的 Origin 檢查擋下（GET 不受影響）。

**3. 接上自訂網域之後**

1. 在 Cloudflare 購買網域（名稱不能含 `ceec` 或「大考中心」，見 `docs/research/04-data-sources-licensing.md` §0）。
2. 主網域與 `www` → Vercel：在 Vercel 加入網域，再到 Cloudflare DNS 加上 Vercel 指定的 A／CNAME 記錄，**Proxy 關閉（DNS only）**。
3. `api.<網域>` → Worker：取消 `apps/api/wrangler.toml` 中 `[[routes]]`（`custom_domain = true`）的註解後重新部署，DNS 記錄與憑證會自動建立。
4. 把 `ALLOWED_ORIGINS` 裡的 `REPLACE_WITH_DOMAIN`（主網域與 `www` 兩處）換成實際網域後重新部署 Worker。
5. 前端可以繼續走 `vercel.json` 的 rewrites（目的地改成 `https://api.<網域>`），或在 Vercel 設定建置環境變數 `VITE_API_BASE=https://api.<網域>` 改成直接呼叫；兩種做法前端程式碼都不用改。

## 資料與著作權

歷屆試題本身依《著作權法》第 9 條第 1 項第 5 款不得為著作權之標的，但試題引用的第三方文章、非選擇題評分原則、考生作文佳作與《高中英文參考詞彙表》仍受保護（詳見 `docs/research/04-data-sources-licensing.md` §0；App 內的標示見「關於」頁）。「大考中心」「CEEC」是註冊商標，網域與 App 名稱都不能使用。原始 PDF 不納入版本控制（`data/raw/` 已排除），可用 `tools/fetch_ceec.py` 依清單重新下載。
