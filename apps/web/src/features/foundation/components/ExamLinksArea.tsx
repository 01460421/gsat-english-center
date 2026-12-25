/** 考題連結載不到（離線）時不影響這一頁。 */
import type { SkillId } from '@gsat/shared/foundation';
import { SkillExams } from './ExamLinks';
import { Optional } from './Optional';

export function ExamLinksArea({ id, sure }: { id: SkillId; sure: boolean }) {
  return (
    <Optional>
      <SkillExams id={id} sure={sure} />
    </Optional>
  );
}
