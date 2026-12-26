/**
 * 單元內容的文字格式（docs/subject-content-guide.md）：$公式$、\$（錢字號）、**粗體**、<b>、<u>、[[FIG:1]]、[[TABLE:1]]、
 * [[1]]（英文短文的空格）、行首「- 」的條列。圖表標記夾在句子中間時，句子照樣接著，圖表排在那一段後面。只認這些，其他照原樣顯示，不解讀 HTML。
 */
export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'math'; tex: string; display: boolean }
  | { kind: 'blank'; label: string }
  /** 句子裡提到的圖或表（「結果如 [[FIG:1]]。」）：句子裡寫「下圖」「圖 1」，圖本身排在這一段後面。 */
  | { kind: 'ref'; media: 'fig' | 'table'; index: number }
  | { kind: 'b' | 'u'; children: Inline[] };
/** gap：前面空了一行（詩的分節、題文分成兩部分）。 */
export type Block = { kind: 'line'; bullet: boolean; children: Inline[]; gap?: true } | { kind: 'fig'; index: number } | { kind: 'table'; index: number };

const TOKEN = /\\\$|\$\$([\s\S]+?)\$\$|\$((?:\\.|[^$\\])+?)\$|\*\*|<(\/?)([bu])>|\[\[(\d+)\]\]|\[\[(FIG|TABLE):(\d+)\]\]/g;

export function parseInline(text: string): Inline[] {
  const root: Inline[] = [];
  const stack: { mark: 'b' | 'u'; children: Inline[] }[] = [];
  const here = () => stack.at(-1)?.children ?? root;
  const push = (s: string) => {
    if (s === '') return;
    const list = here();
    const last = list.at(-1);
    if (last?.kind === 'text') last.text += s;
    else list.push({ kind: 'text', text: s });
  };
  const open = (mark: 'b' | 'u') => {
    const children: Inline[] = [];
    here().push({ kind: mark, children });
    stack.push({ mark, children });
  };
  const close = (mark: 'b' | 'u') => {
    const at = stack.findLastIndex((s) => s.mark === mark);
    if (at >= 0) stack.length = at;
  };
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    push(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[0] === '\\$') push('$');
    else if (m[1] !== undefined) here().push({ kind: 'math', tex: m[1].trim(), display: true });
    else if (m[2] !== undefined) here().push({ kind: 'math', tex: m[2], display: false });
    else if (m[0] === '**') {
      if (stack.some((s) => s.mark === 'b')) close('b');
      // 沒有成對的 ** 照原樣顯示，不把後面整段變粗體。
      else if (text.indexOf('**', last) >= 0) open('b');
      else push('**');
    } else if (m[4] !== undefined) (m[3] === '/' ? close : open)(m[4] as 'b' | 'u');
    else if (m[5] !== undefined) here().push({ kind: 'blank', label: m[5] });
    else if (m[6] !== undefined) here().push({ kind: 'ref', media: m[6] === 'FIG' ? 'fig' : 'table', index: Number(m[7]) - 1 });
  }
  push(text.slice(last));
  return root;
}

const MARKER = /\[\[(FIG|TABLE):(\d+)\]\]/g;

/** 標記前面的句子已經說完（或自己一行）：圖表獨立一塊。不然就是句子的一部分。 */
const SENTENCE_END = /[。：？！）」』.?!:)]$/;
const CONTINUES = /^\s*[，。；、：,;]/;

export function parseBlocks(text: string): Block[] {
  const out: Block[] = [];
  let blank = false;
  for (const raw of text.split('\n')) {
    if (raw.trim() === '') {
      blank = out.length > 0;
      continue;
    }
    let sentence = '';
    /** 句子裡提到的圖表，等這一段文字排完才放。 */
    let waiting: Block[] = [];
    const flush = () => {
      const line = sentence.trim();
      sentence = '';
      if (line !== '') {
        const bullet = line.startsWith('- ');
        out.push({ kind: 'line', bullet, children: parseInline(bullet ? line.slice(2) : line), ...(blank ? { gap: true as const } : {}) });
        blank = false;
      }
      out.push(...waiting);
      waiting = [];
    };
    let last = 0;
    for (const m of raw.matchAll(MARKER)) {
      sentence += raw.slice(last, m.index);
      last = m.index + m[0].length;
      const media: Block = { kind: m[1] === 'FIG' ? 'fig' : 'table', index: Number(m[2]) - 1 };
      const before = sentence.trim();
      if ((before !== '' && !SENTENCE_END.test(before)) || CONTINUES.test(raw.slice(last))) {
        sentence = `${sentence.trimEnd()}${m[0]}`;
        waiting.push(media);
        while (raw[last] === ' ') last += 1;
      } else {
        flush();
        out.push(media);
      }
    }
    sentence += raw.slice(last);
    flush();
  }
  return out;
}

/** 圖表的鍵：fig0、table1（從 0 起算）。 */
export const mediaKey = (kind: 'fig' | 'table', index: number): string => `${kind}${index}`;
/** 文字裡放了哪些圖、表；沒放到的要另外接在題目後面。 */
export function markersIn(texts: readonly (string | null | undefined)[]): Set<string> {
  return new Set(texts.flatMap((t) => [...(t ?? '').matchAll(MARKER)].map((m) => mediaKey(m[1] === 'FIG' ? 'fig' : 'table', Number(m[2]) - 1))));
}

/** 去掉記號，給標題、讀屏名稱與搜尋用。 */
export function plainText(text: string): string {
  const flat = (list: readonly Inline[]): string => list.map((n) => (n.kind === 'text' ? n.text : n.kind === 'math' ? n.tex.replace(/\\(?!(?:log|ln|sin|cos|tan|lim)\b)[a-zA-Z]+|[{}\\]/g, ' ').replace(/\s+/g, ' ').trim() : n.kind === 'blank' ? `（${n.label}）` : n.kind === 'ref' ? (n.media === 'fig' ? '圖' : '表') : flat(n.children))).join('');
  return parseBlocks(text).map((b) => (b.kind === 'line' ? flat(b.children) : '')).filter(Boolean).join(' ');
}

/** 整段是英文（沒有中文字）：用試題的襯線字並標 lang="en"。 */
export const isEnglish = (text: string): boolean => /[A-Za-z]{2}/.test(text) && !/[\u3400-\u9fff]/.test(text) && !text.includes('$');

/** 必背的「公式」欄：自己帶 $ 的、或整句都是中文說明的（例如公民的「維持原案：…過半數」）照文字排，才會換行；其他是一條公式。 */
export const formulaIsText = (s: string) => s.includes('$') || (/[\u4e00-\u9fff]/.test(s) && !/[\\^_]/.test(s));
