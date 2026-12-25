/**
 * 作答比對（純函式）：短答的寫法、數值與單位、選填一格的負號。單元練習、題卡與 Worker 的「問 AI」都用這一支
 * （docs/design/one-study.md §5.2），整題的對錯由 tutor-items.ts 的 gradeTutorItem 決定。
 */

/** 選填的一格：全形轉半形，各種減號（−、–、—、－）統一成「-」。輸入、存檔、讀舊紀錄、批改都先過這一支。 */
export const normalizeCell = (cell: string): string => cell.normalize('NFKC').trim().replace(/^[−–—‒﹣]$/, '-');

/** 比對短答用：全形轉半形、去掉空白與公式外殼。數字之間的逗號留著（「40,20」不是 4020），千分位的不留。 */
export function normalizeShort(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\(?:mathrm|text)\b/g, '')
    .replace(/\u2044/g, '/')
    .replace(/[−–—‒]/g, '-')
    .replace(/[’′‘]/g, "'")
    .replace(/[\s${}\\_^「」『』《》"“”]/g, '')
    .replace(/[，、]/g, ',')
    .replace(/(?<![\d,.])\d{1,3}(?:,\d{3})+(?![\d,])/g, (n) => n.replace(/,/g, ''))
    .replace(/(?<!\d),|,(?!\d)/g, '')
    .replace(/[。.]$/, '');
}

const AMINO = 'Ala|Arg|Asn|Asp|Cys|Gln|Glu|Gly|His|Ile|Leu|Lys|Met|Phe|Pro|Ser|Thr|Trp|Tyr|Val';
const PEPTIDE = /* @__PURE__ */ new RegExp(`^(?:(?:${AMINO})-?){2,}$`);
/**
 * 大小寫不影響意思的答案：一般的英文字（pyruvate、helper T cell）、核酸序列（CAC、5'-CCA-3'）、胺基酸序列（Met-His）。
 * 化學式（Co 不是 CO）與基因型（AaBb、aabb）大小寫有意義，照樣分。
 */
const caseless = (s: string) =>
  (/^[A-Za-z-]*[a-z]{3,}[A-Za-z-]*$/.test(s) && !/^(?:([a-z])\1)+$/i.test(s)) || /^(?:5'-?)?[ACGTU]{3,}(?:-?3')?$/.test(s) || PEPTIDE.test(s);

/** 單位的各種寫法 → 同一種。大小寫有意義（M 是莫耳濃度、m 是公尺），所以只收列出來的寫法。 */
const UNITS: Record<string, string> = /* @__PURE__ */ Object.fromEntries(
  Object.entries({
    g: '公克 克', kg: '公斤 千克', mg: '毫克', μg: '微克 µg', L: 'l 公升 升', mL: 'ml ML 毫升 cc', mol: '莫耳', mmol: '毫莫耳', M: 'mol/L 莫耳/升 莫耳/公升',
    m: '公尺 米', cm: '公分 厘米', mm: '公釐 毫米', km: '公里', μm: 'um µm 微米', nm: '奈米', s: '秒 sec', min: '分鐘 分', h: '小時 hr', atm: '大氣壓',
    J: '焦耳', kJ: 'KJ kj 千焦 千焦耳', V: '伏特 伏', A: '安培', 'm/s': '公尺/秒 米/秒', u: 'amu', '°C': '℃ 度C', '%': '', 度: '', 'kJ/mol': 'KJ/mol', 'mg/L': 'mg/l', 'kW·h': 'kWh kW⋅h',
  }).flatMap(([unit, others]) => [unit, ...others.split(' ').filter(Boolean)].map((x) => [x.normalize('NFKC'), unit])),
);
/** 量詞不是單位，寫了不影響答案；後面還可以接題目裡的名詞（13個電子）。 */
const COUNTER = /^(?:個|種|條|對|次|倍|組|顆|隻|項|層|圈)(.*)$/;
const NUMBER = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\/\d+)?)(.*)$/;

interface Amount { text: string; value: number; unit: string }
/** 「x=3」「約 2.16 公克」→ 數值與單位；不是數字開頭的回 null。 */
function amountOf(short: string): Amount | null {
  const m = NUMBER.exec(short.replace(/^[A-Za-z]{1,2}=/, '').replace(/^約/, ''));
  if (!m) return null;
  const [top, bottom] = m[1]!.split('/').map(Number);
  return { text: m[1]!, value: bottom === undefined ? top! : top! / bottom, unit: m[2]! };
}
/** 題目問的單位：「多少 mmol」「幾公克」後面的字。 */
function askedUnits(stem: string): Set<string> {
  const flat = normalizeShort(stem.replace(/\\ /g, ' ').replace(/\\cdot/g, '·')).replace(/\*/g, '');
  const names = Object.keys(UNITS).sort((a, b) => b.length - a.length);
  return new Set([...flat.matchAll(/(?:多少|幾)(?!個|種)/g)].flatMap((m) => {
    const rest = flat.slice(m.index + m[0].length);
    const unit = names.find((n) => rest.startsWith(n) && !/^[A-Za-z/]/.test(rest.slice(n.length)));
    return unit ? [UNITS[unit]!] : [];
  }));
}
/** 答案是一個數：數值相同就對（0.5 與 1/2、3.50 與 3.5），單位可以不寫，寫了就要對。沒約分的分數不算。 */
function sameAmount(given: string, accepted: readonly string[], stem: string): boolean {
  const g = amountOf(given);
  if (!g) return false;
  // 只看數值相同的那幾個寫法：「3」不能靠「−3」過關，「48」不能靠「48%」過關。
  const same = accepted.map(amountOf).filter((a) => a !== null && (a.text.includes('/') && g.text.includes('/') ? a.text === g.text : Math.abs(a.value - g.value) < 1e-9)) as Amount[];
  const bare = same.some((a) => a.unit === '');
  if (g.unit === '') return bare;
  const counter = COUNTER.exec(g.unit);
  if (counter) return bare && (counter[1] === '' || normalizeShort(stem).includes(counter[1]!));
  const unit = UNITS[g.unit];
  return unit !== undefined && (same.some((a) => UNITS[a.unit] === unit) || (bare && askedUnits(stem).has(unit)));
}

/** 短答對不對。stem 是題幹：看它問的是哪個單位、哪個名詞（「13 個電子」）。 */
export function matchesShort(given: string, accepted: readonly string[], stem = ''): boolean {
  const g = normalizeShort(given);
  if (g === '') return false;
  const list = accepted.map(normalizeShort);
  return list.some((n) => n === g || (caseless(n) && n.toLowerCase() === g.toLowerCase())) || sameAmount(g, list, stem);
}
