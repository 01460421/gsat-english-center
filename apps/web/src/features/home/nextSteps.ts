/**
 * 首頁的「今天先做這件事」與「接著做」：第一個是主要的下一步，後面最多三個。順序：
 *   1. 最近一份做到一半的（continueItems.ts）；2. 現在到期的單字，再來是今天的複習（單元、基礎能力、國文專區的字詞卡）；3. 其他做到一半的；4. 單字錯題本；
 *   5. 都沒有或不滿時補起步的選擇：還沒用過每日學習的先給每日學習，再來是做過最少組的題型、歷屆試題、模擬考、中譯英。
 */
import { PRACTICE_SECTION_TYPES } from '../../data/bank';
import { PRACTICE_SECTION_LABELS, sectionSlug } from '../practice/labels';
import type { PracticeHistory } from '../practice/history';
import type { LocalStats } from '../progress/localStats';
import type { DueCounts } from '../study/dueCounts';
import { TODAY_PATH } from '../tutor/paths';
import { vocabSearch } from '../vocab/navigation';
import type { ContinueItem, ContinueKind } from './continueItems';

export interface NextStep {
  key: string;
  /** 「接著做」一列的標題。 */
  title: string;
  /** 當主要下一步時的大標題：動詞＋螢光筆標的數量或名稱（「複習」「24 個單字」）。 */
  hero: { verb: string; mark: string };
  detail: string;
  progress?: { answered: number; total: number };
  /** 主要按鈕的文字。 */
  action: string;
  to: string;
  /** 做到一半的：在「接著做」的列右邊顯示的動作。 */
  resume?: string;
}

/** 主要的一個＋「接著做」三列。 */
export const STEP_LIMIT = 4;

const RESUME: Record<ContinueKind, { verb: string; action: string }> = {
  exam: { verb: '繼續寫', action: '繼續寫' },
  mock: { verb: '繼續', action: '回到模擬考' },
  practice: { verb: '做完', action: '繼續做' },
  writing: { verb: '寫完', action: '繼續寫' },
  lesson: { verb: '接著上', action: '接著上' },
  unit: { verb: '做完', action: '接著做' },
};

const count = (n: number) => n.toLocaleString('zh-TW');

function resumeStep(item: ContinueItem): NextStep {
  const { verb, action } = RESUME[item.kind];
  return {
    key: item.key,
    title: item.title,
    hero: { verb, mark: item.title },
    detail: item.detail,
    ...(item.progress ? { progress: item.progress } : {}),
    action,
    to: item.to,
    resume: item.kind === 'mock' ? '繼續' : action,
  };
}

function starters(stats: LocalStats, history: PracticeHistory): NextStep[] {
  const done = (section: string) => Object.values(history.done).filter((r) => r.section === section).length;
  const section = PRACTICE_SECTION_TYPES.reduce((least, s) => (done(s) < done(least) ? s : least));
  const practice: NextStep = {
    key: 'start:practice',
    title: `做一組${PRACTICE_SECTION_LABELS[section]}`,
    hero: { verb: '做一組', mark: PRACTICE_SECTION_LABELS[section] },
    detail: '交卷後每題都有解析',
    action: '開始練習',
    to: `/${sectionSlug(section)}`,
  };
  const exams: NextStep = {
    key: 'start:exams',
    title: '寫一份歷屆試題',
    hero: { verb: '寫一份', mark: '歷屆試題' },
    detail: '可以不計時，隨時存檔',
    action: '選一份考卷',
    to: '/exams',
  };
  const mock: NextStep = {
    key: 'start:mock',
    title: '限時寫一份模擬考',
    hero: { verb: '寫一份', mark: '模擬考' },
    detail: '交卷後換算級分',
    action: '選一份模擬考',
    to: '/mock',
  };
  const translation: NextStep = {
    key: 'start:translation',
    title: '寫一組中譯英',
    hero: { verb: '寫一組', mark: '中譯英' },
    detail: '寫完用參考答案自己檢核',
    action: '選一題',
    to: '/translation',
  };
  // 一律湊滿 STEP_LIMIT 個：「接著做」固定三列，載入後不會變短。
  if (stats.vocab.cards > 0) return [practice, exams, mock, translation];
  const study: NextStep = {
    key: 'start:study',
    title: '學幾個新單字',
    hero: { verb: '先學', mark: '幾個新單字' },
    detail: '選好級數與每天的字數，之後會排好複習',
    action: '開始學單字',
    to: `/words${vocabSearch('study')}`,
  };
  return [study, practice, exams, mock];
}

export function computeNextSteps(unfinished: readonly ContinueItem[], stats: LocalStats, history: PracticeHistory, study: DueCounts = { units: 0, skills: 0, cards: 0 }): NextStep[] {
  const resume = unfinished.map(resumeStep);
  const steps = resume.slice(0, 1);
  if (stats.vocab.dueNow > 0) {
    steps.push({
      key: 'due',
      title: `複習 ${count(stats.vocab.dueNow)} 個單字`,
      hero: { verb: '複習', mark: `${count(stats.vocab.dueNow)} 個單字` },
      detail: '今天到期，複習完就不容易忘',
      action: '開始複習',
      to: `/words${vocabSearch('study')}`,
    });
  }
  // 前面最多只有兩項，所以有到期時一定排得進 STEP_LIMIT，首頁不必另外放一列。
  if (study.units + study.skills + study.cards > 0) {
    steps.push({
      key: 'today',
      title: '今天的複習',
      hero: { verb: '做', mark: '今天的複習' },
      // 不寫數量：這裡只知道幾筆，那一頁寫的是這一輪幾題，兩個數字對不起來。
      detail: study.units + study.skills === 0 ? '國文專區學過的字詞卡，再看一次' : study.skills === 0 ? '上次沒做對的題，和學過的單元' : study.units === 0 ? '學過的基礎能力，再確認一次' : '上次沒做對的題，和學過的單元與基礎能力',
      action: '開始複習',
      to: TODAY_PATH,
    });
  }
  steps.push(...resume.slice(1));
  if (stats.mistakes > 0) {
    steps.push({
      key: 'mistakes',
      title: `重練 ${count(stats.mistakes)} 個答錯的字`,
      hero: { verb: '重練', mark: `${count(stats.mistakes)} 個答錯的字` },
      detail: '練對就移出錯題本',
      action: '開始重練',
      to: `/words${vocabSearch('mistakes')}`,
    });
  }
  return [...steps, ...starters(stats, history)].slice(0, STEP_LIMIT);
}
