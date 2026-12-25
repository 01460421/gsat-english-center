/**
 * 首頁的主要下一步（TodayHero）與「接著做」（NextList）；順序見 nextSteps.ts。只讀這台裝置的紀錄，不打 API、不下載 /data/。
 * 由 HomePage 用 React.lazy 載入：連帶歷屆、模擬考、練習、單字的紀錄程式，不能打包進主程式。
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { CardChevron, Rows, rowLinkCls } from '../../components/ui/Card';
import { Mark } from '../../components/ui/Mark';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { btn } from '../../components/ui/buttons';
import { usePracticeHistory } from '../practice/history';
import { computeLocalStats } from '../progress/localStats';
import { dueStudy } from '../study/dueCounts';
import { useStudyLock } from '../study/owner';
import { taiwanDay } from '../tutor/day';
import { useRecords } from '../tutor/store';
import { useMistakes, useSrs } from '../vocab/state';
import { collectContinueItems } from './continueItems';
import { computeNextSteps, type NextStep } from './nextSteps';

/** now 是進首頁的時間：兩區用同一個，換頁回來就會更新。 */
function useSteps(now: number): NextStep[] {
  const srs = useSrs();
  const mistakes = useMistakes();
  const history = usePracticeHistory();
  const records = useRecords();
  const lock = useStudyLock();
  // 還不知道是誰登入時讀不到單元的練習；知道了再算一次。
  const at = `${now} ${lock ?? ''}`;
  const [state, setState] = useState(() => ({ at, list: collectContinueItems(now) }));
  if (state.at !== at) setState({ at, list: collectContinueItems(now) });
  const unfinished = state.list;
  return computeNextSteps(unfinished, computeLocalStats(srs.value, mistakes.value, history.value, now), history.value, dueStudy(records, taiwanDay(now)));
}

/** 超過這個長度的名稱（「文意選填・超越頂標」）在 320px 會放不下一行，改用可以換行的螢光筆。 */
const MARK_ONE_LINE = 8;

export function TodayHero({ now }: { now: number }) {
  const [step] = useSteps(now);
  if (!step) return null;
  const { verb, mark } = step.hero;
  return (
    <div data-testid="primary-step" className="lg:flex lg:flex-wrap lg:items-center lg:gap-x-9 lg:gap-y-4">
      <div className="min-w-0">
        <h1 className="text-hero text-balance lg:text-hero-lg">
          {verb} <Mark run={mark.length > MARK_ONE_LINE}>{mark}</Mark>
        </h1>
        <p className="mt-1 flex items-center gap-3 text-muted tabular-nums">
          {step.detail}
          {step.progress && <ProgressBar value={step.progress.answered} max={step.progress.total} className="w-28" />}
        </p>
      </div>
      <Link to={step.to} className={btn('primary', 'lg', 'mt-4 min-h-13 w-full text-[1.0625rem] font-bold lg:mt-0 lg:min-h-14 lg:w-auto lg:px-8 lg:text-lg')}>
        {step.action}
      </Link>
    </div>
  );
}

export function NextList({ now }: { now: number }) {
  const [, ...others] = useSteps(now);
  return (
    <Rows>
      {others.map((step) => (
        <li key={step.key}>
          <Link to={step.to} data-testid="secondary-step" className={rowLinkCls}>
            <span className="min-w-0 flex-1">
              <span className="block text-lg leading-normal font-bold">{step.title}</span>
              <span className="flex items-center gap-3 text-meta text-muted tabular-nums">
                {step.detail}
                {step.progress && <ProgressBar value={step.progress.answered} max={step.progress.total} className="max-w-30 min-w-10 flex-1" />}
              </span>
            </span>
            {step.resume && <span className="shrink-0 text-control font-semibold">{step.resume}</span>}
            <CardChevron />
          </Link>
        </li>
      ))}
    </Rows>
  );
}
