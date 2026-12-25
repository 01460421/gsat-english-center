/**
 * 長公式在窄螢幕的折行（components/ScienceText.tsx 用）。KaTeX 只在最外層的運算與關係符號後面折行；化學反應式常整條寫在一個
 * \mathrm{…} 裡，就完全不折，手機上右半截被切掉。這裡只改寫法，排出來的字不變。
 */

/** 從 i 的 { 開始，找到配對的 }；沒有配對回傳 -1。 */
function closing(tex: string, i: number): number {
  let depth = 0;
  for (let k = i; k < tex.length; k += 1) {
    if (tex[k] === '\\') k += 1;
    else if (tex[k] === '{') depth += 1;
    else if (tex[k] === '}' && (depth -= 1) === 0) return k;
  }
  return -1;
}

const BREAK_AT = /^(?:\\(?:rightarrow|to|rightleftharpoons|longrightarrow|approx|times|leq|geq|le|ge|lt|gt)(?![a-zA-Z])|[=+<>-])/;
/** 找最外層（不在大括號、\left…\right、陣列裡）的符號：[位置, 長度]。 */
function topOperators(tex: string): [at: number, length: number][] {
  const out: [number, number][] = [];
  let depth = 0;
  for (let i = 0; i < tex.length; ) {
    const rest = tex.slice(i);
    // H^+、e^- 的正負號是上標，不是運算。
    const op = depth === 0 && !/[_^]\s*$/.test(tex.slice(0, i)) ? BREAK_AT.exec(rest)?.[0] : undefined;
    if (op) {
      out.push([i, op.length]);
      i += op.length;
      continue;
    }
    const command = /^\\(?:[a-zA-Z]+|.)/.exec(rest)?.[0];
    if (command) {
      if (command === '\\left' || command === '\\begin') depth += 1;
      else if (command === '\\right' || command === '\\end') depth -= 1;
      // \left 後面的括號不是大括號群組。
      i += command.length;
      continue;
    }
    if (tex[i] === '{') depth += 1;
    else if (tex[i] === '}') depth -= 1;
    i += 1;
  }
  return out;
}

/** 前面是上下標或還在等參數的指令時，\mathrm{…} 要當成一個整體。 */
const NEEDS_GROUP = /(?:[_^]|\\(?:[dt]?frac|sqrt|vec|overline|bar|mathbf|mathit|text)|\\[dt]?frac\s*\{[^{}]*\})\s*$/;

/** \mathrm{A+B\rightarrow C} → \mathrm{A}+\mathrm{B}\rightarrow\mathrm{C}。 */
export function breakableMathrm(tex: string): string {
  let out = '';
  let depth = 0;
  for (let i = 0; i < tex.length; ) {
    const end = depth === 0 && tex.startsWith('\\mathrm{', i) ? closing(tex, i + 7) : -1;
    if (end > 0) {
      const body = tex.slice(i + 8, end);
      const ops = topOperators(body);
      const pieces: string[] = [];
      let from = 0;
      for (const [at, length] of ops) {
        pieces.push(body.slice(from, at), body.slice(at, at + length));
        from = at + length;
      }
      pieces.push(body.slice(from));
      const safe = ops.length > 0 && !/^[_^]/.test(tex.slice(end + 1)) && !NEEDS_GROUP.test(out) && !pieces.some((p) => /^\s*[_^]/.test(p));
      out += safe ? pieces.map((p, k) => (p.trim() === '' ? '' : k % 2 === 1 ? p : `\\mathrm{${p}}`)).join('') : tex.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    if (tex[i] === '\\') {
      out += tex.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (tex[i] === '{') depth += 1;
    else if (tex[i] === '}') depth -= 1;
    out += tex[i];
    i += 1;
  }
  return out;
}

/** 用陣列畫的結構式（一欄一個原子或一條鍵，至少七欄）：畫面要縮小欄距（math.css 的 .tex-structure），320px 才放得下。 */
export function isStructure(tex: string): boolean {
  return /\\begin\{array\}\{c{7,}\}/.test(tex);
}

/** 科學記號不從中間折開：8.6\times10^{-3} → {8.6\times10^{-3}}；8.0\pi\times10^{-5} 也是。 */
export function keepScientific(tex: string): string {
  return tex.replace(/(?<![\^_\d.])\d[\d.]*\s*(?:\\pi\s*)?\\times\s*10\^(?:\{[^{}]*\}|\d)/g, '{$&}');
}

/** 最後一段最多幾個字：太長就綁不進窄螢幕的一行。只算看得到的字，不算 \mathrm、大括號；\log 算三個字。 */
const TAIL_MAX = 16;
const visibleLength = (tex: string) => tex.replace(/\\(?:mathrm|text)|[{}_^\s]/g, '').replace(/\\(log|ln|sin|cos|tan)/g, '$1').replace(/\\(?:[a-zA-Z]+|.)/g, ' ').length;
/** 窄螢幕可能放不下一行、要能折行的公式：寫法長，或看得到的字多（=(5.00-x)+2x=5.00+x=8.37 只有 25 個字元，卻比 320px 寬）。 */
export const isLongTex = (tex: string): boolean => tex.length > 28 || visibleLength(tex) > 18;

/**
 * 長公式後面接標點時，把最後一段（最後一個關係符號之後）切出來和標點綁在一起，「。」不會單獨掉到下一行。
 * 切不開回傳 null。{} 讓開頭的符號保留左右間距。
 */
export function splitTail(tex: string): [head: string, tail: string] | null {
  // 減號要前面有東西可以減才算，負號、化學鍵開頭的「-」不切。
  const ops = topOperators(tex).filter(([at]) => at > 0 && (tex[at] !== '-' || /[\w)}\]]\s*$/.test(tex.slice(0, at))) && visibleLength(tex.slice(at)) <= TAIL_MAX);
  const pick = ops.findLast(([at]) => tex[at] !== '+' && tex[at] !== '-' && !tex.startsWith('\\times', at)) ?? ops.at(-1);
  if (!pick) return null;
  const [at] = pick;
  return tex.slice(0, at).trim() === '' ? null : [tex.slice(0, at), `{}${tex.slice(at)}`];
}
