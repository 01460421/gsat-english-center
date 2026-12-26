// @vitest-environment node
/**
 * 真的內容（data/subjects）轉出來的單元資料：12 科 162 個單元都在、寫好的真的齊全、標準答案自己會判對、
 * 公式排得出來、文字沒有殘留記號、檔案大小。GSAT_SUBJECTS_DIR 可以指到還沒合併的內容。
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import katex from 'katex';
import { beforeAll, describe, expect, it } from 'vitest';
import { readUnpublish } from '../../../../packages/shared/scripts/bank-select.mjs';
import { isExamKey, tutorHintLeaks, type TutorItem, type TutorUnitBank } from '@gsat/shared';
import { toUnitBank, type BankUnits, type PaperUnits, type TopicUnits, type UnitBank, type UnitIndex, type UnitMore, type UnitReview } from '../../src/data/units';
import { examOfKey } from '../../src/features/study/examKey';
import { allItems } from '../../src/features/review/pick';
import { gradeItem } from '../../src/features/review/grade';
import { markersIn, parseBlocks, type Inline } from '../../src/features/review/text';
import { buildBankData } from './bank-data.mjs';
import { hintSha } from './tutor-data.mjs';
import { buildUnitsData, UNIT_BUDGETS } from './units-data.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const DATA = path.join(REPO, 'data');
const SUBJECTS = process.env['GSAT_SUBJECTS_DIR'] ?? path.join(DATA, 'subjects');

let files: Map<string, unknown>;
let built: ReturnType<typeof buildUnitsData>;
/** 單元頁練習用的樣子（和網站載入時同一個轉換）。 */
let banks: (readonly [string, UnitBank])[];
/** 全部 TutorItem。 */
let source: TutorItem[];
let index: UnitIndex;
const all = <T>(name: string) => [...files].filter(([f]) => f.endsWith(`/${name}`)).map(([f, v]) => [f, v as T] as const);

beforeAll(() => {
  const unpublished = readUnpublish(path.join(DATA, 'unpublish.jsonl'), { repoRoot: REPO });
  const bank = buildBankData(path.join(DATA, 'bank', 'v1'), { unpublished, repoRoot: REPO });
  built = buildUnitsData({ subjectsDir: SUBJECTS, examsDir: path.join(DATA, 'exams'), foundationDir: path.join(DATA, 'foundation'), practice: bank.groups });
  files = built.files;
  index = files.get('units/index.json') as UnitIndex;
  const raw = all<TutorUnitBank>('bank.json');
  banks = raw.map(([f, b]) => [f, toUnitBank(b.items, b.solved)] as const);
  source = raw.flatMap(([, b]) => b.items);
}, 300_000);

/** 檔案裡所有字串，連同它的欄位名。 */
function* strings(v: unknown, key = ''): Generator<[string, string]> {
  if (typeof v === 'string') yield [key, v];
  else if (Array.isArray(v)) for (const x of v) yield* strings(x, key);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) yield* strings(x, k);
}
const NOT_TEXT = new Set(['file', 'id', 'skill', 'skills', 'key', 'tier', 'type', 'rev', 'origin', 'subject', 'unit', 'template', 'cells', 'accepted', 'formula', 'alt', 'to']);

describe('清單', () => {
  it('12 科、162 個單元全部列出，沒有因為沒寫就消失', () => {
    expect(index.count).toMatchObject({ units: 162, none: 0 });
    expect(index.subjects).toHaveLength(12);
    expect(index.subjects.reduce((n, s) => n + s.units.filter((u) => !u.home).length, 0)).toBe(index.count.units);
    for (const s of index.subjects) {
      const src = JSON.parse(readFileSync(path.join(SUBJECTS, s.code, 'units.json'), 'utf8')) as { units: { code: string }[] };
      expect(new Set(s.units.filter((u) => !u.home).map((u) => u.code))).toEqual(new Set(src.units.map((u) => u.code)));
    }
  });

  it('清單寫的狀態和檔案一致', () => {
    for (const s of index.subjects) {
      for (const u of s.units) {
        const ref = `${u.home ?? s.code}/${u.code}`;
        const r = files.get(`units/${ref}/review.json`) as UnitReview | undefined;
        expect(r !== undefined, ref).toBe(u.state !== 'none');
        const bank = files.get(`units/${ref}/bank.json`) as TutorUnitBank;
        expect(bank.items.length, ref).toBe(u.items);
        expect((['basic', 'advanced', 'top'] as const).map((t) => bank.items.filter((i) => i.tier === t && i.mode !== 'self').length), ref).toEqual(u.bank);
        const more = files.get(`units/${s.code}/${u.code}/more.json`) as UnitMore;
        expect(more.exams.length, ref).toBe(u.exams);
        expect(more.exams.filter((e) => e.year >= 111).length, ref).toBe(u.exam_count);
        for (const part of [r!.key_points, r!.examples, r!.self_check]) expect(part.length, ref).toBeGreaterThan(0);
        expect(u.missing === undefined, ref).toBe(u.state === 'full');
        for (const b of u.before) expect(files.has(`units/${b}/review.json`), `${ref} 先會 ${b}`).toBe(true);
      }
    }
    // 題庫不夠的要標出來。
    expect(index.subjects.flatMap((s) => s.units.filter((u) => u.state === 'partial').map((u) => `${s.code}/${u.code}`))).toEqual(['en/sentence', 'en/clauses', 'en/nonfinite', 'en/comparison_subjunctive']);
  });
});

describe('題庫', () => {
  it('轉成練習用的樣子再組回去：代號、答案、題組、難度、順序都和原本一樣', () => {
    expect(source.length).toBeGreaterThan(8000);
    expect(source.length).toBe(index.count.items);
    const passages = new Set<string>();
    for (const [f, bank] of banks) {
      const items = (files.get(f) as TutorUnitBank).items;
      const back = allItems(bank);
      expect(back.map((p) => p.ref), f).toEqual(items.map((i) => i.ref));
      back.forEach(({ group, item }, n) => {
        const it = items[n]!;
        const answer = item.type === 'fill' ? item.fill!.cells : item.type === 'short' ? item.accepted! : item.type === 'constructed' ? [item.model_answer!, ...item.self_check!] : item.answer!;
        expect({ answer, tier: group.tier, passage: group.stem, figures: group.figures, tables: group.tables, stem: item.stem, template: item.fill?.template, options: item.options?.map(({ key, text }) => ({ key, text })) ?? [], rev: item.rev }, it.ref)
          .toEqual({ answer: [it.answer].flat(), tier: it.tier, passage: it.passage, figures: it.figures, tables: it.tables, stem: it.stem, template: it.template, options: it.options, rev: it.rev });
        expect(item.options?.every((o) => (o.why ?? '') === (it.option_notes[o.key] ?? '')) ?? true, it.ref).toBe(true);
      });
      for (const g of bank.groups) {
        const refs = back.filter((p) => p.group === g).map((p) => p.ref);
        const same = new Set(items.filter((i) => refs.includes(i.ref)).map((i) => i.group));
        expect(same.size, `${f} ${g.key}`).toBe(1);
        const [name] = same;
        if (name) {
          expect(items.filter((i) => i.group === name).map((i) => i.ref), `${f} ${g.key}`).toEqual(refs);
          passages.add(`${f} ${name}`);
        }
      }
    }
    expect(passages.size).toBeGreaterThan(100);
  }, 120_000);

  it('沒有一條沒通過洩漏檢查的提示被發布', () => {
    const review = JSON.parse(readFileSync(path.join(SUBJECTS, 'hint-review.json'), 'utf8')) as { entries: { ref: string; layer: number; sha: string; verdict: string }[] };
    const passed = new Set(review.entries.filter((e) => e.verdict === 'ok').map((e) => `${e.ref} ${e.layer} ${e.sha}`));
    const leaked = new Set(review.entries.filter((e) => e.verdict === 'leak').map((e) => `${e.ref} ${e.layer} ${e.sha}`));
    const bad = source.flatMap((it) => it.hints.flatMap((h, i) => {
      const key = `${it.ref} ${i + 1} ${hintSha(h)}`;
      return leaked.has(key) || (it.mode !== 'self' && tutorHintLeaks(h, it).length > 0 && !passed.has(key)) ? [key] : [];
    }));
    expect(bad).toEqual([]);
    expect(source.filter((i) => i.hints.length > 0).length).toBeGreaterThan(5000);
  });

  it('英文題的錢字號都寫成 錢字號跳脫，兩個金額中間的字不會變成公式', () => {
    const priced = source.filter((i) => i.unit.subject === 'en' && /\$/.test(`${i.passage ?? ''}${i.stem}${i.options.map((o) => o.text).join('')}`));
    expect(priced.length).toBeGreaterThanOrEqual(10);
    const math = (s: string) => parseBlocks(s).some((b) => b.kind === 'line' && JSON.stringify(b.children).includes('"math"'));
    expect(priced.filter((i) => [i.passage ?? '', i.stem, ...i.options.map((o) => o.text)].some(math)).map((i) => i.ref)).toEqual([]);
  });

  it('標準答案自己會判對；選擇題的選項有理由；題號不重複', () => {
    const wrong: string[] = [];
    let noReason = 0;
    let options = 0;
    for (const [f, bank] of banks) {
      for (const g of bank.groups) {
        expect(new Set(g.items.map((i) => i.no)).size, `${f} ${g.key}`).toBe(g.items.length);
        for (const i of g.items) {
          if (i.type === 'constructed') continue;
          const answer = i.type === 'fill' ? i.fill!.cells : i.type === 'short' ? [i.accepted![0]!] : i.answer!;
          if (gradeItem(i, answer).outcome !== 'right') wrong.push(`${f} ${g.key}#${i.no}`);
          options += i.options?.length ?? 0;
          noReason += (i.options ?? []).filter((o) => !o.why).length;
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(noReason / options).toBeLessThan(0.05);
  });

  it('重解狀態不超過有的題組', () => {
    for (const [f, bank] of banks) {
      expect(bank.solved.total, f).toBe(bank.groups.length);
      const keys = new Set(bank.groups.map((g) => g.key));
      expect(bank.solved.groups.every((k) => keys.has(k)), f).toBe(true);
    }
  });

  /** 題目或圖改過、還沒重新獨立作答的題組：頁面不可以寫核對過。重新作答並記錄之後從這裡拿掉。 */
  const AWAITING: string[] = [];
  it('頁面寫「另一次獨立作答」的題組數，等於紀錄裡結果一致的題組數', () => {
    const recorded = index.subjects.flatMap((s) => {
      const dir = path.join(SUBJECTS, s.code, 'runs');
      if (!existsSync(dir)) return [];
      return readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => {
        const run = JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as { records?: { gate: string; independent: boolean; result: string; group: string }[] };
        return [...new Set((run.records ?? []).filter((r) => r.gate === 'solve' && r.independent && r.result === 'agree').map((r) => `${s.code}/${f}/${r.group}`))];
      });
    });
    for (const at of AWAITING) {
      const [subject, unit, group] = at.replace('.json', '').split('/') as [string, string, string];
      expect(banks.find(([f]) => f === `units/${subject}/${unit}/bank.json`)![1].solved.groups, at).not.toContain(group);
    }
    expect(banks.reduce((n, [, b]) => n + b.solved.groups.length, 0)).toBe(recorded.filter((r) => !AWAITING.includes(r)).length);
    expect(recorded.length).toBeGreaterThan(5000);
  });

  it('英文的起步短題加在轉來的題後面，兩邊都在', () => {
    for (const u of ['word_forms', 'reading_main', 'reading_detail']) {
      const { groups } = banks.find(([f]) => f === `units/en/${u}/bank.json`)![1];
      expect(groups.some((g) => g.origin), u).toBe(true);
      expect(groups.some((g) => !g.origin && /^s\d+$/.test(g.key)), u).toBe(true);
    }
  });

  it('單獨抽到題組後面的一題，題目提到的圖表也看得到', () => {
    const bad: string[] = [];
    for (const [f, bank] of banks)
      for (const g of bank.groups) {
        if (g.origin || g.figures.length + g.tables.length === 0) continue;
        g.items.forEach((item, i) => {
          // 頁面會畫：題文裡的、這一題與前面小題裡的、沒標位置的。只有「後面小題才標」的不畫。
          const later = markersIn(g.items.slice(i + 1).map((x) => x.stem));
          const seen = markersIn([g.stem, ...g.items.slice(0, i + 1).map((x) => x.stem)]);
          const total = g.figures.length + g.tables.length;
          const visible = total - [...later].filter((k) => !seen.has(k)).length;
          if (visible === 0 && /[上下附]圖|[上下附]表|圖中|表中/.test(`${g.stem ?? ''}${item.stem}`)) bad.push(`${f} ${g.key}#${item.no}`);
        });
      }
    expect(bad).toEqual([]);
  });
});

describe('文字', () => {
  it('公式都排得出來，沒有殘留的記號', () => {
    const bad: string[] = [];
    const seen = new Set<string>();
    const tex = (f: string, t: string) => {
      if (seen.has(t)) return;
      seen.add(t);
      try {
        katex.renderToString(t, { throwOnError: true, strict: false });
      } catch (err) {
        bad.push(`${f} ${t}：${String(err).slice(0, 80)}`);
      }
    };
    const walk = (f: string, list: readonly Inline[]) => {
      for (const n of list) {
        if (n.kind === 'math') tex(f, n.tex);
        else if (n.kind === 'b' || n.kind === 'u') walk(f, n.children);
        else if (n.kind === 'text' && !f.startsWith('units/en/') && /\$|\*\*|\[\[|\\[a-z]|<\/?(?:b|u|i|br|sub|sup)>/.test(n.text)) bad.push(`${f} ${n.text.slice(0, 60)}`);
      }
    };
    const lines = (s: string) => parseBlocks(s).flatMap((b) => (b.kind === 'line' ? b.children : []));
    for (const [f, body] of [...banks, ...all('review.json'), ...all('more.json')]) {
      for (const [key, s] of strings(body)) {
        if (key === 'formula') walk(f, lines(s.includes('$') ? s : `$${s}$`));
        else if (key === 'template') tex(f, s);
        else if (!NOT_TEXT.has(key)) walk(f, lines(s));
      }
    }
    expect(bad.slice(0, 20)).toEqual([]);
  }, 300_000);

  it('每張圖都有說明；學生看得到的文字沒有官方考試單位與廠商名稱', () => {
    const bad: string[] = [];
    for (const [f, body] of files) {
      for (const [key, s] of strings(body)) {
        if (key === 'alt' && s.trim().length < 4) bad.push(`${f} 圖沒有說明`);
        // 英文題庫的文章本來就會提到這些公司的歷史，那是文章內容。
        if (key !== 'rev' && !/^units\/en\/.*bank/.test(f) && /大考中心|CEEC|Claude|Anthropic|OpenAI|ChatGPT|Gemini/i.test(s)) bad.push(`${f} ${s.slice(0, 60)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('歷屆試題、題庫練習 → 單元', () => {
  it('每份卷子一份對照：代號合法、單元都存在、國綜與 101 年起的舊卷都有', () => {
    const units = new Set(index.subjects.flatMap((s) => s.units.map((u) => `${u.home ?? s.code}/${u.code}`)));
    const papers = [...files].filter(([f]) => f.startsWith('units/by-paper/')).map(([, v]) => v as PaperUnits);
    expect(papers.map((p) => p.paper).sort()).toEqual(built.papers.map((p) => p.paper).sort());
    for (const p of papers)
      for (const [label, refs] of Object.entries(p.units)) {
        expect(isExamKey(`${p.paper}#${label}`), `${p.paper}#${label}`).toBe(true);
        expect(refs.length > 0 && refs.every((r) => units.has(r)), `${p.paper}#${label} ${refs.join()}`).toBe(true);
      }
    for (const id of ['gsat-chinese-115', 'gsat-chinese-111', 'gsat-math-101', 'ast-phy-101', 'ast-chem-110', 'ast-bio-109r', 'ast-mathb-105']) expect(Object.keys(papers.find((p) => p.paper === id)?.units ?? {}).length, id).toBeGreaterThan(0);
    // 101 學年度起對不到單元的題要很少；增加時先看 build:data 印的清單。
    const recent = built.papers.filter((p) => Number(/-(\d{3})/.exec(p.paper)?.[1] ?? 0) >= 101);
    expect(recent.reduce((n, p) => n + p.unmapped.length, 0)).toBeLessThanOrEqual(10);
    for (const p of built.papers) expect(p.mapped + p.out + p.unmapped.length, p.paper).toBe(p.total);
  });

  it('跨時代的主題標籤逐題改過：清代、日治、戰後的題在自己的單元', () => {
    const of = (paper: string, label: string) => (files.get(`units/by-paper/${paper}.json`) as PaperUnits).units[label];
    expect(of('gsat-social-111', '26')).toContain('so/his03'); // 1830 年代北臺灣的物產
    expect(of('gsat-social-112', '30')).toContain('so/his02'); // 1900 年土地調查
    expect(of('gsat-social-113', '38')).toContain('so/his08'); // 1988 年農民抗議
    expect(of('gsat-social-113', '38')).not.toContain('so/his02');
  });

  it('歷屆題的每一個主題：主題頁的單元連結和對照表、那個主題的題目一致', () => {
    interface Map1 {
      exams: Record<string, Record<string, string[]>>;
      questions: Record<string, Record<string, string[]>>;
    }
    const map = JSON.parse(readFileSync(path.join(SUBJECTS, 'unit-map.json'), 'utf8')) as Map1;
    const { topics } = files.get('units/by-topic.json') as TopicUnits;
    const refs = new Map(index.subjects.map((s) => [s.code, new Map(s.units.map((u) => [u.code, `${u.home ?? s.code}/${u.code}`]))]));
    const papers = [...files].filter(([f]) => f.startsWith('units/by-paper/')).map(([, v]) => v as PaperUnits);
    let count = 0;
    for (const [subject, tags] of Object.entries(map.exams))
      for (const [tag, codes] of Object.entries(tags)) {
        const got = topics[subject]?.[tag] ?? [];
        // 只能是對照表寫的，或某一題另外改寫過的。
        const allowed = new Set([...codes, ...Object.values(map.questions).flatMap((q) => q[tag] ?? [])].map((c) => refs.get(subject)?.get(c)));
        expect(got.every((r) => allowed.has(r)), `${subject} ${tag}：${got.join()}`).toBe(true);
        if (codes.length > 0) expect(got.length, `${subject} ${tag}`).toBeGreaterThan(0);
        // 主題裡任何一題記到的單元，主題頁都有連結。
        const own = new Set(refs.get(subject)?.values());
        const seen = new Set(papers.flatMap((p) => Object.entries(p.topics ?? {}).flatMap(([label, list]) => list.flatMap((t, i) => (t === tag && own.has(p.units[label]![i]!) ? [p.units[label]![i]!] : [])))));
        const mine = subject === 'so' || subject === 'zh' ? [...seen] : [...seen].filter((r) => codes.some((c) => refs.get(subject)?.get(c) === r));
        expect(mine.filter((r) => !got.includes(r)), `${subject} ${tag}`).toEqual([]);
        count += 1;
      }
    expect(count).toBeGreaterThan(300);
    for (const p of papers) {
      expect(p.topics === undefined, p.paper).toBe(Object.values(p.units).every((l) => l.every((u) => u.startsWith('en/'))));
      for (const [label, list] of Object.entries(p.topics ?? {})) expect([list.length, list.every(Boolean)], `${p.paper}#${label}`).toEqual([p.units[label]?.length, true]);
    }
  });

  it('單元列的歷屆題和對照一致', () => {
    for (const s of index.subjects)
      for (const u of s.units)
        for (const e of (files.get(`units/${s.code}/${u.code}/more.json`) as UnitMore).exams) {
          const [paper = '', label = ''] = e.key.split('#');
          expect((files.get(`units/by-paper/${paper}.json`) as PaperUnits).units[label], e.key).toContain(`${u.home ?? s.code}/${u.code}`);
        }
  });

  it('英文題庫的每一題都查得到單元', () => {
    const { groups } = files.get('units/by-bank.json') as BankUnits;
    const items = source.filter((i) => i.ref.startsWith('bank:'));
    for (const i of items) {
      const [group = '', no = ''] = i.ref.slice('bank:'.length).split('#');
      expect(groups[group]?.[no], i.ref).toContain(i.unit.unit);
    }
    expect(items.length).toBeGreaterThan(500);
  });
});

it('圖只有一份，都放在 units/figures/', () => {
  const used = new Set([...files.values()].flatMap((v) => [...strings(v)].filter(([k]) => k === 'file').map(([, s]) => s)));
  expect([...used].sort()).toEqual([...built.assets.keys()].sort());
  expect([...used].every((f) => f.startsWith('units/figures/'))).toBe(true);
  expect(new Set(built.assets.values()).size).toBe(built.assets.size);
});

it('檔案大小都在上限內（建置也會擋）', () => {
  const size = (v: unknown) => gzipSync(JSON.stringify(v), { level: 9 }).length;
  const max = (pick: (f: string) => boolean) => Math.max(...[...files].filter(([f]) => pick(f)).map(([, v]) => size(v)));
  expect(max((f) => f === 'units/index.json')).toBeLessThanOrEqual(UNIT_BUDGETS.index);
  expect(max((f) => f === 'units/terms.json')).toBeLessThanOrEqual(UNIT_BUDGETS.terms);
  expect(max((f) => f === 'units/by-topic.json')).toBeLessThanOrEqual(UNIT_BUDGETS.byTopic);
  expect(max((f) => f === 'units/by-bank.json')).toBeLessThanOrEqual(UNIT_BUDGETS.byBank);
  expect(max((f) => f.startsWith('units/by-paper/'))).toBeLessThanOrEqual(UNIT_BUDGETS.byPaper);
  expect(max((f) => f.endsWith('/review.json'))).toBeLessThanOrEqual(UNIT_BUDGETS.review);
  expect(max((f) => f.endsWith('/bank.json'))).toBeLessThanOrEqual(UNIT_BUDGETS.bank);
  expect(max((f) => f.endsWith('/more.json'))).toBeLessThanOrEqual(UNIT_BUDGETS.more);
});

describe('歷屆題的代號 → 名稱與網址（單元頁的錯題）', () => {
  it('和每一筆 more.json 相同', () => {
    const exams = all<UnitMore>('more.json').flatMap(([, m]) => m.exams);
    expect(exams.length).toBeGreaterThan(2000);
    const wrong = exams.filter((e) => examOfKey(e.key)?.label !== e.label || examOfKey(e.key)?.to !== e.to);
    expect(wrong.slice(0, 5).map((e) => [e, examOfKey(e.key)])).toEqual([]);
  });
  it('清單沒有列的卷子也算得出來；認不出的是 null', () => {
    expect(examOfKey('gsat-109r#12')).toEqual({ label: '109 英文補考 第 12 題', to: '/exams/gsat-109r#q-12' });
    expect(examOfKey('ast-phy-108#5')).toEqual({ label: '108 指考物理 第 5 題', to: '/science/ast-phy-108#nq-5' });
    expect(examOfKey('future-paper-130#5')).toBeNull();
  });
});
