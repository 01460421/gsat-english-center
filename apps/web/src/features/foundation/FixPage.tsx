/**
 * 從錯題來（/foundation/fix）：?ref= 是一題考題，?skill= 是整份卷子歸納出來的能力；?from= 是回去的地方。
 * 先試 2 題：都會 → 回去看詳解；不會 → 從這一個補起。考題的對錯本身不改能力狀態。
 */
import { isSkillId, type SkillId } from '@gsat/shared/foundation';
import { newDrill, statusOf, type Drill, type DrillOutcome } from '@gsat/shared/foundation/engine';
import { use, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { Row, Rows, Section } from '../../components/ui/Card';
import { useSession, useSessionWidth } from '../../lib/contentWidth';
import { DrillRunner } from './components/DrillRunner';
import { FoundationShell, StatusBadge, SubHeader } from './components/Shell';
import { loadBridge, loadMap, skillPath } from './data';
import { safeBack, useBackLabel, withBack } from './back';
import { Counter, Missing } from './SkillPage';
import { newSeed, pickSkill, useFoundation } from './store';
import { SURE } from './examHints';

export default function FixPage() {
  const [params] = useSearchParams();
  const onWorking = useSessionWidth();
  return (
    <FoundationShell key={params.toString()}>
      <Body refId={params.get('ref')} skill={params.get('skill')} from={safeBack(params.get('from'))} onWorking={onWorking} />
    </FoundationShell>
  );
}

function Body({ refId, skill, from, onWorking }: { refId: string | null; skill: string | null; from: string | null; onWorking: (working: boolean) => void }) {
  const map = use(loadMap('map'));
  const bridge = use(loadBridge());
  const { rows } = useFoundation();
  const ids: SkillId[] = (isSkillId(skill) ? [skill] : ((refId && bridge.items[refId]) || [])).filter((id) => map.skills.has(id));
  const exam = refId ? Object.values(bridge.skills).flat().find((x) => x.ref === refId) : undefined;
  const back = from ?? exam?.href ?? null;
  // 從學習報告、加強卷來的，回去的地方不是考題。
  const fromExam = back !== null && /^\/(?:exams|math|chinese|social|science)\//.test(back);
  const one = fromExam && (refId !== null || /#(?:q|mq|sq|nq|zq)-/.test(back));
  const todo = ids.filter((id) => !SURE.includes(statusOf(rows.get(id))));
  const backLabel = useBackLabel(back, map);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [end, setEnd] = useState<{ id: SkillId; outcome: DrillOutcome } | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  useSession(drill !== null, onWorking);
  useEffect(() => {
    if (end) head.current?.focus();
  }, [end]);
  if (ids.length === 0) return <Missing />;
  const title = exam ? `${exam.label}可能用到` : '先確認基礎';
  const header = <SubHeader back={{ to: back ?? '/foundation', label: back ? backLabel : '基礎能力' }} title={title} docTitle={title} />;
  const name = (id: SkillId): string => map.skills.get(id)!.name;
  const start = (id: SkillId): void => {
    setEnd(null);
    setDrill(newDrill('fix', [id], newSeed(), { start: 2 }));
  };
  if (drill)
    return (
      <>
        {header}
        <DrillRunner
          drill={drill}
          map={map}
          onChange={setDrill}
          onDone={(outcome, d) => {
            setDrill(null);
            setEnd({ id: d.skills[0]!, outcome });
          }}
          progress={(at) => (
            <>
              {name(drill.skills[0]!)}・<Counter kind="fix" at={at} />
            </>
          )}
        />
      </>
    );
  const rest = end ? todo.filter((id) => id !== end.id) : [];
  const toExam = back && (
    <Link to={back} className={btn(end?.outcome === 'ok' && rest.length === 0 ? 'primary' : 'secondary', 'lg')}>
      {backLabel}
    </Link>
  );
  if (end)
    return (
      <>
        {header}
        <h2 ref={head} tabIndex={-1} className="text-section font-bold outline-none">
          {end.outcome === 'ok' ? `「${name(end.id)}」沒問題` : `從「${name(end.id)}」補起來`}
        </h2>
        <p className="mt-1 max-w-3xl text-muted">
          {end.outcome === 'ok' ? (rest.length > 0 ? '這一塊會了，可以再看下一個。' : one ? '基礎沒問題，回去看詳解，找出這一題卡在哪一步。' : '這個基礎沒問題，不用再補。') : one ? '這一課大約 5 分鐘。補完再回去看那一題，會清楚很多。' : '這一課大約 5 分鐘。'}
        </p>
        <div className={`${buttonRowCls} mt-5`}>
          {end.outcome !== 'ok' && (
            <Link to={withBack(skillPath(end.id), back)} onClick={() => pickSkill(end.id)} className={btn('primary', 'lg')}>
              開始這一課
            </Link>
          )}
          {end.outcome === 'ok' && rest[0] && (
            <button type="button" onClick={() => start(rest[0]!)} className={btn('primary', 'lg')}>
              再試「{name(rest[0])}」
            </button>
          )}
          {toExam}
        </div>
      </>
    );
  return (
    <>
      {header}
      {todo.length === 0 ? (
        <>
          <p className="max-w-3xl">這幾個基礎你都確認過了。基礎沒問題，回去看詳解就好。</p>
          <div className="mt-5">{toExam}</div>
        </>
      ) : (
        <>
          <p className="max-w-3xl text-muted">先試 2 題，就知道{one ? '是基礎還是這一題本身的問題' : '要不要補'}。</p>
          <button type="button" onClick={() => start(todo[0]!)} className={btn('primary', 'lg', 'mt-4')}>
            先試 2 題：{name(todo[0]!)}
          </button>
        </>
      )}
      <Section title="用到的基礎" className="mt-8">
        <Rows>
          {ids.map((id) => (
            <Row key={id} to={withBack(skillPath(id), back)} title={name(id)} note={map.skills.get(id)!.goal} end={<StatusBadge status={statusOf(rows.get(id))} />} />
          ))}
        </Rows>
      </Section>
    </>
  );
}
