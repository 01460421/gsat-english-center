/**
 * 數學入口（/math）：學測的數A／數B 分頁，有舊課綱（100–110）卷子時多一個「舊課綱」分頁，依學年度列出卷子。
 * 有分科測驗（數學甲／數學乙）卷子時，上面多一列「學測｜分科測驗」；沒有的時候畫面和以前一樣。
 *
 * 分頁放在網址（?subject=b、old、ast-a、ast-b；數A 是預設）：重新整理、分享連結、從卷子頁回來時都還在。
 * 這一頁只下載卷子清單（/data/math/index.json，幾 KB），不載 KaTeX；公式在卷子頁才排版。
 */
import { Suspense, use, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { PageHeader } from '../../components/ModulePage';
import { Row, Rows, Section, calloutCls, rowsGroupCls } from '../../components/ui/Card';
import { ChoiceChip, chipRowCls, segmentCls, segmentedTrackCls } from '../../components/ui/Tabs';
import { forgetFailedLoads } from '../../data/client';
import { loadMathIndex, mathShortName, type MathIndex, type MathPaperSummary } from '../../data/math';
import { getPage } from '../../modules';
import { UnitReviewLinks } from '../review/UnitReviewLinks';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { RowStatus } from '../exams/redo/RedoParts';
import { loadMathAttempt, mathProgress } from './attempt';
import { ProgressBadge } from './components/Badges';
import { PaperRow, ResumePaper } from './components/PaperList';
import { SUBJECT_TABS, parseSubjectTab, type SubjectTab } from './subjects';

/** 考試（學測／分科測驗）：選了就到那個考試的第一個考科。 */
const EXAM_CHOICES = [
  { exam: 'gsat', label: '學測', first: 'a' },
  { exam: 'ast', label: '分科測驗', first: 'ast-a' },
] as const;

function examOfTab(tab: SubjectTab): 'gsat' | 'ast' {
  return SUBJECT_TABS.find((t) => t.value === tab)?.exam ?? 'gsat';
}

const SUBJECT_NOTES: Record<SubjectTab, string> = {
  a: '數學A：高一與高二 A 類課程（含空間向量、矩陣、線性方程組），偏重代數與幾何的連結；理工、醫藥、商管等校系常採計。',
  b: '數學B：高一與高二 B 類課程（含圓錐曲線、球面與數學建模），情境題多；人文、社會、藝術等校系常採計。',
  old: '舊課綱學測數學（100–110 學年度）：只有單選、多選與選填題（滿分 100 全部自動批改），選填格照題本標列號（⑭⑮…）。部分內容（例如二次曲線的方程式、複數平面）不在現行學測範圍，詳解裡會註明。',
  'ast-a': '數學甲：高一、高二 A 類與高三選修數學甲（極限與微積分、複數、二次曲線、離散型隨機變數）。80 分鐘，多選每題 8 分，第貳部分有證明與計算題；理工、醫藥、資訊等校系常採計。',
  'ast-b': '數學乙：高一、高二 A、B 類都有的內容與高三選修數學乙（線性規劃、多項式函數的微積分、二項分布）。114 學年度開始有這一科，80 分鐘；商管、社會科學等校系常採計。',
};

/** 收錄了 101–110 學年度的卷子時，接在數學甲、數學乙的說明後面。 */
const OLD_AST_NOTE =
  '110 學年度以前是「指定科目考試」（舊課綱，80 分鐘）：單選、多選、選填與兩大題非選擇題，選填格照題本標列號。部分內容不在現行分科測驗範圍，題目會註明；依主題挑歷屆題可以只列現行範圍的題目。';

function solutionLabel(paper: MathPaperSummary): string {
  if (paper.solution_count >= paper.question_count) return '本站詳解';
  return paper.solution_count > 0 ? `本站詳解 ${paper.solution_count}／${paper.question_count} 題` : '詳解準備中';
}

function PaperItem({ paper, listSearch }: { paper: MathPaperSummary; listSearch: string }) {
  return (
    <PaperRow
      to={`/math/${paper.id}`}
      state={{ listSearch }}
      year={paper.year}
      label={mathShortName(paper).replace(/^\d+ /, '')}
      note={
        <>
          {paper.question_count} 題・<span>{solutionLabel(paper)}</span>
          {paper.has_stats && '・附全國答對率'}
          <span className="hidden sm:inline">
            ・自動批改 {paper.auto_max} 分{paper.manual_max > 0 ? `＋非選擇題 ${paper.manual_max} 分` : ''}
          </span>
        </>
      }
      end={<RowStatus paper={paper.id} submitted={mathProgress(paper.id)?.status === 'submitted'}><ProgressBadge progress={mathProgress(paper.id)} total={paper.question_count - paper.constructed_count} /></RowStatus>}
    />
  );
}

/** 作答中的卷子裡最近寫過的那一份（不分考科）。 */
function latestInProgress(papers: readonly MathPaperSummary[]) {
  let best: { paper: MathPaperSummary; updatedAt: string; answered: number } | null = null;
  for (const paper of papers) {
    const progress = mathProgress(paper.id);
    if (progress?.status !== 'in_progress') continue;
    const updatedAt = loadMathAttempt(paper.id)?.updatedAt ?? '';
    if (!best || updatedAt > best.updatedAt) best = { paper, updatedAt, answered: progress.answered };
  }
  return best;
}

function PaperList({ indexPromise }: { indexPromise: Promise<MathIndex> }) {
  const index = use(indexPromise);
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const requested = parseSubjectTab(params.get('subject'));
  const exam = examOfTab(requested);
  // 還沒有卷子的分頁不列（舊課綱、分科測驗）；網址直接指到分科測驗時照列，下面顯示還沒有卷子。
  const tabs = SUBJECT_TABS.filter((t) => t.exam === exam && (t.value !== 'old' || index.papers.some(t.match)));
  const showExams = exam === 'ast' || index.papers.some((p) => p.subject === 'ast_math_a' || p.subject === 'ast_math_b');
  const tab = tabs.find((t) => t.value === requested) ?? tabs[0];
  const papers = tab ? index.papers.filter(tab.match).sort((a, b) => b.year - a.year) : [];
  const resume = latestInProgress(index.papers);

  const select = (value: SubjectTab) => {
    const p = new URLSearchParams(params);
    if (value === 'a') p.delete('subject');
    else p.set('subject', value);
    setParams(p, { replace: true });
  };

  return (
    <div className="space-y-5">
      {resume && (
        <ResumePaper
          name={mathShortName(resume.paper)}
          to={`/math/${resume.paper.id}`}
          state={{ listSearch: location.search }}
          answered={resume.answered}
          total={resume.paper.question_count - resume.paper.constructed_count}
        />
      )}
      <div className="lg:flex lg:flex-wrap lg:items-center lg:gap-x-6">
        {showExams && (
          <fieldset className="mb-3 min-w-0 lg:mb-0">
            <legend className="sr-only">考試</legend>
            <div className={chipRowCls}>
              {EXAM_CHOICES.map((c) => (
                <ChoiceChip key={c.exam} name="math-exam" value={c.exam} checked={exam === c.exam} onChange={() => select(c.first)}>
                  {c.label}
                </ChoiceChip>
              ))}
            </div>
          </fieldset>
        )}
        <fieldset>
          <legend className="sr-only">考科</legend>
          <div className={segmentedTrackCls}>
            {tabs.map((t) => (
              <label key={t.value} className={segmentCls(tab?.value === t.value)}>
                <input type="radio" name="math-subject" value={t.value} checked={tab?.value === t.value} onChange={() => select(t.value)} className="sr-only" />
                {t.label}
                <span className="font-normal text-muted tabular-nums">{index.papers.filter(t.match).length}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {tab && (
          <p className="mt-3 text-meta text-muted lg:w-full">
            {SUBJECT_NOTES[tab.value]}
            {exam === 'ast' && papers.some((p) => p.era === '舊課綱') && OLD_AST_NOTE}
          </p>
        )}
      </div>
      {tab && (
        <Rows className="border-y border-line">
          <Row to={`/math/units?subject=${tab.value}`} title="依主題挑歷屆題" note="把各年度同一個主題的題目放在一起寫，可以依難度與學年度挑題" />
        </Rows>
      )}
      {papers.length === 0 ? (
        <p className={calloutCls}>這個考科還沒有卷子。</p>
      ) : (
        <div>
          <p role="status" className={rowsGroupCls}>
            {[...new Set(papers.map((p) => p.era))].join('／')}・共 {papers.length} 份卷子・{papers.reduce((n, p) => n + p.question_count, 0)} 題・{[...new Set(papers.map((p) => p.time_minutes))].join('／')} 分鐘
          </p>
          <Rows>
            {papers.map((p) => (
              <PaperItem key={p.id} paper={p} listSearch={location.search} />
            ))}
          </Rows>
        </div>
      )}
    </div>
  );
}

const AST_SUMMARY = '分科測驗數學甲（111 學年度起）、數學乙（114 學年度起）整份作答：單選、多選與仿答題卷的選填格，依官方計分方式自動批改，每題都有本站詳解；也可以依主題挑歷屆題。';

export default function MathLandingPage() {
  const [params] = useSearchParams();
  const ast = examOfTab(parseSubjectTab(params.get('subject'))) === 'ast';
  const math = getPage('/math');
  const page = ast ? { ...math, title: '分科測驗數學', summary: AST_SUMMARY } : math;
  const [retry, setRetry] = useState(0);
  const indexPromise = useMemo(() => loadMathIndex(), [retry]);
  return (
    <article>
      <PageHeader page={page} />
      <DataErrorBoundary
        key={retry}
        onRetry={() => {
          forgetFailedLoads();
          setRetry((n) => n + 1);
        }}
      >
        <Suspense
          fallback={
            <p role="status" className="min-h-dvh py-10 text-center text-muted">
              卷子清單載入中…
            </p>
          }
        >
          <PaperList indexPromise={indexPromise} />
        </Suspense>
      </DataErrorBoundary>
      <div className="mt-8">
        <UnitReviewLinks subjects={[{ code: 'ma', name: '數學A' }, { code: 'mb', name: '數學B' }, { code: 'mj', name: '分科數學甲' }, { code: 'my', name: '分科數學乙' }]} />
      </div>
      <Section title="怎麼作答" className="mt-8">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            <strong>練習模式</strong>：每題寫完就能看答案與本站詳解。
          </li>
          <li>
            <strong>考試模式</strong>：依題本時間倒數，交卷後看成績、逐題對錯與詳解。
          </li>
          <li>選填題仿答題卷的劃記格作答（每格 0–9、−、±），依官方計分方式自動批改。</li>
          <li>非選擇題請在紙上寫，交卷後對照詳解自評（拍照 AI 批改即將推出）。</li>
          <li>
            <strong>依主題挑歷屆題</strong>：挑一個主題，跨年度、跨考科練習，作答和整份卷子分開記錄。
          </li>
          <li>進度會自動存在這台裝置。</li>
        </ul>
      </Section>
      <footer className="mt-6 border-t border-line pt-4 text-meta text-muted">
        {ast
          ? '試題來源：大學入學考試中心 分科測驗數學甲考科（111 學年度起）、數學乙考科（114 學年度起），以及已收錄的 101–110 學年度指定科目考試（舊課綱）數學甲、數學乙考科。'
          : '試題來源：大學入學考試中心 111–115 學年度學科能力測驗數學A、數學B考科，100–110 學年度學科能力測驗數學考科（舊課綱）。'}
        題目、選項與選擇（填）題答案依官方公告的試題與答案整理，圖從官方題本裁切並附文字描述；每份卷子頁都附有官方檔案連結，內容如有出入以官方檔案為準。詳解為本站撰寫，不是官方解答。
      </footer>
    </article>
  );
}
