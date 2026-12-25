/**
 * 一題的本站詳解：看答案（練習模式、依主題挑歷屆題）或交卷後才畫出來，那時才下載那一卷的 /data/social/solutions/{id}.json。
 *
 * 單選題：考什麼 → 怎麼讀資料 → 推理 → 其他選項錯在哪（先列學生選的那個）→ 帶走的重點與常見錯誤。
 * 非選擇題：先放示範答案與自我檢查，再放推理。自我檢查是本站列的重點，不是官方的給分標準，不換算成分數。
 * 交卷後一次出現六十多題：答對的先收起來，答錯、沒作答與非選擇題直接打開。
 * 還沒公開的題目（詳解檔裡沒有）照實寫；下載失敗只影響詳解區，可以原地再試。
 */
import { gradeSocialSingle, type SocialGroup, type SocialItem, type SocialModelAnswerPart, type SocialSolution, type SocialTimeSensitiveFact } from '@gsat/shared';
import { Component, Suspense, use, useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { btn } from '../../../components/ui/buttons';
import { calloutCls } from '../../../components/ui/Card';
import { Check } from '../../../components/ui/Check';
import { Disclosure } from '../../../components/ui/Disclosure';
import { forgetFailedLoads } from '../../../data/client';
import { useAttemptSelector, useAttemptStore } from '../../exams/AttemptContext';
import { loadSelfChecks, saveSelfCheck } from '../attempt';
import { loadSocialSolutions, loadSocialUnitList } from '../data';
import { useSocialScope } from '../scope';

class SolutionBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert">
        <p>詳解載入失敗，請檢查網路後再試一次。</p>
        <button type="button" onClick={this.props.onRetry} className={btn('link', 'sm')}>
          再試一次
        </button>
      </div>
    );
  }
}

/** 「怎麼讀資料」每一條前面的名稱：題幹、題文、選項，或圖號、表號。 */
export function readingLabel(ref: string, item: SocialItem, group: SocialGroup): string {
  if (ref === 'text') return '題幹';
  if (ref === 'group.text') return '題文';
  if (ref === 'options') return '選項';
  const [owner, id] = ref.split('.');
  const source = owner === 'group' ? group : item;
  const figure = source.figures.find((f) => f.id === id);
  if (figure) return figure.label ?? '圖';
  const table = source.tables.find((t) => t.id === id);
  if (table) return table.caption ?? (table.kind === 'answer_form' ? '作答表格' : '表格');
  return '資料';
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h4 className="font-bold">{title}</h4>
      {children}
    </div>
  );
}

const PART_KIND: Record<SocialModelAnswerPart['kind'], string> = { choice: '勾選', text: '', drawing: '畫圖' };

function ModelAnswer({ parts }: { parts: readonly SocialModelAnswerPart[] }) {
  return (
    <Block title="示範答案">
      <p className="text-meta text-muted">這是其中一種寫法，意思對、說得完整就可以，不必一字不差。</p>
      <dl className="divide-y divide-line">
        {parts.map((p, i) => {
          const notes = [PART_KIND[p.kind], p.points !== null && `${p.points} 分`, p.limit !== null && `${p.limit} 字以內`].filter(Boolean);
          return (
            <div key={i} className="py-2">
              <dt className="text-meta text-muted">
                <span className="font-semibold text-fg">{p.label}</span>
                {notes.length > 0 && `（${notes.join('・')}）`}
              </dt>
              <dd className="mt-0.5 break-words">
                {p.lead_in && <span className="text-muted">{p.lead_in}</span>}
                {p.text}
              </dd>
            </div>
          );
        })}
      </dl>
    </Block>
  );
}

function SelfCheck({ points, itemKey }: { points: readonly string[]; itemKey: string }) {
  const attemptId = useAttemptStore().getState().examId;
  const [checked, setChecked] = useState<readonly number[]>(() => (loadSelfChecks(attemptId)[itemKey] ?? []).filter((i) => i >= 0 && i < points.length));
  const titleId = useId();
  const toggle = (i: number, on: boolean) => {
    const next = on ? [...checked, i].sort((a, b) => a - b) : checked.filter((n) => n !== i);
    setChecked(next);
    saveSelfCheck(attemptId, itemKey, next);
  };
  return (
    <div role="group" aria-labelledby={titleId}>
      <h4 id={titleId} className="font-bold">
        自我檢查
      </h4>
      <p className="text-meta text-muted">對照你寫在紙上的答案，做到的打勾。這些是本站列的重點，不是官方的給分標準。</p>
      <div className="mt-1">
        {points.map((p, i) => (
          <Check key={i} label={p} checked={checked.includes(i)} onChange={(e) => toggle(i, e.currentTarget.checked)} labelClassName="items-start! py-2" className="mt-0.5" />
        ))}
      </div>
      <p role="status" className="text-meta text-muted tabular-nums">
        做到 {checked.length}／{points.length} 點
      </p>
    </div>
  );
}

const today = () => new Date().toLocaleDateString('sv-SE');

function TimeSensitive({ facts }: { facts: readonly SocialTimeSensitiveFact[] }) {
  return (
    <Block title="可能會變的資料">
      <ul className="ml-5 list-disc space-y-1 text-meta">
        {facts.map((f, i) => (
          <li key={i} className="break-words">
            {f.claim.replace(/。$/, '')}。
            <span className="text-muted">
              （{f.as_of} 查證，來源：{f.source}）{f.review_by < today() && '這項資料已經過了預定重查的日期，可能已經改變。'}
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

/** 主題名稱連到「依主題挑歷屆題」。清單沒讀到時不顯示，詳解照常。 */
function UnitLinks({ ids }: { ids: readonly string[] }) {
  const { units } = use(loadSocialUnitList());
  const found = ids.flatMap((id) => units.find((u) => u.id === id) ?? []);
  return (
    <p className="flex flex-wrap items-center gap-x-3 text-meta">
      <span className="text-muted">練同主題的題目：</span>
      {found.map((u) => (
        <Link key={u.id} to={`/social/units?unit=${u.id}`} className={btn('link', 'sm', 'min-h-11! text-left whitespace-normal! lg:min-h-9!')}>
          {u.name}
        </Link>
      ))}
    </p>
  );
}

class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** 回報：線上回報還沒開放（同站內其他頁），照實寫現在能做的事。 */
function ReportSolution({ year, item }: { year: number; item: SocialItem }) {
  return (
    <Disclosure
      variant="inline"
      className="text-meta"
      summary={
        <>
          回報詳解錯誤<span className="font-normal text-muted">（即將開放）</span>
        </>
      }
    >
      <p className="pb-1 text-muted">
        線上回報即將開放。在那之前，如果覺得詳解有錯，請先不要照著記：
        {item.type === 'single' ? '答案以官方公布的為準，' : ''}
        把「{year} 學年度社會第 {item.label} 題」和你的疑問記下來問老師。這份詳解由 AI 撰寫，再由 AI 獨立解一次來核對，沒有經過老師審查，仍然可能有錯。
      </p>
    </Disclosure>
  );
}

function Details({ sol, item, group, itemKey, answer }: { sol: SocialSolution; item: SocialItem; group: SocialGroup; itemKey: string; answer: unknown }) {
  // 學生選的那個錯誤選項排第一。
  const wrong = [...sol.wrong_options].sort((a, b) => Number(b.option === answer) - Number(a.option === answer));
  return (
    <div className="space-y-5">
      {sol.model_answer && <ModelAnswer parts={sol.model_answer.parts} />}
      {sol.self_check.length > 0 && <SelfCheck points={sol.self_check} itemKey={itemKey} />}
      <Block title="這題考什麼">
        <p>{sol.tested}</p>
      </Block>
      {sol.reading.length > 0 && (
        <Block title="怎麼讀資料">
          <ul className="space-y-1.5">
            {sol.reading.map((r, i) => (
              <li key={i} className="break-words">
                <span className="font-semibold">{readingLabel(r.ref, item, group)}：</span>
                {r.how}
              </li>
            ))}
          </ul>
        </Block>
      )}
      <Block title="推理步驟">
        <ol className="ml-5 list-decimal space-y-1.5">
          {sol.reasoning.map((r, i) => (
            <li key={i} className="pl-1 break-words">
              {r}
            </li>
          ))}
        </ol>
      </Block>
      {wrong.length > 0 && (
        <Block title={item.type === 'single' ? '其他選項錯在哪' : '其他項目為什麼不勾'}>
          <ul className="space-y-1.5">
            {wrong.map((w) => (
              <li key={w.option} className="break-words">
                <span className="font-semibold">
                  {item.type === 'single' ? `(${w.option})` : `${w.option}：`}
                  {w.option === answer && <span className="text-bad"> 你選的</span>}
                </span>
                {item.type === 'single' && ' '}
                {w.why}
              </li>
            ))}
          </ul>
        </Block>
      )}
      <Block title="下次遇到這種題">
        <p>{sol.takeaway}</p>
        <p>
          <span className="font-semibold">容易犯的錯：</span>
          {sol.common_mistake}
        </p>
      </Block>
      {sol.time_sensitive.length > 0 && <TimeSensitive facts={sol.time_sensitive} />}
      <div>
        <Quiet>
          <Suspense fallback={null}>
            <UnitLinks ids={sol.units} />
          </Suspense>
        </Quiet>
      </div>
    </div>
  );
}

function Loaded({ item, group, itemKey }: { item: SocialItem; group: SocialGroup; itemKey: string }) {
  const { paperId, year } = useSocialScope();
  const sol = use(loadSocialSolutions(paperId)).items[String(item.no)];
  const answer = useAttemptSelector((s) => s.answers[itemKey]);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  if (!sol) return <p className="text-meta text-muted">這一題的詳解還在確認，確認好才會放上來。</p>;
  const collapsed = submitted && item.type === 'single' && gradeSocialSingle(item, answer).status === 'correct';
  return (
    <Disclosure
      open={!collapsed}
      summary={
        <span>
          本站詳解
          <span className="ml-2 text-meta font-normal text-muted">AI 撰寫・已獨立解題核對</span>
        </span>
      }
    >
      <div className="mt-2">
        <Details sol={sol} item={item} group={group} itemKey={itemKey} answer={answer} />
        <ReportSolution year={year} item={item} />
      </div>
    </Disclosure>
  );
}

export function SolutionView({ item, group, itemKey }: { item: SocialItem; group: SocialGroup; itemKey: string }) {
  const [retry, setRetry] = useState(0);
  return (
    <section aria-label={`第 ${item.label} 題詳解`} className={`mt-4 ${calloutCls} py-2! lg:px-5`}>
      <SolutionBoundary
        key={retry}
        onRetry={() => {
          forgetFailedLoads();
          setRetry((n) => n + 1);
        }}
      >
        <Suspense
          fallback={
            <p role="status" className="py-2 text-meta text-muted">
              詳解載入中…
            </p>
          }
        >
          <Loaded item={item} group={group} itemKey={itemKey} />
        </Suspense>
      </SolutionBoundary>
    </section>
  );
}
