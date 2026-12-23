/**
 * 第一層：查單字（docs/design/chat.md §0 第 2 點）。純函式，資料由呼叫端給（單字模組的精簡索引）。
 *
 * parseWordQuery 只認「整句就是在問一個英文字」：單獨一個字，或「<字> 是什麼意思／怎麼用／中文」。句子裡還有別的東西
 * （affect 和 effect 怎麼分、這句的 that 是什麼意思）一律回 null，留給第二層。
 * 對話進行中（inThread）單獨一個字多半是在回答 AI 的反問，所以要有「是什麼意思」這類說法才算。
 */
import type { VocabIndexEntry } from '../../../data/vocab';
import { regularInflections } from '../../vocab/lib/forms';
import { lemmaCandidates } from '../../vocab/lib/search';
import { normalizeWord } from '../../vocab/lib/text';

const WORD = "[A-Za-z]+(?:['’-][A-Za-z]+)*";
const LEAD = '(?:請問|想問|請教|幫我查|幫我查一下|查一下|查詢|查單字|查)?';
const NOUN = '(?:這個|那個)?(?:英文|單)?(?:單字|字)?';
const ASK =
  '(?:(?:的)?(?:中文)?(?:是)?(?:什麼|甚麼|啥)意思|(?:的)?(?:中文)?意思(?:是(?:什麼|甚麼|啥))?|(?:的)?中文(?:是(?:什麼|甚麼|啥))?|(?:要|該)?怎麼用|(?:的)?用法(?:是(?:什麼|甚麼))?|(?:要|該)?怎麼翻譯?)';
const WORD_QUERY = new RegExp(`^${LEAD}[「『"“]?(${WORD})[」』"”]?(?:${NOUN}${ASK}(?:呢|啊|呀)?)?$`);

/** 數學與自然常用的符號：同時是英文字（sin、log），問它們多半不是在查單字。 */
const SYMBOLS = new Set(['sin', 'cos', 'tan', 'log', 'ln', 'lim', 'mol', 'ph']);

/** 句子是不是只在問一個英文字；是就回那個字（原樣），不是回 null。 */
export function parseWordQuery(text: string, inThread = false): string | null {
  const compact = text.trim().replace(/[?？。.!！~～\s]+$/u, '').replace(/\s+/g, ' ');
  // 中文與英文之間的空白不影響意思；英文字之間的空白要留著（兩個字就不是查單字）。
  const word = WORD_QUERY.exec(compact.replace(/ (?=[^A-Za-z])/g, '').replace(/([^A-Za-z]) /g, '$1'))?.[1];
  if (word === undefined || word.length < 2 || (inThread && word === compact)) return null;
  // DNA、GDP、SDGs 這類縮寫不是單字。
  if (/[A-Z].*[A-Z]/.test(word) && word.length <= 5) return null;
  return SYMBOLS.has(word.toLowerCase()) ? null : word;
}

/** 字表裡單字的不規則變化 → 原形（精簡索引沒有詞形表；規則變化由 lemmaCandidates 倒推）。有沒有漏由 word.data.test.ts 檢查。 */
const IRREGULAR: Readonly<Record<string, string>> = Object.fromEntries(
  [
    'analysis analyses',
    'aquarium aquaria',
    'arise arose arisen',
    'awake awoke awoken',
    'bad worse worst',
    'banquet banquetting',
    'be am is are was were been',
    'bear bore born borne',
    'beat beaten',
    'become became',
    'begin began begun',
    'bend bent',
    'bias biassing',
    'bid bade',
    'bind bound',
    'bite bit bitten',
    'bleed bled',
    'blow blew blown',
    'break broke broken',
    'breed bred',
    'bring brought',
    'build built',
    'bureau bureaux',
    'burn burnt',
    'businessman businessmen',
    'buy bought',
    'can could',
    'catch caught',
    'child children',
    'choose chose chosen',
    'cling clung',
    'come came',
    'congressman congressmen',
    'creep crept',
    'crisis crises',
    'cruel crueller cruellest',
    'curriculum curricula',
    'deal dealt',
    'diagnosis diagnoses',
    'die dying',
    'dig dug',
    'do did done does',
    'draw drew drawn',
    'drink drank drunk',
    'drive drove driven',
    'dwell dwelt',
    'eat ate eaten',
    'equip equipped equipping',
    'fall fell fallen',
    'far farther farthest further furthest',
    'feed fed',
    'feel felt',
    'fight fought',
    'find found',
    'fireman firemen',
    'fisherman fishermen',
    'flee fled',
    'fly flew flown',
    'focus foci',
    'foot feet',
    'forbid forbade forbidden',
    'forget forgot forgotten',
    'forgive forgave forgiven',
    'formula formulae',
    'forsake forsook forsaken',
    'freeze froze frozen',
    'freshman freshmen',
    'gentleman gentlemen',
    'get got gotten',
    'give gave given',
    'go went gone',
    'good better best',
    'goose geese',
    'grind ground',
    'grow grew grown',
    'hang hung',
    'have has had',
    'hear heard',
    'hide hid hidden',
    'hold held',
    'hypothesis hypotheses',
    'index indices',
    'initial initialled initialling',
    'keep kept',
    'kneel knelt',
    'know knew known',
    'lay laid',
    'layman laymen',
    'lead led',
    'leap leapt',
    'learn learnt',
    'leave left',
    'lend lent',
    'lie lay lain lying',
    'light lit',
    'lose lost',
    'make made',
    'man men',
    'maximum maxima',
    'mean meant',
    'meet met',
    'mimic mimicked mimicking',
    'minimum minima',
    'mislead misled',
    'mistake mistook mistaken',
    'misunderstand misunderstood',
    'monarch monarchs',
    'mouse mice',
    'nucleus nuclei',
    'oasis oases',
    'overcome overcame',
    'overdo overdid overdone',
    'overhear overheard',
    'oversee oversaw overseen',
    'overtake overtook overtaken',
    'overthrow overthrew overthrown',
    'ox oxen',
    'panic panicked panicking',
    'pay paid',
    'phenomenon phenomena',
    'picnic picnicked picnicking',
    'policeman policemen',
    'quit quitting',
    'radius radii',
    'repay repaid',
    'ride rode ridden',
    'ring rang rung',
    'rise rose risen',
    'run ran',
    'saw sawn',
    'say said',
    'see saw seen',
    'seek sought',
    'sell sold',
    'send sent',
    'sew sewn',
    'shake shook shaken',
    'shine shone',
    'shoot shot',
    'show shown',
    'shrink shrank shrunk',
    'shy shyer shyest',
    'sing sang sung',
    'sink sank sunk',
    'sit sat',
    'slay slew slain',
    'sleep slept',
    'slide slid',
    'smell smelt',
    'sow sown',
    'speak spoke spoken',
    'spectrum spectra',
    'speed sped',
    'spell spelt',
    'spend spent',
    'spin spun',
    'spit spat',
    'sportsman sportsmen',
    'spring sprang sprung',
    'squat squatted squatting',
    'stadium stadia',
    'stand stood',
    'statesman statesmen',
    'steal stole stolen',
    'stick stuck',
    'stimulus stimuli',
    'sting stung',
    'stink stank stunk',
    'stomach stomachs',
    'stride strode stridden',
    'strike struck stricken',
    'strive strove striven',
    'swear swore sworn',
    'sweep swept',
    'swell swollen',
    'swim swam swum',
    'swing swung',
    'take took taken',
    'teach taught',
    'tear tore torn',
    'tell told',
    'thesis theses',
    'think thought',
    'throw threw thrown',
    'tie tying',
    'tooth teeth',
    'traffic trafficked trafficking',
    'undergo underwent undergone',
    'understand understood',
    'undertake undertook undertaken',
    'undo undid undone',
    'up upped upping',
    'wake woke woken',
    'wear wore worn',
    'weave wove woven',
    'weep wept',
    'win won',
    'wind wound',
    'withdraw withdrew withdrawn',
    'withhold withheld',
    'woman women',
    'write wrote written',
  ].flatMap((line) => {
    const [base = '', ...forms] = line.split(' ');
    return forms.map((form) => [form, base]);
  }),
);

export interface WordHit {
  entry: VocabIndexEntry;
  /** 查的字和這個條目的關係：就是這個字、同一條目列出的其他寫法、變化形。 */
  via: 'exact' | 'variant' | 'inflection';
}

/** 在索引裡找一個字：完全相同與其他寫法優先，再加不規則變化的原形；都沒有才倒推規則變化。 */
export function lookupWord(word: string, entries: readonly VocabIndexEntry[]): WordHit[] {
  const q = normalizeWord(word);
  const hits: WordHit[] = [];
  const base = Object.hasOwn(IRREGULAR, q) ? IRREGULAR[q] : undefined;
  for (const entry of entries) {
    const key = normalizeWord(entry.word);
    if (key === q) hits.push({ entry, via: 'exact' });
    else if (entry.variants?.some((v) => normalizeWord(v) === q)) hits.push({ entry, via: 'variant' });
    else if (key === base) hits.push({ entry, via: 'inflection' });
  }
  if (hits.length === 0) {
    const candidates = new Set(lemmaCandidates(q));
    for (const entry of entries) {
      // 原形要真的能變化成查的字（need 不會變成 ne 的變化形）。
      if (candidates.has(normalizeWord(entry.word)) && Object.values(regularInflections(entry.word, entry.pos)).some((forms) => forms.includes(q))) {
        hits.push({ entry, via: 'inflection' });
      }
    }
  }
  const order = { exact: 0, variant: 1, inflection: 2 } as const;
  return hits.sort((a, b) => order[a.via] - order[b.via]).slice(0, 4);
}
