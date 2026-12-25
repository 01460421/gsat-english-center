/** 家教的日期一律是台灣日期（YYYY-MM-DD）：隔天的確認、到期、計畫都用它，和裝置的時區無關。 */
const DAY_MS = 86_400_000;
const TAIPEI_MS = 8 * 3_600_000;

export const taiwanDay = (ms: number = Date.now()): string => new Date(ms + TAIPEI_MS).toISOString().slice(0, 10);
const parse = (day: string): number => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number): string => new Date(parse(day) + n * DAY_MS).toISOString().slice(0, 10);
/** to 在 from 之後幾天（之前是負的）。 */
export const daysBetween = (from: string, to: string): number => Math.round((parse(to) - parse(from)) / DAY_MS);
/** 0＝星期日。 */
export const weekdayOf = (day: string): number => new Date(parse(day)).getUTCDay();
export const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const;
/** 「1 月 22 日（五）」 */
export function dayLabel(day: string): string {
  const [, m, d] = day.split('-');
  return `${Number(m)} 月 ${Number(d)} 日（${WEEKDAYS[weekdayOf(day)]}）`;
}
