/** 國綜卷子頁（/chinese/:paperId）：開始畫面 → 作答 → 交卷後同一頁顯示成績與每題詳解（ChineseSession）。 */
import { chineseItems } from '@gsat/shared';
import { ChevronLeft } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { BackToUnit } from '../study/BackToUnit';
import { Link, useParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { Rows, Section } from '../../components/ui/Card';
import { DataLoadError } from '../../data/client';
import { APP_NAME } from '../../modules';
import { compactHeaderCls, compactTitleCls } from '../exams/components/AttemptBar';
import { JumpNote } from '../foundation/hints';
import { SetupPanel } from '../math/components/SetupPanel';
import { ChineseLoader, ChineseSession } from './ChineseSession';
import { sectionName } from './components/PaperParts';
import { loadChinesePaper, type ChinesePaper } from './data';
import { paperSet } from './sets';

export function BackLink() {
  return (
    <Link to="/chinese" className={btn('link', 'sm', 'mb-2 lg:mb-1')}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      國文歷屆試題列表
    </Link>
  );
}

function PaperHeader({ paper, compact }: { paper: ChinesePaper; compact: boolean }) {
  const facts = `${paper.time_minutes} 分鐘・滿分 ${paper.full_score} 分・${chineseItems(paper).length} 題`;
  return compact ? (
    <header className={compactHeaderCls}>
      <h1 className={compactTitleCls}>{paper.year} 國綜</h1>
      <p className="text-meta text-muted">{facts}</p>
    </header>
  ) : (
    <header className="mb-5">
      <h1 className="text-title lg:text-title-lg">{paper.title}</h1>
      <p className="mt-1 text-meta text-muted">{facts}</p>
    </header>
  );
}

function Structure({ paper }: { paper: ChinesePaper }) {
  const manual = chineseItems(paper).filter((i) => i.type === 'constructed');
  return (
    <Section title="卷子結構">
      <Rows className="max-w-xl lg:max-w-none">
        {paper.sections.map((s) => (
          <li key={s.id} className="flex justify-between gap-3 py-2">
            <span>{sectionName(s)}</span>
            <span className="shrink-0 text-muted tabular-nums">
              {s.groups.reduce((n, g) => n + g.items.length, 0)} 題・{s.points_total} 分
            </span>
          </li>
        ))}
      </Rows>
      <ul className="mt-4 ml-5 list-disc space-y-1.5">
        <li>單選題答錯不倒扣。多選題每題 4 分，錯一個選項得 2.4 分，錯兩個得 0.8 分，錯三個以上零分。</li>
        {manual.length > 0 && (
          <li>
            非選擇題 {manual.length} 題（{manual.reduce((n, i) => n + i.points, 0)} 分）可以直接打字或寫在紙上，看答案後對照本站的示範作答自評。
          </li>
        )}
        <li>這裡是國文考科的國綜（選擇題與混合題），不含國寫的作文。</li>
      </ul>
    </Section>
  );
}

function PaperSession({ paper }: { paper: ChinesePaper }) {
  const set = useMemo(() => paperSet(paper), [paper]);
  return (
    <>
      <title>{`${set.name}｜國文歷屆試題｜${APP_NAME}`}</title>
      <ChineseSession
        set={set}
        sourceTitle={paper.title}
        header={(compact) => <PaperHeader paper={paper} compact={compact} />}
        setup={(start) => (
          <>
            <JumpNote />
            <SetupPanel
              timeMinutes={paper.time_minutes}
              hints={{
                practice: '不限時間；可以依題型、主題、難度挑題，每題寫完就看答案與詳解（看了就不能改），也可以整份交卷看成績。',
                exam: `整份倒數計時（預設 ${paper.time_minutes} 分鐘，與當年考試相同），交卷後才顯示答案、詳解與分數；時間到自動交卷。`,
              }}
              onStart={start}
            />
            <Structure paper={paper} />
          </>
        )}
      />
    </>
  );
}

function PaperNotFound() {
  return (
    <section className="py-6 lg:pt-0">
      <title>{`找不到這份卷子｜${APP_NAME}`}</title>
      <h1 className="text-title">找不到這份卷子</h1>
      <p className="mt-2 text-muted">網址裡的卷子代號可能打錯了，或這份卷子還沒整理好。</p>
      <Link to="/chinese" className={btn('primary', 'md', 'mt-5')}>
        看全部卷子
      </Link>
    </section>
  );
}

export default function ChinesePaperPage() {
  const { paperId = '' } = useParams();
  const load = useCallback(() => loadChinesePaper(paperId), [paperId]);
  return (
    <article>
      <BackToUnit />
      <BackLink />
      <ChineseLoader id={paperId} load={load} title="國文歷屆試題" renderError={(error) => (error instanceof DataLoadError && error.kind === 'not_found' ? <PaperNotFound /> : null)}>
        {(paper) => <PaperSession key={paper.id} paper={paper} />}
      </ChineseLoader>
    </article>
  );
}
