/** f.his.china-periods 中國朝代順序與制度大變化。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { factFamily } from './kit';
import { periodFamilies } from './periods';

const SKILL = sid('f.his.china-periods');
const CHAIN = '順序是：周 → 秦漢 → 魏晉南北朝 → 隋唐 → 宋 → 元 → 明 → 清。';
const systems = factFamily({
  skill: SKILL,
  family: 'system-dynasty',
  version: 1,
  table: 'china-systems',
  cats: [
    { key: 'zhou', name: '周', about: '天子把土地分給諸侯，用血緣維持秩序。' },
    { key: 'qin', name: '秦', about: '剛統一列國，全國改用同一套制度，但時間很短。' },
    { key: 'han', name: '漢', about: '用地方推薦選官，並提高儒學的地位。' },
    { key: 'weijin', name: '魏晉南北朝', about: '世家大族勢力大，南北長期分裂。' },
    { key: 'suitang', name: '隋唐', about: '重新統一，開始用考試選官，中央由三省分工。' },
    { key: 'song', name: '宋', about: '重視文官、商業發達，邊防較弱。' },
    { key: 'yuan', name: '元', about: '疆域橫跨歐亞，在地方派駐中央機關。' },
    { key: 'ming', name: '明', about: '取消宰相，皇帝直接指揮六部。' },
    { key: 'qing', name: '清', about: '疆域擴大，對不同族群用不同的治理辦法。' },
  ],
  ask: [(t) => `「${t}」最能代表哪一個朝代（時期）？`, (n) => `下面哪一項最能代表**${n}**？`, (t) => `「${t}」和下面哪一項出現在同一個朝代（時期）？`],
  hints: ['先圈出制度的名稱，或「誰做官、誰管地方」的線索。', '選官的順序是推薦 → 評等 → 考試；皇帝身邊的幫手，從宰相變成只替皇帝擬稿的機構。'],
});
export const CHINA_PERIODS: readonly GeneratorSpec[] = [
  ...periodFamilies({
    skill: SKILL,
    version: 1,
    table: 'china-events',
    noun: '中國史的哪一段',
    chain: CHAIN,
    cuts: '分界年依序是：西元前 221、西元 220、589、960、1271、1368、1644。',
    gaps: [60, 30, 10],
    periods: [
      { key: 'zhou', name: '周（春秋、戰國）', from: -1046, to: -222, span: '西元前 1046 到前 221 年（到戰國結束）', about: '諸侯各自治理封地，後來互相競爭。' },
      { key: 'qinhan', name: '秦、漢', from: -221, to: 219, span: '西元前 221 到西元 220 年', about: '第一次出現長期統一的帝國。' },
      { key: 'weijin', name: '魏晉南北朝', from: 220, to: 588, span: '西元 220 到 589 年', about: '政權多、變動快，南北對立。' },
      { key: 'suitang', name: '隋唐五代', from: 589, to: 959, span: '西元 589 到 960 年', about: '重新統一，國力強盛後又走向分裂。' },
      { key: 'song', name: '宋（和遼、金並立）', from: 960, to: 1270, span: '西元 960 到 1279 年', about: '商業發達，但長期和北方政權對峙。' },
      { key: 'yuan', name: '元', from: 1271, to: 1367, span: '西元 1271 到 1368 年', about: '蒙古人建立的跨歐亞政權的一部分。' },
      { key: 'ming', name: '明', from: 1368, to: 1643, span: '西元 1368 到 1644 年', about: '皇帝集權，海禁與海上貿易交替出現。' },
      { key: 'qing', name: '清', from: 1644, to: 1911, span: '西元 1644 到 1912 年', about: '前期疆域擴大，後期面對西方的衝擊。' },
    ],
  }),
  systems,
];
