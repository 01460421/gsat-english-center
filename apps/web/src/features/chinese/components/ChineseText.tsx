/**
 * 題幹、選項、選文、表格與詳解的文字（切分在 @gsat/shared 的 parseChineseText，不用 HTML 注入）：
 * 底線、波浪底線、粗體、斜體、行內方框、襯字小字、要填答案的空格、沒有字碼的字，
 * 以及 [[PASSAGE:k]]、[[TABLE:k]]、[[FIG:k]] 的位置；沒有標位置的接在最後，不會漏掉。
 */
import { parseChineseText, type ChineseFigure, type ChineseTable, type ChineseTextStyle, type ChineseToken } from '@gsat/shared';
import { Fragment, useId, useState, type ReactNode } from 'react';
import { FigureFrame, SocialTableView, ZoomButton } from '../../social/components/Media';

type InlineToken = Extract<ChineseToken, { kind: 'text' | 'blank' | 'rare' }>;
const isInline = (t: ChineseToken): t is InlineToken => t.kind === 'text' || t.kind === 'blank' || t.kind === 'rare';

function styled(s: ChineseTextStyle, body: ReactNode): ReactNode {
  let out = body;
  if (s.small) out = <small className="text-[0.72em]">{out}</small>;
  if (s.italic) out = <i>{out}</i>;
  if (s.bold) out = <strong>{out}</strong>;
  if (s.box) out = <span className="rounded-xs border border-current box-decoration-clone px-1">{out}</span>;
  if (s.wavy) out = <u className="zh-underline zh-wavy">{out}</u>;
  else if (s.underline) out = <u className="zh-underline">{out}</u>;
  return out;
}

function tokenNode(t: InlineToken): ReactNode {
  if (t.kind === 'text') {
    const name = emptyMarkName(t);
    return name === null ? (
      t.text
    ) : (
      <>
        <span aria-hidden="true">{t.text}</span>
        <span className="sr-only">{name}</span>
      </>
    );
  }
  if (t.kind === 'rare') {
    return (
      <span title={`這個字沒有電腦字碼，由「${t.parts}」組成`} className="rounded-xs bg-surface-2 px-0.5">
        {t.parts}
      </span>
    );
  }
  return (
    <span className="mx-0.5 inline-block min-w-14 border-b-[1.5px] border-current text-center indent-0 font-sans font-semibold">
      <span className="sr-only">空格</span>
      {t.label ?? '\u00a0'}
    </span>
  );
}

/** 只有框線或底線、裡面沒有字的標記（「下列方框內（▭）」）：看得到，但報讀會整個跳過，要唸出名稱。 */
function emptyMarkName(t: ChineseToken): string | null {
  if (t.kind !== 'text' || !/^\s+$/.test(t.text)) return null;
  return t.box ? '方框' : t.wavy ? '波浪底線' : t.underline ? '底線' : null;
}

/** 整段唸出來的文字（選項群組的名稱）：沒有標記與圖表，空的方框、底線換成名稱。 */
export function spokenText(text: string): string {
  return parseChineseText(text)
    .map((t) => emptyMarkName(t) ?? (t.kind === 'text' ? t.text : t.kind === 'blank' ? '空格' : t.kind === 'rare' ? t.parts : ''))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

const inlineNodes = (tokens: readonly InlineToken[]) => tokens.map((t, i) => <Fragment key={i}>{styled(t, tokenNode(t))}</Fragment>);

/** 一段行內文字（選項、儲存格、註釋、詳解）；換行照原樣，外層要給 whitespace-pre-line。 */
export function ChineseInline({ text }: { text: string }) {
  return <>{inlineNodes(parseChineseText(text).filter(isInline))}</>;
}

/** 依換行切成幾行；連續的換行不留空白行。 */
function splitLines(tokens: readonly InlineToken[]): InlineToken[][] {
  const out: InlineToken[][] = [[]];
  for (const t of tokens) {
    if (t.kind !== 'text') {
      out.at(-1)?.push(t);
      continue;
    }
    t.text.split('\n').forEach((text, i) => {
      if (i > 0) out.push([]);
      if (text !== '') out.at(-1)?.push({ ...t, text });
    });
  }
  return out.filter((line) => line.some((t) => t.kind !== 'text' || t.text !== ''));
}

/** 「放大圖一」「放大「懷素〈自敘帖〉（局部）」」：圖說開頭的 ▲ 是題本指向圖的記號，不是名稱。 */
function zoomName(label: string | null): string {
  if (label === null) return '圖片';
  const name = label.replace(/^[▲△▼▽\s]+/, '');
  return /^[圖表]/.test(name) ? name : `「${name}」`;
}

export function ChineseFigureView({ figure }: { figure: ChineseFigure }) {
  const [zoomed, setZoomed] = useState(false);
  const id = useId();
  return (
    <figure className="max-w-full font-sans">
      <FigureFrame figure={figure} zoomed={zoomed} id={id} />
      {!figure.removed && (
        <figcaption className="flex flex-wrap items-center gap-x-4 text-meta">
          {figure.label && <span className="font-semibold">{figure.label}</span>}
          <ZoomButton name={zoomName(figure.label)} zoomed={zoomed} onToggle={() => setZoomed((z) => !z)} controls={id} />
        </figcaption>
      )}
    </figure>
  );
}

const renderCell = (text: string) => <ChineseInline text={text} />;

/** 作答表格的答案寫在下面的欄位，所以當成一般表格畫，只換表名。 */
export function ChineseTableView({ table }: { table: ChineseTable }) {
  const form = table.kind === 'answer_form';
  return (
    <div className="font-sans">
      <SocialTableView table={form ? { ...table, kind: 'data', caption: table.caption ?? '題本的作答表格（答案寫在下面）' } : table} renderText={renderCell} />
    </div>
  );
}

/** numbered：分行的詩句標行號（給 verse 用）。 */
export function ChineseText({
  text,
  figures = [],
  tables = [],
  passages = [],
  className = 'leading-relaxed',
  numbered = false,
}: {
  text: string;
  figures?: readonly ChineseFigure[];
  tables?: readonly ChineseTable[];
  /** 單題的選文，已經畫好。 */
  passages?: readonly ReactNode[];
  className?: string;
  numbered?: boolean;
}) {
  const nodes: ReactNode[] = [];
  let run: InlineToken[] = [];
  const flush = () => {
    const paras = splitLines(run);
    run = [];
    if (paras.length === 0) return;
    nodes.push(
      <div key={nodes.length} className={numbered ? '' : 'space-y-1.5'}>
        {paras.map((line, i) => (
          <p key={i} className={`break-words ${numbered ? 'grid grid-cols-[1.75rem_minmax(0,1fr)]' : ''} ${className}`}>
            {numbered && (
              <span className="font-sans text-meta text-muted tabular-nums select-none">
                <span className="sr-only">第</span>
                {i + 1}
                <span className="sr-only">行</span>
              </span>
            )}
            {numbered ? <span>{inlineNodes(line)}</span> : inlineNodes(line)}
          </p>
        ))}
      </div>,
    );
  };
  const placed = { figure: new Set<number>(), table: new Set<number>(), passage: new Set<number>() };
  const media = (kind: keyof typeof placed, index: number): ReactNode => {
    if (kind === 'passage') return passages[index - 1] ?? null;
    if (kind === 'figure') {
      const figure = figures[index - 1];
      return figure ? <ChineseFigureView figure={figure} /> : null;
    }
    const table = tables[index - 1];
    return table ? <ChineseTableView table={table} /> : null;
  };
  const add = (kind: keyof typeof placed, index: number) => {
    placed[kind].add(index);
    const node = media(kind, index);
    if (node) nodes.push(<Fragment key={nodes.length}>{node}</Fragment>);
  };
  for (const t of parseChineseText(text)) {
    if (isInline(t)) run.push(t);
    else {
      flush();
      add(t.kind, t.index);
    }
  }
  flush();
  const rest = { passage: passages.length, figure: figures.length, table: tables.length };
  for (const kind of ['passage', 'figure', 'table'] as const) {
    for (let i = 1; i <= rest[kind]; i += 1) if (!placed[kind].has(i)) add(kind, i);
  }
  return <div className="space-y-3">{nodes}</div>;
}
