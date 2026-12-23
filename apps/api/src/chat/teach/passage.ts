/**
 * 選文的整理與裁短：留住這一題要看的段落，超過上限時依段落、再依句子裁。純函式。
 */
import type { TeachSection } from '@gsat/shared';

/** 刪節的記號（一律是這個寫法，提示裡說明它代表省略）。 */
export const OMITTED = '[…]';

/** 粗體、底線換成 **…**（聊天認得的標記），其他標籤拿掉；空格 [[12]] 換成 (12)______。 */
export function plainMarks(text: string): string {
  return text
    .replace(/(?:<(?:b|u|i|em|strong)>)+/gi, '**')
    .replace(/(?:<\/(?:b|u|i|em|strong)>)+/gi, '**')
    .replace(/<\/?[a-z][^<>]*>/gi, '')
    .replace(/\[\[(\d+)\]\]/g, '($1)______');
}

export interface PassageFocus {
  /** 要看整篇的題目（主旨、標題、目的、語氣、順序、未提及）：每一段都留開頭。 */
  whole: boolean;
  /** 一定要留的文字（空格、題幹指的字、選項指的位置記號）。 */
  anchors: string[];
  /** 題幹點名的段落：1 起算，-1 是最後一段。 */
  paragraphs: number[];
  /** 題幹與選項的關鍵字（字首，小寫）。 */
  terms: string[];
}

const WHOLE = /^it:(?:main_idea|title|purpose|tone_attitude|structure|sequencing|not_mentioned|synthesis)$/;
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const COMMON = new Set('according passage following which what does from this that with their they have been would could about into most likely mentioned author statement statements true false paragraph text article word words closest meaning refer refers mean means inferred above below'.split(' '));

/** 文章裡的位置記號。 */
const MARKERS = /[❶-❿①-⑳]|\[[A-E]\]|\([A-E]\)/g;

/** 題幹裡的關鍵字：4 個字母以上，取前 6 個字母（詞形不同也對得上）。 */
function termsOf(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z]{4,}/g) ?? [];
  return [...new Set(words.filter((w) => !COMMON.has(w)).map((w) => w.slice(0, 6)))];
}

export function passageFocus(q: { section: TeachSection; no: number; stem: string; options: readonly string[]; refersTo: string | null; skills: readonly string[]; passage?: string | null }): PassageFocus {
  const paragraphs: number[] = [];
  const stem = q.stem.toLowerCase();
  ORDINALS.forEach((o, i) => {
    if (new RegExp(`\\b${o}\\b[^.?!]{0,20}\\bparagraph`).test(stem)) paragraphs.push(i + 1);
  });
  for (const m of stem.matchAll(/\bparagraphs?\s+(\d)/g)) paragraphs.push(Number(m[1]));
  if (/\b(?:last|final)\s+(?:paragraph|sentence)/.test(stem)) paragraphs.push(-1);
  const blank = `(${q.no})______`;
  const anchors = q.section === 'reading' ? [] : [blank];
  if (q.section === 'reading') {
    const passage = q.passage ?? '';
    // 同一個字出現好幾次時，題目問的是標了底線的那一個。
    if (q.refersTo) anchors.push(passage.includes(`**${q.refersTo}`) ? `**${q.refersTo}` : q.refersTo);
    if (passage.includes(blank)) anchors.push(blank);
    // 插入句、指出哪一句的題目：選項說的每個位置（❶、①、[A]、(A)）都要看得到。
    const markers = [q.stem, ...q.options].join(' ').match(MARKERS) ?? [];
    anchors.push(...[...new Set(markers)].filter((m) => passage.includes(m)));
  }
  return {
    whole: q.section === 'reading' && paragraphs.length === 0 && anchors.length === 0 && q.skills.some((s) => WHOLE.test(s)),
    anchors,
    paragraphs,
    terms: q.section === 'reading' ? termsOf([q.stem, ...q.options].join(' ')) : [],
  };
}

/** 切成句子（結尾標點後面接空白；縮寫會多切，只影響裁切的位置）。 */
function sentences(p: string): string[] {
  return p.match(/[^.!?。！？]+(?:[.!?。！？]+["”’')\]]*|$)\s*/g) ?? [p];
}

function countTerms(text: string, terms: readonly string[]): number {
  const lower = text.toLowerCase();
  return terms.filter((t) => lower.includes(t)).length;
}

/** 在上限內切一段字（不切在字的中間）。 */
function hardCut(text: string, max: number): string {
  if (text.length <= max) return text;
  const room = Math.max(0, max - OMITTED.length - 1);
  const cut = text.slice(0, room);
  const space = cut.lastIndexOf(' ');
  return `${space > room / 2 ? cut.slice(0, space) : cut} ${OMITTED}`.trim();
}

/** 一段太長時留重點句與前後的句子。 */
function trimParagraph(p: string, focus: PassageFocus, max: number): string {
  if (p.length <= max) return p;
  const list = sentences(p);
  let at = list.findIndex((s) => focus.anchors.some((a) => s.includes(a)));
  if (at < 0 && !focus.whole) {
    const counts = list.map((s) => countTerms(s, focus.terms));
    const top = Math.max(...counts);
    at = top > 0 ? counts.indexOf(top) : 0;
  }
  if (at < 0) at = 0;
  let from = at;
  let to = at;
  const text = (a: number, b: number) => `${a > 0 ? `${OMITTED} ` : ''}${list.slice(a, b + 1).join('').trim()}${b < list.length - 1 ? ` ${OMITTED}` : ''}`;
  if (text(from, to).length > max) {
    // 一句就超過：以要看的字為中心切。
    const s = (list[at] ?? '').trim();
    const pos = Math.max(0, ...focus.anchors.map((a) => s.indexOf(a)));
    const start = pos + 60 < max ? 0 : s.indexOf(' ', Math.max(0, pos - Math.floor(max / 2))) + 1;
    return hardCut(`${start > 0 ? `${OMITTED} ` : ''}${s.slice(start)}`, max);
  }
  // 往前後輪流加句子，直到放不下。
  for (let grew = true; grew; ) {
    grew = false;
    if (from > 0 && text(from - 1, to).length <= max) {
      from -= 1;
      grew = true;
    }
    if (to < list.length - 1 && text(from, to + 1).length <= max) {
      to += 1;
      grew = true;
    }
  }
  return text(from, to);
}

/** 要留的地方不只一處：每一處的句子都留，再輪流加前後的句子。連這些句子都放不下時回 null。 */
function keepAnchors(paragraphs: readonly string[], anchors: readonly string[], max: number): string | null {
  const units = paragraphs.flatMap((p, para) => sentences(p).map((text) => ({ para, text })));
  const at = anchors.map((a) => units.findIndex((u) => u.text.includes(a))).filter((i) => i >= 0);
  const render = (keep: ReadonlySet<number>): string => {
    let out = '';
    let last = -1;
    for (const i of [...keep].sort((a, b) => a - b)) {
      const u = units[i];
      if (!u) continue;
      const newLine = last >= 0 && units[last]?.para !== u.para;
      if (i > last + 1) out = `${out.trimEnd()}${newLine ? '\n' : last >= 0 ? ' ' : ''}${OMITTED} ${u.text}`;
      else out = newLine ? `${out.trimEnd()}\n${u.text}` : out + u.text;
      last = i;
    }
    return `${out.trimEnd()}${last < units.length - 1 ? ` ${OMITTED}` : ''}`;
  };
  let keep = new Set(at);
  if (at.length === 0 || render(keep).length > max) return null;
  for (let d = 1; d < units.length; d += 1) {
    let grew = false;
    for (const i of at.flatMap((x) => [x - d, x + d])) {
      if (i < 0 || i >= units.length || keep.has(i)) continue;
      const next = new Set(keep).add(i);
      if (render(next).length > max) continue;
      keep = next;
      grew = true;
    }
    if (!grew) break;
  }
  return render(keep);
}

/**
 * 圖表的文字裁到 max 個字元以內：標題與表頭一定留，其他的先留表格列、再留描述的句子，各自先留和題幹、選項有關的，
 * 維持原來的順序。只切在列或句子的界線，省略處是 […]。
 */
export function trimFigure(text: string, question: string, max: number): string {
  if (max <= 0) return '';
  if (text.length <= max) return text;
  const lines = text.split('\n');
  const units = lines.flatMap((l, line) => (l.includes(' | ') ? [l] : (l.match(/[^。；]+[。；]*/g) ?? [l])).map((t) => ({ line, text: t })));
  const header = units.findIndex((u) => u.text.includes(' | '));
  const terms = [...new Set([...termsOf(question), ...(question.match(/\d[\d.,]*\d|\d/g) ?? [])])];
  const rank = units.map((u, i) => (i === 0 || i === header ? 1_000 : countTerms(u.text, terms) + (u.text.includes(' | ') ? 100 : 0)));
  const render = (keep: ReadonlySet<number>): string => {
    const out: string[] = [];
    let last = -1;
    for (const i of [...keep].sort((a, b) => a - b)) {
      const u = units[i];
      if (!u) continue;
      if (i > last + 1) out.push(OMITTED);
      if (i === last + 1 && last >= 0 && units[last]?.line === u.line) out.push(`${out.pop() ?? ''}${u.text}`);
      else out.push(u.text);
      last = i;
    }
    if (last < units.length - 1) out.push(OMITTED);
    return out.join('\n');
  };
  let keep = new Set<number>();
  for (const i of units.map((_, k) => k).sort((a, b) => (rank[b] ?? 0) - (rank[a] ?? 0) || a - b)) {
    const next = new Set(keep).add(i);
    if (render(next).length <= max) keep = next;
  }
  return keep.size > 0 ? render(keep) : hardCut(text, max);
}

/**
 * 裁到 max 個字元以內（一定不超過）。整篇放得下就原樣回傳；整篇題每段都留開頭；其他題先留點名的段落、
 * 有空格或被問的字的段落，再留和題幹、選項最相關的段落。段落維持原來的順序，省略處是 […]。
 */
export function trimPassage(passage: string, focus: PassageFocus, max: number): string {
  if (max <= 0) return '';
  if (passage.length <= max) return passage;
  const list = passage.split(/\n+/).filter((p) => p.trim() !== '');
  const anchors = focus.anchors.filter((a) => passage.includes(a));
  const all = anchors.length > 1 ? keepAnchors(list, anchors, max) : null;
  if (all !== null) return all;
  if (focus.whole) {
    const total = list.reduce((n, p) => n + p.length, 0);
    const room = max - list.length;
    const cut = list.map((p) => trimParagraph(p, focus, Math.floor((room * p.length) / total)));
    return hardCut(cut.join('\n'), max);
  }
  const score = list.map((p, i) => {
    const named = focus.paragraphs.includes(i + 1) || (focus.paragraphs.includes(-1) && i === list.length - 1);
    return (named ? 200 : 0) + (focus.anchors.some((a) => p.includes(a)) ? 400 : 0) + countTerms(p, focus.terms);
  });
  const best = score.indexOf(Math.max(...score));
  // 同分時離重點段落近的先（連接詞、指涉題要看前後文）。
  const order = list.map((_, i) => i).sort((a, b) => (score[b] ?? 0) - (score[a] ?? 0) || Math.abs(a - best) - Math.abs(b - best) || a - b);
  const kept = new Map<number, string>();
  const render = (m: ReadonlyMap<number, string>) => {
    const ids = [...m.keys()].sort((a, b) => a - b);
    const out: string[] = [];
    ids.forEach((id, i) => {
      if (id > (i === 0 ? 0 : (ids[i - 1] ?? 0) + 1)) out.push(OMITTED);
      out.push(m.get(id) ?? '');
    });
    if ((ids.at(-1) ?? 0) < list.length - 1) out.push(OMITTED);
    return out.join('\n');
  };
  for (const i of order) {
    const whole = new Map(kept).set(i, list[i] ?? '');
    if (render(whole).length <= max) {
      kept.set(i, list[i] ?? '');
      continue;
    }
    // 放不下整段：剩的空間夠寫一兩句才放，放完就停。
    const room = max - (kept.size === 0 ? 0 : render(kept).length) - 2 * (OMITTED.length + 1);
    if (kept.size === 0 || room >= 160) {
      const next = new Map(kept).set(i, trimParagraph(list[i] ?? '', focus, Math.max(20, room)));
      if (render(next).length <= max || kept.size === 0) kept.set(i, next.get(i) ?? '');
    }
    break;
  }
  return hardCut(render(kept), max);
}
