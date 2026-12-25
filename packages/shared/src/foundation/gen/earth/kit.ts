/** 和生物共用填數字與查表的寫法。 */
export * from '../bio/kit';
export * from '../bio/facts';
/** 小時與分 → 「14:05」；超過一天會繞回來。 */
export const clock = (min: number): string => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
