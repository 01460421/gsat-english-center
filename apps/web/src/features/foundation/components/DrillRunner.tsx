/**
 * 一段題目的畫面。下一步永遠由 drillStep 算（packages/shared/src/foundation/engine/drill.ts）；這裡只負責出題、存紀錄、插話。
 * 每題作答當下就存，重新打開停在同一題。
 */
import type { SkillId } from '@gsat/shared/foundation';
import { answerDrill, drillItem, drillStep, finishDrill, type Drill, type DrillContext, type DrillOutcome, type DrillStep } from '@gsat/shared/foundation/engine';
import { use, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { btn, buttonRowCls } from '../../../components/ui/buttons';
import { Alert } from '../../../components/ui/Alert';
import { Section } from '../../../components/ui/Card';
import { Disclosure } from '../../../components/ui/Disclosure';
import { loadSkill, type LoadedSkill, type SkillMap } from '../data';
import { clockNow, foundationState, newId, notePace, saveRows, useFoundation } from '../store';
import { ItemCard, type ItemOutcome } from './ItemCard';
import { Example } from './Lesson';
import { Md } from './Md';
import { lastMiss, MissedItem } from './Missed';

export interface DrillRunnerProps {
  drill: Drill;
  map: SkillMap;
  onChange: (d: Drill) => void;
  onDone: (outcome: DrillOutcome, d: Drill) => void;
  /** 每題作答後（今天的複習要算收尾）。 */
  onTurn?: (id: SkillId, o: ItemOutcome) => void;
  /** 去補先備；不給就不建議。 */
  onPrereq?: ((need: SkillId) => void) | undefined;
  prefer?: 'input' | 'tap' | undefined;
  /** 題目上面的一行字：「第 3 題，共 8 題」。at 從 0 算。 */
  progress: (at: number) => ReactNode;
  /** 混合練習：先不寫是哪一個能力，對完答案才說。 */
  hideName?: boolean;
}

export const drillContext = (map: SkillMap, rows: DrillContext['rows']): DrillContext => ({ rows, needs: (id) => map.skills.get(id)?.needs ?? [], has: (id) => map.skills.has(id) });

/** 畫面上的這一題。answered 之後進度已經往前走，畫面先留著給人看說明。 */
interface OnScreen {
  id: SkillId;
  loaded: LoadedSkill;
  picked: NonNullable<ReturnType<typeof drillItem>>;
  /** 這是第幾題（從 0 算）。 */
  at: number;
  answered: boolean;
}

export function DrillRunner(p: DrillRunnerProps) {
  const { rows } = useFoundation();
  const [card, setCard] = useState<OnScreen | null>(null);
  const ctx = drillContext(p.map, rows);
  const step = card ? null : drillStep(p.drill, ctx);
  const doneFor = useRef<Drill | null>(null);

  useEffect(() => {
    if (step?.kind !== 'done' || doneFor.current === p.drill) return;
    doneFor.current = p.drill;
    saveRows(finishDrill(p.drill, drillContext(p.map, foundationState().rows), clockNow(), newId));
    p.onDone(step.outcome, p.drill);
  });

  if (card) {
    const { id, picked, loaded, at, answered } = card;
    return (
      <ItemCard
        key={`${at}-${picked.item.ref}`}
        item={picked.item}
        file={loaded.file}
        seen={!picked.first}
        grab
        note={
          <>
            {p.progress(at)}
            {picked.stale && !answered && '・這一題更新過，換一題'}
            {p.hideName && answered && `・這一題用的是「${p.map.skills.get(id)?.name ?? loaded.file.name}」`}
          </>
        }
        nextLabel="下一題"
        onAnswer={(o) => {
          const r = answerDrill(picked.drill, { item: picked.item, first: picked.first, correct: o.correct, hints: o.hints, wrongSkill: o.wrongSkill, must: loaded.pack.lesson.families, eid: newId() }, foundationState().rows, clockNow());
          setCard({ ...card, answered: true });
          saveRows([r.row]);
          p.onChange(r.drill);
          notePace(o.seconds);
          p.onTurn?.(id, o);
        }}
        onNext={() => setCard(null)}
      />
    );
  }
  if (!step || step.kind === 'done') return null;
  if (step.kind === 'item')
    return (
      <Picking
        key={p.drill.turns.length}
        drill={p.drill}
        step={step}
        ctx={ctx}
        prefer={p.prefer}
        onPicked={(loaded, picked) => {
          setCard({ id: step.id, loaded, picked, at: p.drill.turns.length, answered: false });
          if (picked.drill !== p.drill) p.onChange(picked.drill);
        }}
      />
    );
  const go = (): void => p.onChange({ ...p.drill, ack: p.drill.turns.length });
  if (step.kind === 'prereq' && p.onPrereq) {
    const name = p.map.skills.get(step.need)?.name ?? '';
    return (
      <Section title={step.sure ? `先補「${name}」會比較順` : `要不要先看一下「${name}」？`} divided={false}>
        <p>{step.sure ? `剛才兩次都卡在用到「${name}」的地方。` : `這一課的步驟會用到「${name}」，那一個還沒練過。如果剛才是卡在那裡，先看會比較快；不是的話就繼續。`}補完再回來，這裡會停在同一個位置。</p>
        <div className={`${buttonRowCls} mt-5`}>
          <button
            type="button"
            autoFocus
            onClick={() => {
              go();
              p.onPrereq!(step.need);
            }}
            className={btn('primary', 'lg')}
          >
            {step.sure ? '先補' : '先看'}「{name}」
          </button>
          <button type="button" onClick={go} className={btn('secondary', 'lg')}>
            繼續這一課
          </button>
        </div>
      </Section>
    );
  }
  return <LookBack id={step.id} recall={step.kind === 'recall'} missed={lastMiss(p.drill.turns, step.id)} onGo={go} />;
}

/** 選好下一題交給上面畫。題目只在這時候選一次；進度更新（其他分頁、同步）不會把正在做的題目換掉。 */
function Picking({ drill, step, ctx, prefer, onPicked }: { drill: Drill; step: Extract<DrillStep, { kind: 'item' }>; ctx: DrillContext; prefer?: 'input' | 'tap' | undefined; onPicked: (l: LoadedSkill, p: OnScreen['picked']) => void }) {
  const loaded = use(loadSkill(step.id));
  const [picked] = useState(() => drillItem(drill, step, loaded.pack, ctx, clockNow().today, prefer));
  const sent = useRef(false);
  useLayoutEffect(() => {
    if (!picked || sent.current) return;
    sent.current = true;
    onPicked(loaded, picked);
  });
  if (picked) return null;
  return (
    <Alert tone="warn" title="這個能力的題目用完了">
      過幾天再回來，會有舊題可以重做。
    </Alert>
  );
}

/** 停一下：看一句重點與剛才卡住的那一題，不必整課重來。例題收著，想看再打開。 */
function LookBack({ id, recall, missed, onGo }: { id: SkillId; recall: boolean; missed: string | null; onGo: () => void }) {
  const { file } = use(loadSkill(id));
  const head = useRef<HTMLDivElement>(null);
  useEffect(() => head.current?.focus(), []);
  return (
    <div ref={head} tabIndex={-1} className="scroll-mt-20 outline-none">
      <Section title={recall ? '先看一眼重點，很快會想起來' : '先停一下，看清楚剛才那一題'} divided={false}>
        <div className="space-y-5">
          <Md text={file.recall} className="text-lg" />
          {missed !== null && <MissedItem id={id} itemRef={missed} />}
          <Disclosure summary="看這一課的例題" className="max-w-3xl" open={missed === null}>
            <div className="pb-2">
              <Example file={file} />
            </div>
          </Disclosure>
          <button type="button" onClick={onGo} className={btn('primary', 'lg')}>
            {recall ? '再試一題' : '接著做'}
          </button>
        </div>
      </Section>
    </div>
  );
}
