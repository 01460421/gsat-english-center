/**
 * 首頁「今天練什麼」：一個主要的下一步，加上最多兩個其他選擇。順序：
 *   1. 最近一份做到一半的（continueItems.ts）；2. 現在該複習的單字；3. 其他做到一半的；4. 單字錯題本；
 *   5. 都沒有或不滿三個時補起步的選擇：還沒用過每日學習的先給每日學習，再來是做過最少組的題型、歷屆試題。
 */
import { PRACTICE_SECTION_TYPES } from '../../data/bank';
import { PRACTICE_SECTION_LABELS, sectionSlug } from '../practice/labels';
import type { PracticeHistory } from '../practice/history';
import type { LocalStats } from '../progress/localStats';
import { vocabSearch } from '../vocab/navigation';
import { continueKindLabel, type ContinueItem } from './continueItems';

export interface NextStep {
  key: string;
  /** 上方的小標：「接著做・歷屆試題」「單字」。 */
  tag: string;
  title: string;
  detail: string;
  /** 主要那一張的按鈕文字。 */
  action: string;
  to: string;
}

export const STEP_LIMIT = 3;

function starters(stats: LocalStats, history: PracticeHistory): NextStep[] {
  const done = (section: string) => Object.values(history.done).filter((r) => r.section === section).length;
  const section = PRACTICE_SECTION_TYPES.reduce((least, s) => (done(s) < done(least) ? s : least));
  const practice: NextStep = {
    key: 'start:practice',
    tag: '題型練習',
    title: `做一組${PRACTICE_SECTION_LABELS[section]}`,
    detail: '交卷後每題都有解析',
    action: '開始練習',
    to: `/${sectionSlug(section)}`,
  };
  const exams: NextStep = {
    key: 'start:exams',
    tag: '歷屆試題',
    title: '寫一份歷屆試題',
    detail: '可以不計時，隨時存檔',
    action: '選一份考卷',
    to: '/exams',
  };
  if (stats.vocab.cards > 0) return [practice, exams];
  const study: NextStep = {
    key: 'start:study',
    tag: '單字',
    title: '開始每日單字',
    detail: '每天學幾個新字',
    action: '開始學單字',
    to: `/words${vocabSearch('study')}`,
  };
  return [study, practice, exams];
}

export function computeNextSteps(unfinished: readonly ContinueItem[], stats: LocalStats, history: PracticeHistory): NextStep[] {
  const resume = unfinished.map(
    (item): NextStep => ({ key: item.key, tag: `接著做・${continueKindLabel(item.kind)}`, title: item.title, detail: item.detail, action: '繼續', to: item.to }),
  );
  const steps = resume.slice(0, 1);
  if (stats.vocab.dueNow > 0) {
    steps.push({
      key: 'due',
      tag: '單字',
      title: `複習 ${stats.vocab.dueNow.toLocaleString('zh-TW')} 個單字`,
      detail: '今天到期，複習完就不容易忘',
      action: '開始複習',
      to: `/words${vocabSearch('study')}`,
    });
  }
  steps.push(...resume.slice(1));
  if (stats.mistakes > 0) {
    steps.push({
      key: 'mistakes',
      tag: '單字',
      title: `重練 ${stats.mistakes.toLocaleString('zh-TW')} 個答錯的字`,
      detail: '練對就移出錯題本',
      action: '開始重練',
      to: `/words${vocabSearch('mistakes')}`,
    });
  }
  return [...steps, ...starters(stats, history)].slice(0, STEP_LIMIT);
}
