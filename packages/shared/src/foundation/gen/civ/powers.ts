/** f.civ.powers 誰的職權、用哪一種制衡工具。事實全部來自資料表。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { factFamily } from './kit';

const SKILL = sid('f.civ.powers');
const organ = factFamily({
  skill: SKILL,
  family: 'organ-power',
  version: 1,
  table: 'organs',
  cats: [
    { key: 'president', name: '總統', about: '國家元首，任命行政首長、統率軍隊、公布法律。' },
    { key: 'executive', name: '行政院', about: '指揮各部會，提出預算案，執行政策。' },
    { key: 'legislative', name: '立法院', about: '由選出的委員組成，議決法律和預算，監督行政。' },
    { key: 'judicial', name: '司法院', about: '掌管審判、解釋憲法和公務員的懲戒。' },
    { key: 'examination', name: '考試院', about: '掌管公務人員的考試、銓敘、保障和退休。' },
    { key: 'control', name: '監察院', about: '調查、彈劾、糾舉、糾正，並審計政府的帳。' },
  ],
  ask: [(t) => `「${t}」，是中央政府哪一個機關的職權？`, (n) => `下面哪一項是**${n}**的職權？`, (t) => `「${t}」和下面哪一項，屬於同一個機關的職權？`],
  hints: ['先分：這是在做事、訂規則、審案子，還是在監督？', '想想做這件事的人，是怎麼產生的。'],
});
const tool = factFamily({
  skill: SKILL,
  family: 'check-tool',
  version: 1,
  table: 'checks',
  cats: [
    { key: 'interpellation', name: '質詢', about: '立法委員當面提問，行政官員要回答。' },
    { key: 'reconsider', name: '覆議', about: '行政院請立法院對已經通過的議案再決定一次。' },
    { key: 'no-confidence', name: '不信任案', about: '立法院決定要不要讓行政院院長下臺。' },
    { key: 'impeachment', name: '彈劾', about: '追究違法失職的人，再交給司法機關審理。' },
    { key: 'correction', name: '糾正', about: '監察院要求行政機關改善做得不好的措施。' },
    { key: 'consent', name: '人事同意權', about: '總統提名的人，要立法院投票通過才能任命。' },
    { key: 'constitutional-review', name: '違憲審查', about: '由大法官判斷法律或命令有沒有牴觸憲法。' },
  ],
  ask: [(t) => `「${t}」，這是在使用哪一種制衡的工具？`, (n) => `下面哪一個情境，用到的是**${n}**？`, (t) => `「${t}」和下面哪一個情境，用到的是同一種工具？`],
  hints: ['先圈出兩個機關：誰在監督誰？', '再看對象是人、法律，還是一項措施。'],
});
export const POWERS: readonly GeneratorSpec[] = [organ, tool];
