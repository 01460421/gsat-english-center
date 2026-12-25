/** 家教各頁共用的頁首：回上一層、標題、存不了進度的提醒。 */
import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../../components/ui/Alert';
import { btn } from '../../../components/ui/buttons';
import { APP_NAME } from '../../../modules';
import { StudyNotice } from '../../study/StudyNotice';
import { useStudyLock } from '../../study/owner';
import { useCanSave } from '../store';
import { useTutorSync } from '../sync';

/** unsaved：這一頁還有另一份進度沒存進去（今天的複習裡的基礎能力），也要說。 */
export function Shell({ title, back, note, aside, unsaved = false, children }: { title: string; back?: { to: string; label: string }; note?: ReactNode; aside?: ReactNode; unsaved?: boolean; children: ReactNode }) {
  const canSave = useCanSave() && !unsaved;
  const lock = useStudyLock();
  useTutorSync();
  return (
    <article>
      <title>{`${title}｜${APP_NAME}`}</title>
      <header className="mb-5">
        {back && (
          <Link to={back.to} className={btn('link', 'sm', 'no-underline hover:underline lg:mb-1')}>
            <ChevronLeft aria-hidden="true" className="size-4" />
            {back.label}
          </Link>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h1 className="min-w-0 text-title lg:text-title-lg">{title}</h1>
          {aside}
        </div>
        {note && <p className="mt-1 text-muted">{note}</p>}
      </header>
      <StudyNotice />
      {!canSave && !lock && (
        <Alert tone="warn" className="mb-5">
          進度沒有存起來：這台瀏覽器不能存資料，或空間滿了。題目都能做，但關掉頁面後要從頭開始。
        </Alert>
      )}
      {children}
    </article>
  );
}
