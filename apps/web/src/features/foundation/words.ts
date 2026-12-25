/** 進度的白話說明。不寫百分比、不寫連續天數；「還沒學」不等於「不會」。 */
import type { ProgressRow, SkillId, SkillStatus } from '@gsat/shared/foundation';
import { addEvidence, daysBetween, emptyRow, FADED_FAMILY, hardShaky, statusOf, todayGoal, type Clock, type SkillFile } from '@gsat/shared/foundation/engine';
import type { FoundationItem, ItemRef } from '@gsat/shared/foundation';
import type { ItemOutcome } from './components/ItemCard';
import { clockNow, foundationState, newId, saveRows } from './store';

export const dayText = (day: string): string => `${Number(day.slice(5, 7))} 月 ${Number(day.slice(8, 10))} 日`;
export function whenText(day: string, today: string): string {
  const n = daysBetween(today, day);
  return n <= 0 ? '今天' : n === 1 ? '明天' : n === 2 ? '後天' : `${dayText(day)}（${n} 天後）`;
}

/** 找起點時會了、之後要再抽題確認的：不必從頭學，也還不能算熟了。 */
export const isSure = (s: SkillStatus): boolean => s === 'assumed' || s === 'confirmed';
export const isSolid = (s: SkillStatus): boolean => s === 'solid' || s === 'kept' || s === 'precram';
export const SURE_NOTE = '找起點時會了，之後再確認';

/** 點狀態看得到的原因：一句現在、一句接下來。 */
export function statusWhy(row: ProgressRow | undefined, today: string, must: readonly string[] = []): string {
  const s = statusOf(row);
  const g = todayGoal(row?.ev ?? [], must);
  const recent = g.window > 0 ? `最近 ${g.window} 題自己做對 ${g.right} 題。` : '';
  const due = row?.core.due ? `${whenText(row.core.due, today)}複習。` : '';
  switch (s) {
    case 'new':
      return '還沒有紀錄，不代表不會。先試 3 題就知道。';
    case 'gap':
      return '找起點時這裡還不穩，從例題開始最快。';
    case 'assumed':
      return row?.ev.some((e) => e.source === 'check' && e.correct) ? '找起點時你做對了，可以先往後學。之後會抽 2 題確認。' : '後面的題你做對了，所以先當作會，這一個還沒有直接考過。之後會抽 2 題確認。';
    case 'confirmed':
      return '你沒看提示就做對不同題型，不用再從頭學；還沒有隔天再確認。';
    case 'learning': {
      const lack = g.window < 5 ? '再多做幾題' : g.right < 5 ? '自己做對 5 題（沒看提示）' : g.families < 2 ? '再換一種題型' : g.missing.length > 0 ? '還有一種題型沒做對過，做對 1 題' : g.level3 < 1 ? '再做對 1 題第 3 級' : '再做幾題第 2 級';
      return `${recent || '看過短課了。'}接下來：${lack}，今天就學起來了。`;
    }
    case 'ready':
      return `${recent}可以往下學，這裡之後還會再練。`;
    case 'today':
      return `${recent}${row?.core.due ? whenText(row.core.due, today) : '明天'}換幾題，和別的能力混在一起再試一次，就是「熟了」。`;
    case 'solid':
      return hardShaky(row) ? `基本的題已經穩了，但最近兩次比較難的題都沒做出來。${due}會先出那一種。` : `已經在不同的日子都做得出來。${due}`;
    case 'kept':
      return `隔了 3 個星期以上還記得。${due}`;
    case 'precram':
      return `考前的複習都做完了。${due}`;
  }
}

/** 補一步的題目：和一般的題同一張卡，只是不算練習題。 */
export const fadedItem = (file: SkillFile): FoundationItem => ({ ...file.faded.item, ref: `faded:${file.id}` as ItemRef, skill: file.id, origin: 'fixed' }) as FoundationItem;
/** 記下看過短課、做過補一步。已經會的人只是回來看，不把狀態退回學習中；force＝今天排到的主課。 */
export function recordFaded(id: SkillId, o: Pick<ItemOutcome, 'correct' | 'hints'>, force = false, clock: Clock = clockNow()): void {
  const row = foundationState().rows.get(id) ?? emptyRow(id);
  const s: SkillStatus = statusOf(row);
  if (!force && s !== 'new' && s !== 'gap' && s !== 'learning') return;
  if (['today', 'solid', 'kept', 'precram'].includes(s)) return;
  saveRows([addEvidence(row, { eid: newId(), at: clock.now, day: clock.today, ref: null, family: FADED_FAMILY, level: 1, correct: o.correct, hints: Math.min(o.hints, 9), first: true, source: 'practice' }, clock)]);
}
