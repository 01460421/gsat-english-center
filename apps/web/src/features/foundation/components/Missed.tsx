/** 剛才沒做出來的那一題：題目加步驟。重點只看一句時，看的要是他真的卡住的那一種。 */
import type { SkillId } from '@gsat/shared/foundation';
import { resolveItem, type DrillTurn } from '@gsat/shared/foundation/engine';
import { use } from 'react';
import { insetBoxCls } from '../../../components/ui/Card';
import { loadSkill } from '../data';
import { answerText } from './ItemCard';
import { Md } from './Md';
import { FigureView, Steps } from './Pieces';

/** 這個能力最近一題沒做對的代號。 */
export const lastMiss = (turns: readonly DrillTurn[], id: SkillId): string | null => [...turns].reverse().find((t) => t.id === id && !t.correct)?.ref ?? null;

export function MissedItem({ id, itemRef }: { id: SkillId; itemRef: string }) {
  const { file, pack } = use(loadSkill(id));
  const item = resolveItem(pack, itemRef);
  if (!item) return null;
  return (
    <div className={`${insetBoxCls} max-w-3xl space-y-4`}>
      <Md text={item.stem} lang={item.lang} />
      {item.figure && <FigureView figure={item.figure} subject={file.subject} />}
      <Steps steps={item.steps} />
      <div>
        <p className="text-meta font-semibold text-muted">答案</p>
        <Md text={answerText(item)} lang={item.lang === 'en' && item.kind !== 'number' ? 'en' : undefined} />
      </div>
    </div>
  );
}
