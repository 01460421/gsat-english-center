/**
 * 找起點（/foundation/check/:subject；?route= 是自己選的一塊）。規則在 packages/shared/src/foundation/engine/check.ts。
 * 作答時不顯示對錯、不倒數；每一題當下就存，中途離開照算，7 天內回來停在同一題。結果頁先寫會的，再給一個起點；
 * 當天按了別的再返回，結果還在。?new=1 是重新找一次。
 */
import { isFoundationSubject, type FoundationSubject, type SkillId } from '@gsat/shared/foundation';
import { addEvidence, applyCheck, emptyRow, nextCheck, pickItem, resolveItem, summarizeCheck, wantFamilies, type CheckPlanItem, type CheckSummary } from '@gsat/shared/foundation/engine';
import { lazy, use, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { Row, Rows, Section } from '../../components/ui/Card';
import { Disclosure } from '../../components/ui/Disclosure';
import { Faded } from './components/Lesson';
import { ItemCard, type ItemOutcome } from './components/ItemCard';
import { DataArea, FoundationShell, SubHeader } from './components/Shell';
import { useSession, useSessionWidth } from '../../lib/contentWidth';
import { findUnit, loadUnitIndex } from '../../data/units';
import { unitPath } from '../tutor/paths';
import { loadMap, loadSkill, skillPath, subjectName, type SkillMap } from './data';
import { checkRoutes, nameList, pendingCheck } from './next';
import { Missing } from './SkillPage';
import { clockNow, foundationState, newId, newSeed, openCheck, saveCheck, savePrefs, saveRows, useFoundation, type OpenCheck } from './store';
import { recordFaded } from './words';

const QuickWords = lazy(() => import('./components/QuickWords'));

export default function CheckPage() {
  const { subject = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const route = params.get('route');
  const fresh = params.get('new') === '1';
  const onWorking = useSessionWidth();
  if (!isFoundationSubject(subject)) return <Missing />;
  return (
    <FoundationShell key={`${subject}-${route ?? ''}`}>
      <Body
        subject={subject}
        route={route}
        fresh={fresh}
        onWorking={onWorking}
        onBegin={() => {
          // 開始之後重新整理，要接著做而不是又從頭。
          if (fresh) setParams(route === null ? {} : { route }, { replace: true });
        }}
      />
    </FoundationShell>
  );
}

function Body({ subject, route, fresh, onWorking, onBegin }: { subject: FoundationSubject; route: string | null; fresh: boolean; /** 正在一題接一題地做。 */ onWorking: (working: boolean) => void; onBegin: () => void }) {
  const map = use(loadMap('map'));
  const info = map.index.subjects.find((s) => s.subject === subject);
  const routes = useMemo(() => checkRoutes(map, subject, route), [map, subject, route]);
  const [state, setState] = useState<OpenCheck | null>(() => {
    const c = openCheck();
    if (fresh || !c || c.subject !== subject || c.route !== route || c.asks.length === 0) return null;
    return (c.done ? c.day === clockNow().today : pendingCheck(map) !== null) ? c : null;
  });
  const [words, setWords] = useState(false);
  const [wordMiss, setWordMiss] = useState(0);
  const [stop, setStop] = useState(state?.done === true);
  /** 看過「先一起做一題」了：返回時直接看結果。 */
  const [returned] = useState(state?.done === true);
  const back = { to: `/foundation/${subject}`, label: subjectName(subject) };
  const mode = route === null ? 'main' : 'single';
  const next = !state || stop || routes.length === 0 ? null : nextCheck(routes, state.asks, mode);
  useSession(state ? next !== null : words, onWorking);
  if (!info || routes.length === 0)
    return (
      <>
        <SubHeader back={{ to: '/foundation', label: '基礎能力' }} title={`${subjectName(subject)}找起點`} docTitle={`${subjectName(subject)}找起點`} />
        <p>這一科的內容還在準備。可以先到「單元複習」看重點。</p>
        <Link to="/review" className={btn('secondary', 'md', 'mt-4')}>
          到單元複習
        </Link>
      </>
    );
  const title = route === null ? `${subjectName(subject)}找起點` : `${subjectName(subject)}：${route}`;
  const begin = (): void => {
    const c: OpenCheck = { subject, route, day: clockNow().today, seed: newSeed(), asks: [], current: null };
    saveCheck(c);
    setState(c);
    setStop(false);
    onBegin();
    const { prefs } = foundationState();
    if (!prefs.subjects.includes(subject)) savePrefs({ subjects: [...prefs.subjects, subject] });
  };
  if (!state && words)
    return (
      <>
        <SubHeader back={back} title="先看 4 個單字" docTitle={title} />
        <DataArea>
          <QuickWords
            onDone={(miss) => {
              setWordMiss(miss);
              setWords(false);
              begin();
            }}
          />
        </DataArea>
      </>
    );
  if (!state)
    return (
      <>
        <SubHeader back={back} title={title} docTitle={title}>
          <p className="mt-1 max-w-3xl text-muted">
            {route === null ? '看看你已經會哪些、從哪裡開始最省時間。最多 13 題，大約 6 到 8 分鐘。' : '這一塊最多 6 題。'}
          </p>
        </SubHeader>
        <ul className="ml-5 max-w-3xl list-disc space-y-1.5">
          <li>作答中不會寫對錯，也沒有時間限制。</li>
          <li>沒學過就按「還沒學過」，會換成比較前面的內容。</li>
          <li>中途離開也沒關係，做過的都算。</li>
        </ul>
        <div className={`${buttonRowCls} mt-6`}>
          <button type="button" onClick={() => (subject === 'en' && route === null ? setWords(true) : begin())} className={btn('primary', 'lg')}>
            開始
          </button>
          <Link to={back.to} className={btn('secondary', 'lg')}>
            不用找，直接看能力
          </Link>
        </div>
      </>
    );
  if (next)
    return (
      <>
        <SubHeader back={back} title={title} docTitle={title} />
        <Ask
          key={state.asks.length}
          map={map}
          state={state}
          next={next}
          onSave={(c) => {
            saveCheck(c);
            setState(c);
          }}
          routes={routes}
        />
        {state.asks.length >= 3 && (
          <button type="button" onClick={() => setStop(true)} className={btn('link', 'sm', 'mt-6')}>
            先看目前的結果
          </button>
        )}
      </>
    );
  return (
    <>
      <SubHeader back={back} title={`${title}的結果`} docTitle={title} />
      <Outcome subject={subject} map={map} asks={state.asks} summary={summarizeCheck(routes, state.asks, map.skills)} wordMiss={wordMiss} single={route !== null} returned={returned} onClose={() => saveCheck({ ...state, current: null, done: true })} />
    </>
  );
}

type Routes = Parameters<typeof nextCheck>[0];

function Ask({ map, state, next, onSave, routes }: { map: SkillMap; state: OpenCheck; next: CheckPlanItem; onSave: (c: OpenCheck) => void; routes: Routes }) {
  const { pack, file } = use(loadSkill(next.skill));
  const [picked] = useState(() => {
    const { today } = clockNow();
    if (state.current && state.current.step.skill === next.skill) {
      const item = resolveItem(pack, state.current.ref);
      if (item) return { item, first: true };
    }
    return pickItem(pack, { level: next.level, use: 'check', seed: (state.seed + state.asks.length * 7919) >>> 0, today, row: foundationState().rows.get(next.skill), avoidFamily: next.avoidFamily, want: wantFamilies(pack, foundationState().rows.get(next.skill)), prefer: 'input' });
  });
  const saved = useRef(false);
  useEffect(() => {
    if (saved.current || !picked || state.current?.ref === picked.item.ref) return;
    saved.current = true;
    onSave({ ...state, current: { ref: picked.item.ref, step: next } });
  });
  if (!picked) return <Alert tone="warn">這一題載不出來，請重新整理。</Alert>;
  const answer = (o: ItemOutcome): void => {
    const clock = clockNow();
    const asks = [...state.asks, { skill: next.skill, route: next.route, level: next.level, role: next.role, answer: o.unknown ? ('unknown' as const) : o.correct ? ('right' as const) : ('wrong' as const), family: picked.item.family }];
    const rows = new Map(foundationState().rows);
    const changed = new Map<SkillId, ReturnType<typeof emptyRow>>();
    if (!o.unknown) {
      const row = addEvidence(rows.get(next.skill) ?? emptyRow(next.skill), { eid: newId(), at: clock.now, day: clock.today, ref: picked.item.ref, family: picked.item.family, level: picked.item.level, correct: o.correct, hints: 0, first: picked.first, source: 'check' }, clock, pack.lesson.families);
      rows.set(row.id, row);
      changed.set(row.id, row);
    }
    // 只套用這一題才問出來的結果：中途離開，前面做過的已經算數。
    const before = summarizeCheck(routes, state.asks, map.skills);
    const after = summarizeCheck(routes, asks, map.skills);
    const fresh = (k: 'known' | 'inferred' | 'unsure' | 'gap'): SkillId[] => after[k].filter((id) => !before[k].includes(id));
    for (const r of applyCheck(rows, { ...after, known: fresh('known'), inferred: fresh('inferred'), unsure: fresh('unsure'), gap: fresh('gap') }, clock)) changed.set(r.id, r);
    saveRows([...changed.values()]);
    onSave({ ...state, asks, current: null });
  };
  return <ItemCard item={picked.item} file={file} silent grab note={`第 ${state.asks.length + 1} 題`} nextLabel="下一題" onAnswer={answer} onNext={() => undefined} />;
}

function Outcome({ subject, map, asks, summary, wordMiss, single, returned, onClose }: { subject: FoundationSubject; map: SkillMap; asks: OpenCheck['asks']; summary: CheckSummary; wordMiss: number; single: boolean; returned: boolean; onClose: () => void }) {
  const { rows, prefs } = useFoundation();
  const head = useRef<HTMLHeadingElement>(null);
  const [warm, setWarm] = useState(!returned && summary.none_right && summary.start !== null);
  const closed = useRef(false);
  useEffect(() => {
    head.current?.focus();
  }, [warm]);
  useEffect(() => {
    if (closed.current) return;
    closed.current = true;
    onClose();
  });
  const name = (id: SkillId): string => map.skills.get(id)?.name ?? '';
  if (warm && summary.start) return <FirstStep id={summary.start} name={name(summary.start)} onDone={() => setWarm(false)} />;
  const start = summary.start ? map.skills.get(summary.start) : undefined;
  const more = [...summary.gap, ...summary.unsure].filter((id) => id !== summary.start);
  // 還不能算「會」、但有做對的，一樣先寫出來。
  const right = [...new Set(asks.filter((a) => a.answer === 'right' && !summary.known.includes(a.skill)).map((a) => a.skill))];
  // 選了好幾科的人：還沒找過起點的，直接接下去。
  const others = single ? [] : prefs.subjects.filter((s) => s !== subject && checkRoutes(map, s, null).length > 0 && ![...map.skills.values()].some((k) => k.subject === s && rows.has(k.id)));
  const optional = (map.index.subjects.find((s) => s.subject === subject)?.routes ?? []).filter((r) => r.optional);
  return (
    <div className="space-y-6">
      <section>
        <h2 ref={head} tabIndex={-1} className="text-section font-bold outline-none">
          {summary.known.length > 0 ? '你會' : right.length > 0 ? '這些題目你做對了' : '這次先看到這裡'}
        </h2>
        {summary.known.length > 0 ? (
          <ul className="mt-2 ml-5 list-disc space-y-1">
            {summary.known.map((id) => (
              <li key={id}>{name(id)}</li>
            ))}
          </ul>
        ) : (
          right.length === 0 && <p className="mt-1 text-muted">沒看到的只是還沒學。從下面這一個開始，學得最快。</p>
        )}
        {right.length > 0 && (
          <>
            {summary.known.length > 0 && <p className="mt-3 max-w-3xl text-muted">這些也有做對，再練一下就穩：</p>}
            <ul className="mt-2 ml-5 list-disc space-y-1">
              {right.map((id) => (
                <li key={id}>
                  {name(id)}：做對 {asks.filter((a) => a.skill === id && a.answer === 'right').length} 題
                </li>
              ))}
            </ul>
          </>
        )}
        {summary.inferred.length > 0 && (
          <p className="mt-3 max-w-3xl text-muted">
            更前面的這 {summary.inferred.length} 個先不用學，之後各抽 2 題確認：{nameList(summary.inferred.map(name))}。
          </p>
        )}
      </section>
      {start && (
        <Section title="從這裡開始">
          <p className="text-card font-bold">{start.name}</p>
          <p className="mt-1 max-w-3xl text-muted">學完你可以{start.goal}。</p>
          <Link to={skillPath(start.id)} className={btn('primary', 'lg', 'mt-4')}>
            開始這一課
          </Link>
          {more.length > 0 && (
            <Disclosure summary={`之後再看的 ${more.length} 個`} className="mt-3">
              <ul className="ml-5 list-disc space-y-1 pb-2">
                {more.map((id) => (
                  <li key={id}>{name(id)}</li>
                ))}
              </ul>
            </Disclosure>
          )}
        </Section>
      )}
      {wordMiss >= 2 && (
        <Section title="今天也學 5 個字">
          <p className="text-muted">單字夠用，文法和閱讀會輕鬆很多。</p>
          <Link to="/words" className={btn('secondary', 'md', 'mt-3')}>
            到單字
          </Link>
        </Section>
      )}
      {summary.all_known && !single && optional.length > 0 && (
        <Section title="想找哪一塊？" note={`這次沒看到：${nameList(optional.map((r) => r.name))}。`}>
          <Rows>
            {optional.map((r) => (
              <Row key={r.name} to={`/foundation/check/${subject}?route=${encodeURIComponent(r.name)}`} title={r.name} note="最多 6 題" />
            ))}
          </Rows>
        </Section>
      )}
      {summary.all_known && summary.next_units.length > 0 && (
        <DataArea>
          <NextUnits refs={summary.next_units} />
        </DataArea>
      )}
      {others.length > 0 && (
        <Section title="接著看別科" note="每一科最多 13 題，可以分幾天做。">
          <Rows>
            {others.map((s) => (
              <Row key={s} to={`/foundation/check/${s}`} title={`${subjectName(s)}找起點`} />
            ))}
          </Rows>
        </Section>
      )}
      <Link to="/foundation" className={btn(start || summary.all_known ? 'secondary' : 'primary', 'lg')}>
        回到基礎能力
      </Link>
    </div>
  );
}
function NextUnits({ refs }: { refs: readonly string[] }) {
  const ix = use(loadUnitIndex());
  const units = refs.flatMap((r) => {
    const found = findUnit(ix, ...(r.split('/') as [string, string]));
    return found ? [found] : [];
  });
  return (
    <Section title="基礎夠了，可以接著複習單元">
      <Rows>
        {units.slice(0, 6).map(({ subject, unit }) => (
          <Row key={`${subject.code}/${unit.code}`} to={unitPath(subject.code, unit.code)} title={unit.name} note={subject.name} />
        ))}
      </Rows>
    </Section>
  );
}
/** 一題都沒做對的人：先帶他做一步，做出來再給起點。 */
function FirstStep({ id, name, onDone }: { id: SkillId; name: string; onDone: () => void }) {
  const { file } = use(loadSkill(id));
  const [done, setDone] = useState<boolean | null>(null);
  // 最後一題的按鈕已經不在畫面上：焦點接到這裡，鍵盤和報讀才知道換了。
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), []);
  return (
    <div className="space-y-4">
      <h2 ref={head} tabIndex={-1} className="text-section font-bold outline-none">{done === null ? '先一起做一題' : done ? `你剛剛做出了「${name}」的最後一步` : `「${name}」的步驟，你已經看過一次了`}</h2>
      {done === null && <p className="text-muted">前面的步驟都寫好了，只要做最後一步。</p>}
      <Faded
        file={file}
        nextLabel="看從哪裡開始"
        onNext={onDone}
        onAnswer={(o) => {
          setDone(o.correct);
          recordFaded(id, o);
        }}
      />
    </div>
  );
}
