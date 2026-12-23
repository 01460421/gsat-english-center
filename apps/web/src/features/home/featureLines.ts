/**
 * 首頁「全部功能」每一項的短說明（手機兩欄，盡量 7 個字以內；完整說明在各頁頁首的 summary）。
 * 不能含其他學習模組的標題：測試用標題比對連結名稱（HomeSections.test.tsx 檢查）。
 */
const FEATURE_LINES: Readonly<Record<string, string>> = {
  '/words': '查詢與每日複習',
  '/practice': '六種題型的題組',
  '/vocabulary': '單句填空',
  '/cloze': '短文挖空選字',
  '/word-bank': '十個選項填空',
  '/structure': '句子放回文章',
  '/reading': '長文與圖表',
  '/mixed': '填充與簡答',
  '/translation': '整句翻成英文',
  '/composition': '看圖、信函寫作',
  '/writing': 'AI 批改與紀錄',
  '/zh-writing': '看 AI 示範寫法',
  '/exams': '學測、指考整份',
  '/mock': '限時並換算級分',
  '/assistant': '問錯題與觀念',
  '/math': '數A、數B 整份',
  '/social': '111–115 整份',
};

/** 新頁面還沒寫短說明時先用 summary（畫面上只顯示一行）。 */
export function featureLine(page: { path: string; summary: string }): string {
  return FEATURE_LINES[page.path] ?? page.summary;
}
