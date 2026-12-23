/**
 * 條款內文的顯示元件（歡迎頁、AI 申請頁與公開的 /privacy、/terms 用）。和 ui.tsx 分開：policy.ts 的全文只該打包進這兩頁的 chunk，
 * 不要因為 Layout 用到 ui.tsx 就跟著進主程式。
 */
import { SideSection } from '../../components/ui/SideSection';
import { Disclosure } from '../../components/ui/Disclosure';
import { formatVersionDate, type PolicyDoc } from './policy';

/** 「版本 2026-…（…起適用）」。 */
export function VersionLine({ doc }: { doc: PolicyDoc }) {
  return (
    <p className="text-meta text-muted">
      版本 {doc.version}
      <span className="inline-block">（{formatVersionDate(doc.version)}起適用）</span>
    </p>
  );
}

/** 白話重點的條列。 */
export function PolicySummary({ doc }: { doc: PolicyDoc }) {
  return (
    <ul className="space-y-2">
      {doc.summary.map((line) => (
        <li key={line} className="ml-5 list-disc">
          {line}
        </li>
      ))}
    </ul>
  );
}

/** 條款：白話重點直接顯示，全文收合在 <details>。 */
export function PolicyView({ doc }: { doc: PolicyDoc }) {
  return (
    <SideSection title={doc.title} aside={<VersionLine doc={doc} />}>
      <PolicySummary doc={doc} />
      {doc.sections.length > 0 && (
        <Disclosure variant="inline" summary={`閱讀${doc.title}全文`} className="mt-3">
          <PolicyFullText doc={doc} className="pt-2" />
        </Disclosure>
      )}
    </SideSection>
  );
}

/**
 * 條款全文（各段標題、段落與條列）。歡迎頁收在 <details> 裡，公開頁面直接展開。
 * anchors：各段標題加 id（s-1、s-2…），可以直接連到某一條（docs/design/desktop-ui.md §5.11）。只有公開的 /privacy、/terms 加：
 * 歡迎頁同一頁有兩份全文，id 會重複。
 */
export function PolicyFullText({ doc, className = '', anchors = false }: { doc: PolicyDoc; className?: string; anchors?: boolean }) {
  return (
    <div className={`space-y-5 ${className}`}>
      {doc.sections.map((s, i) => (
        <div key={s.heading}>
          <h3 id={anchors ? `s-${i + 1}` : undefined} className="font-semibold">
            {s.heading}
          </h3>
          {s.paragraphs?.map((p) => (
            <p key={p} className="mt-1">
              {p}
            </p>
          ))}
          {s.bullets && (
            <ul className="mt-1 space-y-1">
              {s.bullets.map((b) => (
                <li key={b} className="ml-5 list-disc">
                  {b}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
