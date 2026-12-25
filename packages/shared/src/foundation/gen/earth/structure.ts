/** f.earth.structure 地球內部與板塊邊界。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { factFamily } from './kit';

const SKILL = sid('f.earth.structure');
const layers = factFamily({
  skill: SKILL,
  family: 'earth-layer',
  version: 1,
  table: 'earth-layers',
  cats: [
    { key: 'crust', name: '地殼', about: '最外面、最薄的岩石層。' },
    { key: 'mantle', name: '地函', about: '最厚的岩石層，S 波可以通過。' },
    { key: 'outer', name: '外核', about: '液態的鐵，S 波過不去。' },
    { key: 'inner', name: '內核', about: '正中心，固態的鐵。' },
  ],
  ask: [(t) => `地球內部的某一層：「${t}」。它是哪一層？`, (n) => `下面哪一項說的是**${n}**？`, (t) => `「${t}」說的是地球內部的某一層。下面哪一項說的是**同一層**？`],
  hints: ['由外到內一共四層，先畫出四個同心圓。', '兩個線索最好用：S 波過不過得去、它是薄還是厚。'],
});
const plates = factFamily({
  skill: SKILL,
  family: 'plate-boundary',
  version: 1,
  table: 'plate-places',
  cats: [
    { key: 'div', name: '張裂：兩塊板塊分開', about: '岩漿湧上來形成新的地殼，常見中洋脊與裂谷。' },
    { key: 'sub', name: '隱沒：一塊沉到另一塊底下', about: '有海溝、火山，地震由淺到深。' },
    { key: 'col', name: '碰撞：兩塊大陸相撞', about: '大陸地殼沉不下去，擠成高山，很少火山。' },
    { key: 'tra', name: '錯動：兩塊板塊水平擦過', about: '地殼不增不減，有淺層地震，幾乎沒有火山。' },
  ],
  ask: [(t) => `「${t}」屬於哪一種板塊邊界？`, (n) => `下面哪一項屬於「**${n}**」的邊界？`, (t) => `「${t}」和下面哪一項屬於**同一種**板塊邊界？`],
  hints: ['先想兩邊的板塊往哪個方向走。', '名稱裡有線索：中洋脊、裂谷、海溝、高山、斷層各對應一種。'],
});
export const STRUCTURE: readonly GeneratorSpec[] = [layers, plates];
