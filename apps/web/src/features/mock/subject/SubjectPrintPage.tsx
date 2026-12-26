/**
 * 各科模擬卷的列印版（/mock/subject/:paperId/print?part=q|a）：q 是題本加答案卷、a 是詳解。
 * tools/build_mock_pdf.mjs 用瀏覽器把這一頁印成 PDF；直接列印也可以。q 裡不放任何答案或解法。
 */
import { Suspense, use, useMemo, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { APP_NAME } from '../../../modules';
import { DataErrorBoundary } from '../../exams/components/DataErrorBoundary';
import { Tex } from '../../math/components/MathText';
import { InlineText, MediaScope, RestMedia, UnitText } from '../../review/components';
import { AnswerText, mediaPlan, TYPE_LABELS } from '../../review/Quiz';
import { forgetFailedLoads } from '../../../data/client';
import { loadSubjectPaper, type LoadedPaper, type MockPart, type MockQuestion } from './data';
import { AI_NOTE, isMockPaperId, mockPaperName, OWN_NOTE } from './names';
import { partRange, ReferenceBody, smallNo } from './Questions';
import { Solution } from './Solution';
import './mock-print.css';

type Section = LoadedPaper['sections'][number];
const questionsOf = (s: Section): MockQuestion[] => s.parts.flatMap((p) => p.questions);

function Cover({ paper, part }: { paper: LoadedPaper; part: 'q' | 'a' }) {
  const { file } = paper;
  return (
    <header className="mp-cover">
      <h1>
        {file.title}
        {part === 'a' && '　詳解'}
      </h1>
      <p className="mp-own">{OWN_NOTE}</p>
      <p>{AI_NOTE}</p>
      {part === 'q' ? (
        <>
          <p>
            作答時間：{file.time_minutes} 分鐘　　滿分：{file.full_score} 分　　共 {file.items} 題
          </p>
          <table>
            <thead>
              <tr>
                <th>大題</th>
                <th>題號</th>
                <th>配分</th>
              </tr>
            </thead>
            <tbody>
              {paper.sections.map((s) => (
                <tr key={s.id}>
                  <td>{s.title}</td>
                  <td>
                    {questionsOf(s)[0]?.n}–{questionsOf(s).at(-1)?.n}
                  </td>
                  <td>{s.points} 分</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul>
            <li>答案寫在最後面的答案卷。非選擇題要寫出過程或理由。</li>
            {file.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </>
      ) : (
        <p>非選擇題的分項配分是本站訂的，不是官方評分標準。寫法不同但理由正確，可以自己判斷。</p>
      )}
    </header>
  );
}

const Points = ({ q, small = '' }: { q: MockQuestion; small?: string }) => (
  <span className="mp-points">
    （{TYPE_LABELS[q.item.type]}，{q.points} 分{small}）
  </span>
);

/** 選填的格子印成編號的方框。 */
const blanks = (q: MockQuestion): string => {
  let i = 0;
  return (q.item.fill?.template ?? '').replace(/\\square/g, () => `\\boxed{\\text{${q.n}-${(i += 1)}}}`);
};

/** 選項都短就排兩欄或一列，省紙。公式只算看得到的字。 */
const optionCols = (q: MockQuestion): string => {
  const longest = Math.max(...(q.item.options ?? []).map((o) => o.text.replace(/\\(?:d?frac|sqrt|overline|mathrm|text|left|right)\b/g, '').replace(/\\[a-zA-Z]+/g, 'x').replace(/[{}$\s]/g, '').length));
  if ((q.item.options ?? []).some((o) => o.text.includes('[['))) return '';
  return longest <= ((q.item.options ?? []).length > 4 ? 4 : 6) ? ' mp-row' : longest <= 15 ? ' mp-two' : '';
};

function PrintPart({ part }: { part: MockPart }) {
  const { group, questions } = part;
  const media = mediaPlan(group, questions, []);
  return (
    <MediaScope figures={group.figures} tables={group.tables}>
      {(group.stem || media.hasShared) && (
        <div className="mp-stem">
          {(group.stem || questions.length > 1) && <p className="mp-range">{partRange(questions)}</p>}
          {group.stem && <UnitText text={group.stem} />}
          <RestMedia except={media.skipShared} />
        </div>
      )}
      {questions.map((q, at) => (
        <div key={q.label} className="mp-item" data-item={q.n}>
          <span className="mp-no">{q.n}.</span>
          <div>
            <Points q={q} small={smallNo(part, at)} />
            <UnitText text={q.item.stem} drawn={media.perItem[at]!} />
            {q.item.options && (
              <ol className={`mp-options${optionCols(q)}`}>
                {q.item.options.map((o) => (
                  <li key={o.key}>
                    <span>({o.key})</span>
                    <span>
                      <InlineText text={o.text} />
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {q.item.fill && (
              <p className="mp-fill">
                答：
                <Tex tex={blanks(q)} />
              </p>
            )}
          </div>
        </div>
      ))}
    </MediaScope>
  );
}

function AnswerSheet({ paper }: { paper: LoadedPaper }) {
  return (
    <section className="mp-page">
      <h2>{paper.file.title}　答案卷</h2>
      <p>姓名：＿＿＿＿＿＿＿＿　　日期：＿＿＿＿＿＿＿＿</p>
      {paper.sections.map((s) => {
        const qs = questionsOf(s);
        const short = qs.filter((q) => q.item.type !== 'constructed');
        return (
          <div key={s.id}>
            <h3>{s.title}</h3>
            {short.length > 0 && (
              <ul className="mp-sheet">
                {short.map((q) => (
                  <li key={q.label} className={q.item.type === 'short' ? 'mp-wide' : ''}>
                    <span className="mp-no">{q.n}.</span>
                    {q.item.options ? q.item.options.map((o) => <span key={o.key} className="mp-bubble">{o.key}</span>) : q.item.fill ? q.item.fill.cells.map((_, i) => <span key={i} className="mp-cell">{q.n}-{i + 1}</span>) : <span className="mp-line" />}
                  </li>
                ))}
              </ul>
            )}
            {qs.filter((q) => q.item.type === 'constructed').map((q) => (
              <div key={q.label} className={`mp-write${q.points <= 2 ? ' mp-short' : q.points <= 4 ? ' mp-mid' : ''}`} data-item={`w${q.n}`}>
                {q.n}.（{q.points} 分）
              </div>
            ))}
          </div>
        );
      })}
    </section>
  );
}

function AnswerTable({ paper }: { paper: LoadedPaper }) {
  return (
    <section>
      <h2>答案</h2>
      <ul className="mp-sheet mp-answers">
        {paper.questions.map((q) => (
          <li key={q.label}>
            <span className="mp-no">{q.n}.</span>
            <span>{q.item.type === 'constructed' ? '見解答' : <AnswerText item={q.item} />}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PrintSolutions({ section }: { section: Section }) {
  return section.parts.map((part) => (
    <MediaScope key={part.questions[0]!.label} figures={part.group.figures} tables={part.group.tables}>
      {part.questions.map((q, at) => (
        <div key={q.label} className="mp-item mp-long" data-item={q.n}>
          <span className="mp-no">{q.n}.</span>
          <div>
            <Points q={q} small={smallNo(part, at)} />
            <Solution item={q.item} />
            {q.selfPoints && (
              <>
                <h4>自己評分</h4>
                <ul className="mp-self">
                  {(q.item.self_check ?? []).map((c, i) => (
                    <li key={i}>
                      <span aria-hidden="true" className="mp-box" />
                      <span>
                        <InlineText text={c} />（{q.selfPoints![i] ? `${q.selfPoints![i]} 分` : '提醒'}）
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      ))}
    </MediaScope>
  ));
}

/** 印出來的重點字是底線（mock-print.css），題目寫「粗體處」時跟著改成「畫線處」。 */
const printWording = (paper: LoadedPaper): LoadedPaper => ({ ...paper, sections: JSON.parse(JSON.stringify(paper.sections).replace(/粗體(?=[處句字])/g, '畫線')) as Section[] });

function Body({ promise, part }: { promise: Promise<LoadedPaper>; part: 'q' | 'a' }): ReactNode {
  const loaded = use(promise);
  const paper = useMemo(() => printWording(loaded), [loaded]);
  const { reference } = paper.file;
  return (
    <article className="mock-print" data-report-print="" data-mock-print={part} data-paper-sha={paper.file.paper_sha} data-print-sha={paper.file.print_sha}>
      <Cover paper={paper} part={part} />
      {part === 'a' && <AnswerTable paper={paper} />}
      {part === 'q' && reference && (
        <section className="mp-reference">
          <h2>{reference === 'elements' ? '元素週期表' : '參考公式'}</h2>
          <ReferenceBody reference={reference} />
        </section>
      )}
      {paper.sections.map((s) => (
        <section key={s.id}>
          <h2>
            {s.title}（{s.points} 分）
          </h2>
          {part === 'q' ? (
            <>
              <p className="mp-how">{s.instructions}</p>
              {s.parts.map((p) => (
                <PrintPart key={p.questions[0]!.label} part={p} />
              ))}
            </>
          ) : (
            <PrintSolutions section={s} />
          )}
        </section>
      ))}
      {part === 'q' && <AnswerSheet paper={paper} />}
    </article>
  );
}

export default function SubjectPrintPage() {
  const { paperId = '' } = useParams();
  const [params] = useSearchParams();
  const part = params.get('part') === 'a' ? 'a' : 'q';
  const known = isMockPaperId(paperId);
  const promise = useMemo(() => (known ? loadSubjectPaper(paperId) : null), [known, paperId]);
  return (
    <>
      <title>{`${mockPaperName(paperId)}${part === 'a' ? '詳解' : '題本'}｜${APP_NAME}`}</title>
      {promise ? (
        <DataErrorBoundary
          onRetry={() => {
            forgetFailedLoads();
            window.location.reload();
          }}
        >
          <Suspense fallback={<p role="status">考卷載入中…</p>}>
            <Body promise={promise} part={part} />
          </Suspense>
        </DataErrorBoundary>
      ) : (
        <h1 className="text-title">找不到這份模擬卷</h1>
      )}
    </>
  );
}
