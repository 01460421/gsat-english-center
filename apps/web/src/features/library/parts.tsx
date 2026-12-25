/** 國文專區各頁共用的小元件：返回連結、查證紀錄、引文連結、相關內容、讀不到時的說明。 */
import { ChevronLeft } from 'lucide-react';
import { Link } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { Row, Rows, Section } from '../../components/ui/Card';
import { Disclosure } from '../../components/ui/Disclosure';
import { useOrigin, type Origin } from '../../lib/origin';
import { APP_NAME } from '../../modules';
import { checkLines } from './check';
import type { LibraryCard, LibraryCheck, LibraryText, Mistake, Quote, ResourceLink, WritingTask } from './data';
import { useStudyLock } from '../study/owner';
import { KIND_INFO, recordPath, type LibraryKind } from './kinds';

/** 每一頁都看得到的一行。 */
export const LIBRARY_NOTE = '內容與題目由本站用 AI 編寫，還沒有老師審查，請和課本對照。';
export const WRITING_NOTE = '題目、步驟與示範由本站整理，非官方評分標準。';

/** 清單頁最下面的那一行（一筆內容的頁面用 CheckNote）。 */
export const LibraryNote = ({ children }: { children?: string }) => (
  <footer className="mt-10 border-t border-line pt-3">
    <p className="text-meta text-muted">{LIBRARY_NOTE}{children}</p>
  </footer>
);

export const pageTitle = (name: string): string => `${name}｜國文專區｜${APP_NAME}`;

/** 返回：從哪裡點進來就回哪裡（lib/origin.ts），直接打開的回到分類清單。樣子和單元複習各頁相同。 */
export function BackLink({ kind, back }: { kind?: LibraryKind; back?: Origin }) {
  const from = useOrigin() ?? back ?? (kind ? { to: `/zh/${kind}`, label: KIND_INFO[kind].name } : { to: '/zh', label: '國文專區' });
  return (
    <nav aria-label="返回">
      <Link to={from.to} state={from.back ? { from: from.back } : undefined} className={btn('link', 'sm', 'no-underline hover:underline lg:mb-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        {from.label}
      </Link>
    </nav>
  );
}

export function NotFound({ what = '這一頁', kind }: { what?: string; kind?: LibraryKind }) {
  return (
    <section className="pb-6">
      <title>{pageTitle('找不到內容')}</title>
      <h1 className="text-title">找不到{what}</h1>
      <p className="mt-2 text-muted">網址可能打錯了，或內容已經換了位置。用搜尋找篇名最快。</p>
      <Link to={kind ? `/zh/${kind}` : '/zh'} className={btn('primary', 'md', 'mt-5')}>
        回{kind ? KIND_INFO[kind].name : '國文專區'}
      </Link>
    </section>
  );
}

const SOURCE_USE: Record<string, string> = { text: '原文', dictionary: '辭典', fact: '史實', quote: '引文' };

/** 頁尾：一行說明＋收起來的查證紀錄。 */
export function CheckNote({ record, questions }: { record: { check: LibraryCheck; sources: LibraryText['sources'] }; questions: number }) {
  const { check, sources } = record;
  return (
    <footer className="mt-10 border-t border-line pt-3">
      <p className="text-meta text-muted">{LIBRARY_NOTE}</p>
      <Disclosure variant="inline" summary="查證紀錄與出處" className="text-meta">
        <div className="space-y-3 pb-2">
          <ul className="list-disc space-y-1 pl-5">
            {checkLines(check, questions).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          {(check.text?.variants.length ?? 0) > 0 && (
            <div>
              <p className="font-semibold">不同版本的字</p>
              <ul className="list-disc space-y-1 pl-5">
                {check.text!.variants.map((v, i) => (
                  <li key={i}>
                    本站用「{v.used}」，{v.where}作「{v.other}」。{v.why}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {check.open.length > 0 && (
            <div>
              <p className="font-semibold">還沒確定的地方</p>
              <ul className="list-disc space-y-1 pl-5">
                {check.open.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            </div>
          )}
          {sources.length > 0 && (
            <div>
              <p className="font-semibold">出處</p>
              <ul className="list-disc space-y-1 pl-5 break-words">
                {sources.map((s, i) => (
                  <li key={i}>
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-primary underline lg:min-h-9">
                        {s.title}
                        <span className="sr-only">（另開新分頁）</span>
                      </a>
                    ) : s.title}
                    {SOURCE_USE[s.role] && <span className="text-muted">（{SOURCE_USE[s.role]}）</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Disclosure>
    </footer>
  );
}

/** 原文引句：站內有的可以點過去。 */
export function QuoteText({ q }: { q: Quote }) {
  const inSelf = q.go !== null && !q.go.includes('-');
  const to = q.go === null ? null : inSelf ? `?s=${q.go}` : recordPath(q.go);
  return (
    <span className="break-words">
      <span className="zh-classical">「{q.quote}」</span>
      {q.from && !inSelf && <span className="text-meta text-muted"> {/^[〈《]/.test(q.from) ? q.from : `〈${q.from}〉`}</span>}
      {to && (
        <Link to={to} className="ml-1 inline-flex min-h-11 items-center text-meta text-primary underline lg:min-h-9">
          {inSelf ? '看這一句' : '看原文'}<span className="sr-only">：{q.quote}</span>
        </Link>
      )}
      {q.translation && <span className="block text-meta text-muted">{q.translation}</span>}
    </span>
  );
}

export function Mistakes({ list }: { list: readonly Mistake[] }) {
  return (
    <ul className="divide-y divide-line">
      {list.map((m, i) => (
        <li key={i} className="space-y-1 py-3">
          <p>
            <span className="font-semibold">容易錯：</span>
            {m.wrong}
          </p>
          <p className="text-muted">{m.why}</p>
          <p>
            <span className="font-semibold">正確：</span>
            {m.right}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function Related({ record }: { record: LibraryText | LibraryCard | WritingTask | ResourceLink }) {
  if (record.related.length === 0) return null;
  return (
    <Section title="接著看" className="mt-10 ">
      <Rows>
        {record.related.map((r) => (
          <Row key={r.id} to={recordPath(r.id)} title={r.title} note={`${KIND_INFO[r.kind].name}・${r.why}`} />
        ))}
      </Rows>
    </Section>
  );
}

/** 不能存資料時的提醒。 */
export function NotStored({ show }: { show: boolean }) {
  const lock = useStudyLock();
  if (!show) return null;
  return (
    <p role="status" className="rounded-control bg-badge-bg px-4 py-3 text-meta text-badge-fg">
      {lock ? '這台的學習紀錄屬於另一位使用者，這次的沒有存起來。' : '這個瀏覽器不能存資料（可能是無痕模式）。'}你可以繼續用，但關掉頁面後紀錄會不見。
    </p>
  );
}
