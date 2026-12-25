/** f.chem.lab-tools 實驗器材與操作。這是記憶型的知識，judge 對照資料表的配對與步驟順序。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';

const SKILL = sid('f.chem.lab-tools');
interface ToolRow extends TableRow {
  kind: 'tool';
  name: string;
  task: string;
  why: string;
  tier: number;
  alt?: string[];
}
interface OpRow extends TableRow {
  kind: 'op';
  ask: string;
  right: string;
  why: string;
  tier: number;
  wrong: { t: string; note: string }[];
}
interface SeqRow extends TableRow {
  kind: 'seq';
  title: string;
  steps: { t: string; why: string }[];
  tier: number;
}
type Row = ToolRow | OpRow | SeqRow;
const tools = (rows: readonly Row[]): ToolRow[] => rows.filter((r): r is ToolRow => r.kind === 'tool');

interface Pick {
  mode: 'tool' | 'task';
  x: ToolRow;
  others: ToolRow[];
}
const clash = (a: ToolRow, b: ToolRow): boolean => (a.alt ?? []).includes(b.name) || (b.alt ?? []).includes(a.name);
const pickTool = defineGenerator<Pick, Row>({
  skill: SKILL,
  family: 'pick-tool',
  version: 1,
  source: 'table',
  table: 'lab',
  draw(r, level, rows) {
    const all = tools(rows);
    const x = r.pick(all.filter((t) => (level === 1 ? t.tier === 1 : true)));
    const pool = all.filter((t) => t !== x && !clash(t, x) && (level > 1 || t.tier === 1));
    return { mode: level === 2 ? 'task' : level === 3 ? r.pick(['tool', 'task'] as const) : 'tool', x, others: r.shuffle(pool).slice(0, 3) };
  },
  fallback: (_level, rows) => {
    const all = tools(rows);
    const by = (id: string): ToolRow => all.find((t) => t.id === id)!;
    return { mode: 'tool', x: by('flask-vol'), others: [by('beaker'), by('burette'), by('evap')] };
  },
  build({ mode, x, others }, level) {
    const T = mode === 'tool';
    return {
      kind: 'single',
      stem: T ? `要做這件事：**${x.task}**。下列哪一種器材最適合？` : `**${x.name}**最適合用來做哪一件事？`,
      correct: { text: T ? x.name : x.task, note: x.why },
      wrong: others.map((o) => ({ text: T ? o.name : o.task, note: T ? `${o.name}適合的工作是：${o.task}。` : `這件事適合用${o.name}。${o.why}`, mistake: 'concept' as const })),
      hints: T ? ['先圈出工作裡的關鍵：要量、要裝、要加熱，還是要分開？', '如果是量體積，再看需要多準確、是固定的量還是任意的量。', '想像自己動手做，每個選項的器材會遇到什麼困難？'] : ['先想這個器材長什麼樣子：有沒有刻度、活栓、寬口？', '器材的形狀是為了某個工作設計的。', '把每件事換成你會拿哪一個器材，再和題目比對。'],
      steps: [{ do: T ? '找出工作的關鍵要求' : `想${x.name}的構造`, why: x.why }, { do: T ? `最適合的是${x.name}` : `最適合的工作：${x.task}`, why: '器材的形狀和刻度，決定它適合做什麼。' }],
      seconds: level === 1 ? 25 : 40,
    };
  },
  judge(p, candidate) {
    const c = [p.x, ...p.others].find((t) => (p.mode === 'tool' ? t.name : t.task) === candidate);
    return !!c && c.id === p.x.id;
  },
});

interface Op {
  x: OpRow | SeqRow;
}
const safeStep = defineGenerator<Op, Row>({
  skill: SKILL,
  family: 'safe-step',
  version: 1,
  source: 'table',
  table: 'lab',
  draw: (r, level, rows) => ({ x: r.pick(rows.filter((t): t is OpRow | SeqRow => t.kind !== 'tool' && t.tier === level)) }),
  fallback: (level, rows) => ({ x: rows.find((t): t is OpRow => t.kind === 'op' && t.tier === level)! }),
  build({ x }, level) {
    if (x.kind === 'seq')
      return {
        kind: 'order',
        stem: `**${x.title}**：把步驟依照先後順序排好。`,
        entries: x.steps.map((s) => s.t),
        hints: ['先找一定要最先做的，再找最後才能做的。', '每一步都問自己：做這件事之前，要先有什麼？', `最後一步的理由是：${x.steps.at(-1)!.why}`],
        steps: x.steps.map((s) => ({ do: s.t, why: s.why })),
        seconds: 60,
      };
    return {
      kind: 'single',
      stem: x.ask,
      correct: { text: x.right, note: x.why },
      wrong: x.wrong.map((w) => ({ text: w.t, note: w.note, mistake: 'concept' as const })),
      hints: ['先想這個操作最怕發生什麼事：受傷、量不準，還是弄髒？', '每個選項都想像做下去，下一秒會發生什麼。', '安全的理由通常和熱、壓力、腐蝕有關；準確的理由通常和多了或少了什麼有關。'],
      steps: [{ do: '找出最需要避免的問題', why: x.why }, { do: `所以正確的做法是：${x.right}`, why: '做法要能避免這個問題。' }],
      seconds: level === 1 ? 35 : 45,
    };
  },
  judge(p, candidate) {
    if (p.x.kind === 'op') return !p.x.wrong.some((w) => w.t === candidate) && p.x.right === candidate;
    const at = candidate.split('|').map((t) => (p.x as SeqRow).steps.findIndex((s) => s.t === t));
    return at.length === p.x.steps.length && at.every((v, i) => i === 0 || v > at[i - 1]!);
  },
});
export const LAB_TOOLS: readonly GeneratorSpec[] = [pickTool, safeStep];
