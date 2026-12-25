/**
 * 看意思選字的能力：介系詞、搭配、連接詞、轉折訊號、動詞後面接 to 或 -ing、詞性變化。
 * 句子逐句寫好（data/foundation/en/tables/），每個錯的選項都有自己的說明；judge 只看每列的 ok 清單。
 */
import type { GeneratorSpec } from '../../generator';
import { clozeFamilies, relationFamily } from './kit';

export const PREPOSITIONS: readonly GeneratorSpec[] = clozeFamilies('prepositions', 'prepositions', { 'pick-word': 'pick', 'right-sentence': 'sentence' }, {
  ask: '選出最適合填進空格的字。',
  look: '先看空格後面接什麼：時刻、日子、一段時間、地點，還是方式？',
  rule: '再看前面的動詞或名詞，有些字固定和某個介系詞一起用。',
  first: (r) => `看空格前後：${r.s.replace('___', '…')}`,
});
export const COLLOCATION: readonly GeneratorSpec[] = clozeFamilies('collocation', 'collocations', { 'pick-word': 'pick', 'right-sentence': 'sentence' }, {
  ask: '選出最適合填進空格的字。',
  look: '先看空格旁邊的名詞或介系詞，它常和哪個字一起出現？',
  rule: '不要從中文逐字翻。中文同樣說「做」「開」「犯」，英文用的動詞不一定相同。',
  mistake: 'word_meaning',
  first: (r) => `看空格旁邊的字：${r.s.replace('___', '…')}`,
});
const CLAUSE = {
  reason: { name: '原因', test: '空格帶出為什麼', near: ['purpose', 'time'] },
  contrast: { name: '讓步或對比', test: '兩件事方向相反，想不到會這樣', near: ['condition', 'time'] },
  time: { name: '時間先後', test: '空格帶出什麼時候', near: ['condition', 'reason'] },
  purpose: { name: '目的', test: '空格帶出為了什麼', near: ['reason', 'result'] },
  condition: { name: '條件', test: '空格帶出在什麼情形下才會', near: ['time', 'purpose'] },
  result: { name: '結果', test: '空格帶出因此怎麼樣', near: ['purpose'] },
} as const;
export const CONJUNCTIONS: readonly GeneratorSpec[] = [
  ...clozeFamilies('conjunctions', 'conjunctions', { 'pick-word': 'pick' }, {
    ask: '選出最適合填進空格的字。',
    look: '先把兩個句子各翻成一句短的中文。',
    rule: '問：空格帶出的是原因、時間、條件、目的、結果，還是和另一句相反的事？',
    mistake: 'logic',
    first: (r) => `兩件事的線索：${r.s.replace('___', '…')}`,
  }),
  relationFamily('conjunctions', 'conjunctions', 'name-relation', CLAUSE),
];
const SIGNAL = {
  contrast: { name: '轉折', test: '後面和前面的方向相反', near: ['instead'] },
  result: { name: '結果', test: '後面是前面造成的', near: ['otherwise'] },
  example: { name: '舉例', test: '後面是前面的一個例子', near: ['add'] },
  add: { name: '補充', test: '後面再加一點，方向相同', near: ['example'] },
  otherwise: { name: '否則', test: '前面沒做到，就會發生後面的事', near: ['result', 'contrast'] },
  instead: { name: '改做另一件', test: '沒有做前面的，換成後面的', near: ['contrast', 'result'] },
} as const;
export const CONNECTIVES: readonly GeneratorSpec[] = [
  ...clozeFamilies('connectives', 'connectives', { 'pick-word': 'pick' }, {
    ask: '選出最適合填進空格的字。',
    look: '先不看選項，把前一句和後一句各說成一句短的中文。',
    rule: '問：後一句和前一句方向相同還是相反？是結果、例子，還是再加一點？',
    mistake: 'logic',
    first: (r) => `兩句的線索：${r.s.replace('___', '…')}`,
  }),
  relationFamily('connectives', 'connectives', 'name-relation', SIGNAL),
];
export const TO_ING: readonly GeneratorSpec[] = clozeFamilies('to-ing', 'verb-patterns', { 'pick-form': 'pick', 'right-sentence': 'sentence' }, {
  ask: '選出最適合填進空格的字。',
  look: '先看空格前面那個字，後面的動詞長什麼樣子由它決定。',
  rule: '想三種可能：to 加原形、-ing、只用原形。前面是介系詞時，一律接 -ing。',
  first: (r) => `看空格前面的字：${r.s.replace('___', '…')}`,
});
const NEED: Record<string, string> = { n: '名詞', v: '動詞', a: '形容詞', r: '副詞' };
export const WORD_FORMS: readonly GeneratorSpec[] = [
  ...clozeFamilies('word-forms', 'word-families', { 'pick-form': 'pick' }, {
    ask: '選出最適合填進空格的字。',
    look: '選項意思差不多，差的是詞性。先看空格左右各是什麼字。',
    rule: '冠詞、形容詞後面要名詞；名詞前面或 be 後面多半要形容詞；修飾動作要副詞；主詞後面要動詞。',
    first: (r) => `空格在 ${r.s.split('___')[0]!.trim().split(' ').slice(-2).join(' ') || '句首'} 後面，這裡需要${NEED[r.kind!]!}`,
  }),
  relationFamily('word-forms', 'word-families', 'name-slot', {
    n: { name: '名詞', test: '說出人、東西或事情的名稱' },
    v: { name: '動詞', test: '說出主詞做什麼' },
    a: { name: '形容詞', test: '說明一個名詞是怎樣的' },
    r: { name: '副詞', test: '說明動作、形容詞或整句' },
  }, {
    ask: '先不管要填哪個字。空格需要什麼詞性？',
    hints: ['只看空格左右各是什麼字，不用先想意思。', '問：把空格拿掉，句子少的是主角、動作，還是一段說明？'],
    wrong: (name, test) => `${name}要${test}，放在這個位置不通。`,
    why: '位置決定需要哪一種字。',
  }),
];
