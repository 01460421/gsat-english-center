/**
 * 聊天教學的單字小工具：把學生打的字還原成候選索引與字表用的原形，並從字表找條目。
 * 索引的 w 在建置時用完整的詞彙表還原（apps/web/scripts/lib/teach-index.mjs）；這裡沒有那份表，所以用規則列出「可能的原形」，
 * 只拿來比對實際存在的字，多列幾個不存在的字沒有關係。
 */
import type { SiteData, SiteVocabEntry } from '../../assist/siteData';

/** 不規則變化 → 原形（一個形式可能有兩個原形：lay → lie、lay）。涵蓋字表的全部形式，真實資料的測試會逐一比對。 */
const IRREGULAR: ReadonlyMap<string, readonly string[]> = (() => {
  const out = new Map<string, string[]>();
  const groups =
    'be:am,is,are,was,were,been,being|have:has,had|do:does,did,done|go:went,gone|get:got,gotten|make:made|take:took,taken|come:came|see:saw,seen|know:knew,known|' +
    'think:thought|find:found|give:gave,given|tell:told|become:became|leave:left|feel:felt|bring:brought|begin:began,begun|keep:kept|hold:held|write:wrote,written|' +
    'stand:stood|hear:heard|mean:meant|meet:met|run:ran|pay:paid|sit:sat|speak:spoke,spoken|lie:lay,lain,lying|lay:laid|lead:led|grow:grew,grown|lose:lost|fall:fell,fallen|' +
    'send:sent|build:built|understand:understood|draw:drew,drawn|break:broke,broken|spend:spent|rise:rose,risen|arise:arose,arisen|drive:drove,driven|buy:bought|wear:wore,worn|' +
    'choose:chose,chosen|seek:sought|throw:threw,thrown|catch:caught|deal:dealt|win:won|forget:forgot,forgotten|teach:taught|sell:sold|fight:fought|bear:bore,borne,born|' +
    'eat:ate,eaten|sing:sang,sung|strike:struck,stricken|hang:hung|shake:shook,shaken|ride:rode,ridden|feed:fed|shoot:shot|fly:flew,flown|bind:bound|undergo:underwent,undergone|' +
    'withdraw:withdrew,withdrawn|sink:sank,sunk|shrink:shrank,shrunk|swing:swung|steal:stole,stolen|freeze:froze,frozen|tear:tore,torn|cling:clung|' +
    'child:children|man:men|woman:women|person:people|foot:feet|tooth:teeth|mouse:mice|criterion:criteria|phenomenon:phenomena|good:better,best|bad:worse,worst|far:further,farther,furthest,farthest|' +
    'bite:bit|blow:blew,blown|can:could|die:dying|dig:dug|drink:drank,drunk|hide:hid,hidden|light:lit|mistake:mistook,mistaken|picnic:picnicked,picnicking|' +
    'ring:rang,rung|say:said|show:shown|sleep:slept|smell:smelt|spell:spelt|spring:sprang,sprung|tie:tying|traffic:trafficked,trafficking|wake:woke,woken|' +
    'wind:wound|beat:beaten|bend:bent|burn:burnt|café:cafes|crisis:crises|focus:foci|forgive:forgave,forgiven|goose:geese|lend:lent|saw:sawn|shine:shone|' +
    'slide:slid|speed:sped|stick:stuck|sweep:swept|swim:swam,swum|awake:awoke,awoken|bleed:bled|leap:leapt|ox:oxen|panic:panicked,panicking|spin:spun|' +
    'spit:spat|stadium:stadia|sting:stung|swear:swore,sworn|swell:swollen|weave:wove,woven|weep:wept|analysis:analyses|aquarium:aquaria|breed:bred|' +
    'creep:crept|flee:fled|forbid:forbade,forbidden|formula:formulae|grind:ground|kneel:knelt|maximum:maxima|minimum:minima|mislead:misled|' +
    'misunderstand:misunderstood|overcome:overcame|overthrow:overthrew,overthrown|sew:sewn|strive:strove,striven|bid:bade|bureau:bureaux|' +
    'curriculum:curricula|diagnosis:diagnoses|hypothesis:hypotheses|index:indices|oversee:oversaw,overseen|overtake:overtook,overtaken|repay:repaid|' +
    'sow:sown|spectrum:spectra|stimulus:stimuli|stink:stank|thesis:theses|undertake:undertook,undertaken|undo:undid,undone|dwell:dwelt|' +
    'forsake:forsook,forsaken|mimic:mimicked,mimicking|nucleus:nuclei|oasis:oases|overdo:overdid,overdone|overhear:overheard|radius:radii|slay:slew,slain|' +
    'stride:strode,stridden|withhold:withheld';
  for (const group of groups.split('|')) {
    const [lemma = '', forms = ''] = group.split(':');
    for (const form of forms.split(',')) out.set(form, [...(out.get(form) ?? []), lemma]);
  }
  return out;
})();

/** 有 -er／-est 變化的形容詞、副詞：只還原清單裡的字，number、flower 才不會變成 numb、flow。 */
const GRADABLE = new Set(
  (
    'angry big black blind brave bright brown busy cheap clean clear close cold cool crazy cute dark dear deep dirty dry early easy far fast fat fine free ' +
    'fresh friendly full funny glad great green happy hard healthy heavy high hot hungry kind large late lazy light lonely long loud lovely low lucky mad ' +
    'near new nice noisy old pink polite poor pretty proud quick quiet rainy ready red rich round sad safe short sick simple slim slow small smart sore ' +
    'sorry straight strange strong sunny sure sweet tall thick thin tidy warm weak wet white wide wise yellow young blank brief broad calm clever cloudy ' +
    'curious deaf dull empty fair firm fit flat grand handsome likely mature narrow naughty pale plain pleasant purple rare rocky rude salty shy silly ' +
    'sleepy smooth snowy soft sour strict thirsty tiny true ugly wild windy bare bloody bold chilly costly crispy cruel dim dizzy downtown drunk dumb ' +
    'extreme faint fancy foggy fond frank grassy greedy handy hasty holy icy juicy lately lively merry mighty moist neat pure queer raw remote ripe roast ' +
    'rough scarce scary sexy shallow shiny sincere skinny stale steady steep sticky stiff stormy swift tame tasty tight tough tricky wealthy bald clumsy ' +
    'coarse crunchy cunning damp divine drowsy dusty fierce grave greasy harsh keen lean lousy mere messy mild muddy needy prompt rusty severe shady slight ' +
    'vain vast acute ample apt chubby compact corrupt crude deadly foul gloomy grim gross nasty obscure petty profound risky spicy sturdy trim wary witty ' +
    'worthy blond blunt bulky cozy discreet hearty hoarse jolly lengthy lofty lush moody nude robust shabby sloppy sneaky weary'
  ).split(' '),
);
/** 看起來像比較級、平常是另一個字。 */
const NOT_COMPARATIVE = new Set(['stranger', 'cleaner', 'flatter']);

/** 冠詞、介系詞、代名詞等：只比對整個選項，不比對片語裡的一個字（in 不能配到 in terms of）。 */
const FUNCTION_WORDS = new Set(
  'a an the of in on at to for from by with as is be and or but if so that this it he she they we you i not no do up out off over into about than then when while who whom whose which what where how why there'.split(' '),
);
export function isFunctionWord(word: string): boolean {
  return FUNCTION_WORDS.has(word);
}

/** 一個字可能的原形（自己排第一）。 */
function singleLemmas(w: string): string[] {
  const out = [w];
  out.push(...(IRREGULAR.get(w) ?? []));
  if (w.length >= 4) {
    const undouble = (s: string) => (/([b-df-hj-np-tv-z])\1$/.test(s) ? [s.slice(0, -1)] : []);
    if (/ies$/.test(w)) out.push(`${w.slice(0, -3)}y`);
    if (/ves$/.test(w)) out.push(`${w.slice(0, -3)}f`, `${w.slice(0, -3)}fe`);
    if (/(?:s|x|z|ch|sh|o)es$/.test(w)) out.push(w.slice(0, -2));
    if (/[^s]s$/.test(w)) out.push(w.slice(0, -1));
    if (/ied$/.test(w)) out.push(`${w.slice(0, -3)}y`);
    if (/ed$/.test(w)) out.push(w.slice(0, -2), w.slice(0, -1), ...undouble(w.slice(0, -2)));
    if (/ing$/.test(w) && w.length >= 5) out.push(w.slice(0, -3), `${w.slice(0, -3)}e`, ...undouble(w.slice(0, -3)));
    if (/[a-z]men$/.test(w)) out.push(`${w.slice(0, -3)}man`);
    const stem = NOT_COMPARATIVE.has(w) ? undefined : /^(.{2,})(?:er|est)$/.exec(w)?.[1];
    if (stem) out.push(...[stem, `${stem}e`, ...undouble(stem), stem.replace(/i$/, 'y')].filter((x) => GRADABLE.has(x)));
  }
  return [...new Set(out)].filter((x) => x.length >= 1);
}

/** 學生打的字或片語 → 可能的原形（小寫；片語只還原第一個字，和索引的規則相同）。 */
export function lemmaCandidates(text: string): string[] {
  const words = text.toLowerCase().replace(/’/g, "'").trim().split(/\s+/);
  const first = words[0];
  if (!first) return [];
  const rest = words.slice(1);
  return singleLemmas(first).map((w) => [w, ...rest].join(' '));
}

/** 提示裡最多附幾個單字條目。 */
export const TEACH_VOCAB_MAX = 6;

/** 從字表找學生問的字：先找原樣的字，沒有才找原形；同一個字有兩個條目（詞類不同）時都附上。 */
export function findVocabEntries(index: readonly SiteVocabEntry[], words: readonly string[]): SiteVocabEntry[] {
  const targets = words.map(lemmaCandidates);
  const wanted = new Set(targets.flat());
  const byWord = new Map<string, SiteVocabEntry[]>();
  for (const e of index) {
    for (const w of new Set([e.word, ...(Array.isArray(e.variants) ? e.variants : [])].map((x) => String(x).toLowerCase()))) {
      if (wanted.has(w)) byWord.set(w, [...(byWord.get(w) ?? []), e]);
    }
  }
  const out: SiteVocabEntry[] = [];
  for (const candidates of targets) {
    const hit = candidates.find((c) => byWord.has(c));
    if (hit !== undefined) out.push(...(byWord.get(hit) ?? []).slice(0, 2));
  }
  return [...new Set(out)].slice(0, TEACH_VOCAB_MAX);
}

/** 讀字表並找條目；沒有字要找就不讀檔，讀不到回空陣列。 */
export async function loadVocabEntries(siteData: SiteData, words: readonly string[]): Promise<SiteVocabEntry[]> {
  if (words.length === 0) return [];
  try {
    return findVocabEntries(await siteData.vocabIndex(), words);
  } catch {
    return [];
  }
}
