/**
 * 單元複習的入口（/review；docs/design/one-study.md §1.6）：今天的複習、考前重點 → 找單元、篩選 → 全部科目與單元。
 * 每一個單元都列出來、都可以點，沒有解鎖順序。?s=ph 直接打開那一科，?q= 找單元，?f=miss|learning|new 篩選。
 */
import { parseTutorUnitKey, TUTOR_STEP_LABELS, type TutorCatalog, type TutorRecord } from '@gsat/shared';
import { use, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PageHeader } from '../../components/ModulePage';
import { btn } from '../../components/ui/buttons';
import { Row, Rows, calloutCls, rowsGroupCls } from '../../components/ui/Card';
import { DisclosureChevron, disclosureSummaryCls } from '../../components/ui/Disclosure';
import { fieldCls, labelCls } from '../../components/ui/fields';
import { chipCls } from '../../components/ui/Tabs';
import { getPage } from '../../modules';
import { fieldLabel, loadTutorCatalog, loadTutorTerms, loadUnitIndex, refOf, type TutorTerms, type UnitEntry, type UnitIndex, type UnitSubject } from '../../data/units';
import { useDueStudy } from '../study/dueCounts';
import { ExamChoice } from '../study/ExamChoice';
import { examOrder, missCounts, nearExam } from '../study/lastMinute';
import { lessonOpen, planOpen } from '../study/open';
import { useStudyLock } from '../study/owner';
import { StudyNotice } from '../study/StudyNotice';
import { entryOfRef, searchEntries, statusIn, statusLabel, studiedIn, type UnitEntry as CatalogEntry } from '../tutor/catalog';
import { LAST_PATH, lessonPath, MIXED_PATH, PLAN_PATH, START_PATH, TODAY_PATH, unitPath } from '../tutor/paths';
import { mixedUnits, repairUnit } from '../tutor/recommend';
import { getOf, listOf, prefsOf } from '../tutor/store';
import { useTutorSync } from '../tutor/sync';
import { taskText } from '../tutor/taskText';
import { Loader } from './Loader';
import { cancelReview, dueUnits, today, unitPlan, useAllNotes, useRecords } from './store';

type Records = ReadonlyMap<string, TutorRecord>;
const EXAM_NAMES = { gsat: '學測', ast: '分科測驗' } as const;
const EXAM_TAGS = { gsat: '學測', ast: '分科' } as const;
const FILTERS = [
  { id: 'miss', label: '有錯題' },
  { id: 'learning', label: '學習中' },
  { id: 'new', label: '還沒學' },
] as const;
type Filter = (typeof FILTERS)[number]['id'];

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s、，：:（）()・]/g, '');

/** 單元列右邊與說明的文字，篩選也用同一份。 */
function useUnitFacts() {
  const records = useRecords();
  const notes = useAllNotes();
  const day = today();
  const misses = missCounts(records);
  return (subject: UnitSubject, u: UnitEntry) => {
    const ref = refOf(subject.code, u);
    const plan = unitPlan(records, ref, day);
    const status = statusIn(records, parseTutorUnitKey(ref)!);
    const wrong = misses.get(ref) ?? 0;
    const when = plan?.due ? (plan.due <= day ? '今天該複習' : `${Number(plan.due.slice(5, 7))}/${Number(plan.due.slice(8))} 再看`) : notes[ref]?.quick && !plan ? '做過 10 分鐘版' : null;
    const facts = [
      EXAM_TAGS[subject.exam],
      u.state === 'none' ? '重點還沒寫好' : u.missing?.length ? `還缺${u.missing.join('、')}` : null,
      wrong > 0 ? (status === 'solid' || status === 'kept' ? `還有 ${wrong} 題要重做` : `錯 ${wrong} 題`) : null,
      u.exam_count > 0 ? `近五年約考 ${u.exam_count} 題` : null,
      when,
    ];
    return { status, wrong, label: statusLabel(records, parseTutorUnitKey(ref)!, wrong), studied: studiedIn(records, parseTutorUnitKey(ref)!), note: facts.filter(Boolean).join('・') };
  };
}
type Facts = ReturnType<typeof useUnitFacts>;

function UnitRows({ subject, units, facts }: { subject: UnitSubject; units: readonly UnitEntry[]; facts: Facts }) {
  return (
    <Rows>
      {units.map((u) => {
        const f = facts(subject, u);
        return <Row key={u.code} to={unitPath(subject.code, u.code)} title={u.name} note={f.note} end={<span className={f.status === 'solid' || f.status === 'kept' ? 'font-semibold text-ok' : f.status === 'learning' ? 'font-semibold' : ''}>{f.label}</span>} />;
      })}
    </Rows>
  );
}

/** 社會、自然依分科分段；數B 把和數A 共用的單元分開列。 */
function groupsOf(subject: UnitSubject): { label: string | null; units: UnitEntry[] }[] {
  const out: { label: string | null; units: UnitEntry[] }[] = [];
  for (const u of subject.units) {
    const label = u.field ? fieldLabel(u.field) : u.home ? '和數學A 共用' : subject.units.some((x) => x.home) ? '數學B 自己的單元' : null;
    const last = out.at(-1);
    if (last && last.label === label) last.units.push(u);
    else out.push({ label, units: [u] });
  }
  return out;
}

function SubjectBlock({ subject, open, onToggle, facts }: { subject: UnitSubject; open: boolean; onToggle: (open: boolean) => void; facts: Facts }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const learned = subject.units.filter((u) => facts(subject, u).studied).length;
  // 從網址（?s=ph）打開的那一科捲到畫面上；之後自己點開的不捲。
  const [fromUrl] = useState(open);
  useEffect(() => {
    if (fromUrl) ref.current?.scrollIntoView({ block: 'start' });
  }, [fromUrl]);
  return (
    <details ref={ref} open={open} onToggle={(e) => onToggle(e.currentTarget.open)} className="group scroll-mt-16 border-t border-line" id={`subject-${subject.code}`}>
      <summary className={`${disclosureSummaryCls} min-h-16`}>
        <h4 className="min-w-0 flex-1 text-card font-bold">
          {subject.name}
          <span className="block text-meta font-normal text-muted tabular-nums">
            {subject.units.length} 個單元
            {learned > 0 && `・學過 ${learned} 個`}
          </span>
        </h4>
        <DisclosureChevron />
      </summary>
      <div className="space-y-3 pb-5">
        {groupsOf(subject).map((g) => (
          <div key={g.label ?? 'all'}>
            {g.label && <p className={rowsGroupCls}>{g.label}</p>}
            <UnitRows subject={subject} units={g.units} facts={facts} />
          </div>
        ))}
      </div>
    </details>
  );
}

/** 單元改名或移除後，留下來的提醒沒有地方可以按掉。 */
function LostReminders({ index }: { index: UnitIndex }) {
  const records = useRecords();
  const refs = new Set(index.subjects.flatMap((s) => s.units.map((u) => refOf(s.code, u))));
  const lost = dueUnits(records, today()).filter((d) => !refs.has(d.ref));
  if (lost.length === 0) return null;
  return (
    <div className={`${calloutCls} mb-6 flex flex-wrap items-center justify-between gap-3`}>
      <p>有 {lost.length} 個排過複習的單元已經改名或移除，打不開了。</p>
      <button type="button" onClick={() => lost.forEach((d) => cancelReview(d.ref))} className={btn('secondary', 'sm')}>
        清掉這些提醒
      </button>
    </div>
  );
}

/** 最近一堂沒上完的課。 */
function openLesson(c: TutorCatalog, map: Records) {
  const r = listOf(map, 'lesson')
    .filter((x) => x.data.step !== 'done')
    .sort((a, b) => b.at - a.at)[0];
  const ref = r && parseTutorUnitKey(r.key);
  const entry = ref ? entryOfRef(c, ref, prefsOf(map).math_track) : null;
  return r && entry ? { entry, step: r.data.step } : null;
}
const lessonOf = (e: CatalogEntry): string => lessonPath(e.subject, e.unit.code);

/** 上到一半的課，或上次還不熟的單元；都沒有就不出現。 */
function KeepGoing({ catalog, map }: { catalog: TutorCatalog; map: Records }) {
  const open = openLesson(catalog, map);
  const repair = open ? null : repairUnit(catalog, map);
  if (!open && !repair) return null;
  return (
    <div className="mb-4">
      <Link to={lessonOf(open ? open.entry : repair!.go)} className={btn('primary', 'lg', 'max-w-full')}>
        {open ? `接著上：${open.entry.unit.name}` : repair!.go === repair!.failed ? `再練一次：${repair!.failed.unit.name}` : `先上：${repair!.go.unit.name}`}
      </Link>
      <p className="mt-2 text-meta text-muted">
        {open ? `上次停在「${TUTOR_STEP_LABELS[open.step]}」。` : `上次「${repair!.failed.unit.name}」還不熟${repair!.go === repair!.failed ? '，從基礎題開始就好。' : '，先把它要用的這個單元學起來。'}`}
      </p>
    </div>
  );
}

/** 最上面：接著上、今天的複習、考前重點、讀書計畫。 */
function Now() {
  const catalog = use(loadTutorCatalog());
  const map = useRecords();
  const day = today();
  const due = useDueStudy(day);
  // 紀錄是別人的：上面已經寫看不到，不可以又說「今天沒有」。
  const locked = useStudyLock() !== null;
  const plan = getOf(map, 'plan', 'me');
  const todo = plan?.days.find((d) => d.date === day)?.tasks.filter((t) => !t.done) ?? [];
  const planNote = !plan ? '選每天幾分鐘，就會排好到考前的每一天' : todo[0] ? `今天：${taskText(catalog, todo[0]).title}${todo.length > 1 ? `，還有 ${todo.length - 1} 項` : ''}` : '今天的都做完了';
  return (
    <div className="mb-8">
      {lessonOpen() && <KeepGoing catalog={catalog} map={map} />}
      <Rows>
        <Row to={TODAY_PATH} title="今天的複習" note={locked ? undefined : due.units > 0 ? `有以前錯的題，或該確認的單元${due.skills > 0 ? '、基礎能力' : ''}` : due.skills > 0 ? '有該複習的基礎能力' : due.cards > 0 ? '有到期的國文字詞卡' : '今天沒有要複習的'} />
        {nearExam(prefsOf(map), day) && <Row to={LAST_PATH} title="考前重點" note="每個單元五點，先看有錯題的" />}
        {planOpen() && <Row to={PLAN_PATH} title="讀書計畫" note={planNote} />}
      </Rows>
    </div>
  );
}

interface DeepSearch {
  terms: TutorTerms;
  alias: (query: string) => readonly string[];
  find: (c: TutorCatalog, query: string, track: 'ma' | 'mb' | null) => CatalogEntry[];
}
/** 開始打字才下載名詞索引；讀不到就只搜尋單元名稱。 */
function useDeepSearch(wanted: boolean): DeepSearch | null {
  const [deep, setDeep] = useState<DeepSearch | null>(null);
  useEffect(() => {
    if (!wanted || deep) return;
    let live = true;
    Promise.all([loadTutorTerms(), import('../chat/local/tutor')]).then(
      ([terms, m]) => live && setDeep({ terms, alias: m.aliasUnits, find: (catalog, query, track) => m.findUnits({ catalog, terms }, query, { track }).slice(0, 5).map((h) => h.entry) }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [wanted, deep]);
  return deep;
}

function Units() {
  const index = use(loadUnitIndex());
  const catalog = use(loadTutorCatalog());
  const records = useRecords();
  const facts = useUnitFacts();
  const prefs = prefsOf(records);
  const [params, setParams] = useSearchParams();
  const wanted = params.get('s');
  const filter: Filter | null = FILTERS.find((f) => f.id === params.get('f'))?.id ?? null;
  const [query, setQuery] = useState(() => params.get('q') ?? '');
  const q = norm(query);
  const deep = useDeepSearch(q !== '');
  /** 名稱找得到的在前，再來是單元裡的名詞；都沒有時用聊天的同一套別名（「三角函數」→ 三角）。 */
  const meant = new Set(q === '' ? [] : deep?.alias(query));
  const hits = (() => {
    if (q === '') return null;
    const keys = new Set(index.subjects.flatMap((s) => s.units.filter((u) => norm(`${s.name}${u.name}`).includes(q)).map((u) => `${s.code}/${u.code}`)));
    if (deep) for (const e of searchEntries(catalog, query, deep.terms)) keys.add(`${e.subject}/${e.unit.code}`);
    // 打的就是別名（log、三角函數）時，指的那幾個單元也算。
    for (const s of index.subjects) for (const u of s.units) if (meant.has(refOf(s.code, u))) keys.add(`${s.code}/${u.code}`);
    if (deep && keys.size === 0) for (const e of deep.find(catalog, query, prefs.math_track)) keys.add(`${e.subject}/${e.unit.code}`);
    return keys;
  })();
  // 名稱就有這個詞的單元（和它的科目）排前面：找「運動」時先看到物理，不是歷史裡提到的。
  const inName = (s: UnitSubject, u: UnitEntry): number => (hits === null || norm(u.name).includes(q) || meant.has(refOf(s.code, u)) ? 0 : 1);
  const order = examOrder(prefs);
  const found = order
    .flatMap((exam) => index.subjects.filter((s) => s.exam === exam))
    .map((s) => ({
      s,
      units: s.units.filter((u) => {
        if (hits && !hits.has(`${s.code}/${u.code}`)) return false;
        if (filter === null) return true;
        const f = facts(s, u);
        return filter === 'miss' ? f.wrong > 0 : f.status === filter && (filter !== 'new' || f.wrong === 0);
      }),
    }))
    .filter((g) => g.units.length > 0)
    .map((g) => ({ ...g, units: [...g.units].sort((a, b) => inName(g.s, a) - inName(g.s, b)) }))
    .sort((a, b) => inName(a.s, a.units[0]!) - inName(b.s, b.units[0]!));
  const total = found.reduce((n, g) => n + g.units.length, 0);
  const flat = hits !== null || filter !== null;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(wanted ? [wanted] : []));
  const set = (change: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(params);
    change(p);
    setParams(p, { replace: true, preventScrollReset: true });
  };
  const toggle = (code: string, on: boolean) => {
    if (on === open.has(code)) return;
    const next = new Set(open);
    if (on) next.add(code);
    else next.delete(code);
    setOpen(next);
    // 記住最後打開的那一科：從單元頁按上一頁回來時還是開著。
    set((p) => (on ? p.set('s', code) : p.get('s') === code && p.delete('s')));
  };
  // 離開輸入框（點了某個單元）時把找的字記進網址，按上一頁回來時結果還在。
  const keepQuery = () => {
    if ((params.get('q') ?? '') !== query) set((p) => (query ? p.set('q', query) : p.delete('q')));
  };
  // 數A 與數B 共用的只算一個。
  const own = index.subjects.flatMap((s) => s.units.filter((u) => !u.home));
  const unwritten = own.filter((u) => u.state === 'none').length;
  const count = `${index.subjects.length} 科，${own.length} 個單元${unwritten > 0 ? `，其中 ${unwritten} 個的重點還沒寫好` : ''}`;
  const nothing = q !== '' ? '沒有找到，換一個詞試試' : filter === 'miss' ? '現在沒有還沒弄懂的錯題' : filter === 'learning' ? '現在沒有學習中的單元' : '每個單元都學過了';
  return (
    <section aria-labelledby="units-h">
      <LostReminders index={index} />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6">
        <h2 id="units-h" className="text-section font-bold">
          全部單元
        </h2>
        {lessonOpen() && (
          <div className="flex flex-wrap gap-x-5">
            <Link to={START_PATH} className={btn('link', 'sm')}>
              幫我挑
            </Link>
            {mixedUnits(catalog, records).length >= 3 && (
              <Link to={MIXED_PATH} className={btn('link', 'sm')}>
                混合練習
              </Link>
            )}
          </div>
        )}
      </div>
      <div className="max-w-md">
        <label htmlFor="unit-search" className={labelCls}>
          找單元
        </label>
        <input id="unit-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} onBlur={keepQuery} placeholder="例如：指數、板塊、關係詞" className={fieldCls} autoComplete="off" />
      </div>
      <div role="group" aria-label="篩選單元" className="mt-3 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => set((p) => (filter === f.id ? p.delete('f') : p.set('f', f.id)))} className={chipCls(filter === f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      <p role="status" className="mt-2 mb-4 text-meta text-muted tabular-nums">
        {!flat ? count : total > 0 ? `找到 ${total} 個單元` : nothing}
      </p>
      {flat ? (
        <div className="space-y-4">
          {found.map(({ s, units }) => (
            <section key={s.code} aria-label={s.name}>
              <h3 className={rowsGroupCls}>{s.name}</h3>
              <UnitRows subject={s} units={units} facts={facts} />
            </section>
          ))}
        </div>
      ) : (
        order.map((exam) => (
          <section key={exam} aria-labelledby={`exam-${exam}`} className="mb-8">
            <h3 id={`exam-${exam}`} className="mb-2 text-card font-bold">
              {EXAM_NAMES[exam]}
            </h3>
            {index.subjects.filter((s) => s.exam === exam).map((s) => (
              <SubjectBlock key={s.code} subject={s} open={open.has(s.code)} onToggle={(on) => toggle(s.code, on)} facts={facts} />
            ))}
            {exam === 'ast' && <p className="mt-3 text-meta text-muted">分科的歷史、地理、公民與社會還沒有單元與考卷。</p>}
          </section>
        ))
      )}
      <div className={`${calloutCls} mt-4 text-meta text-muted`}>
        <p>每個單元都可以直接打開，沒有先後順序。重點與題目由本站用 AI 編寫，沒有經過老師審查。學習紀錄存在這台裝置的瀏覽器，清除網站資料就會不見。</p>
      </div>
    </section>
  );
}

export default function ReviewIndexPage() {
  useTutorSync();
  const near = nearExam(prefsOf(useRecords()), today());
  return (
    <article>
      <PageHeader
        page={getPage('/review')}
        actions={
          near ? undefined : (
            <Link to={LAST_PATH} className={btn('link', 'sm')}>
              考前重點
            </Link>
          )
        }
      />
      <StudyNotice />
      <ExamChoice />
      <Loader label="單元清單載入中…" tall>
        <Now />
        <Units />
      </Loader>
    </article>
  );
}
