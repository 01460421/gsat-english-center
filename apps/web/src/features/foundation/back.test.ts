/** 回去的地方寫出名稱（docs/design/one-study.md §2.4）：由網址對照，不看參數裡的文字；站外的不收。 */
import type { SkillId } from '@gsat/shared/foundation';
import { describe, expect, it } from 'vitest';
import { CATALOG, indexOf } from '../tutor/testFixtures';
import { placeOf, safeBack, withBack } from './back';
import type { SkillMap } from './data';

const map = { skills: new Map([['f.math.ratio' as SkillId, { name: '比與比例' }]]) } as unknown as SkillMap;
const units = indexOf(CATALOG);

describe('placeOf', () => {
  it.each([
    ['/review/today', '今天的複習'],
    ['/review/ma/exp_log#quick', '〈指數與對數〉'],
    ['/review/ma/exp_log/practice?tier=basic&test=1', '〈指數與對數〉的練習'],
    ['/exams/gsat-115#q-3', '115 英文 第 3 題'],
    ['/math/gsat-matha-115?topic=x#mq-3', '115 數學A 第 3 題'],
    ['/chinese/gsat-chinese-115#zq-7', '115 國綜 第 7 題'],
    ['/social/gsat-social-115#sq-12', '115 社會 第 12 題'],
    ['/science/gsat-nat-115#nq-20', '115 自然 第 20 題'],
    ['/math/gsat-matha-115', '115 數學A'],
    ['/math/unknown-1', '剛剛那份考卷'],
    ['/math/gsat-matha-115/results?u=ma/trig#mq-3', '115 數學A 第 3 題'],
    ['/math/ast-mathb-115/results', '115 數學乙'],
    ['/math/units?unit=trig#mq-gsat-mathb-114%3A6', '114 數學B 第 6 題'],
    ['/science/units/science/phy_energy#nq-115-18', '115 自然 第 18 題'],
    ['/science/units/physics/waves#nq-109r-4', '109 指考物理補考 第 4 題'],
    ['/social/units?unit=his01#sq-115-3', '115 社會 第 3 題'],
    ['/chinese/units/rhetoric#zq-114-7', '114 國綜 第 7 題'],
    ['/math/units?unit=trig', '剛剛那個主題'],
    ['/foundation/math/ratio?back=%2Freview%2Ftoday', '「比與比例」'],
    ['/assistant/report', '剛剛那一頁'],
  ])('%s → %s', (path, name) => expect(placeOf(path, map, units)).toBe(name));
  it('單元清單沒載到時不寫名稱', () => expect(placeOf('/review/ma/exp_log', map, null)).toBe('剛剛那個單元'));
});
it('只收站內的路徑；帶著回去的地方繞一層，還是收得下', () => {
  for (const bad of ['//evil.example', 'https://evil.example', '/x y', 'javascript:alert(1)', null]) expect(safeBack(bad)).toBeNull();
  const inner = withBack('/foundation/math/ratio', '/math/gsat-matha-115#mq-3');
  const outer = withBack('/foundation/math/linear-eq', inner);
  expect(safeBack(new URLSearchParams(outer.split('?')[1]).get('back'))).toBe(inner);
  expect(withBack('?view=review', '/review/today')).toBe('?view=review&back=%2Freview%2Ftoday');
});
