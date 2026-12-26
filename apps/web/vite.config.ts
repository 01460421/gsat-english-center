import { existsSync, readdirSync, readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

/**
 * 本機開發時 Worker 由 `wrangler dev` 跑在 127.0.0.1:8787（apps/api/wrangler.toml 的 [dev]）。
 * 前端一律用相對路徑呼叫 /api、/auth，由 Vite 轉送過去，瀏覽器看到的就是同源：
 *   - 不需要處理 CORS preflight；
 *   - 之後 session cookie 是 host-only，同源才會跟著請求送出。
 * 線上（買網域前）由 vercel.json 的 rewrites 做同樣的事，所以前端程式碼兩邊不用改。
 * 用 127.0.0.1 而不是 localhost：Node 會優先把 localhost 解析成 ::1，而 wrangler 只聽 IPv4。
 */
const API_TARGET = 'http://127.0.0.1:8787';

/** 基礎能力有沒有發布的短課、哪些能力這次沒發布：看 build-data 剛輸出的能力索引。沒有檔案（還沒跑 build-data、單元測試）就當作沒有。 */
function foundation(): { ready: string; held: string } {
  type Groups = { groups: Array<{ skills: Array<{ id: string }> }> };
  const json = (at: string | URL) => JSON.parse(readFileSync(at, 'utf8')) as unknown;
  const ids = (maps: readonly Groups[]) => maps.flatMap((m) => m.groups.flatMap((g) => g.skills.map((s) => s.id)));
  try {
    const { subjects } = json(new URL('./public/data/foundation/index.json', import.meta.url)) as { subjects: Groups[] };
    const root = new URL('../../data/foundation/', import.meta.url);
    const maps = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(new URL(`${d.name}/skills.json`, root))).map((d) => json(new URL(`${d.name}/skills.json`, root)) as Groups);
    const out = new Set(ids(subjects));
    return { ready: subjects.length > 0 ? '1' : '0', held: ids(maps).filter((id) => !out.has(id)).join(',') };
  } catch {
    return { ready: '0', held: '' };
  }
}
const FOUNDATION = foundation();

export default defineConfig({
  define: process.env['VITEST'] ? {} : { 'import.meta.env.VITE_FOUNDATION_READY': JSON.stringify(FOUNDATION.ready), 'import.meta.env.VITE_FOUNDATION_HELD': JSON.stringify(FOUNDATION.held) },
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // 關掉 Vite 自己的 CORS 中介層：它預設會替 localhost 來源直接回應 OPTIONS preflight，
    // 請求根本到不了 proxy，開發時看到的 CORS 標頭就不是 Worker 發的，和線上（Vercel 原樣轉送給 Worker）不一致。
    // 前端與 /api 同源，本來就不需要 Vite 發 CORS 標頭。
    cors: false,
    proxy: {
      // 不改 Host（changeOrigin: false），Worker 看到的請求網址與瀏覽器一致（http://localhost:5173/…），
      // 同源的 POST 會被 Origin 檢查當成「Worker 自己」放行，所以 wrangler.toml 的 ALLOWED_ORIGINS 不必列 localhost。
      '/api': { target: API_TARGET, changeOrigin: false },
      '/auth': { target: API_TARGET, changeOrigin: false },
    },
  },
  // `vite preview`（Playwright 煙霧測試用）預設沿用 server.proxy。
  preview: {
    port: 4173,
    strictPort: true,
  },
  build: {
    // 產物檔名帶內容雜湊，放在 /assets/ 下；vercel.json 對 /assets/* 設一天快取、過期後先用舊的再背景更新。
    // 不用 immutable：「找不到檔案」的 404 也套用同一組標頭，會在學生的瀏覽器裡留一年（scripts/vercel-headers.test.ts）。
    assetsDir: 'assets',
    // PDF 引擎（pdfmake，約 1 MB／gzip 350 KB）與它的 Web Worker 只在按下「下載 PDF」時才載入（features/pdf/engine/），
    // 不影響一般頁面；預設 500 kB 的警告每次建置都會被它觸發，提高門檻只為了讓真正的回歸（例如主程式變大）不被淹沒。
    chunkSizeWarningLimit: 1100,
  },
  test: {
    environment: 'happy-dom',
    // happy-dom 預設視窗 1024×768，matchMedia('(min-width: 64rem)') 會成立，元件測試就悄悄走桌機路徑。
    // 預設改成手機 375×667（docs/design/desktop-ui.md §2.1 R8）；要測桌機時用 src/test/viewport.ts 的 setDesktopViewport()。
    environmentOptions: { happyDOM: { width: 375, height: 667 } },
    setupFiles: ['./src/test/setup.ts'],
    // 單元測試不讀轉好的資料，照上線的樣子當作有發布的短課；要測沒有的時候用 vi.stubEnv('VITE_FOUNDATION_READY', '0')。
    env: { VITE_FOUNDATION_READY: '1' },
    // 元件匯入的 CSS 一律不處理（和 css: false 相同）；只有 ?raw 匯入回傳原始碼：lib/media.test.tsx 比對 index.css 的
    // container 尺寸和 JS 的門檻（docs/design/desktop-ui.md §16.7）。
    css: { include: [/\.css\?raw$/] },
    /**
     * 兩組測試分開跑（寫法同 packages/shared/vitest.config.ts）：
     *   unit  `npm test`：程式碼的測試，只用固定的測試資料（tests/fixtures 或測試裡造的資料），結果不受 data/ 影響。
     *   data  `npm run test:data`：讀即時的 data/bank/v1 的真實題庫測試（*.data.test.ts，例如自組模擬考的組卷池）。
     * 分開的理由：題庫每天加題、下架，資料變動只該讓題庫那條 CI（.github/workflows/ci.yml 的 exams job）失敗，不擋程式的 PR。
     * scripts/**：資料管線（build-data 的題庫輸出、資料契約）的測試，檔頭用 @vitest-environment node 在 Node 環境跑。
     */
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
          exclude: [...configDefaults.exclude, '**/*.data.test.ts'],
        },
      },
      {
        extends: true,
        test: { name: 'data', include: ['src/**/*.data.test.ts', 'scripts/**/*.data.test.ts'] },
      },
    ],
  },
});
