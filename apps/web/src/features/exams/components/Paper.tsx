/**
 * 整份考卷：依題本順序畫出各大題與題組。每個題組依資料形狀選作答介面（paper.ts 的 groupLayout）。
 *
 * 閱讀類題組（閱讀測驗、混合題、簡答）在桌機上選文與題目並排，選文固定在左邊、可以自己捲動，
 * 看題目時不必上下來回找；手機寬度不夠並排，改成上下排列。
 */
import { useMemo } from 'react';
import type { ExamSection, QuestionGroup } from '../../../data/exams';
import { useCurrentItem } from '../../../lib/useCurrentItem';
import { paperIndex } from '../../mock/paperIndex';
import { useAttemptSelector } from '../AttemptContext';
import { useExam } from '../ExamContext';
import { groupErratum } from '../labels';
import { clusterQuestions, groupLayout } from '../paper';
import { useGroupHighlights, useQuestionExtras } from '../QuestionExtras';
import { isAnswered, isAutoScored } from '../scoring';
import { BankGroup, ClozeGroup } from './BlankGroups';
import { PassageView, groupHasStimulus } from './Passage';
import { ScoreDistribution } from './QuestionFeedback';
import { ChoiceQuestionBlock, CompositionBlock, ErratumNote, FillClusterBlock, TableAnswerBlock, TextAnswerBlock } from './Questions';
import { SectionTabs } from './SectionTabs';
import { SplitView } from './SplitView';

/** 選文和題目並排的大題類型；翻譯、作文的選文（例如 gsat-85 的短文翻譯）放在題目上方就好。 */
const SIDE_BY_SIDE_TYPES: ReadonlySet<ExamSection['type']> = new Set(['reading', 'mixed', 'short_answer', 'other']);

function StandardGroup({ group, section }: { group: QuestionGroup; section: ExamSection }) {
  const exam = useExam();
  const highlights = useGroupHighlights(group);
  const items = useMemo(() => clusterQuestions(group.questions), [group.questions]);
  // 沒有選文的題目：桌機左題幹、右選項，和有選文的題組同一條中線。
  const columns = !groupHasStimulus(group);

  const questions = (
    <div className="min-w-0">
      {items.map((item) => {
        if (item.kind === 'fill_cluster') {
          return <FillClusterBlock key={item.questions[0]?.label ?? item.stem} stem={item.stem} questions={item.questions} />;
        }
        const q = item.question;
        if (isAutoScored(q)) {
          // bank_choice 出現在這裡代表題組沒有選項庫以外的作答介面可用，就把選項庫當成本題選項。
          return <ChoiceQuestionBlock key={q.label} q={q} options={q.options ?? group.options_bank} strongStem={!columns} columns={columns} />;
        }
        switch (q.mode) {
          case 'composition':
            return <CompositionBlock key={q.label} q={q} columns={columns} />;
          case 'translation':
            return <TextAnswerBlock key={q.label} q={q} multiline columns={columns} />;
          case 'table_completion':
            return <TableAnswerBlock key={q.label} q={q} group={group} />;
          case 'fill_in_blank':
          case 'short_answer':
            return <TextAnswerBlock key={q.label} q={q} multiline={false} columns={columns} />;
          default: {
            const unreachable: never = q;
            return unreachable;
          }
        }
      })}
    </div>
  );

  if (!groupHasStimulus(group)) return questions;

  const passage = (
    <div className="break-words">
      <PassageView group={group} highlights={highlights} />
      <ErratumNote text={groupErratum(exam.id, group.id)} />
    </div>
  );
  if (!SIDE_BY_SIDE_TYPES.has(section.type)) {
    return (
      <div className="space-y-4">
        <div className="lg:max-w-3xl">{passage}</div>
        {questions}
      </div>
    );
  }
  return <SplitView passage={passage}>{questions}</SplitView>;
}

/** 一個題組的作答介面（依資料形狀選擇）。題庫練習頁直接用它畫 AI 題組。 */
export function GroupView({ group, section }: { group: QuestionGroup; section: ExamSection }) {
  // 加強卷的出版社題組：題組最上方的出處列（QuestionExtras.renderGroupSource；本站題回傳 null，畫面不變）。
  const source = useQuestionExtras()?.renderGroupSource?.(group) ?? null;
  return (
    <>
      {source}
      <GroupBody group={group} section={section} />
    </>
  );
}

function GroupBody({ group, section }: { group: QuestionGroup; section: ExamSection }) {
  switch (groupLayout(group)) {
    case 'cloze':
      return <ClozeGroup group={group} />;
    case 'bank':
      return <BankGroup group={group} />;
    case 'standard':
      return <StandardGroup group={group} section={section} />;
  }
}

export function sectionAnchorId(sectionId: string): string {
  return `sec-${sectionId}`;
}

function SectionView({ section }: { section: ExamSection }) {
  const labels = useMemo(() => section.groups.flatMap((g) => g.questions.map((q) => q.label)), [section]);
  // 非選擇題的全國得分分布：交卷後，或練習模式看過這一大題任何一題的答案後才顯示（避免先看到分布影響作答）。
  const showStats = useAttemptSelector(
    (s) => s.submittedAt !== null || (s.mode === 'practice' && labels.some((l) => s.revealed.includes(l))),
  );
  return (
    <section aria-labelledby={`${sectionAnchorId(section.id)}-title`} className="space-y-4">
      <header id={sectionAnchorId(section.id)} tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-2">
        <h2 id={`${sectionAnchorId(section.id)}-title`} className="text-section font-bold">
          {section.title}
        </h2>
        {section.instructions && <p className="mt-1 max-w-3xl text-meta whitespace-pre-line text-muted">{section.instructions}</p>}
      </header>
      {section.groups.map((group) => (
        <div key={group.id} className="border-t border-line pt-5">
          <GroupView group={group} section={section} />
        </div>
      ))}
      {showStats && <ScoreDistribution section={section} />}
    </section>
  );
}

/** 大題導覽：按了捲到該大題並把焦點移過去（不用 #錨點，避免每點一次就多一筆瀏覽紀錄）；目前的大題看捲到哪裡。 */
export function SectionNav() {
  const exam = useExam();
  const answers = useAttemptSelector((s) => s.answers);
  const index = paperIndex(exam);
  const ids = useMemo(() => index.sections.map((s) => s.id), [index]);
  const active = useCurrentItem(ids, sectionAnchorId) ?? ids[0] ?? null;
  return (
    <SectionTabs
      activeId={active}
      onGo={(id) => {
        const el = document.getElementById(sectionAnchorId(id));
        el?.scrollIntoView({ block: 'start' });
        el?.focus({ preventScroll: true });
      }}
      tabs={index.sections.map((s) => ({ id: s.id, label: s.label, answered: s.labels.filter((l) => isAnswered(answers[l])).length, total: s.labels.length }))}
    />
  );
}

/**
 * 整份考卷，或只畫其中幾個大題（sectionIds；模擬考一次顯示一個大題，用來分段計時）。
 * 部分標題只在該部分的第一個大題出現時顯示。
 */
export function ExamPaper({ sectionIds }: { sectionIds?: readonly string[] } = {}) {
  const exam = useExam();
  // 題本的「部分」標題（第壹部分：選擇題…）印在該部分第一個大題之前。
  const partBySection = new Map((exam.parts ?? []).map((p) => [p.sections[0], p] as const));
  const sections = sectionIds ? exam.sections.filter((s) => sectionIds.includes(s.id)) : exam.sections;
  return (
    <div className="space-y-12">
      {sections.map((section) => {
        const part = partBySection.get(section.id);
        return (
          <div key={section.id} className="space-y-4">
            {part && (part.title || part.instructions) && (
              <div className="rounded-control bg-surface-2 px-4 py-3">
                {part.title && <p className="font-bold">{part.title}</p>}
                {part.instructions && <p className="mt-1 text-meta whitespace-pre-line text-muted">{part.instructions}</p>}
              </div>
            )}
            <SectionView section={section} />
          </div>
        );
      })}
    </div>
  );
}
