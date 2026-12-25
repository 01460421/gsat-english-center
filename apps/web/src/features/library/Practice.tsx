/** 一筆內容的練習：選難度、開始、接著做、只重做答錯的。題目按下開始（或打開練習分頁）才下載。 */
import { use, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { ChoiceChip, chipRowCls } from '../../components/ui/Tabs';
import { TIER_LABELS } from '@gsat/shared';
import { TIERS, type Tier } from '../../data/units';
import type { Picked } from '../review/pick';
import { Quiz, newSession, resumable } from '../review/Quiz';
import { loadSession, saveSession, type SessionState } from '../review/store';
import type { LibraryQuestion } from './data';
import { PassageBeside } from './PassageBeside';
import { kindOfId } from './kinds';
import { besideQuestions, parasOf, pickShort, toPicked } from './quiz';
import { forgetLibraryMiss, missesOf, recordLibraryResults, saveQuiz, useLibrary } from './store';

const RESULTS = { record: recordLibraryResults, forget: forgetLibraryMiss };
const BESIDE = { when: besideQuestions, View: PassageBeside };
/** 整份、只做一種難度、做幾題、只做答錯的各存各的，做其中一種不會蓋掉另一種做到一半的。 */
type Part = 'all' | Tier | 'few' | 'miss';
const PARTS: readonly Part[] = ['few', 'all', ...TIERS, 'miss'];
const partLabel = (part: Part, n: number): string => (part === 'few' ? `${n} 題做到一半` : part === 'all' ? '上次做到一半' : part === 'miss' ? '答錯的題重做到一半' : `「${TIER_LABELS[part]}」做到一半`);
const sessionKey = (id: string, part: Part = 'all'): string => `zhlib/${id}${part === 'all' ? '' : `/${part}`}`;
const TEXTS: readonly unknown[] = ['core', 'extra', 'poems', 'modern'];

/** 練習這一段的標題（畫面上不佔位置）。focus：按了才出現的，焦點接到這裡，不然會掉回網頁最上面。 */
export function PracticeHeading({ focus = false, children = '練習' }: { focus?: boolean; children?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focus) return;
    ref.current?.focus({ preventScroll: true });
    ref.current?.parentElement?.scrollIntoView({ block: 'nearest' });
  }, [focus]);
  return <h2 ref={ref} tabIndex={-1} className="sr-only">{children}</h2>;
}

/** 把題目代號換回題目，順序照紀錄；有一題不在了就當成不能接著做。 */
const byRefs = (all: readonly Picked[], refs: readonly string[]): Picked[] => refs.flatMap((r) => all.find((p) => p.ref === r) ?? []);

export function LibraryQuiz({ id, part = 'all', picked, initial, onAgain }: { id: string | null; part?: Part; picked: readonly Picked[]; initial: SessionState; onAgain?: () => void }) {
  return (
    <Quiz
      unitRef="zh/library" sessionKey={sessionKey(id ?? 'cards', part)} picked={picked} initial={initial} showTier focusFirst results={RESULTS} beside={BESIDE}
      onFinish={(score) => saveQuiz(id, score.right, score.total, { part: part !== 'all', daily: part === 'few' })}
      after={() => onAgain && (
        <div className={buttonRowCls}>
          <button type="button" onClick={onAgain} className={btn('secondary', 'md')}>
            {id === null ? '回到字詞卡' : '回到選題'}
          </button>
          {id !== null && TEXTS.includes(kindOfId(id)) && <Link to="?p=1" className={btn('secondary', 'md')}>回原文</Link>}
          <Link to="/zh" className={btn('link', 'md')}>回國文專區</Link>
        </div>
      )}
    />
  );
}

export function Practice({ id, title, load, few = null, start = 'all', focus = false }: { id: string; title: string; load: Promise<LibraryQuestion[]>; few?: number | null; start?: Tier | 'all'; /** 按了才出現的：打開時把焦點接過來。 */ focus?: boolean }) {
  const questions = use(load);
  const library = useLibrary();
  const read = library.read[id];
  const upTo = read?.done ? Infinity : (read?.para ?? 0);
  const [paras] = useState(() => parasOf(id, questions));
  /** 讀到一半的文章：考到後面的題先說。沒有在這裡讀過、自己打開練習的，可能在課堂上讀過，不說。 */
  const [all] = useState(() => {
    const warn = !read?.done && (read !== undefined || few !== null);
    return toPicked(id, questions).map((p) => {
      const para = paras.get(p.ref) ?? null;
      return !warn || (para ?? Infinity) <= upTo ? p : { ...p, note: para === null ? '考全文，還沒讀完' : `考到第 ${para} 段，還沒讀到` };
    });
  });
  const [tier, setTier] = useState<Tier | 'all'>(() => (all.some((p) => p.tier === start) ? start : 'all'));
  const [back, setBack] = useState(focus);
  const [, redraw] = useState(0);
  const [run, setRun] = useState<{ part: Part; picked: Picked[]; state: SessionState } | null>(null);
  /** 照題目的順序，不照答錯的先後：同一段原文的題目才會排在一起。 */
  const missed = new Set(missesOf(library, id));
  const misses = all.filter((p) => missed.has(p.ref));
  const last = library.quiz[id];

  const begin = (part: Part, picked: Picked[], label: string) => setRun({ part, picked, state: newSession(picked, 'each', label, title) });
  if (run)
    return (
      <div>
        <PracticeHeading />
        <LibraryQuiz
          key={run.state.at} id={id} part={run.part} picked={run.picked} initial={run.state}
          onAgain={() => {
            saveSession(sessionKey(id, run.part), null);
            setBack(true);
            setRun(null);
          }}
        />
      </div>
    );

  const halves = PARTS.flatMap((part) => {
    const state = loadSession(sessionKey(id, part));
    if (!state || state.finished || state.checked.length + Object.keys(state.answers).length === 0) return [];
    const picked = byRefs(all, state.refs);
    return picked.length > 0 && resumable(state, picked) ? [{ part, state, picked }] : [];
  });
  const half = halves.some((h) => h.part === tier);
  /** 做幾題做到一半：先接著做，不另外開新的（新的會蓋掉它）。 */
  const halfFew = halves.some((h) => h.part === 'few');
  const pool = tier === 'all' ? all : all.filter((p) => p.tier === tier);
  /** 從「做幾題」進來：讀過的段落裡還沒做過的（quiz.ts）。 */
  const { picked: short, ahead } = few === null || halfFew ? { picked: [], ahead: false } : pickShort(all, paras, library.seen, upTo, few);
  const main = short.length > 0 || halfFew;
  return (
    <div className="space-y-4">
      <PracticeHeading focus={back} />
      {halves.map((h) => {
        const label = partLabel(h.part, h.state.refs.length);
        return (
          <div key={h.part} className="rounded-control bg-surface-2 p-4">
            <p className="font-semibold">{label}，對過 {h.state.checked.length}／{h.state.refs.length} 題</p>
            <div className={`${buttonRowCls} mt-2`}>
              <button type="button" onClick={() => setRun(h)} className={btn(h.part === 'few' ? 'primary' : 'secondary', 'md')}>
                接著做<span className="sr-only">：{label}</span>
              </button>
              {h.part === 'few' && (
                <button
                  type="button"
                  onClick={() => {
                    saveSession(sessionKey(id, 'few'), null);
                    redraw((n) => n + 1);
                  }}
                  className={btn('link', 'md')}
                >
                  不做了，重新選題
                </button>
              )}
            </div>
          </div>
        );
      })}
      {short.length > 0 && (
        <div className="space-y-1">
          <button type="button" onClick={() => begin('few', short, `${title}（${short.length} 題）`)} className={btn('primary', 'lg')}>
            做 {short.length} 題
          </button>
          {ahead && <p className="text-meta text-muted">{read ? '讀過的段落都練過了，' : ''}這 {short.length} 題會考到還沒讀的段落，先讀再做比較好。</p>}
        </div>
      )}
      {all.length > 3 && (
        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-meta font-semibold">難度（本站估的，不是官方分級）</legend>
          <div className={chipRowCls}>
            {(['all', ...TIERS] as const).map((t) => {
              const n = t === 'all' ? all.length : all.filter((p) => p.tier === t).length;
              return (
                <ChoiceChip key={t} name="tier" checked={tier === t} disabled={n === 0} onChange={() => setTier(t)}>
                  {t === 'all' ? '全部' : TIER_LABELS[t]} {n}
                </ChoiceChip>
              );
            })}
          </div>
        </fieldset>
      )}
      <div className={buttonRowCls}>
        <button type="button" onClick={() => begin(tier, pool, tier === 'all' ? title : `${title}，${TIER_LABELS[tier]}`)} className={btn(main ? 'secondary' : 'primary', 'lg')}>
          {half ? '從頭開始' : '開始練習'}（{pool.length} 題）
        </button>
        {misses.length > 0 && (
          <button type="button" onClick={() => begin('miss', misses, `${title}，答錯的題`)} className={btn('secondary', 'lg')}>
            只做答錯過的 {misses.length} 題
          </button>
        )}
      </div>
      <p className="text-meta text-muted">
        {last ? `上次答對 ${last.right}／${last.total} 題。` : ''}做一題對一題，做到一半可以離開，下次接著做。
      </p>
    </div>
  );
}

/** 卡片頁的一兩題：直接作答，不用再按開始。 */
export function CardQuestions({ id, title, questions }: { id: string; title: string; questions: readonly LibraryQuestion[] }) {
  const [picked] = useState(() => toPicked(id, questions));
  const [round, setRound] = useState(0);
  const [initial] = useState(() => newSession(picked, 'each', title, title));
  return (
    <Quiz
      key={round} unitRef="zh/library" sessionKey={sessionKey(id)} picked={picked} initial={initial} results={RESULTS} beside={BESIDE}
      onFinish={(score) => saveQuiz(id, score.right, score.total)}
      after={() => (
        <button type="button" onClick={() => setRound(round + 1)} className={btn('secondary', 'md')}>
          再做一次
        </button>
      )}
    />
  );
}
