/**
 * 題文、選項、表格與詳解的文字：$…$ 公式、底線、粗體、斜體（切分在 @gsat/shared 的 parseScienceText，不用 HTML 注入），
 * 以及 [[FIG:k]]、[[TABLE:k]] 的位置；沒有標位置的圖表接在最後，不會漏掉。
 * 公式由 features/math 的 KaTeX 元件排版（進卷子頁才下載）。
 */
import { parseScienceText, referencedScienceMedia, type ScienceFigure, type ScienceTable, type ScienceToken } from '@gsat/shared';
import { Fragment, type ReactNode } from 'react';
import { Tex } from '../../math/components/MathText';
import { breakableMathrm, isLongTex, isStructure, keepScientific, splitTail } from '../tex';
import { ScienceFigureView, ScienceTableView } from './Media';

type TextPart = Extract<ScienceToken, { kind: 'text' }>;
type InlinePart = Extract<ScienceToken, { kind: 'text' | 'math' }>;

function styled(part: InlinePart, body: ReactNode): ReactNode {
  let out = body;
  if (part.italic) out = <i>{out}</i>;
  if (part.bold) out = <strong>{out}</strong>;
  if (part.underline) out = <u className="underline-offset-4">{out}</u>;
  return out;
}

/** 緊接在公式後面的標點：和公式綁在同一行，窄螢幕不會讓「。」單獨掉到下一行。 */
const TRAILING_PUNCT = /^[。，、；：？！）」』]+/;
/** 公式前面的左括號、寫到一半的化學鍵（Si—$\mathrm{CH_3}$）：同樣綁在一起，不會單獨留在行尾。 */
const OPENING_PUNCT = /(?:[（「『]+|[A-Za-z0-9()]+[—＝≡])$/;
/** 太長的公式要能自己折行，不整條綁；只把最後一段和標點綁在一起（splitTail）。 */
const gluesNext = (next: InlinePart | undefined): boolean => next?.kind === 'math' && !isLongTex(next.tex);

/** 行內的 \frac 會縮成小字（選項只有一個分數時幾乎看不清楚）；自成一行的文字改用正常大小。上、下標裡的照舊。 */
export function fullSizeFractions(tex: string): string {
  return tex.replace(/(?<![\^_]\{?)\\frac(?![a-zA-Z])/g, '\\dfrac');
}

/** 不從中間折開的字：化學鍵（C＝C、Si—H）、官能基（-COOH）、數字和單位（1.0 L）。太長的不綁，窄螢幕才放得下。 */
const KEEP_WHOLE = /[A-Za-z0-9()]*(?:[＝≡—-][A-Za-z][A-Za-z0-9()]*)+|\d[\d.]* [A-Za-zμ°]{1,4}(?![A-Za-z])/g;
const KEEP_MAX = 14;

function textNodes(text: string): ReactNode {
  const out: ReactNode[] = [];
  let from = 0;
  for (const m of text.matchAll(KEEP_WHOLE)) {
    if (m[0].length > KEEP_MAX) continue;
    out.push(
      text.slice(from, m.index),
      <span key={m.index} className="whitespace-nowrap">
        {m[0]}
      </span>,
    );
    from = m.index + m[0].length;
  }
  return out.length === 0 ? text : [...out, text.slice(from)];
}

function inlineNodes(parts: readonly InlinePart[], big = false): ReactNode[] {
  const out: ReactNode[] = [];
  let skip = '';
  parts.forEach((p, i) => {
    if (p.kind === 'text') {
      const text = p.text.slice(skip.length).replace(gluesNext(parts[i + 1]) ? OPENING_PUNCT : /$^/, '');
      skip = '';
      if (text !== '') out.push(<Fragment key={i}>{styled(p, textNodes(text))}</Fragment>);
      return;
    }
    const next = parts[i + 1];
    const long = isLongTex(p.tex);
    const tex = keepScientific(long ? breakableMathrm(p.tex) : p.tex);
    const trailing = next?.kind === 'text' ? (TRAILING_PUNCT.exec(next.text)?.[0] ?? '') : '';
    const split = long && trailing !== '' ? splitTail(tex) : null;
    const punct = long && split === null && !isStructure(tex) ? '' : trailing;
    skip = punct;
    const before = parts[i - 1];
    const open = before?.kind === 'text' && gluesNext(p) ? (OPENING_PUNCT.exec(before.text)?.[0] ?? '') : '';
    const draw = (t: string) => styled(p, <Tex tex={big ? fullSizeFractions(t) : t} fit />);
    if (split) {
      out.push(
        <Fragment key={i}>
          {draw(split[0])}
          <span className="whitespace-nowrap">
            {draw(split[1])}
            {punct}
          </span>
        </Fragment>,
      );
      return;
    }
    if (isStructure(tex)) {
      // 結構式很高：自成一行，前後的句子才不會被它從中間切開。
      out.push(
        <span key={i} className="tex-structure my-1 block whitespace-nowrap">
          {open}
          {draw(tex)}
          {punct}
        </span>,
      );
      return;
    }
    const math = draw(tex);
    out.push(
      punct === '' && open === '' ? (
        <Fragment key={i}>{math}</Fragment>
      ) : (
        <span key={i} className="whitespace-nowrap">
          {open}
          {math}
          {punct}
        </span>
      ),
    );
  });
  return out;
}

const isInline = (t: ScienceToken): t is InlinePart => t.kind === 'text' || t.kind === 'math';

/** 一段行內文字（選項、儲存格、詳解的一步）；換行照原樣，外層要給 whitespace-pre-line。 */
export function ScienceInline({ text, bigFractions = false }: { text: string; bigFractions?: boolean }) {
  return <>{inlineNodes(parseScienceText(text).filter(isInline), bigFractions)}</>;
}

/** 換行切成各自的段落：題本用縮排與行距分段，這裡用段距；連續的換行不留空白段。 */
function lines(parts: readonly InlinePart[]): InlinePart[][] {
  const out: InlinePart[][] = [[]];
  for (const part of parts) {
    if (part.kind === 'math') {
      out.at(-1)?.push(part);
      continue;
    }
    part.text.split('\n').forEach((text, i) => {
      if (i > 0) out.push([]);
      if (text !== '') out.at(-1)?.push({ ...part, text } satisfies TextPart);
    });
  }
  return out.filter((line) => line.some((p) => p.kind === 'math' || p.text.trim() !== ''));
}

export function ScienceText({ text, figures = [], tables = [] }: { text: string; figures?: readonly ScienceFigure[]; tables?: readonly ScienceTable[] }) {
  const nodes: ReactNode[] = [];
  let run: InlinePart[] = [];
  /** 連在一起的圖放同一列（圖19 的（a）（b）），窄螢幕自動換行。 */
  let media: ScienceFigure[] = [];
  const flushText = () => {
    const paras = lines(run);
    run = [];
    if (paras.length === 0) return;
    flushMedia();
    nodes.push(
      <div key={`p${nodes.length}`} className="space-y-1.5">
        {paras.map((line, i) => (
          <p key={i} className="leading-relaxed break-words">
            {inlineNodes(line)}
          </p>
        ))}
      </div>,
    );
  };
  const flushMedia = () => {
    if (media.length === 0) return;
    nodes.push(
      <div key={`f${nodes.length}`} className="flex flex-wrap items-end gap-x-6 gap-y-3">
        {media.map((f) => (
          <ScienceFigureView key={f.id} figure={f} />
        ))}
      </div>,
    );
    media = [];
  };
  const addTable = (table: ScienceTable) => {
    flushMedia();
    nodes.push(<ScienceTableView key={table.id} table={table} />);
  };
  for (const t of parseScienceText(text)) {
    if (isInline(t)) {
      run.push(t);
      continue;
    }
    flushText();
    if (t.kind === 'figure') {
      const figure = figures[t.index - 1];
      if (figure) media.push(figure);
    } else {
      const table = tables[t.index - 1];
      if (table) addTable(table);
    }
  }
  flushText();
  const placed = referencedScienceMedia(text);
  media.push(...figures.filter((_, i) => !placed.figures.has(i + 1)));
  flushMedia();
  tables.forEach((t, i) => {
    if (!placed.tables.has(i + 1)) addTable(t);
  });
  return <div className="space-y-3">{nodes}</div>;
}
