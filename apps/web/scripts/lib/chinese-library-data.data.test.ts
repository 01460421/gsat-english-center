// @vitest-environment node
/** 真的國文資料庫轉出來的檔案：一筆不少、指紋和驗證工具相同、引文跳得到、沒有內部欄位與不該出現的名稱、檔案大小。 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkLines, maskMembers } from '../../src/features/library/check';
import type { LibraryCheck, LibraryIndex, LibraryQuestion, LibraryRow, SearchRow } from '../../src/features/library/data';
import { kindOfId } from '../../src/features/library/kinds';
import { libraryRef, recordOfRef, toPicked } from '../../src/features/library/quiz';
import { searchLibrary } from '../../src/features/library/search';
import { gradeItem } from '../../src/features/review/grade';
import { buildChineseLibrary, checkOf, digest, publicText, selfDigest } from './chinese-library-data.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
let files: Map<string, Json>;
let raw: { kind: string; r: Json }[];
let shown: Json[];
let toolDigest: (r: Json) => string;
let toolSelfDigest: (r: Json) => string | null;
const of = (part: string) => [...files].filter(([f]) => f.startsWith(`zhlib/${part}`));

beforeAll(async () => {
  // 沒有型別的工具：用算出來的路徑載入，不進型別檢查。
  const tool = (await import(/* @vite-ignore */ path.join(REPO, 'tools', 'validate_chinese_library.mjs'))) as Json;
  toolDigest = tool.digest;
  toolSelfDigest = tool.selfDigest;
  files = buildChineseLibrary({ subjectsDir: path.join(REPO, 'data', 'subjects') }).files as Map<string, Json>;
  raw = tool.loadLibrary().entries as { kind: string; r: Json }[];
  shown = [...of('text/').map(([, v]) => v), ...of('pack/').flatMap(([, v]) => v.cards), ...files.get('zhlib/list/links.json').rows];
}, 120_000);

describe('國文專區的資料', () => {
  it('每一筆都有內容、在清單裡、搜尋得到；題數一致', () => {
    const ids = raw.map((e) => e.r.id as string).sort();
    expect(shown.map((r) => r.id).sort()).toEqual(ids);
    const rows = of('list/').flatMap(([, v]) => v.rows as LibraryRow[]);
    expect(rows.map((r) => r.id).sort()).toEqual(ids);
    expect((files.get('zhlib/search.json').rows as SearchRow[]).map((r) => r.id).sort()).toEqual(ids);
    const items = raw.reduce((n, e) => n + e.r.questions.reduce((m: number, q: Json) => m + q.items.length, 0), 0);
    expect(rows.reduce((n, r) => n + r.n, 0)).toBe(items);
    const index = files.get('zhlib/index.json') as LibraryIndex;
    expect(index.units).toHaveLength(11);
    expect(index.kinds.reduce((n, k) => n + k.records, 0)).toBe(ids.length);
    for (const id of ids) expect(kindOfId(id), id).toBe(raw.find((e) => e.r.id === id)!.kind);
  });

  it('指紋的算法和驗證工具相同', () => {
    for (const { r } of raw) {
      expect(digest(r), r.id).toBe(toolDigest(r));
      expect(selfDigest(r), r.id).toBe(toolSelfDigest(r));
    }
  });

  it('同一段原文只有一組；原文標的圖表都在；新詩分節', () => {
    for (const [, v] of of('quiz/')) {
      const groups = [...new Set(toPicked(v.id, v.questions).map((p) => p.group))];
      const passages = (v.questions as LibraryQuestion[]).flatMap((x) => x.passage ?? []);
      const stems = groups.flatMap((g) => (passages.includes(g.stem ?? '') ? [g.stem] : []));
      expect(new Set(stems).size, v.id).toBe(stems.length);
      expect(stems.length, v.id).toBe(new Set(passages).size);
      for (const g of groups) for (const [, kind, no] of (g.stem ?? '').matchAll(/\[\[(FIG|TABLE):(\d+)\]\]/g)) expect((kind === 'FIG' ? g.figures : g.tables)[Number(no) - 1], `${v.id} ${g.key}`).toBeDefined();
    }
    const modern = raw.filter((x) => x.kind === 'modern');
    const poems = modern.filter((x) => x.r.genre === '新詩');
    expect(poems.length).toBeGreaterThan(5);
    for (const { r } of modern) {
      const whole = (files.get(`zhlib/quiz/${r.id}.json`)?.questions as (LibraryQuestion & { whole: boolean })[] | undefined)?.filter((x) => x.whole) ?? [];
      for (const x of whole) expect(x.passage, `${r.id} ${x.key}`).toBe(r.paragraphs.map((p: Json) => p.text).join(r.genre === '新詩' ? '\n\n' : '\n'));
    }
  });

  it('題目代號不重複、換得回那一筆，標準答案自己會判對', () => {
    const refs = new Set<string>();
    const sets: [string, LibraryQuestion[]][] = [...of('quiz/').map(([, v]) => [v.id, v.questions] as [string, LibraryQuestion[]]), ...of('pack/').flatMap(([, v]) => v.cards.map((c: Json) => [c.id, c.questions]))];
    for (const [id, questions] of sets) {
      for (const p of toPicked(id, questions)) {
        expect(refs.has(p.ref), p.ref).toBe(false);
        refs.add(p.ref);
        expect(recordOfRef(p.ref)).toBe(id);
        if (p.item.type !== 'constructed') expect(gradeItem(p.item, p.item.answer!).outcome, p.ref).toBe('right');
      }
    }
    expect(refs.has(libraryRef('core-chibi', 'q01', 1))).toBe(true);
  });

  it('引文的位置（go）與相關內容都存在', () => {
    const parts = new Map(shown.map((r) => [r.id, new Set((r.sentences ?? r.lines ?? r.paragraphs ?? []).map((p: Json) => p.id))]));
    const walk = (r: Json, v: Json): void => {
      if (Array.isArray(v)) return v.forEach((x) => walk(r, x));
      if (!v || typeof v !== 'object') return;
      if (typeof v.go === 'string') {
        const [id, at] = v.go.includes('-') ? v.go.split('#') : [r.id, v.go];
        expect(parts.has(id), `${r.id} → ${v.go}`).toBe(true);
        if (at) expect(parts.get(id)!.has(at), `${r.id} → ${v.go}`).toBe(true);
      }
      Object.values(v).forEach((x) => walk(r, x));
    };
    for (const r of shown) {
      walk(r, r);
      for (const x of r.related) expect(parts.has(x.id), x.id).toBe(true);
    }
  });

  it('不輸出內部欄位', () => {
    const text = JSON.stringify([...files.values()]);
    for (const key of ['est_p', 'digest', 'human_review', 'rare_chars', 'solve', 'corpus:', '"design"']) expect(text.includes(key === key.replace(/\W/g, '') ? `"${key}"` : key), key).toBe(false);
  });

  it('頁面看得到的查證說明沒有內部用語、廠商、模型、考試單位或出版社的名稱', () => {
    for (const r of shown) {
      const seen = [...(r.check as LibraryCheck).open, ...checkLines(r.check, r.questions?.length ?? r.n ?? 0)].join('\n');
      expect(seen, r.id).not.toMatch(/盲解|digest|corpus|\bq\d|大考中心|CEEC|Claude|GPT|Gemini|OpenAI|Anthropic|翰林|龍騰|三民|南一|補習/i);
    }
  });

  // asks 是題目代號（首頁只拿來數題數），和 key、go 一樣不會出現在畫面上。
  it('學生看得到的文字沒有檔案路徑、句子與題目的代號、檔名日期、寫給維護者的話', () => {
    const bad: string[] = [];
    const walk = (at: string, key: string, v: Json): void => {
      if (typeof v === 'string') {
        if (!['id', 'go', 'from', 'to', 'key', 'asks', 'url', 'record', 'origin', 'src'].includes(key) && /\bdata\/|\.(?:txt|json)\b|(?<![A-Za-z])[slpq]\d{2}(?!\d)|\d{4}_\d{6,}|語料|站主|發布前|上線前/.test(v)) bad.push(`${at} ${key}：${v.slice(0, 60)}`);
      } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(at, Array.isArray(v) ? key : k, x);
    };
    for (const [f, v] of files) if (!f.startsWith('zhlib/search')) walk(f, '', v);
    expect(bad).toEqual([]);
    expect(publicText('本站語料 data/x.txt 少一個字')).toBe('');
    expect(publicText('q02、q03 改寫過；該本 s18 也作「予」')).toBe('練習題改寫過；該本第 18 句也作「予」');
  });

  it('字形、形音卡的正面不出現這一組的字', () => {
    const forms = shown.filter((r) => r.kind === 'forms' && r.type !== '字音');
    expect(forms.length).toBeGreaterThan(100);
    for (const c of forms) for (const m of c.members) for (const x of c.members) expect(maskMembers(c, m.meaning).includes(x.char), `${c.id} ${x.char}`).toBe(false);
  });

  it('題目要讀到第幾段、頂標題的數量、每一段的字數', () => {
    const index = files.get('zhlib/index.json') as LibraryIndex;
    for (const c of index.core) {
      expect(Math.min(...c.chars), c.id).toBeGreaterThan(0);
      // 首頁不下載題目，靠 asks 知道讀過的段落有幾題：要和題目檔一致。
      const auto = (files.get(`zhlib/quiz/${c.id}.json`).questions as LibraryQuestion[]).flatMap((q) => q.items.filter((i) => i.type !== 'constructed').map((i) => [`${q.key}#${i.no}`, q.para]));
      expect(c.asks, c.id).toEqual(auto);
      for (const q of files.get(`zhlib/quiz/${c.id}.json`).questions as LibraryQuestion[]) expect(q.para === null || (q.para >= 1 && q.para <= c.chars.length), `${c.id} ${q.key}`).toBe(true);
    }
    const top = of('quiz/').flatMap(([, v]) => v.questions as LibraryQuestion[]).filter((q) => q.tier === 'top').reduce((n, q) => n + q.items.length, 0);
    expect(index.top).toBe(top);
    expect(index.modern).toHaveLength(39);
  });

  it('檔案大小（gzip）：入口小、清單與文章都在 30 KB 以內，搜尋另外下載', () => {
    const size = (v: Json) => gzipSync(JSON.stringify(v)).length;
    expect(size(files.get('zhlib/index.json'))).toBeLessThan(3_000);
    for (const part of ['list/', 'text/', 'quiz/', 'pack/']) for (const [f, v] of of(part)) expect(size(v), f).toBeLessThan(30_000);
    expect(size(files.get('zhlib/search.json'))).toBeLessThan(200_000);
  });

  it('搜尋：作者、成語、跨句的引文、臺與台', () => {
    const rows = files.get('zhlib/search.json').rows as SearchRow[];
    expect(searchLibrary(rows, '蘇軾').hits.some((h) => h.id === 'core-chibi')).toBe(true);
    expect(searchLibrary(rows, '赤壁賦').hits[0]!.id).toBe('core-chibi');
    expect(searchLibrary(rows, '清風徐來 水波不興').hits[0]).toMatchObject({ id: 'core-chibi', line: { id: 's02' } });
    expect(searchLibrary(rows, '七月既望，蘇子與客').hits[0]).toMatchObject({ id: 'core-chibi' });
    expect(searchLibrary(rows, '屢試不爽').hits[0]!.id).toBe('idiom-lushibushuang');
    expect(searchLibrary(rows, '台灣').total).toBe(searchLibrary(rows, '臺灣').total);
    expect(searchLibrary(rows, '，').total).toBe(0);
    // 作者的字號；句式與手法停在用到的那一句。
    expect(searchLibrary(rows, '蘇東坡').hits.some((h) => h.id === 'core-chibi')).toBe(true);
    for (const name of ['倒裝句', '判斷句', '被動句', '譬喻']) expect(searchLibrary(rows, name).hits.some((h) => h.line), name).toBe(true);
    for (const r of rows) for (const [name, line] of r.p ?? []) expect(r.x?.some(([id]) => id === line), `${r.id} ${name}`).toBe(true);
    for (const [a, b] of [['破釜沈舟', '破釜沉舟'], ['沈澱', '沉澱'], ['裏', '裡']] as const) expect(searchLibrary(rows, a).total, a).toBe(searchLibrary(rows, b).total);
    expect(searchLibrary(rows, '沈澱').total).toBeGreaterThan(0);
    expect(searchLibrary(rows, '蘇軾赤壁賦').hits[0]!.id).toBe('core-chibi');
    expect(searchLibrary(rows, '韓愈師說').hits[0]!.id).toBe('core-shishuo');
  });
});

describe('查證紀錄只寫欄位真的記了什麼', () => {
  const base = (check: Json) => {
    const r = { id: 'x', sentences: [{ text: '甲' }], questions: [{ passage: null, stem: null, figures: [], tables: [], items: [{ type: 'single', stem: '問', options: {}, answer: 'A' }] }] };
    const d = digest(r);
    return checkOf({ ...r, check: { text: null, readings: null, facts: [], solve: [], human_review: null, open: [], ...check(d) } }) as LibraryCheck;
  };
  it('內容改過之後，舊的作答紀錄不算', () => {
    expect(base(() => ({ solve: [{ digest: 'old', result: '全部一致' }] })).solves).toBe(0);
    expect(base((d: string) => ({ solve: [{ digest: d, result: '全部一致' }] })).solves).toBe(1);
  });
  it('出題者自己重做的不算', () => {
    expect(base((d: string) => ({ solve: [{ digest: d, result: '出題者自己從頭重做一次，答案一致。這不是盲解，不能算獨立作答' }] })).solves).toBe(0);
  });
  it('只重解一部分的不算進整份的次數；快速卡的作答另外算，句子改過就不算', () => {
    const part = base((d: string) => ({ solve: [{ digest: d, result: '第二次作答：全部與題庫一致' }, { digest: d, result: '只重解 q01：與題庫一致' }] }));
    expect(part).toMatchObject({ solves: 1, partial: true, self_solves: 0 });
    expect(checkLines(part, 1)).toContain('其中一部分題目，另外有人不看答案再做過一次（也是 AI 作答）');
    const card = { id: 'x', questions: [], senses: [{ id: 'a', label: '認為' }], drills: [{ quote: '甲', answer: 'a' }] };
    const check = { text: null, readings: null, facts: [], solve: [{ digest: selfDigest(card), result: '例句練習：全部一致' }], human_review: null, open: [] };
    expect(checkOf({ ...card, check })).toMatchObject({ solves: 0, self_solves: 1 });
    expect(checkOf({ ...card, drills: [{ quote: '乙', answer: 'a' }], check }).self_solves).toBe(0);
  });
  it('每一筆都寫還沒有老師審查；沒有作答紀錄就照實寫；不說答案正確或一致', () => {
    const lines = checkLines(base(() => ({})), 1);
    expect(lines).toContain('還沒有老師審查');
    expect(lines).toContain('題目還沒有不看答案的作答紀錄');
    for (const r of shown) {
      const l = checkLines(r.check, 1).join('；');
      expect(l, r.id).toContain('還沒有老師審查');
      expect(l, r.id).not.toMatch(/一致|正確|保證|審查過|老師看過/);
    }
  });
});
