/**
 * 首頁「今天練什麼」的內容（順序見 nextSteps.ts）。只讀這台裝置的紀錄，不打 API、不下載 /data/。
 * 由 HomePage 用 React.lazy 載入：連帶歷屆、模擬考、練習、單字的紀錄程式，不能打包進主程式。
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { cardFrameCls } from '../../components/ui/Card';
import { btn } from '../../components/ui/buttons';
import { usePracticeHistory } from '../practice/history';
import { computeLocalStats } from '../progress/localStats';
import { useMistakes, useSrs } from '../vocab/state';
import { collectContinueItems } from './continueItems';
import { computeNextSteps } from './nextSteps';

export default function TodaySteps() {
  const srs = useSrs();
  const mistakes = useMistakes();
  const history = usePracticeHistory();
  // 以進首頁的時間為準；換頁回來就會更新。
  const [now] = useState(() => Date.now());
  const [unfinished] = useState(() => collectContinueItems(now));
  const [primary, ...others] = computeNextSteps(unfinished, computeLocalStats(srs.value, mistakes.value, history.value, now), history.value);
  if (!primary) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 rounded-card border border-primary bg-primary-soft p-4" data-testid="primary-step">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-primary">{primary.tag}</p>
          <h3 className="text-card">{primary.title}</h3>
          <p className="text-meta text-muted">{primary.detail}</p>
        </div>
        <Link to={primary.to} className={btn('primary', 'md', 'shrink-0')}>
          {primary.action}
        </Link>
      </div>
      <ul className="grid grid-cols-2 gap-2">
        {others.map((step) => (
          <li key={step.key} className="min-w-0">
            <Link to={step.to} className={`${cardFrameCls} block h-full px-3 py-2 hover:border-primary`} data-testid="secondary-step">
              <span className="block text-xs text-muted">{step.tag}</span>
              <span className="block text-meta font-semibold">{step.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
