/**
 * 卷子頁與成績頁共用的區塊：頁首、參考公式、各大題、題號一覽、出處。
 */
import { MATH_SECTION_TYPE_LABELS, gradeMathItem, isMathAnswered, type MathItem } from '@gsat/shared';
import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { mathShortName, type MathPaper } from '../../../data/math';
import { scrollIntoPane } from '../../../components/desktop/scroll';
import { Disclosure } from '../../../components/ui/Disclosure';
import type { QuestionStripState } from '../../../components/ui/QuestionStrip';
import { useCurrentItem } from '../../../lib/useCurrentItem';
import { useAttemptSelector } from '../../exams/AttemptContext';
import { compactHeaderCls, compactTitleCls, type AttemptBarSection } from '../../exams/components/AttemptBar';
import { EraBadge } from './Badges';
import { MathGroupView, mathItemAnchorId } from './MathItem';
import { MathText } from './MathText';

/** compact：作答中只留短名稱一行，第一題才看得到（全名在成績頁與出處）。 */
export function PaperHeader({ paper, subtitle, compact = false }: { paper: MathPaper; subtitle?: string; compact?: boolean }) {
  const count = paper.sections.reduce((n, s) => n + s.groups.reduce((m, g) => m + g.items.length, 0), 0);
  const facts = `${paper.time_minutes} 分鐘・滿分 ${paper.full_score} 分・${count} 題`;
  if (compact) {
    return (
      <header className={compactHeaderCls}>
        <h1 className={compactTitleCls}>{mathShortName(paper)}</h1>
        <p className="text-meta text-muted">{facts}</p>
      </header>
    );
  }
  return (
    <header className="mb-5">
      <h1 className="text-title lg:text-title-lg">{paper.title}</h1>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted">
        <span>
          {mathShortName(paper)}
          {subtitle && `・${subtitle}`}
        </span>
        <EraBadge era={paper.era} />
        <span>{facts}</span>
      </p>
    </header>
  );
}

/** 題本的「參考公式及可能用到的數值」：預設收合，需要時展開。 */
export function ReferenceFormulas({ paper }: { paper: MathPaper }) {
  if (paper.reference_formulas.length === 0) return null;
  return (
    <Disclosure summary="參考公式及可能用到的數值" className="border-y border-line py-1 lg:border-t-0 lg:pt-0">
      <ul className="space-y-1.5 pb-4 leading-relaxed break-words">
        {paper.reference_formulas.map((f, i) => (
          <li key={i}>
            <MathText text={f} />
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

export function sectionAnchorId(id: string): string {
  return `msec-${id}`;
}

/** 全部大題（題本順序）。renderSelfAssess：成績頁在非選擇題的批改區加上自評。 */
export function PaperSections({ paper, renderSelfAssess }: { paper: MathPaper; renderSelfAssess?: (item: MathItem) => ReactNode }) {
  return (
    <div className="space-y-12">
      {paper.sections.map((section) => (
        <section key={section.id} aria-labelledby={`${sectionAnchorId(section.id)}-t`} >
          <header id={sectionAnchorId(section.id)} tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-2 pb-5">
            <h2 id={`${sectionAnchorId(section.id)}-t`} className="text-section font-bold">
              {section.title}
            </h2>
            {section.instructions && <p className="mt-1 max-w-3xl text-meta whitespace-pre-line text-muted">{section.instructions}</p>}
          </header>
          {section.groups.map((g) => (
            <MathGroupView key={g.id} group={g} renderSelfAssess={renderSelfAssess} />
          ))}
        </section>
      ))}
    </div>
  );
}

export function goToMathItem(label: string): void {
  const card = document.getElementById(mathItemAnchorId(label));
  if (!card) return;
  scrollIntoPane(card, { block: 'start' });
  card.focus({ preventScroll: true });
}

/** 工具列的題號：考試時只有「已答」，看答案或交卷後才有對錯。非選擇題在紙上寫，只放在面板裡。 */
export function useMathSections(paper: MathPaper): { sections: AttemptBarSection[]; currentId: string | null } {
  const answers = useAttemptSelector((s) => s.answers);
  const revealed = useAttemptSelector((s) => s.revealed);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const stateOf = (item: MathItem): QuestionStripState => {
    if (submitted || revealed.includes(item.label)) {
      const outcome = gradeMathItem(item, answers[item.label]);
      if (outcome.kind === 'auto') return outcome.status;
    }
    return isMathAnswered(item, answers[item.label]) ? 'answered' : 'empty';
  };
  const sections = paper.sections.map((s) => ({
    id: s.id,
    label: MATH_SECTION_TYPE_LABELS[s.type],
    items: s.groups.flatMap((g) =>
      g.items.map((i) => ({
        id: i.label,
        number: i.label,
        state: stateOf(i),
        ...(i.type === 'constructed' ? { name: `第 ${i.label} 題`, note: '紙上作答' } : {}),
      })),
    ),
  }));
  const labels = sections.flatMap((s) => s.items.map((i) => i.id));
  return { sections, currentId: useCurrentItem(labels, mathItemAnchorId) ?? labels[0] ?? null };
}

/** 出處（同英文歷屆試題的頁尾：說明性的試題來源，連到官方檔案）。 */
export function MathSourceNote({ paper }: { paper: MathPaper }) {
  return (
    <footer className="space-y-2 border-t border-line pt-4 text-meta text-muted">
      <p className="font-medium text-fg">試題來源：大學入學考試中心 {paper.title}（{paper.year} 學年度）</p>
      <p>
        本站依官方題本整理成文字與公式，圖從官方題本裁切並附文字描述；{paper.answer_key?.status === 'solved' ? '這一卷的選擇（填）題答案由本站解題得到，不是官方公布的答案' : '選擇（填）題答案取自官方公布的答案'}。非選擇題不轉載官方參考答案與評分原則，詳解為本站撰寫、不是官方解答。內容如有出入，以官方檔案為準。
      </p>
      {paper.official_files.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {paper.official_files.map((f) => (
            <li key={f.url}>
              <a href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-primary underline lg:min-h-8">
                {f.label}
                <span className="text-xs uppercase">（{f.format}）</span>
                <ExternalLink aria-hidden="true" className="size-3" />
                <span className="sr-only">（另開新分頁）</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </footer>
  );
}
