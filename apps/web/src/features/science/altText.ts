/**
 * 圖的替代文字：資料裡的 $…$ 公式改成唸得出來的純文字（img 的 alt 不能排版）。
 * 只處理替代文字用得到的寫法，其他 LaTeX 指令去掉反斜線照原樣留下。
 */
const SYMBOLS: Record<string, string> = {
  times: '×', cdot: '·', pm: '±', degree: '°', circ: '°', rightarrow: '→', to: '→', leftarrow: '←', rightleftharpoons: '⇌', leftrightarrow: '↔', uparrow: '↑', downarrow: '↓',
  approx: '≈', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', infty: '∞', equiv: '≡', sim: '～', propto: '∝', Delta: 'Δ', Omega: 'Ω', Phi: 'Φ', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', quad: ' ', qquad: ' ', left: '', right: '',
};

export function texToPlain(tex: string): string {
  let out = tex;
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out
      .replace(/\\(?:mathrm|mathbf|mathit|mathsf|text|textbf|textit|operatorname|vec|overline|bar)\s*\{([^{}]*)\}/g, '$1')
      // 用來排間距的括號：C{\equiv}N。
      .replace(/(^|[^a-z}_^])\{([^{}]*)\}/g, '$1$2')
      .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2')
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, '√($1)')
      .replace(/([_^])\{([^{}]*)\}/g, (_, mark: string, body: string) => (mark === '^' && /^[\w+−-]/.test(body) && !/^[+-]?$|[+-]$/.test(body) ? `^${body}` : body));
  }
  return out
    .replace(/\\([A-Za-z]+)\s?/g, (_, name: string) => SYMBOLS[name] ?? name)
    .replace(/\\[ ,;:!]/g, ' ')
    .replace(/\\(.)/g, '$1')
    .replace(/[_{}]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

export function altText(alt: string): string {
  return alt.replace(/\$([^$]+)\$/g, (_, tex: string) => texToPlain(tex)).replace(/<\/?[ubi]>/g, '');
}
