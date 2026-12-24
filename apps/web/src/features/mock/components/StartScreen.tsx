/**
 * 開考前的畫面（設計文件 §6.2）：卷別資訊與大題結構（含建議時間）、ref-115 的沿用題提醒、
 * 預估分數（後設認知，交卷後對照）、實考模式、規則說明、下載考試格式 PDF（可以改做紙本）。
 */
import { useId, useMemo, useState, type FormEvent } from 'react';
import { SECTION_TYPE_LABELS, type Exam, type SectionType } from '../../../data/exams';
import { examIdLabel } from '../../exams/labels';
import { ExamPdfDownload } from '../../pdf/ExamPdfDownload';
import { APP_NAME } from '../../../modules';
import { MOCK_DURATION_MIN, SUGGESTED_MINUTES, mockPdfMeta, type MockPaper } from '../papers';
import { canUseStorage, doneExamIds } from '../storage';
import { btn } from '../../../components/ui/buttons';
import { numberFieldCls } from '../../../components/ui/fields';
import { alertCls } from '../../../components/ui/Alert';
import { Check } from '../../../components/ui/Check';
import { calloutCls } from '../../../components/ui/Card';
import { ScrollRegion, numCls, tableCls, tdCls, thCls } from '../../../components/ui/Table';

export interface StartOptions {
  strict: boolean;
  predictedScore: number | null;
}

/** ref-115：每份來源考卷各有幾題、這台裝置做過哪些。 */
export function reuseSummary(exam: Exam): { exam: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of exam.sections) {
    for (const g of s.groups) {
      for (const q of g.questions) {
        const from = q.reused_from?.exam;
        if (from) counts.set(from, (counts.get(from) ?? 0) + 1);
      }
    }
  }
  return [...counts.entries()].map(([e, count]) => ({ exam: e, count })).sort((a, b) => b.count - a.count);
}

function ReuseNotice({ paper, exam }: { paper: MockPaper; exam: Exam }) {
  const sources = useMemo(() => reuseSummary(exam), [exam]);
  const done = useMemo(() => doneExamIds(sources.map((s) => s.exam)), [sources]);
  if (!paper.reuseNotice) return null;
  const doneSources = sources.filter((s) => done.has(s.exam));
  const doneCount = doneSources.reduce((a, s) => a + s.count, 0);
  return (
    <section aria-label="沿用題提醒" className={`${calloutCls} text-meta`}>
      <h2 className="text-base font-bold">沿用題提醒</h2>
      <p className="mt-1">{paper.reuseNotice}</p>
      {doneCount > 0 ? (
        <p className="mt-2 font-semibold">
          本卷有 {doneCount} 題你在這台裝置做過：
          {doneSources.map((s) => `${examIdLabel(s.exam)} ${s.count} 題`).join('、')}。
        </p>
      ) : (
        <p className="mt-2">這台裝置上沒有你做過這些原卷的紀錄。建議先做這份參考試卷，再做 111 學測。</p>
      )}
    </section>
  );
}

/** 建議時間：整數直接寫，有小數（加強卷的閱讀每組 8⅓ 分鐘）寫「約 n」。 */
function minutesText(minutes: number): string {
  return Number.isInteger(minutes) ? `${minutes} 分鐘` : `約 ${Math.round(minutes)} 分鐘`;
}

function StructureTable({ exam, sectionMinutes }: { exam: Exam; sectionMinutes?: Partial<Record<SectionType, number>> }) {
  return (
    <ScrollRegion label="大題結構與建議時間">
      <table className={`${tableCls} min-w-[18rem]`}>
        <thead>
          <tr>
            <th scope="col" className={`${thCls} pl-0`}>
              大題
            </th>
            <th scope="col" className={`${thCls} text-right`}>
              題數
            </th>
            <th scope="col" className={`${thCls} text-right`}>
              配分
            </th>
            <th scope="col" className={`${thCls} pr-0 text-right`}>
              建議時間
            </th>
          </tr>
        </thead>
        <tbody>
          {exam.sections.map((s) => {
            const count = s.groups.reduce((acc, g) => acc + g.questions.length, 0);
            const minutes = sectionMinutes?.[s.type] ?? SUGGESTED_MINUTES[s.type];
            return (
              <tr key={s.id}>
                <th scope="row" className={`${tdCls} pl-0 font-normal whitespace-nowrap`}>
                  {SECTION_TYPE_LABELS[s.type]}
                </th>
                <td className={`${tdCls} ${numCls}`}>{count} 題</td>
                <td className={`${tdCls} ${numCls}`}>{s.points_total ?? '—'} 分</td>
                <td className={`${tdCls} ${numCls} pr-0`}>{minutes !== undefined ? minutesText(minutes) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

export function StartScreen({ paper, exam, onStart }: { paper: MockPaper; exam: Exam; onStart: (options: StartOptions) => void }) {
  const id = useId();
  const [predicted, setPredicted] = useState('');
  const [strict, setStrict] = useState(false);
  const [error, setError] = useState(false);
  const count = exam.sections.reduce((acc, s) => acc + s.groups.reduce((n, g) => n + g.questions.length, 0), 0);
  const pdfMeta = useMemo(() => mockPdfMeta(paper, strict), [paper, strict]);
  const [storageOk] = useState(canUseStorage);
  // 加強卷依版面（docs/design/weak-paper.md §3.5、§7.2）：作答時間、各大題建議時間、短卷不畫實考模式、標題。
  const duration = paper.bank?.durationMinutes ?? MOCK_DURATION_MIN;
  const sectionMinutes = paper.bank?.sectionMinutes;
  // 沒有版面的卷子（歷屆卷、bk1）照舊寫 100 分鐘，畫面不變。
  const suggestedTotal = sectionMinutes ? Math.round(exam.sections.reduce((n, s) => n + (sectionMinutes[s.type] ?? SUGGESTED_MINUTES[s.type] ?? 0), 0)) : 100;
  const heading = paper.bank?.heading ?? `${paper.label}模擬考`;
  // 預估分數的上限＝這份卷子的滿分（歷屆卷與自組模擬考是 100，畫面不變；加強卷可以只有 30 分）。
  const maxScore = Number.isFinite(exam.full_score) && exam.full_score > 0 ? Math.ceil(exam.full_score) : 100;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = Number(predicted);
    if (predicted.trim() === '' || !Number.isInteger(value) || value < 0 || value > maxScore) {
      setError(true);
      document.getElementById(`${id}-predicted`)?.focus();
      return;
    }
    onStart({ strict, predictedScore: value });
  };

  return (
    <div className="space-y-6">
      {/* 桌機：標題在最上面（和其他有返回連結的頁同一個高度），小字接在後面。 */}
      <header className="lg:flex lg:flex-col">
        <title>{`${heading}｜${APP_NAME}`}</title>
        <p className="text-meta text-muted lg:order-1 lg:mt-1">{paper.bank?.kicker ?? `模擬考・${exam.title}`}</p>
        <h1 className="mt-1 text-title lg:mt-0 lg:text-title-lg">{heading}</h1>
        <p className="mt-1 text-muted tabular-nums lg:order-2">
          {duration} 分鐘・滿分 {exam.full_score} 分・{count} 題
        </p>
      </header>

      {paper.bank?.startIntro}
      <ReuseNotice paper={paper} exam={exam} />

      {/* 桌機：左邊開考前的設定，右邊大題結構；手機由上往下。 */}
      <div className={`grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-16${paper.bank ? ' border-t border-line pt-6' : ''}`}>
        <section aria-labelledby={`${id}-title`} className="pb-2">
          <h2 id={`${id}-title`} className="text-section font-bold">
            開考前
          </h2>
          {!storageOk && (
            <p role="status" className={alertCls('error', 'mt-3')}>
              這個瀏覽器無法儲存資料（可能是無痕模式、停用了網站資料或空間已滿）：作答時重新整理或關掉分頁，答案會遺失；交卷後的成績單只能在交卷當下查看，離開那一頁就找不到了。
            </p>
          )}
          <form className="mt-3 space-y-5" onSubmit={submit} noValidate>
            <div>
              <label htmlFor={`${id}-predicted`} className="block font-semibold">
                你覺得這次會考幾分？（0–{maxScore}）
              </label>
              <p id={`${id}-predicted-hint`} className="text-meta text-muted">
                先預估再作答，交卷後成績單會對照你的預估與實得分數。
              </p>
              <input
                id={`${id}-predicted`}
                type="number"
                inputMode="numeric"
                min={0}
                max={maxScore}
                step={1}
                value={predicted}
                onChange={(e) => {
                  setPredicted(e.currentTarget.value);
                  setError(false);
                }}
                aria-invalid={error}
                aria-describedby={`${id}-predicted-hint${error ? ` ${id}-predicted-error` : ''}`}
                className={`${numberFieldCls} mt-2`}
              />
              {error && (
                <p id={`${id}-predicted-error`} className="mt-1 text-meta text-bad">
                  請輸入 0 到 {maxScore} 之間的整數，或按「不預估，直接開始」。
                </p>
              )}
            </div>

            {paper.bank?.strictAllowed !== false && (
              <Check
                card
                checked={strict}
                onChange={(e) => setStrict(e.currentTarget.checked)}
                label={<span className="font-semibold">實考模式</span>}
                description="開考後 60 分鐘內不能交卷，比照正式考試入場後 60 分鐘內不得離場。"
              />
            )}

            <ul className="ml-5 max-w-3xl list-disc space-y-1 text-meta text-muted">
              <li>倒數 {duration} 分鐘，以開考時間計算期限：關掉分頁或手機休眠時時間照走，時間到自動交卷。</li>
              <li>作答每次修改都會存在這台裝置的瀏覽器，關掉分頁可以回來接著寫；換裝置或清除網站資料就沒有了。</li>
              {paper.bank ? paper.bank.startRule : <li>考試中不提供答案、提示與全國答對率；交卷後才在成績單與檢討試卷看到。</li>}
              <li>一次顯示一個大題，可以用大題導覽與題號切換；不確定的題目可以「標記」，交卷前會再提醒。</li>
            </ul>

            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className={btn('primary', 'lg', 'w-full sm:w-auto')}>
                開始作答
              </button>
              <button type="button" onClick={() => onStart({ strict, predictedScore: null })} className={btn('ghost', 'lg', 'w-full sm:w-auto')}>
                不預估，直接開始
              </button>
            </div>
          </form>
        </section>

        <section aria-labelledby={`${id}-structure`} className="border-t border-line pt-6 pb-2 lg:border-t-0 lg:pt-0">
          <h2 id={`${id}-structure`} className="mb-2 text-section font-bold">
            大題結構與建議時間
          </h2>
          <StructureTable exam={exam} sectionMinutes={sectionMinutes} />
          <p className="mt-3 text-meta text-muted">建議時間合計 {suggestedTotal} 分鐘，是本站依題量估計的參考值；成績單會對照你在每個大題實際用的時間。</p>
        </section>
      </div>

      {/*
        考試格式 PDF：想改做紙本的人可以下載題本（PDF_DOWNLOAD_ENABLED 為 false 時不顯示）。
        自組卷的 mockMeta 帶 sitePaper：學生卷、教師卷、題本＋答案＋解析三種版本，下載成功記為下載過（docs/design/bank-mock.md §2.5）。
      */}
      <ExamPdfDownload exam={exam} mockMeta={pdfMeta} onDownloaded={paper.bank?.onPdfDownloaded} />
    </div>
  );
}
