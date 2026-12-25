/** 用在考題裡：只有連結與全國答對率，沒有題目內容。做完考題不改能力狀態。 */
import type { SkillId } from '@gsat/shared/foundation';
import { pickBridge, type BridgeItem } from '@gsat/shared/foundation/engine';
import { use } from 'react';
import { Row, Rows, Section } from '../../../components/ui/Card';
import { loadBridge } from '../data';

export const rateText = (rate: number | null): string | undefined => (rate === null ? undefined : `全國答對率 ${Math.round(rate * 100)}%`);
export function ExamRows({ items }: { items: readonly BridgeItem[] }) {
  return (
    <Rows>
      {items.map((x) => (
        <Row key={x.ref} to={x.href} title={x.label} note={rateText(x.rate)} />
      ))}
    </Rows>
  );
}
/** 沒有合適的題就不顯示。 */
export function SkillExams({ id, sure }: { id: SkillId; sure: boolean }) {
  const items = pickBridge(use(loadBridge()).skills[id] ?? [], sure);
  if (items.length === 0) return null;
  return (
    <Section title="用在考題裡" note="這幾題可能用到這個能力，也會用到別的。做完看詳解就好，不影響這裡的進度。">
      <ExamRows items={items} />
    </Section>
  );
}
