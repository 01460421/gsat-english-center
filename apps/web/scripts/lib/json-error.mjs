// @ts-check
/**
 * JSON 讀不進來時的說明：只說第幾個字元，不附內容。
 * Node 的錯誤訊息會抄出錯的那一小段原文；試題檔裡有官方參考譯文與評分文字，不可以跟著印進建置紀錄。
 * @param {unknown} err @returns {string}
 */
export function jsonProblem(err) {
  const at = err instanceof SyntaxError ? /at position (\d+)/.exec(err.message)?.[1] : undefined;
  if (at !== undefined) return `第 ${at} 個字元附近寫錯`;
  if (err instanceof SyntaxError) return '內容不完整或寫錯';
  return /** @type {{ code?: string } | null} */ (err)?.code ?? '讀不到檔案';
}
