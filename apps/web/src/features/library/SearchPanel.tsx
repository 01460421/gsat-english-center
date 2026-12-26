/** 站內搜尋的結果：開始打字才下載全文；可以只看一類。找到的是原文的一句時，點過去就停在那一句。 */
import { use, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Row, Rows, rowLinkCls } from '../../components/ui/Card';
import { fromHere } from '../../lib/origin';
import { ChoiceChip, chipRowCls } from '../../components/ui/Tabs';
import type { SearchRow } from './data';
import { KIND_INFO, LIBRARY_KINDS, recordPath, type LibraryKind } from './kinds';
import { BROWSE, searchLibrary, searchPlaces } from './search';

export function SearchPanel({ promise, query }: { promise: Promise<SearchRow[]>; query: string }) {
  const rows = use(promise);
  const [kind, setKind] = useState<LibraryKind | null>(null);
  const all = useMemo(() => searchLibrary(rows, query), [rows, query]);
  // 換了字之後那一類可能沒有結果：回到全部。
  const only = kind !== null && all.kinds[kind] ? kind : null;
  const { hits, total } = useMemo(() => (only === null ? all : searchLibrary(rows, query, only)), [all, rows, query, only]);
  const places = useMemo(() => searchPlaces(query), [query]);
  const here = fromHere(`/zh?q=${encodeURIComponent(query.trim())}`, '搜尋結果');
  const found = LIBRARY_KINDS.filter((k) => all.kinds[k]);
  return (
    <section aria-label="搜尋結果" className="mt-3">
      <p role="status" className="text-meta text-muted tabular-nums">
        {all.total === 0 ? (places.length > 0 ? `內容裡沒有「${query.trim()}」這幾個字，可以從這裡找。` : `找不到「${query.trim()}」。換短一點的詞，或只打作者、篇名試試，也可以從下面的清單找。`) : `找到 ${total} 筆${total > hits.length ? `，先列 ${hits.length} 筆，多打幾個字會更準` : ''}`}
      </p>
      {(places.length > 0 || all.total === 0) && (
        <Rows className="mt-2" aria-label={places.length > 0 ? '相關的頁面' : '所有清單'}>
          {(places.length > 0 ? places : BROWSE).map((p) => <Row key={p.to} to={p.to} state={here} title={p.title} note={p.note} />)}
        </Rows>
      )}
      {found.length > 1 && (
        <div role="radiogroup" aria-label="只看一類" className={`mt-2 ${chipRowCls}`}>
          <ChoiceChip name="search-kind" checked={only === null} onChange={() => setKind(null)}>全部 {all.total}</ChoiceChip>
          {found.map((k) => (
            <ChoiceChip key={k} name="search-kind" checked={only === k} onChange={() => setKind(k)}>
              {KIND_INFO[k].name} {all.kinds[k]}
            </ChoiceChip>
          ))}
        </div>
      )}
      {hits.length > 0 && (
        <Rows className="mt-2">
          {hits.map((h) => (
            <li key={h.id}>
              <Link to={recordPath(h.line ? `${h.id}#${h.line.id}` : h.id)} state={here} className={rowLinkCls}>
                <span className="min-w-0 flex-1">
                  <span className="block text-card font-bold">{h.title}<span className="ml-2 text-meta font-normal text-muted">{KIND_INFO[h.kind].name}</span></span>
                  {h.line ? <span className="zh-classical line-clamp-2 text-base">{h.line.text}</span> : <span className="line-clamp-2 text-meta text-muted">{h.sub}</span>}
                </span>
              </Link>
            </li>
          ))}
        </Rows>
      )}
    </section>
  );
}
