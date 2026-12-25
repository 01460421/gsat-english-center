/**
 * 能力頁（/foundation/:subject/:slug）：先試 3 題 → 短課 → 例題 → 補一步 → 常見錯誤 → 練習 → 用在考題裡。
 * 找起點已經看出還不會的（從這裡補），直接從短課開始，試題放到練習旁邊。
 * 什麼都不鎖，想先看哪一塊都可以。?view=review 只留一句重點、例題、常見錯誤與 5 題自測。
 * ?back= 是去補先備的人要回去的地方。
 */
import { isFoundationSubject, isSkillId, OPENS_NEXT, type MistakeKind, type SkillId } from '@gsat/shared/foundation';
import { newDrill, statusOf, type Drill, type DrillKind, type DrillOutcome, type IndexSkill } from '@gsat/shared/foundation/engine';
import { Suspense, use, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { calloutCls, Row, Rows, Section } from '../../components/ui/Card';
import { Disclosure } from '../../components/ui/Disclosure';
import { settled } from '../study/settled';
import { safeBack, useBackLabel, withBack } from './back';
import { DrillRunner } from './components/DrillRunner';
import { ExamLinksArea } from './components/ExamLinksArea';
import { Credits, Example, Faded, LessonBody, Mistakes } from './components/Lesson';
import { Md } from './components/Md';
import { lastMiss, MissedItem } from './components/Missed';
import { FoundationShell, StatusBadge, SubHeader } from './components/Shell';
import { loadMap, loadSkill, skillPath, subjectName, type SkillMap } from './data';
import { nextFor } from './next';
import { clockNow, foundationState, joinSubject, newSeed, openDrill, saveOpenDrill, useFoundation } from './store';
import { recordFaded, statusWhy, whenText } from './words';

export default function SkillPage() {
  const { subject = '', slug = '' } = useParams();
  const id = `f.${subject}.${slug}`;
  if (!isFoundationSubject(subject) || !isSkillId(id)) return <Missing />;
  return (
    <FoundationShell key={id}>
      <SkillBody id={id} />
    </FoundationShell>
  );
}
/** 從別的地方連過來的（?back=，錯題那一頁是 ?from=）要回得去；看得出是哪一科就連到那一科。 */
export function Missing() {
  const { subject } = useParams();
  const [params] = useSearchParams();
  const back = safeBack(params.get('back') ?? params.get('from'));
  return (
    <>
      <SubHeader back={{ to: '/foundation', label: '基礎能力' }} title="找不到這一頁" docTitle="找不到這一頁" />
      <p>這個能力還沒有內容，或是網址不對。</p>
      {(back !== null || isFoundationSubject(subject)) && (
        <div className={`${buttonRowCls} mt-5`}>
          {back !== null && (
            <Suspense fallback={<BackLink to={back} label="回到剛剛那一頁" />}>
              <NamedBack to={back} />
            </Suspense>
          )}
          {isFoundationSubject(subject) && (
            <Link to={`/foundation/${subject}`} className={btn('secondary', 'lg')}>
              看{subjectName(subject)}的全部能力
            </Link>
          )}
        </div>
      )}
    </>
  );
}
const BackLink = ({ to, label }: { to: string; label: string }) => (
  <Link to={to} className={btn('primary', 'lg')}>
    {label}
  </Link>
);
function NamedBack({ to }: { to: string }) {
  const map = use(settled(loadMap('map')));
  return map ? <NamedBackLink to={to} map={map} /> : <BackLink to={to} label="回到剛剛那一頁" />;
}
const NamedBackLink = ({ to, map }: { to: string; map: SkillMap }) => <BackLink to={to} label={useBackLabel(to, map)} />;

function SkillBody({ id }: { id: SkillId }) {
  const map = use(loadMap('map'));
  const info = map.skills.get(id);
  if (!info) return <Missing />;
  return <Skill id={id} map={map} />;
}

function Skill({ id, map }: { id: SkillId; map: SkillMap }) {
  const info = map.skills.get(id)!;
  const { file } = use(loadSkill(id));
  const { rows } = useFoundation();
  const row = rows.get(id);
  const status = statusOf(row);
  const { today } = clockNow();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const review = params.get('view') === 'review';
  const back = safeBack(params.get('back'));
  const backLabel = useBackLabel(back, map);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [resume, setResume] = useState<Drill | null>(() => openDrill(id));
  const [end, setEnd] = useState<{ drill: Drill; outcome: DrillOutcome } | null>(null);
  const [fadedOpen, setFadedOpen] = useState(0);
  const [fadedShown, setFadedShown] = useState(false);
  const fadedBox = useRef<HTMLDivElement>(null);
  const showFaded = (): void => {
    flushSync(() => setFadedShown(true));
    fadedBox.current?.focus({ preventScroll: true });
  };
  const top = useRef<HTMLDivElement>(null);
  // 去補先備：先回到這一課，再從這一課回到原來的地方。
  const here = withBack(skillPath(id), back);
  /** 已經知道還不會、或已經開始學的：短課放最前面，不再先叫他試。 */
  const lessonFirst = status === 'gap' || status === 'learning';
  const sure = ['confirmed', 'today', 'solid', 'kept', 'precram'].includes(status);

  const set = (d: Drill | null): void => {
    setDrill(d);
    saveOpenDrill(id, d);
  };
  const start = (kind: DrillKind): void => {
    setEnd(null);
    setResume(null);
    set(newDrill(kind, [id], newSeed(), status === 'gap' || status === 'new' ? {} : { start: status === 'learning' ? 1 : 2 }));
  };
  /** 補一步、練習、先試 3 題沒過：這一科算選過的，明天的複習才接得到。先試就都會的不算。 */
  const began = (): void => {
    if (!drill || drill.kind === 'practice' || statusOf(foundationState().rows.get(id)) === 'learning') joinSubject(id);
  };
  const running = drill !== null;
  useEffect(() => {
    if (running) window.scrollTo({ top: 0 });
  }, [running]);
  const ended = end !== null;
  const wasEnded = useRef(false);
  useEffect(() => {
    // 從結果回到短課：從頭開始看。
    if (wasEnded.current && !ended) window.scrollTo({ top: 0 });
    wasEnded.current = ended;
  }, [ended]);

  const header = (
    <SubHeader back={{ to: `/foundation/${info.subject}`, label: subjectName(info.subject) }} title={info.name} docTitle={info.name}>
      {!drill && (
        <>
          <p className="mt-1 max-w-3xl text-muted">學完你可以{file.goal}。</p>
          <details className="group mt-2 max-w-3xl">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
              <StatusBadge status={status} />
              <span className="text-meta text-muted underline">為什麼</span>
            </summary>
            <p className="text-meta text-muted">{statusWhy(row, today, file.families)}</p>
          </details>
        </>
      )}
    </SubHeader>
  );
  const backBar = back && (
    <Link to={back} className={btn('secondary', 'md')}>
      {backLabel}
    </Link>
  );

  if (drill)
    return (
      <div ref={top}>
        {header}
        <DrillRunner
          drill={drill}
          map={map}
          onChange={set}
          onDone={(outcome, d) => {
            set(null);
            setEnd({ outcome, drill: d });
          }}
          onTurn={began}
          onPrereq={(need) => navigate(withBack(skillPath(need), here))}
          progress={(at) => <Counter kind={drill.kind} at={at} />}
        />
        <button type="button" onClick={() => (setDrill(null), setResume(openDrill(id)))} className={btn('link', 'sm', 'mt-6')}>
          先離開，回到短課
        </button>
      </div>
    );

  if (end) {
    const same = mistakeAt(file.mistakes, [...end.drill.turns].reverse().find((t) => !t.correct)?.skill ?? null);
    const missed = lastMiss(end.drill.turns, id);
    return (
      <div ref={top} className="space-y-8">
        {header}
        <Result drill={end.drill} outcome={end.outcome} name={info.name} due={row?.core.due ?? null}>
          {end.outcome === 'ok' ? null : (
            <>
              {missed !== null && (
                <Section title="剛才卡住的這一題" level={3}>
                  <MissedItem id={id} itemRef={missed} />
                </Section>
              )}
              {same >= 0 && (
                <Section title="看這一種錯" level={3}>
                  <Mistakes file={{ ...file, mistakes: [file.mistakes[same]!] }} />
                </Section>
              )}
            </>
          )}
          <div className={buttonRowCls}>
            {backBar}
            {end.outcome === 'ok' ? (
              <NextSkill id={id} map={map} back={back} />
            ) : end.drill.kind === 'try3' ? (
              <>
                <button type="button" onClick={() => setEnd(null)} className={btn('primary', 'lg')}>
                  從短課開始
                </button>
                <button type="button" onClick={() => start('practice')} className={btn('secondary', 'lg')}>
                  直接練習
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setEnd(null)} className={btn('primary', 'lg')}>
                回到短課
              </button>
            )}
          </div>
        </Result>
        {(end.outcome === 'ok' || sure) && <ExamLinksArea id={id} sure={end.drill.kind === 'try3'} />}
      </div>
    );
  }

  if (review)
    return (
      <div className="space-y-6">
        {header}
        {backBar}
        <Section title="一句重點" divided={false}>
          <Md text={file.recall} className="max-w-3xl text-lg" />
        </Section>
        <Section title="例題">
          <Example file={file} />
        </Section>
        <Section title="常見錯誤">
          <Mistakes file={file} />
        </Section>
        <Section title="自測 5 題" note="由淺到深。這裡做錯不會把進度往回退。">
          <div className={buttonRowCls}>
            <button type="button" onClick={() => start('selfcheck')} className={btn('primary', 'lg')}>
              開始，5 題
            </button>
            <button type="button" onClick={() => setParams(back === null ? {} : { back }, { replace: true })} className={btn('secondary', 'lg')}>
              看整課
            </button>
          </div>
        </Section>
      </div>
    );

  return (
    <div className="space-y-6">
      {header}
      {backBar}
      {resume && (
        <div className={`${calloutCls} flex flex-wrap items-center justify-between gap-3`}>
          <p>
            <span className="font-semibold">進度已留著，回來接著做。</span>
            <span className="text-muted">上次做到第 {resume.turns.length + 1} 題。</span>
          </p>
          <button type="button" onClick={() => (setDrill(resume), setResume(null))} className={btn('primary', 'md')}>
            接著做
          </button>
        </div>
      )}
      {!sure && !resume && lessonFirst && (
        <nav aria-label="這一課" className="flex flex-wrap items-center gap-x-4">
          {status === 'learning' && (
            <button type="button" onClick={() => start('practice')} className={btn('primary', 'lg')}>
              接著練習
            </button>
          )}
          {[
            ['lesson', '短課'],
            ['example', '例題'],
            ['faded', '換你補一步'],
            ['practice', '練習'],
          ].map(([at, label]) => (
            <a key={at} href={`#${at}`} onClick={(e) => jump(e, at!)} className="inline-flex min-h-11 items-center underline underline-offset-2">
              {label}
            </a>
          ))}
        </nav>
      )}
      {!sure && !resume && !lessonFirst && (
        <Section title="可能早就會了？先試 3 題" divided={false} note="3 題都自己做對，就不用看這一課。">
          <button type="button" onClick={() => start('try3')} className={btn('primary', 'lg')}>
            先試 3 題
          </button>
        </Section>
      )}
      {sure && (
        <div className={buttonRowCls}>
          <Link to={withBack('?view=review', back)} className={btn('primary', 'lg')}>
            快速複習
          </Link>
          <button type="button" onClick={() => start('practice')} className={btn('secondary', 'lg')}>
            再練幾題
          </button>
        </div>
      )}
      <Section id="lesson" title="短課" note={file.used_in}>
        <LessonBody file={file} />
      </Section>
      <Section id="example" title="例題">
        <Example file={file} />
      </Section>
      <Section id="faded" title="換你補一步">
        {/* 手機上先收起來，整頁短一屏多；sm 以上照常攤開。 */}
        {!fadedShown && (
          <button type="button" onClick={showFaded} className={btn('secondary', 'lg', 'sm:hidden')}>
            看前面幾步，補最後一步
          </button>
        )}
        <div ref={fadedBox} tabIndex={-1} className={`outline-none ${fadedShown ? '' : 'max-sm:hidden'}`}>
          <Faded key={fadedOpen} file={file} onAnswer={(o) => (recordFaded(id, o), began())} onNext={() => setFadedOpen((n) => n + 1)} nextLabel="再做一次" />
        </div>
      </Section>
      <Section title="常見錯誤">
        <Mistakes file={{ ...file, mistakes: file.mistakes.slice(0, 1) }} />
        {file.mistakes.length > 1 && (
          <Disclosure summary={`再看 ${file.mistakes.length - 1} 種常見的錯`} variant="inline" className="mt-3 max-w-3xl">
            <div className="pt-2">
              <Mistakes file={{ ...file, mistakes: file.mistakes.slice(1) }} />
            </div>
          </Disclosure>
        )}
      </Section>
      <Section id="practice" title="練習" note="由淺到深，學起來就停，最多 12 題。隨時可以離開，進度會留著。">
        <div className={buttonRowCls}>
          <button type="button" onClick={() => start('practice')} className={btn('primary', 'lg')}>
            開始練習
          </button>
          {!sure && lessonFirst && (
            <button type="button" onClick={() => start('try3')} className={btn('secondary', 'lg')}>
              已經會了？先試 3 題
            </button>
          )}
        </div>
      </Section>
      {sure && <ExamLinksArea id={id} sure={status === 'confirmed'} />}
      <Related id={id} map={map} here={here} />
      <Credits file={file} />
    </div>
  );
}

/** 跳到這一頁的某一段：不改網址的 #（返回鍵才會回到上一頁），焦點跟著過去。 */
function jump(e: MouseEvent, id: string): void {
  e.preventDefault();
  const el = document.getElementById(id);
  if (!el) return;
  el.tabIndex = -1;
  el.scrollIntoView({ block: 'start' });
  el.focus({ preventScroll: true });
}

/** 剛才的錯法對到哪一種常見錯誤：看標的先備；對不到是 -1，不猜。 */
export function mistakeAt(list: ReadonlyArray<{ mistake: MistakeKind; skill?: SkillId }>, skill: SkillId | null): number {
  return skill ? list.findIndex((m) => m.skill === skill) : -1;
}
const TOTAL: Partial<Record<DrillKind, number>> = { try3: 3, selfcheck: 5, fix: 2, confirm: 2 };
export function Counter({ kind, at }: { kind: DrillKind; at: number }) {
  const total = TOTAL[kind];
  return <>第 {at + 1} 題{total !== undefined && `，共 ${total} 題`}</>;
}

function Result({ drill, outcome, name, due, children }: { drill: Drill; outcome: DrillOutcome; name: string; due: string | null; children: ReactNode }) {
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), []);
  const self = drill.turns.filter((t) => t.correct && t.hints === 0).length;
  const hinted = drill.turns.filter((t) => t.correct && t.hints > 0).length;
  const title =
    outcome === 'ok'
      ? drill.kind === 'try3'
        ? `「${name}」這幾題你都會`
        : drill.kind === 'selfcheck'
          ? '還記得很清楚'
          : '今天學起來了'
      : drill.kind === 'try3'
        ? '這一課看一下會更穩'
        : '今天先到這裡';
  return (
    <div className="space-y-6">
      <div>
        <h2 ref={head} tabIndex={-1} className="text-section font-bold outline-none">
          {title}
        </h2>
        <p className="mt-1 text-muted">
          {drill.kind === 'try3' && outcome !== 'ok'
            ? `${self > 0 ? `前面 ${self} 題自己做對了，` : ''}第 ${drill.turns.length} 題還沒，試到這裡就夠了。`
            : `${drill.turns.length} 題裡自己做對 ${self} 題${hinted > 0 ? `，看提示後做出 ${hinted} 題` : ''}。`}
          {outcome === 'ok' && drill.kind === 'practice' && `${due ? whenText(due, clockNow().today) : '之後'}換幾題再試一次。`}
          {outcome !== 'ok' && drill.kind === 'practice' && '進度已留著，下次接著做。'}
        </p>
      </div>
      {children}
    </div>
  );
}

/** 往下學哪一個：這一科還有缺的，先補缺的（和今天的複習同一個選法）；沒有缺的，接用到這個能力、而且先備都有了的。 */
function NextSkill({ id, map, back }: { id: SkillId; map: SkillMap; back: string | null }) {
  const { rows } = useFoundation();
  const mine = map.skills.get(id)!;
  const open = (s: IndexSkill): boolean => s.needs.every((n) => map.skills.get(n)?.subject !== mine.subject || OPENS_NEXT.includes(statusOf(rows.get(n))));
  const list = [...map.skills.values()].filter((s) => s.subject === mine.subject);
  const at = list.findIndex((s) => s.id === id);
  // 先備還沒開放的排後面（按了不會馬上卡住）；其次是用到這一個的；再來照能力表往下接，不會學完機率又跳回最前面。
  const after = (s: IndexSkill): number => (list.findIndex((x) => x.id === s.id) - at + list.length) % list.length;
  const planned = nextFor(map, rows, mine.subject, [id]);
  // 剛學會的這一個用到的先備不用再推薦：會了後面的，前面的多半也會。
  const under = new Set<SkillId>();
  for (const stack = [...mine.needs]; stack.length > 0; ) {
    const n = stack.pop()!;
    if (under.has(n)) continue;
    under.add(n);
    stack.push(...(map.skills.get(n)?.needs ?? []));
  }
  const onward = list
    .filter((s) => s.id !== id && !under.has(s.id) && statusOf(rows.get(s.id)) === 'new')
    .sort((a, b) => Number(open(b)) - Number(open(a)) || Number(b.needs.includes(id)) - Number(a.needs.includes(id)) || after(a) - after(b))[0];
  const next = planned && planned.id !== id && ['gap', 'learning', 'ready'].includes(statusOf(rows.get(planned.id))) ? planned : (onward ?? planned);
  return (
    <>
      {next && (
        <Link to={withBack(skillPath(next.id), back)} className={btn(back === null ? 'primary' : 'secondary', 'lg')}>
          下一個：{next.name}
        </Link>
      )}
      <Link to={`/foundation/${mine.subject}`} className={btn('secondary', 'lg')}>
        看全部能力
      </Link>
    </>
  );
}

function Related({ id, map, here }: { id: SkillId; map: SkillMap; here: string }) {
  const { rows } = useFoundation();
  const s = map.skills.get(id)!;
  const needs = s.needs.flatMap((n) => map.skills.get(n) ?? []);
  if (needs.length === 0) return null;
  return (
    <Section title="這一課用到的先備">
      <Rows>
        {needs.map((n) => (
          <Row key={n.id} to={withBack(skillPath(n.id), here)} title={n.name} end={<StatusBadge status={statusOf(rows.get(n.id))} />} />
        ))}
      </Rows>
    </Section>
  );
}
