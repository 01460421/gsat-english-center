/** 非選擇題的作答欄：一格一個文字框，即時算字數；字數規定照題本。寫的內容存在這台裝置，不送出也不自動評分。 */
import { chineseAnswerLength, chineseOverLimit, type ChineseConstructedPart, type ChineseItem } from '@gsat/shared';
import { useId } from 'react';
import { calloutCls } from '../../../components/ui/Card';
import { labelCls, textareaCls } from '../../../components/ui/fields';
import { useAttemptSelector, useAttemptStore } from '../../exams/AttemptContext';
import { writtenKey } from '../attempt';
import { ChineseInline } from './ChineseText';

function Count({ used, limit, over, id }: { used: number; limit: number | null; over: boolean; id?: string }) {
  return (
    <span id={id} className={`text-meta tabular-nums ${over ? 'font-semibold text-bad' : 'text-muted'}`}>
      {limit === null ? `${used} 字` : `${used}／${limit} 字`}
      {over && '，超過字數'}
    </span>
  );
}

function Part({ part, offset, texts, locked, onText }: { part: ChineseConstructedPart; offset: number; texts: readonly string[]; locked: boolean; onText: (index: number, text: string) => void }) {
  const id = useId();
  const mine = part.slots.map((_, i) => texts[offset + i] ?? '');
  const over = chineseOverLimit(part, mine);
  const total = mine.reduce((n, t) => n + chineseAnswerLength(t), 0);
  const several = part.slots.length > 1;
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="font-semibold">
        {part.label ? `（${part.label}）` : '作答'}
        <span className="ml-1 font-normal text-muted">
          {part.points} 分{part.limit_text && <>・<ChineseInline text={part.limit_text} /></>}
          {part.no_copy && '・不可抄錄原文'}
        </span>
      </legend>
      {part.slots.map((slot, i) => {
        const field = `${id}-${i}`;
        const limit = slot.limit ?? (several ? null : part.limit);
        const bad = (over.slots[i] ?? false) || (!several && over.total);
        const name = slot.label ?? `${part.label ? `第 ${part.label} 小題` : ''}作答`;
        if (slot.kind === 'check') {
          return (
            <p key={i} className="text-meta text-muted">
              {name}：請在紙上勾選。
            </p>
          );
        }
        return (
          <div key={i}>
            <label htmlFor={field} className={slot.label ? labelCls : 'sr-only'}>
              {name}
            </label>
            <textarea
              id={field}
              rows={limit !== null && limit <= 20 ? 2 : 3}
              value={mine[i]}
              readOnly={locked}
              aria-describedby={`${field}-n`}
              aria-invalid={bad || undefined}
              onChange={(e) => onText(offset + i, e.currentTarget.value)}
              className={textareaCls}
            />
            <Count id={`${field}-n`} used={chineseAnswerLength(mine[i] ?? '')} limit={limit} over={bad} />
          </div>
        );
      })}
      {several && part.limit !== null && (
        <p>
          <span className="text-meta text-muted">合計 </span>
          <Count used={total} limit={part.limit} over={over.total} />
        </p>
      )}
    </fieldset>
  );
}

export function WrittenAnswer({ item, locked }: { item: ChineseItem; locked: boolean }) {
  const store = useAttemptStore();
  const key = writtenKey(item.label);
  const answer = useAttemptSelector((s) => s.answers[key]);
  const parts = item.constructed?.parts ?? [];
  const texts = Array.isArray(answer) ? answer : [];
  const slots = parts.reduce((n, p) => n + p.slots.length, 0);
  const onText = (index: number, text: string) => store.setAnswer(key, Array.from({ length: slots }, (_, i) => (i === index ? text : (texts[i] ?? ''))));
  let offset = 0;
  return (
    <div className={`mt-4 space-y-5 ${calloutCls}`}>
      <p className="text-meta">寫在這裡或寫在紙上都可以，寫完看答案，對照給分點自評。標點也算字數。</p>
      {parts.map((part, i) => {
        const at = offset;
        offset += part.slots.length;
        return <Part key={i} part={part} offset={at} texts={texts} locked={locked} onText={onText} />;
      })}
    </div>
  );
}
