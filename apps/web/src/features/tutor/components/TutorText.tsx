/**
 * 家教的文字（docs/design/one-study.md §5.2）：站內寫好的題目、重點、講解。文字、圖、表都用單元頁同一支元件
 * （features/review/components.tsx 的 UnitText、InlineText、Figure、DataTable），這裡只多做三件事：
 *   公式排版程式還沒載好或載不到時先顯示原文，題目照樣能做（單元頁是整塊等它）
 *   圖沒載到時給「重新載入圖」：上到一半不必重新整理整頁
 *   英文題的選文、題幹、選項用考卷的 RichText（空格的螢光筆、襯線字）。哪一種文字用哪一支，只在這個檔案決定
 */
import type { TutorFigure, TutorItem, TutorTable } from '@gsat/shared';
import { Component, Suspense, useState, type ReactNode } from 'react';
import { btn } from '../../../components/ui/buttons';
import { RichText } from '../../exams/components/RichText';
import { loadKatex } from '../../math/katex';
import { Tex } from '../../math/components/MathText';
import { Figure as UnitFigure, InlineText as UnitInline, MediaScope, UnitText } from '../../review/components';
import { markersIn, mediaKey } from '../../review/text';
import { splitOptions } from '../card';

export { DataTable } from '../../review/components';

/** 打開數學、自然的單元時就先下載，不等題目出來才開始。 */
export const preloadTex = (): void => void loadKatex().catch(() => undefined);

class TexBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
/** 等公式排版程式時、載不到時都先顯示原文。 */
const OrRaw = ({ raw, children }: { raw: ReactNode; children: ReactNode }) => (
  <TexBoundary fallback={raw}>
    <Suspense fallback={raw}>{children}</Suspense>
  </TexBoundary>
);
export const Formula = ({ tex, display = false }: { tex: string; display?: boolean }) => (
  <OrRaw raw={tex}>
    <Tex tex={tex} display={display} />
  </OrRaw>
);

/** \$ 是錢字號，不是公式（英文題的金額）。RichText 不排公式，直接換成 $。 */
const dollars = (text: string): string => text.replaceAll('\\$', '$');

/** 一行裡的公式與粗體。 */
export const InlineText = ({ text }: { text: string }) => (
  <OrRaw raw={dollars(text)}>
    <UnitInline text={text} />
  </OrRaw>
);

/** 裡面有圖沒載到時，下面多一顆「重新載入圖」。 */
function RetryFigures({ children, className }: { children: ReactNode; className?: string }) {
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  return (
    <div className={className} onErrorCapture={(e) => e.target instanceof HTMLImageElement && setFailed(true)}>
      <div key={round} className="space-y-2">
        {children}
      </div>
      {failed && (
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setRound((n) => n + 1);
          }}
          className={btn('secondary', 'sm', 'mt-2')}
        >
          重新載入圖
        </button>
      )}
    </div>
  );
}
export const Figure = ({ figure }: { figure: TutorFigure }) => (
  <RetryFigures className="my-3">
    <UnitFigure figure={figure} />
  </RetryFigures>
);

const NONE: ReadonlySet<string> = new Set();
/** drawn：上面（題組的資料）已經畫過的圖表，不再畫一次。 */
export function TutorText({ text, figures = [], tables = [], drawn = NONE, className = '' }: { text: string; figures?: readonly TutorFigure[]; tables?: readonly TutorTable[]; drawn?: ReadonlySet<string>; className?: string }) {
  const body = (
    <OrRaw raw={<p className="whitespace-pre-line">{dollars(text)}</p>}>
      <MediaScope figures={figures} tables={tables}>
        <UnitText text={text} drawn={drawn} />
      </MediaScope>
    </OrRaw>
  );
  const cls = `min-w-0 break-words wrap-anywhere ${className}`;
  return figures.length > 0 ? <RetryFigures className={cls}>{body}</RetryFigures> : <div className={cls}>{body}</div>;
}

/** 例題的題目：選項、小題寫在同一行時拆成一行一個。 */
export const ExampleStem = ({ text }: { text: string }) => <TutorText text={splitOptions(text)} />;

const isEnglish = (item: TutorItem): boolean => item.unit.subject === 'en';

/** 題組的資料。current：英文選文裡這一題的空格（畫螢光筆）。 */
export function Passage({ item }: { item: TutorItem }) {
  if (item.passage === null) return null;
  if (!isEnglish(item)) return <TutorText text={item.passage} figures={item.figures} tables={item.tables} />;
  const no = /第 \((\w+)\) 格/.exec(item.stem)?.[1];
  return (
    <RichText
      text={dollars(item.passage)}
      lang="en"
      className="text-lg leading-relaxed"
      renderBlank={(label) => {
        const blank = `(${label}) ＿＿＿`;
        return label === no ? <mark className="mark-run font-semibold whitespace-nowrap">{blank}</mark> : <span className="whitespace-nowrap">{blank}</span>;
      }}
    />
  );
}
export function Stem({ item }: { item: TutorItem }) {
  if (isEnglish(item)) return <RichText text={dollars(item.stem)} variant="inline" lang="en" />;
  const drawn = markersIn([item.passage]);
  const placed = new Set([...drawn, ...markersIn([item.stem])]);
  const rest = [
    ...item.figures.flatMap((_, i) => (placed.has(mediaKey('fig', i)) ? [] : [`[[FIG:${i + 1}]]`])),
    ...item.tables.flatMap((_, i) => (placed.has(mediaKey('table', i)) ? [] : [`[[TABLE:${i + 1}]]`])),
  ];
  return <TutorText text={[item.stem, ...rest].join('\n')} figures={item.figures} tables={item.tables} drawn={drawn} />;
}
/** 選項、選項說明這種一行文字。 */
export function OptionText({ item, text, inline = false }: { item: TutorItem; text: string; inline?: boolean }) {
  return isEnglish(item) ? <RichText text={dollars(text)} variant="inline" lang="en" className={inline ? 'inline' : undefined} /> : <InlineText text={text} />;
}
