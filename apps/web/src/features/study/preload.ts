/**
 * 開始前先載好整輪要用的東西（docs/design/one-study.md §3.4）：單元檔、題目裡的圖、公式排版與字型、查單字的程式。
 * 全部載好才能說「可以離線做完」。任何一樣沒載到都不擋複習，也不動紀錄。
 */
import { TUTOR_LIMITS, type TutorItem } from '@gsat/shared';
import type { PlanBlock } from '@gsat/shared/foundation/engine';
import { loadTutorCatalog, loadTutorUnit, loadUnitIndex, loadUnitItems, loadUnitMore } from '../../data/units';
import { loadKatex } from '../math/katex';
import { taiwanDay } from '../tutor/day';
import { itemFigures, loadFigures } from '../tutor/figures';
import { entryCost, entrySeconds, isSelfUnit, itemsForEntry, seenAtOf, UNIT_CHECK_ITEMS, type DueEntry, type EntryCost } from '../tutor/review';
import { recordsNow } from '../tutor/store';
import { hasWordLookup } from '../tutor/words';
import { loadSkillParts } from './loadSkillParts';

/** 一筆要多久、幾題。 */
export interface LoadedCost extends EntryCost {
  /** 幾題；回想算 3 題。 */
  questions: number;
}
export const guessCost = (e: DueEntry): LoadedCost => ({ secs: entrySeconds(e), passages: 0, questions: e.kind === 'unit' ? UNIT_CHECK_ITEMS : 1 });

/** 題目載太慢就先用科目估，不擋複習。 */
const LOOK_MS = 5000;
/** 載入題目才知道哪幾題要讀長文。讀不到的那幾筆不在結果裡。 */
export async function costsOf(entries: readonly DueEntry[]): Promise<Map<string, LoadedCost>> {
  const costs = new Map<string, LoadedCost>();
  const today = taiwanDay();
  const look = Promise.allSettled(
    entries.map(async (e) => {
      const items = await loadUnitItems(e.unit);
      const seenAt = seenAtOf(recordsNow(), e.unit);
      const recall = e.kind === 'unit' && isSelfUnit(items);
      const cost = entryCost(e, items, seenAt, today);
      costs.set(`${e.kind} ${e.key}`, { ...cost, questions: recall ? TUTOR_LIMITS.recall : Math.max(1, itemsForEntry(e, items, seenAt, today).length) });
    }),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([look, new Promise((done) => (timer = setTimeout(done, LOOK_MS)))]);
  clearTimeout(timer);
  return new Map(costs);
}

/** 公式用到的字型：瀏覽器要等畫出公式才下載，先叫它下載，斷線後公式才不會變成別的字。 */
async function loadMathFonts(): Promise<boolean> {
  // 測試環境沒有 document.fonts。
  if (typeof document === 'undefined' || !document.fonts) return true;
  const faces = [...document.fonts].filter((f) => /^["']?KaTeX_(?:Main|Math|AMS|Size\d)/.test(f.family));
  const done = await Promise.allSettled(faces.map((f) => f.load()));
  return done.every((r) => r.status === 'fulfilled');
}
const hasMath = (v: unknown): boolean => /(?:^|[^\\])\$/.test(JSON.stringify(v));

/** 這一輪會用到的都載好了嗎。blocks 是基礎能力的段落。 */
export async function preloadRound(entries: readonly DueEntry[], blocks: readonly PlanBlock[] = []): Promise<boolean> {
  const today = taiwanDay();
  const one = async (e: DueEntry): Promise<boolean> => {
    const unit = await loadTutorUnit(e.unit);
    if (e.kind === 'unit' && isSelfUnit(unit.items)) {
      await Promise.all([loadUnitMore(e.unit.subject, e.unit.unit), hasMath(unit.review.self_check) ? math() : null]);
      return true;
    }
    const items: TutorItem[] = itemsForEntry(e, unit.items, seenAtOf(recordsNow(), e.unit), today);
    // 結果裡的「什麼時候能用」也有公式。選填的作答格一定要公式排版。
    const [figures, tex] = await Promise.all([
      loadFigures(items.flatMap(itemFigures)),
      items.some((i) => i.mode === 'cells') || hasMath([items, unit.review.essentials]) ? math() : true,
      items.some(hasWordLookup) ? import('../tutor/components/WordLookup') : null,
    ]);
    return figures && tex;
  };
  const math = async (): Promise<boolean> => {
    await loadKatex();
    return loadMathFonts();
  };
  // 做完之後按「選一個單元」要去的那一頁也先載好：斷線時才打得開。
  const back = Promise.all([import('../review/ReviewIndexPage'), loadUnitIndex(), loadTutorCatalog()]).then(() => true);
  const done = await Promise.allSettled([...entries.map(one), back, ...(blocks.length > 0 ? [loadSkillParts().then((p) => p.loadSkillsFully(blocks.flatMap(p.skillsOf))), math()] : [])]);
  return done.every((r) => r.status === 'fulfilled' && r.value);
}
