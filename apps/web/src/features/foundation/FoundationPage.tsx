/**
 * 基礎能力的首頁（/foundation）：連到今天的複習、選過的科目各一個下一課、第一次來的人從哪裡開始。這裡沒有自己的每日清單。
 * 還沒有任何能力可以發布時，這一頁仍然有用：帶到單元複習。
 */
import type { TutorPrefs } from '@gsat/shared';
import { isFoundationSubject, type FoundationSubject } from '@gsat/shared/foundation';
import { statusOf } from '@gsat/shared/foundation/engine';
import { use, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router';
import { PageHeader } from '../../components/ModulePage';
import { Alert } from '../../components/ui/Alert';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { calloutCls, Row, Rows, Section } from '../../components/ui/Card';
import { Dialog } from '../../components/ui/Dialog';
import { Disclosure } from '../../components/ui/Disclosure';
import { ChoiceChip } from '../../components/ui/Tabs';
import { getPage } from '../../modules';
import { FoundationShell } from './components/Shell';
import { SyncSection } from './components/SyncSection';
import { loadMap, skillPath, subjectName, type SkillMap } from './data';
import { ExamChoice } from '../study/ExamChoice';
import { useDueStudy } from '../study/dueCounts';
import { taiwanDay } from '../tutor/day';
import { TODAY_PATH } from '../tutor/paths';
import { prefsOf, useRecords } from '../tutor/store';
import { activeSubjects } from './day';
import { checkedAll, nextFor, pendingCheck } from './next';
import { clearFoundation, clockNow, exportProgress, importProgress, canImport, savePrefs, useFoundation } from './store';
import { progressLine } from './SubjectPage';
import { stopSync, syncingFor, useSyncAccess } from './sync';

export default function FoundationPage() {
  return (
    <article>
      <PageHeader page={getPage('/foundation')} />
      <FoundationShell>
        <Body />
      </FoundationShell>
    </article>
  );
}

/** 準備分科的人：分科要考的七科排前面，其餘照原本的順序。 */
const AST_FIRST: readonly FoundationSubject[] = ['math', 'phy', 'chem', 'bio', 'his', 'geo', 'civ'];
function byExam<T>(list: readonly T[], exam: TutorPrefs['exam'], of: (x: T) => FoundationSubject): T[] {
  return exam === 'ast' ? [...list].sort((a, b) => Number(AST_FIRST.includes(of(b))) - Number(AST_FIRST.includes(of(a)))) : [...list];
}

function Body() {
  const map = use(loadMap('map'));
  const { exam } = prefsOf(useRecords());
  const { prefs, rows } = useFoundation();
  if (map.index.subjects.length === 0) return <Empty />;
  const mine = activeSubjects(map, prefs.subjects).filter((s) => s !== 'common');
  return (
    <div className="space-y-6">
      <ExamChoice className="" />
      {map.index.draft && (
        <Alert tone="warn" title="預覽版">
          這裡的內容還在檢查，正式網站不會出現。
        </Alert>
      )}
      {rows.size > 0 && <TodayRow />}
      {mine.length === 0 ? <Choose map={map} exam={exam} /> : <Mine map={map} mine={byExam(mine, exam, (s) => s)} exam={exam} />}
      <UnitReviewLink />
      <Manage />
    </div>
  );
}

/** 還沒有發布的能力：不放空的清單，直接給用得到的。 */
function Empty() {
  return (
    <div className="space-y-6">
      <Section title="基礎短課還在檢查" divided={false}>
        <p className="max-w-3xl">每一課都要由另一個人不看答案重做過才會放上來。這段時間，先用單元複習補重點：每一科、每一個單元都打得開。</p>
        <Link to="/review" className={btn('primary', 'lg', 'mt-4')}>
          到單元複習
        </Link>
      </Section>
    </div>
  );
}

function Choose({ map, exam }: { map: SkillMap; exam: TutorPrefs['exam'] }) {
  const all = byExam(map.index.subjects, exam, (s) => s.subject);
  return (
    <Section title="找一個適合開始的地方" divided={false} note="單元看不太懂，想知道從哪個基本功補：選一科，做幾題就知道。">
      <Rows>
        {all
          .filter((s) => s.routes.some((r) => !r.optional))
          .map((s) => (
            <Row key={s.subject} to={`/foundation/check/${s.subject}`} title={s.name} note="最多 13 題，可以中途離開" />
          ))}
      </Rows>
      <Disclosure summary="不想做題，直接看有哪些能力" className="mt-4">
        <Rows>
          {all.map((s) => (
            <Row key={s.subject} to={`/foundation/${s.subject}`} title={s.name} note={`${s.groups.reduce((n, g) => n + g.skills.length, 0)} 個能力`} />
          ))}
        </Rows>
      </Disclosure>
    </Section>
  );
}

/** 每天要做的只在「今天的複習」；這裡放選過的科目，一科一行，直接到下一課。 */
function Mine({ map, mine, exam }: { map: SkillMap; mine: readonly FoundationSubject[]; exam: TutorPrefs['exam'] }) {
  const state = useFoundation();
  const pending = pendingCheck(map);
  const line = progressLine(map, state.rows, map.index.subjects.map((s) => s.subject));
  return (
    <>
      {pending && (
        <div className={`${calloutCls} flex flex-wrap items-center justify-between gap-3`}>
          <p>
            <span className="font-semibold">{subjectName(pending.subject)}找起點做到一半。</span>
            <span className="text-muted">做完，排的內容才會準。</span>
          </p>
          <Link to={pending.to} className={btn('primary', 'md')}>
            接著找起點，第 {pending.at} 題
          </Link>
        </div>
      )}
      <Section title="你的科目" {...(line && { note: line })}>
        <Rows>
          {mine.map((s) => {
            const next = nextFor(map, state.rows, s);
            const status = next ? statusOf(state.rows.get(next.id)) : 'new';
            return next ? (
              <Row key={s} to={skillPath(next.id)} title={next.name} note={`${subjectName(s)}・${status === 'learning' || status === 'ready' ? '正在學' : checkedAll(map, state.rows, s) ? '起點都會了，想再補的話' : '下一課'}`} />
            ) : (
              <Row key={s} to={`/foundation/${s}`} title={subjectName(s)} note={progressLine(map, state.rows, [s]) || '看有哪些能力'} />
            );
          })}
        </Rows>
        <p className="mt-2 flex flex-wrap gap-x-4">
          {mine.map((s) => (
            <Link key={s} to={`/foundation/${s}`} className={btn('link', 'sm')}>
              {subjectName(s)}的全部能力
            </Link>
          ))}
        </p>
        <Subjects map={map} mine={mine} exam={exam} />
      </Section>
    </>
  );
}
/** 到期的在今天的複習裡做；數字和首頁、今天的複習同一個來源。 */
function TodayRow() {
  const { skills } = useDueStudy(taiwanDay());
  return (
    <Rows>
      <Row to={TODAY_PATH} title="今天的複習" note={skills > 0 ? `基礎能力 ${skills} 個到期` : '今天沒有到期的基礎能力'} />
    </Rows>
  );
}

/** 只排選過的科目。 */
function Subjects({ map, mine, exam }: { map: SkillMap; mine: readonly FoundationSubject[]; exam: TutorPrefs['exam'] }) {
  const { prefs } = useFoundation();
  const toggle = (e: ChangeEvent<HTMLInputElement>): void => {
    const s = e.target.value;
    if (isFoundationSubject(s)) savePrefs({ subjects: e.target.checked ? [...prefs.subjects, s] : prefs.subjects.filter((x) => x !== s) });
  };
  const all = byExam(map.index.subjects, exam, (s) => s.subject).filter((s) => s.subject !== 'common');
  if (all.length < 2) return null;
  return (
    <Disclosure summary="加一科或拿掉一科" className="mt-3">
      <fieldset className="pb-3">
        <legend className="sr-only">今天的複習要排的科目</legend>
        <div className="flex flex-wrap gap-2">
          {all.map((s) => (
            <ChoiceChip key={s.subject} type="checkbox" value={s.subject} checked={mine.includes(s.subject)} disabled={mine.length === 1 && mine[0] === s.subject} onChange={toggle}>
              {s.name}
            </ChoiceChip>
          ))}
        </div>
        <p className="mt-2 text-meta text-muted">拿掉的科目，進度都還在。</p>
      </fieldset>
    </Disclosure>
  );
}

const UnitReviewLink = () => (
  <Section title="想複習一個單元">
    <Rows>
      <Row to="/review" title="單元複習" note="重點、公式、例題、自測、歷屆題，每一科的每一個單元都有" />
    </Rows>
  </Section>
);

/** 匯出、匯入、清除。訪客的進度只在這台裝置，換手機要靠這個檔。 */
function Manage() {
  const state = useFoundation();
  const { rows } = state;
  const file = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState('');
  const [asking, setAsking] = useState(false);
  const syncing = syncingFor(useSyncAccess().user);
  const download = (): void => {
    const url = URL.createObjectURL(new Blob([exportProgress()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `基礎能力進度-${clockNow().today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setSaid('已經存成一個檔案。');
  };
  const upload = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const r = f.size > 2_000_000 ? null : importProgress(await f.text());
    setSaid(r === null ? '這個檔案不是基礎能力的進度檔。' : r.saved ? `已經合併 ${r.skills} 個能力的進度，比較新的那一份留下來。` : '沒有存進這台裝置：空間滿了，或現在不能寫入。檔案請先留著。');
  };
  return (
    <Section title="進度放在哪裡" note={rows.size === 0 ? '還沒有紀錄。之後做過的會存在這台裝置。' : `這台裝置上有 ${rows.size} 個能力的紀錄。`}>
      <SyncSection />
      <div className={buttonRowCls}>
        {rows.size > 0 && (
          <button type="button" onClick={download} className={btn('secondary', 'sm')}>
            匯出成檔案
          </button>
        )}
        {canImport(state) && (
          <button type="button" onClick={() => file.current?.click()} className={btn('secondary', 'sm')}>
            從檔案匯入
          </button>
        )}
        <input ref={file} type="file" accept="application/json,.json" aria-label="選擇進度檔" tabIndex={-1} onChange={(e) => void upload(e)} className="sr-only" />
        {rows.size > 0 && (
          <button type="button" onClick={() => setAsking(true)} className={btn('danger-ghost', 'sm')}>
            清除這台裝置的進度
          </button>
        )}
      </div>
      <p role="status" className="mt-2 text-meta text-muted">
        {said}
      </p>
      <Dialog
        open={asking}
        size="sm"
        title="清除這台裝置的進度？"
        onClose={() => setAsking(false)}
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                stopSync();
                clearFoundation();
                setAsking(false);
                setSaid('已經清除。');
              }}
              className={btn('danger', 'md')}
            >
              清除
            </button>
            <button type="button" onClick={() => setAsking(false)} className={btn('secondary', 'md')}>
              取消
            </button>
          </>
        }
      >
        <p>能力的狀態、複習日期和做到一半的題目都會不見，不能復原。想留著可以先匯出成檔案。</p>
        {syncing && <p>帳號裡的不會刪除，這台裝置會停止存到帳號。</p>}
      </Dialog>
    </Section>
  );
}
