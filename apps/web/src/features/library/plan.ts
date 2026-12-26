/**
 * 國文專區首頁的「接著讀」（純函式）：接著上次的文章讀、同一篇做幾題、學幾張新的字詞卡。
 * 這裡不是每天的清單，也不列到期的卡；到期的在「今天的複習」（docs/design/one-study.md §1.5）。
 */
import type { LibraryIndex } from './data';
import { CARD_KINDS, recordPath } from './kinds';
import { shortRun } from './quiz';
import { classicalMinutes, dayEnd, dayOf, learnedCards, modernMinutes, newCards, type LibraryState } from './store';

export interface Step {
  to: string;
  title: string;
  note?: string;
  minutes: number;
}
export type PlanIndex = Pick<LibraryIndex, 'core' | 'modern' | 'kinds'>;
export interface ReadingPlan {
  /** 要讀的那一段；started：不是第一次讀。 */
  read: (Step & { started: boolean }) | null;
  /** 「做幾題」做到一半的那一份。 */
  half: Step | null;
  /** 最近讀的那一篇的題目；還沒讀過就是要讀的那一篇。那一篇有做到一半的，就只列做到一半的。 */
  quiz: Step | null;
  /** 今天學過了、或全部學完了，就沒有這一列。 */
  cards: Step | null;
}

const paras = (from: number, to: number): string => (from === to ? `第 ${from} 段` : `第 ${from}–${to} 段`);

function cardStep(s: LibraryState, index: PlanIndex): Step | null {
  if (dayOf(s).cards) return null;
  const left = index.kinds.reduce((n, k) => n + (CARD_KINDS.some((c) => c === k.kind) ? Math.max(0, k.records - learnedCards(s, k.kind as (typeof CARD_KINDS)[number])) : 0), 0);
  const fresh = newCards(s, left);
  return fresh === 0 ? null : { to: '/zh/cards', title: `學 ${fresh} 張新的字詞卡`, minutes: Math.max(1, Math.ceil((fresh * 20) / 60)) };
}

/** 接著上次讀到的，沒有就從第一篇還沒讀完的開始；全部讀完就從頭。 */
function nextText<T extends { id: string }>(s: LibraryState, list: readonly T[]): T | undefined {
  const open = list.filter((c) => !s.read[c.id]?.done);
  return [...open].sort((a, b) => (s.read[b.id]?.at ?? 0) - (s.read[a.id]?.at ?? 0))[0] ?? list[0];
}

function readStep(s: LibraryState, index: PlanIndex): { id: string; title: string; step: ReadingPlan['read'] & object } | null {
  const started = Object.keys(s.read).length > 0;
  const day = dayOf(s).read;
  // 這一次的份還沒讀完：不管是哪一類的文章，都先接著它。
  if (day && day.to < day.end) {
    const core = index.core.find((c) => c.id === day.id);
    return { id: day.id, title: day.title, step: { to: `${recordPath(day.id)}?p=${day.to + 1}`, title: `〈${day.title}〉${paras(day.to + 1, day.end)}`, minutes: core ? classicalMinutes(core.chars, day.to + 1, day.end) : 5, started } };
  }
  const m = s.style === 'modern' ? nextText(s, index.modern) : undefined;
  if (m) return { id: m.id, title: m.title, step: { to: recordPath(m.id), title: `〈${m.title}〉`, minutes: modernMinutes(m.chars), started } };
  const t = nextText(s, index.core);
  if (!t) return null;
  const read = s.read[t.id];
  const from = read && !read.done ? Math.min(t.chars.length, read.para + 1) : 1;
  const to = dayEnd(t.chars, from);
  return { id: t.id, title: t.title, step: { to: `${recordPath(t.id)}?p=${from}`, title: `〈${t.title}〉${paras(from, to)}`, minutes: classicalMinutes(t.chars, from, to), started } };
}

/** 做到一半的「做幾題」：哪一篇、還有幾題。 */
export interface HalfRun {
  id: string;
  title: string;
  left: number;
}
const quizPath = (id: string): string => `${recordPath(id)}?tab=quiz&n=3`;
const quizMinutes = (n: number): number => Math.max(2, Math.ceil((n * 5) / 3));

/** 推薦選文知道每一題考第幾段，照讀過的段落寫幾題；會考到還沒讀的就寫出來。其他文章打開練習才知道題目。 */
function quizStep(s: LibraryState, index: PlanIndex, text: { id: string; title: string }): Step | null {
  const read = s.read[text.id];
  const again = dayOf(s).quiz ? '再' : '';
  const core = index.core.find((c) => c.id === text.id);
  const step = (what: string, n: number, warn: string): Step => ({ to: quizPath(text.id), title: `${again}${what}`, note: `〈${text.title}〉${warn}`, minutes: quizMinutes(n) });
  if (!core) return read && !read.done ? step('做練習', 3, '，可能考到還沒讀的段落') : step('做 3 題', 3, read ? '' : '，讀完再做');
  const { refs, ahead } = shortRun(core.asks.map(([key, para]) => ({ ref: `lib:${text.id}.${key}`, para })), s.seen, read?.done ? Infinity : (read?.para ?? 0), 3);
  return refs.length === 0 ? null : step(`做 ${refs.length} 題`, refs.length, !ahead ? '' : read ? '，會考到還沒讀的段落' : '，讀完再做');
}

export function readingPlan(s: LibraryState, index: PlanIndex, half: HalfRun | null = null): ReadingPlan {
  const read = readStep(s, index);
  // 今天讀過就用今天那一篇，題目才會是剛讀到的；不然是正要讀的那一篇。
  const text = dayOf(s).read ?? read;
  return {
    read: read?.step ?? null,
    half: half && { to: quizPath(half.id), title: `接著做，還有 ${half.left} 題`, note: `〈${half.title}〉`, minutes: quizMinutes(half.left) },
    quiz: text && text.id !== half?.id ? quizStep(s, index, text) : null,
    cards: cardStep(s, index),
  };
}
