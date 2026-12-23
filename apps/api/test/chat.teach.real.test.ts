/**
 * 聊天教學（真實題庫）：用 `npm run build:data -w @gsat/web` 的輸出跑整個流程。還沒建置資料時整組略過（apps/api 的測試不依賴前端建置）。
 * 四十多句真實的問法：檢查挑到的題目真的符合要求，不固定是哪幾題（題庫每天會變）。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ChatSubject, TeachIndexEntry } from '@gsat/shared';
import { describe, expect, it } from 'vitest';
import { createSiteData } from '../src/assist/siteData';
import { TEACH_BLOCK_MAX_TOKENS, estimateTokens, loadCandidate, prepareTeach, teachBlock } from '../src/chat/teach';
import { plainMarks } from '../src/chat/teach/passage';
import { lemmaCandidates } from '../src/chat/teach/words';

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'public');
const NOW = Date.now();
const siteData = createSiteData({
  origin: 'https://site.test',
  cache: new Map(),
  fetchImpl: async (input) => {
    const file = path.join(PUBLIC, new URL(String(input)).pathname);
    return existsSync(file) ? new Response(readFileSync(file)) : new Response('', { status: 404 });
  },
});

type Check = (e: TeachIndexEntry) => boolean;
const has =
  (...codes: string[]): Check =>
  (e) =>
    codes.some((c) => (e.k as string[]).includes(c));
const word =
  (...words: string[]): Check =>
  (e) =>
    e.w.some((w) => words.some((x) => w === x || w.split(' ').includes(x)));
const section =
  (s: string): Check =>
  (e) =>
    e.s === s;

/** 問法、每個候選都要符合的條件（null＝不該有候選）、前面的對話、科目。 */
const QUESTIONS: Array<[string, Check | null, string[]?, ChatSubject?]> = [
  ['affect 跟 effect 差在哪？', word('affect', 'effect')],
  ['出一題詞彙題考我', section('vocabulary')],
  ['分詞構句我一直不會，可以教我嗎', has('gp:participle')],
  ['關係代名詞 which 和 that 怎麼分', has('gp:relative_clause')],
  ['給我一題閱讀的推論題', has('it:inference')],
  ['再來一題', has('it:inference'), ['給我一題閱讀的推論題']],
  ['太難了，換簡單一點的', section('cloze'), ['出一題克漏字']],
  ['exacerbate 是什麼意思', word('exacerbate')],
  ['however 跟 therefore 怎麼用', word('however', 'therefore')],
  ['我想練轉折詞', has('tp:connective')],
  ['閱讀測驗都寫不完怎麼辦', null],
  ['今天天氣好好喔', null],
  ['假設語氣的考題有哪些', has('gp:subjunctive', 'gp:conditional')],
  ['主旨題怎麼判斷', has('it:main_idea')],
  ['有沒有考 look 開頭片語的題目', word('look')],
  ['quiz me on collocations', has('tp:collocation')],
  ['What does "sedentary" mean?', word('sedentary')],
  ['給我一題很難的單字題', section('vocabulary')],
  ['篇章結構出一題給我', null],
  ['作文裡怎麼用 on the other hand', word('on the other hand')],
  ['倒裝句拿真題舉例', has('gp:inversion')],
  ['字義推測要怎麼猜，出題給我練', has('it:vocab_in_context')],
  ['三角函數怎麼算', null, [], 'math'],
  ['頂標程度的閱讀題', section('reading')],
  ['commit 後面接 to V 還是 Ving', has('gp:infinitive_gerund')],
  ['spend 跟 cost 的差別，出題考我', word('spend', 'cost')],
  ['which 和 that 的分別，考我一題', word('which', 'that')],
  ['我特別想練習閱讀', section('reading')],
  ['我特別想練習詞彙題', section('vocabulary')],
  ['給我 115 年的詞彙題', (e) => e.s === 'vocabulary' && e.y === 115],
  ['113 年學測詞彙題 出一題', (e) => e.s === 'vocabulary' && e.r.startsWith('exam:gsat-113')],
  ['出一題 113 學測閱讀', (e) => e.s === 'reading' && e.r.startsWith('exam:gsat-113')],
  ['再來一題', (e) => e.s === 'vocabulary' && e.y === 113, ['113 年學測詞彙題 出一題']],
  ['115 學測第 1 題', (e) => e.r === 'exam:gsat-115#1'],
  ['take place 和 happen 差在哪', word('take place', 'happen')],
  ['has been 跟 had been 怎麼分', has('gp:tense')],
  ['good 的比較級', has('gp:comparison')],
  ['make 使役動詞後面接什麼', has('gp:causative')],
  ['remember to V 跟 remember Ving', has('gp:infinitive_gerund')],
  ['stop to V 跟 stop Ving 差別', has('gp:infinitive_gerund')],
  ['misled 是什麼意思', word('mislead')],
  ['woven 意思', word('weave')],
  ['bigger 怎麼用', word('big')],
];

describe.skipIf(!existsSync(path.join(PUBLIC, 'data', 'teach', 'english.json')))('聊天教學（真實題庫）', () => {
  it.each(QUESTIONS.map(([text, check, history = [], subject = 'english']) => ({ text, check, history, subject })))('$text', async ({ text, check, history, subject }) => {
    const byRef = new Map((await siteData.teachIndex()).entries.map((e) => [e.r as string, e]));
    for (const seed of [1, 2, 3]) {
      const r = await prepareTeach(siteData, { text, history: history.map((t) => ({ text: t })), subject, seed, nowMs: NOW });
      expect(estimateTokens(r.block)).toBeLessThanOrEqual(TEACH_BLOCK_MAX_TOKENS);
      if (check === null) {
        expect(r.candidates).toEqual([]);
        continue;
      }
      expect(r.candidates.length).toBeGreaterThan(0);
      for (const c of r.candidates) {
        expect(check(byRef.get(c.ref)!), `${c.ref} ${c.stem}`).toBe(true);
        expect(r.block).toContain(`id: ${c.ref}`);
      }
    }
  });

  it.each([
    ['為什麼 113 學測詞彙題第 7 題的答案是 credit', 'exam:gsat-113#7'],
    ['113 學測閱讀第 7 題怎麼解', 'exam:gsat-113#7'],
    ['115 學測第 1 題答案是什麼', 'exam:gsat-115#1'],
    ['115 學測第 1 題我選 A，對嗎', 'exam:gsat-115#1'],
  ])('點名要講解的歷屆題：附題目與答案，不當成練習題：%s', async (text, ref) => {
    const r = await prepareTeach(siteData, { text, history: [], subject: 'english', seed: 1, nowMs: NOW });
    expect(r.about).toMatchObject({ item: { ref }, choice: null, named: true });
    expect(r.candidates).toEqual([]);
    expect(r.block).toContain(`Answer key: (${r.about!.item.answer})`);
    expect(r.block).toContain('Result: not recorded');
    expect(r.block).not.toContain('practice_candidates');
    expect(r.block).not.toMatch(/do not state it|has not answered/);
  });

  it('只是裝飾的圖不附描述；作答要看的圖照附', async () => {
    const plain = (await loadCandidate(siteData, 'exam:gsat-113#47', { nowMs: NOW }))?.figure_text ?? null;
    expect(plain).toBeNull();
    const all = await Promise.all((await siteData.teachIndex()).entries.filter((e) => e.r.startsWith('exam:')).map((e) => loadCandidate(siteData, e.r, { nowMs: NOW })));
    const figures = all.flatMap((c) => (c?.figure_text ? [c.figure_text] : []));
    expect(figures.length).toBeGreaterThan(10);
    // 有表格列的（選文配圖也整理成表格）仍然保留。
    for (const f of figures.filter((x) => /不需依圖作答|僅為裝飾/.test(x))) expect(f).toContain(' | ');
  });

  it('索引裡的每一題都讀得到，內容和索引一致', async () => {
    const { entries } = await siteData.teachIndex();
    const bad: string[] = [];
    for (const e of entries) {
      const c = await loadCandidate(siteData, e.r, { nowMs: NOW });
      if (!c || c.section !== e.s || c.rate !== e.p || c.tier !== e.t || c.year !== e.y || [...c.skills].sort().join() !== [...e.k].sort().join() || (c.passage?.length ?? 0) > 2_400) bad.push(e.r);
    }
    expect(bad).toEqual([]);
  }, 60_000);

  const DATA = path.join(PUBLIC, 'data');
  const readJson = (file: string) => JSON.parse(readFileSync(path.join(DATA, file), 'utf8'));
  /** 本站題庫的閱讀題與解析引用的原文（evidence）。 */
  const cited = () =>
    readdirSync(path.join(DATA, 'bank', 'groups')).flatMap((name) => {
      const g = readJson(`bank/groups/${name}`);
      if (g.section_type !== 'reading' || g.source) return [];
      const texts = [g.group.passage, ...(g.group.passage_parts ?? []).map((p: any) => p.text)].filter(Boolean).map(plainMarks).join('\n');
      const rows: string[] = (g.group.figures ?? []).flatMap((f: any) => (f.rows ?? []).map((r: string[]) => r.join(' | ')));
      return g.group.questions.filter((q: any) => q.mode === 'single_choice').map((q: any) => ({ ref: `bank:${g.uid}@${g.version}#${q.no}`, evidence: (g.annotations.explanations.items[q.label]?.evidence ?? []).map(plainMarks) as string[], texts, rows, figures: g.group.figures ?? [] }));
    });

  it('正在問的題目：表格每一列、圖的描述、引用的原文都在區塊裡，附上候選時也一樣', async () => {
    const items = cited();
    const extra = (await Promise.all(items.slice(0, 60).filter((_, i) => i % 20 === 0).map((x) => loadCandidate(siteData, x.ref, { nowMs: NOW })))).filter((c) => c !== null);
    expect(extra).toHaveLength(3);
    const lost: string[] = [];
    let kept = 0;
    let checked = 0;
    for (const x of items) {
      const item = await loadCandidate(siteData, x.ref, { nowMs: NOW });
      if (!item) continue;
      const { text, candidates } = teachBlock(extra, [], { item, choice: null });
      expect(estimateTokens(text)).toBeLessThanOrEqual(TEACH_BLOCK_MAX_TOKENS);
      kept += candidates.length;
      const about = text.slice(text.indexOf('<question>'), text.indexOf('</question>'));
      const need = [...x.evidence.filter((e: string) => x.texts.includes(e)), ...x.rows, ...x.figures.filter((f: any) => f.question_no == null || f.question_no === item.no).map((f: any) => f.description).filter(Boolean)];
      checked += need.length;
      for (const n of need) if (!about.includes(n)) lost.push(`${x.ref}: ${n.slice(0, 60)}`);
    }
    expect(checked).toBeGreaterThan(500);
    expect(kept).toBeGreaterThan(items.length);
    expect(lost).toEqual([]);
  }, 60_000);

  it('插入句題：每個位置記號都在', async () => {
    const insert = await loadCandidate(siteData, 'bank:pb.rd.589c99@1#3', { nowMs: NOW });
    if (insert) for (const mark of ['❶', '❷', '❸', '❹']) expect(insert.passage).toContain(mark);
  });

  it('字表的每個變化形、每題的正確選項都找得回原形', async () => {
    const missed: string[] = [];
    for (const name of readdirSync(path.join(DATA, 'vocab')).filter((n) => /^L\d/.test(n))) {
      for (const e of readJson(`vocab/${name}`).entries) {
        for (const form of Object.values((e.forms ?? {}) as Record<string, string>)) {
          if (!lemmaCandidates(form).includes(e.word.toLowerCase()) && !['ups', 'stranger', 'cleaner', 'flatter'].includes(form.toLowerCase())) missed.push(`${form} → ${e.word}`);
        }
      }
    }
    for (const e of (await siteData.teachIndex()).entries) {
      if (e.s === 'reading' || !e.w[0]) continue;
      const c = await loadCandidate(siteData, e.r, { nowMs: NOW });
      const raw = c?.options[c.answer]?.replace(/\*\*/g, '').replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '') ?? '';
      if (!lemmaCandidates(raw).includes(e.w[0])) missed.push(`${e.r}: ${raw} → ${e.w[0]}`);
    }
    expect(missed).toEqual([]);
  }, 60_000);
});
