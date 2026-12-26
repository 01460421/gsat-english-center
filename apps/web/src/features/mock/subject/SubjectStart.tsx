/** 各科模擬卷開考前：時間、大題、這台裝置看過幾題、下載 PDF。 */
import { useState } from 'react';
import { Download } from 'lucide-react';
import { Alert, alertCls } from '../../../components/ui/Alert';
import { btn } from '../../../components/ui/buttons';
import { ScrollRegion, tableCls, tdCls, thCls } from '../../../components/ui/Table';
import { canUseStorage } from '../storage';
import { pdfSize, pdfUrl, type LoadedPaper, type MockListEntry } from './data';
import { AI_NOTE, OWN_NOTE } from './names';

export function PdfLinks({ entry, className = '' }: { entry: Pick<MockListEntry, 'id' | 'title' | 'pdf'>; className?: string }) {
  if (!entry.pdf) return null;
  return (
    <span className={`flex flex-wrap items-center gap-x-4 ${className}`}>
      {(['q', 'a'] as const).map((part) => (
        <a key={part} href={pdfUrl(entry.id, part)} download={`${entry.title}${part === 'q' ? '題本' : '詳解'}.pdf`} className={btn('link', 'sm', 'gap-1')}>
          <Download aria-hidden="true" className="size-4" />
          {part === 'q' ? '題本' : '詳解'} PDF（{pdfSize(entry.pdf![part])}）<span className="sr-only">：{entry.title}</span>
        </a>
      ))}
    </span>
  );
}

/** 看過幾題；三成以上時說分數可能偏高。 */
export function SeenNotice({ seen, total, attempts, opened = false }: { seen: number; total: number; attempts: number; opened?: boolean }) {
  if (attempts > 0) return <Alert title={`這份卷你交過 ${attempts} 次，題目都看過了`}>這次的分數會偏高，可以先做另一份。</Alert>;
  if (opened) return <Alert title="這份卷你開過，沒有交卷">題目可能看過了，這次的分數可能偏高。</Alert>;
  if (seen === 0) return <Alert>這台裝置沒有你看過這份卷題目的紀錄；換過裝置的話可能查不到。</Alert>;
  return (
    <Alert>
      這份卷的題目多半來自單元練習。依這台裝置的紀錄，{total} 題裡你看過 {seen} 題。{seen / total >= 0.3 && <strong>分數可能偏高。</strong>}
      成績單會另外列出不含看過的題的分數。
    </Alert>
  );
}

export function SubjectStart({ paper, entry, seen, attempts, opened, other, onStart }: { opened: boolean; paper: LoadedPaper; entry: MockListEntry | null; seen: number; attempts: number; other: string | null; onStart: () => void }) {
  const { file } = paper;
  const [storageOk] = useState(canUseStorage);
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-title lg:text-title-lg">{file.title}</h1>
        <p className="mt-1 text-muted tabular-nums">
          {file.time_minutes} 分鐘・滿分 {file.full_score} 分・{file.items} 題
        </p>
      </header>
      <p className={alertCls('info')}>
        <strong>{OWN_NOTE}</strong>
        {AI_NOTE}
      </p>
      <SeenNotice seen={seen} total={file.items} attempts={attempts} opened={opened} />
      {other && <p className="text-meta">{other}</p>}
      {!storageOk && (
        <Alert tone="error" role="status">
          這個瀏覽器無法儲存資料（可能是無痕模式、停用了網站資料或空間已滿）：重新整理或關掉分頁後，作答會不見；成績單也只能在交卷當下看。
        </Alert>
      )}
      <section aria-labelledby="sm-structure">
        <h2 id="sm-structure" className="mb-2 text-section font-bold">
          大題與配分
        </h2>
        <ScrollRegion label="大題與配分">
          <table className={tableCls}>
            <thead>
              <tr>
                {['大題', '題數', '配分'].map((h, i) => (
                  <th key={h} scope="col" className={`${thCls} ${i === 0 ? 'pl-0' : 'text-right whitespace-nowrap'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paper.sections.map((s) => (
                <tr key={s.id}>
                  <th scope="row" className={`${tdCls} pl-0 font-normal`}>
                    {s.title}
                  </th>
                  <td className={`${tdCls} text-right whitespace-nowrap tabular-nums`}>{s.parts.reduce((n, p) => n + p.questions.length, 0)} 題</td>
                  <td className={`${tdCls} text-right whitespace-nowrap tabular-nums`}>{s.points} 分</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </section>
      <ul className="ml-5 max-w-3xl list-disc space-y-1 text-meta text-muted">
        <li>倒數 {file.time_minutes} 分鐘：關掉分頁或手機休眠時時間照走，時間到自動交卷。</li>
        <li>作答存在這台裝置的瀏覽器，關掉分頁可以回來接著寫；換裝置或清除網站資料就沒有了。</li>
        <li>作答時不顯示答案、提示與單元。非選擇題可以打字，也可以寫在紙上；交卷後對照本站解答自己評分。</li>
        <li>只有原始分數，不換算級分。</li>
        {file.notes.map((n, i) => (
          <li key={i}>{n}</li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" onClick={onStart} className={btn('primary', 'lg', 'w-full sm:w-auto')}>
          開始作答
        </button>
        {entry && <PdfLinks entry={entry} />}
      </div>
    </div>
  );
}
