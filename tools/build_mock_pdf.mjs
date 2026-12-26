#!/usr/bin/env node
// @ts-check
/**
 * 各科模擬卷的 PDF（docs/design/subject-mocks.md §8）：用瀏覽器把建置好的列印頁印成 data/subjects/{科}/mocks/pdf/{卷}-{q|a}.pdf。
 *
 *   MOCK_DRAFTS=1 npm run build            # 草稿也要輸出才印得到
 *   node tools/build_mock_pdf.mjs ph-1 ph-2  # 不給卷名就印全部；--out {資料夾} 印到別處、不動版控裡的檔
 *
 * 印之前與之後的檢查，有一項不過就不寫檔：
 *   - 建置裡的卷子和 data/ 現在的內容相同（print_sha）；題本裡沒有解答的文字；每一題不比一頁高
 *   - 圖印出來不小於 60 px 寬、比例和資料一樣；表格不比版面寬
 *   - 內文只用全字庫正楷體與公式字型（缺字換成別的字型時列出是哪些字）；圖都載到了
 *   - 沒有空白頁；一個檔不超過 1.5 MB（楷體字型本身就占 0.3–0.7 MB）
 * 題本會先試幾種圖的大小、行距、題組的圖放在文字右邊或下面，挑空白最少的排法（fitLayout）；選項照實際寬度排欄；答案卷的作答框照紙面縮放。詳解最後一頁只剩幾行時縮一點行距（fitTail）。
 * 需要：全字庫正楷體（TW-Kai）、pdftotext 與 pdftoppm（poppler-utils）、Chromium。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MockLibrary, PARTS, paperGroup, paperSha, pdfFile, printSha } from '../apps/web/scripts/lib/mock-rules.mjs';
import { MOCK_BUDGETS } from '../apps/web/scripts/lib/mocks-data.mjs';
import { SUBJECTS_DIR } from './subject_mock.mjs';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'web');
const require = createRequire(path.join(WEB, 'package.json'));
const MARGIN = { top: 16, bottom: 18, side: 17 };
const px = (mm) => Math.floor((mm * 96) / 25.4);
const PAGE = { width: px(210 - MARGIN.side * 2), height: px(297 - MARGIN.top - MARGIN.bottom) };
/** 內文可以用的字型：正楷體與公式。 */
const FONT = /^(TW-Kai|全字庫正楷體|KaTeX_)/;

/** 在 PDF 最後附一段更新，把卷名與雜湊寫進文件資訊的 Subject（mock-rules.mjs 的 pdfStamp 讀這裡）。 @param {Buffer} pdf @param {string} title @param {string} subject */
export function stampPdf(pdf, title, subject) {
  const text = pdf.toString('latin1');
  const trailer = text.slice(text.lastIndexOf('trailer'));
  const size = Number(/\/Size (\d+)/.exec(trailer)?.[1]);
  const root = /\/Root (\d+ \d+ R)/.exec(trailer)?.[1];
  const prev = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text)?.[1];
  if (!size || !root || !prev) throw new Error('PDF 的結尾讀不懂，不能寫入卷名');
  const hex = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(title, 'utf16le').swap16()]).toString('hex');
  const head = Buffer.concat([pdf, Buffer.from('\n')]);
  const object = `${size} 0 obj\n<</Title <${hex}>\n/Subject (${subject})>>\nendobj\n`;
  const xref = head.length + object.length;
  return Buffer.concat([head, Buffer.from(`${object}xref\n${size} 1\n${String(head.length).padStart(10, '0')} 00000 n \ntrailer\n<</Size ${size + 1}\n/Root ${root}\n/Info ${size} 0 R\n/Prev ${prev}>>\nstartxref\n${xref}\n%%EOF\n`, 'latin1')]);
}

const plain = (s) => s.replace(/\s+/g, '');
/** 解答裡夠長、沒有公式的句子：題本不該出現。題目自己就有的不算。 */
function secrets(all) {
  const groups = all.map((g) => ({ raw: paperGroup(g.raw) }));
  const shown = plain(JSON.stringify(groups.flatMap((g) => [g.raw.stem, ...g.raw.items.flatMap((i) => [i.stem, i.options])])));
  return groups
    .flatMap((g) => g.raw.items.flatMap((i) => [...(i.steps ?? []), ...Object.values(i.option_notes ?? {}), i.model_answer, i.mistake, ...(i.self_check ?? [])]))
    .flatMap((t) => (typeof t === 'string' ? t.split(/\$[^$]*\$|\n|\*\*/) : []))
    .map(plain)
    .filter((t) => (t.match(/\p{Script=Han}/gu)?.length ?? 0) >= 10 && !shown.includes(t));
}

/**
 * 圖上的字：字型用正楷體；字的白邊（stroke）改成往八個方向各挪一點的白字。描邊的字在 PDF 裡每個字、每個大小都要存成外框，
 * 一張地圖就幾百 KB，挪動的字用的是同一套字型，看起來一樣。
 * @param {string} svg
 */
export function printSvg(svg) {
  const attr = (/** @type {string} */ tag, /** @type {string} */ name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  return darkText(svg)
    .replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/g, (all, tag, body) => {
      const [color, width] = [attr(tag, 'stroke'), Number(attr(tag, 'stroke-width') ?? 1)];
      if (!color || color === 'none' || !(width > 0)) return all;
      const bare = tag.replace(/\s(stroke[a-z-]*|paint-order)="[^"]*"/g, '');
      const halo = bare.replace(/\sfill="[^"]*"/, '');
      const copies = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)].map((v) => ((v * width) / 2).toFixed(2)));
      return `<g fill="${color}">${copies.map(([x, y]) => `<g transform="translate(${x} ${y})"><text${halo}>${body}</text></g>`).join('')}</g><text${bare}>${body}</text>`;
    })
    .replace(/<\/svg>\s*$/, `<style>text,tspan{font-family:'TW-Kai'!important;font-synthesis:none}</style></svg>`);
}

/** 圖上的淺灰字印成深色：黑白印表機印得出來。只改文字，線與底色不動。 @param {string} svg */
export function darkText(svg) {
  return svg.replace(/<(?:text|tspan|g)\b[^>]*>/g, (tag) => (/^<g\b/.test(tag) && !/font-(size|family)=/.test(tag) ? tag : tag.replace(/(\sfill=")#([0-9a-f]{6})"/i, (all, head, hex) => {
    const c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const [low, high] = [Math.min(...c), Math.max(...c)];
    return high - low <= 48 && low >= 0x40 && high <= 0xc8 ? `${head}#1f2937"` : all;
  })));
}

/** 每一段文字實際用的字型；不在清單裡的回報那段文字。 */
async function strayFonts(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  await page.evaluate(() => {
    let n = 0;
    document.querySelectorAll('.mock-print *').forEach((el) => {
      if ([...el.childNodes].some((c) => c.nodeType === 3 && c.nodeValue?.trim()) && !el.closest('.katex-mathml') && el.getClientRects().length > 0) el.setAttribute('data-font-probe', String((n += 1)));
    });
  });
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-font-probe]' });
  const out = new Map();
  for (const nodeId of nodeIds) {
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    const bad = fonts.filter((f) => !FONT.test(f.familyName));
    if (bad.length === 0) continue;
    const { outerHTML } = await cdp.send('DOM.getOuterHTML', { nodeId });
    for (const f of bad) out.set(f.familyName, [...(out.get(f.familyName) ?? []), outerHTML.replace(/<[^>]*>/g, '').slice(0, 40)]);
  }
  return [...out].map(([font, samples]) => `用到 ${font}：${[...new Set(samples)].slice(0, 6).join('｜')}`);
}

/** 圖上最小的字占圖寬的幾分之幾；沒有字是 null。 @param {string} svg */
export function smallestText(svg) {
  const width = Number(/viewBox="[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)/.exec(svg)?.[1]);
  const sizes = [...svg.matchAll(/(?:font-size(?:="|:\s*)|font:[^;"]*?)([\d.]+)(?=px|"|;|pt)/g)].map((m) => Number(m[1])).filter((n) => n > 0);
  // 有些圖的字已經轉成線條，字級寫在 scale(0.13 -0.13)：13 就是字級。
  for (const m of svg.matchAll(/scale\((0\.\d+) -\1\)/g)) sizes.push(Number(m[1]) * 100);
  return width > 0 && sizes.length > 0 ? Math.min(...sizes) / width : null;
}

/**
 * 一種排法有多空：中間的頁留白超過一成五開始算，越空扣越多；最後一頁只剩幾行也算。頁數多、圖縮小、行距變小各扣一點，差不多時就不動。
 * @param {readonly number[]} fills 每一頁用到紙面的比例（只算題目頁） @param {{ figure: number, line: number, side?: boolean }} layout
 */
export function layoutCost(fills, { figure, line, side = false }) {
  const inner = fills.slice(0, -1).reduce((n, f) => n + Math.max(0, 0.85 - f) ** 2 * 10, 0);
  return inner + Math.max(0, 0.4 - (fills.at(-1) ?? 1)) * 5 + fills.length * 0.3 + (1 - figure) * 1.5 + (1.6 - line) * 2 + (side ? 0.2 : 0);
}

/** 每一頁最下面的內容到哪裡（占版心的比例，不算頁尾）。 @param {Buffer} pdf */
function pageFills(pdf) {
  // 一頁一張 P5 灰階圖接在一起：檔頭「P5 寬 高 255」後面是像素。
  const out = execFileSync('pdftoppm', ['-r', '24', '-gray', '-'], { input: pdf, maxBuffer: 1 << 28 });
  const fills = [];
  for (let at = 0; at < out.length; ) {
    const head = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(out.toString('latin1', at, at + 40));
    if (!head) throw new Error('pdftoppm 的輸出讀不懂');
    const [w, h] = [Number(head[1]), Number(head[2])];
    at += head[0].length;
    const [top, bottom] = [Math.round((MARGIN.top / 297) * h), Math.round(((297 - MARGIN.bottom) / 297) * h)];
    let last = top;
    for (let y = top; y < bottom; y += 1) for (let x = 0; x < w; x += 1) if ((out[at + y * w + x] ?? 255) < 215) { last = y; break; }
    fills.push((last - top) / (bottom - top));
    at += w * h;
  }
  return fills;
}

/** 題本：試幾種圖的大小、行距、題組的圖放文字右邊或下面，留下最不空的；再把作答框放大或縮小到答案卷頁數最少。圖上的字不縮到 7 點以下（本來就更小的圖不縮）。 */
async function fitLayout(page, options, small) {
  await page.evaluate((least) => {
    for (const i of document.querySelectorAll('.mock-print figure img')) {
      const width = i.getBoundingClientRect().width;
      const part = least[new URL(i.src).pathname];
      const legible = part ? 9.3 / part : width * 0.7;
      i.dataset.full = String(width);
      i.dataset.legible = String(Math.min(width, legible));
      i.dataset.least = String(Math.min(width, Math.max(legible, width * 0.78)));
    }
  }, small);
  // 選項照實際寬度排：一行放得下就排一行，不然三欄（五、六個選項）、兩欄、一欄。
  await page.evaluate(() => {
    for (const list of document.querySelectorAll('.mock-print .mp-options')) {
      if (list.querySelector('figure, table, img')) continue;
      const items = [...list.children];
      const room = list.getBoundingClientRect().width;
      list.style.display = 'grid';
      list.style.columnGap = '1em';
      list.style.gridTemplateColumns = 'max-content';
      const widest = Math.max(...items.map((i) => i.getBoundingClientRect().width));
      const n = items.length;
      const cols = [...(n <= 5 ? [n] : []), ...(n > 4 ? [3] : []), 2].find((c) => widest * c + 16 * (c - 1) <= room) ?? 1;
      list.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    }
  });
  // 題文只有一張圖、文字沒有寫「下圖」，才可以把圖移到右邊。
  await page.evaluate(() => {
    for (const stem of document.querySelectorAll('.mock-print .mp-stem')) {
      const [figure, ...more] = stem.querySelectorAll('figure');
      const img = figure?.querySelector('img');
      const text = stem.querySelector('.mp-range + div');
      if (!img || !text || more.length > 0 || stem.querySelector('table') || /下圖|上圖/.test(text.textContent ?? '')) continue;
      if (Number(img.dataset.legible) > text.getBoundingClientRect().width * 0.6) continue;
      figure.dataset.side = '';
      const home = document.createComment('figure');
      figure.before(home);
      Object.assign(figure, { home, text, stem });
    }
  });
  const apply = (figure, line, box, side) => page.evaluate(([f, l, b, beside]) => {
    const root = document.querySelector('.mock-print');
    root.style.lineHeight = String(l);
    root.style.setProperty('--write', String(b));
    root.style.setProperty('--gap', String(1 - (1.6 - l) * 2.5)); // 行距縮，題與題的間隔跟著縮
    for (const i of root.querySelectorAll('figure img')) i.style.setProperty('width', `${Math.max(Number(i.dataset.least), Number(i.dataset.full) * f)}px`, 'important');
    for (const fig of root.querySelectorAll('figure[data-side]')) {
      const img = fig.querySelector('img');
      const width = img.style.getPropertyValue('width');
      const put = (right) => {
        if (right) fig.text.prepend(fig); else fig.home.after(fig);
        fig.classList.toggle('mp-side', right);
        img.style.setProperty('width', right ? `${Math.max(Number(img.dataset.legible), Math.min(parseFloat(width), fig.text.getBoundingClientRect().width * 0.54))}px` : width, 'important');
        return fig.stem.getBoundingClientRect().height;
      };
      const below = put(false);
      if (beside && put(true) > below - 40) put(false);
    }
  }, [figure, line, box, side]);
  const measure = async () => {
    const pdf = await page.pdf(options);
    const pages = execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdf, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\f').slice(0, -1);
    const sheet = pages.findIndex((t) => t.includes('姓名：'));
    const fills = pageFills(pdf);
    if (fills.length !== pages.length) throw new Error('頁數算不出來');
    return { fills, sheet: sheet < 0 ? pages.length : sheet };
  };
  let best = null;
  const attempt = async (lines) => {
    for (const side of [false, true]) for (const line of lines) for (const figure of [1, 0.92, 0.85, 0.78]) {
      await apply(figure, line, 1, side);
      const { fills, sheet } = await measure();
      const cost = layoutCost(fills.slice(0, sheet), { figure, line, side });
      if (!best || cost < best.cost - 1e-9) best = { cost, figure, line, side, tail: fills[sheet - 1] ?? 1 };
    }
  };
  await attempt([1.6, 1.55, 1.5]);
  // 題目的最後一頁還是不到半頁：行距再縮一點，看能不能少一頁。
  if (best.tail < 0.45) await attempt([1.46, 1.42]);
  let box = null;
  for (const size of [1.3, 1.2, 1.1, 1, 0.94, 0.88, 0.83]) {
    await apply(best.figure, best.line, size, best.side);
    const { fills } = await measure();
    if (!box || fills.length < box.pages) box = { size, pages: fills.length };
  }
  await apply(best.figure, best.line, box.size, best.side);
  return `圖 ${best.figure}${best.side ? '、題組的圖放右邊' : ''}、行距 ${best.line}、作答框 ${box.size}`;
}

/** 詳解：最後一頁只剩幾行時，行距縮一點看能不能少一頁。答案總表裡一格放不下的答案占兩格，不折成兩行。 */
async function fitTail(page, options) {
  await page.evaluate(() => {
    for (const li of document.querySelectorAll('.mock-print .mp-answers li')) {
      li.style.whiteSpace = 'nowrap';
      li.querySelectorAll('.katex').forEach((k) => { k.style.whiteSpace = 'nowrap'; });
      if (li.scrollWidth > li.clientWidth + 1) li.style.gridColumn = 'span 2';
    }
  });
  const fills = async (line) => {
    await page.evaluate((l) => { document.querySelector('.mock-print').style.lineHeight = String(l); }, line);
    return pageFills(await page.pdf(options));
  };
  const before = await fills(1.6);
  if ((before.at(-1) ?? 1) >= 0.35) return '行距 1.6';
  for (const line of [1.57, 1.54, 1.5]) if ((await fills(line)).length < before.length) return `行距 ${line}`;
  await fills(1.6);
  return '行距 1.6';
}

async function print(browser, base, lib, paper, part, out) {
  const groups = lib.groupsOf(paper);
  const [sha, prints] = [paperSha(paper, groups), printSha(paper, groups)];
  const page = await browser.newPage({ viewport: { width: PAGE.width, height: PAGE.height }, colorScheme: 'light', locale: 'zh-TW' });
  const problems = [];
  /** @type {Record<string, number>} 圖的網址 → 最小的字占圖寬的比例 */
  const small = {};
  try {
    await page.route(/\/(api|auth)\//, (r) => r.fulfill({ status: 404, json: { error: { code: 'not_found', message: '列印' } } }));
    // 圖上的字也用正楷體：圖是各自獨立的 SVG，網頁的字型設定管不到。
    await page.route(/\/data\/.*\.svg/, async (r) => {
      const res = await r.fetch();
      const svg = await res.text();
      const least = smallestText(svg);
      if (least) small[new URL(r.request().url()).pathname] = least;
      await r.fulfill({ response: res, body: printSvg(svg) });
    });
    await page.emulateMedia({ media: 'print' });
    await page.goto(`${base}/mock/subject/${paper.id}/print?part=${part}`);
    await page.locator(`[data-mock-print="${part}"]`).waitFor({ timeout: 30_000 }).catch(() => {
      throw new Error('建置裡沒有這份卷（草稿要用 MOCK_DRAFTS=1 建置）');
    });
    if ((await page.locator('[data-mock-print]').getAttribute('data-print-sha')) !== prints) throw new Error('建置裡的卷子和現在的內容不同，請重新建置');
    await page.evaluate(async () => {
      const images = [...document.querySelectorAll('.mock-print img')];
      for (const i of images) i.setAttribute('loading', 'eager');
      await Promise.all(images.map((i) => (i.complete ? null : new Promise((ok) => ['load', 'error'].forEach((e) => i.addEventListener(e, ok))))));
      await document.fonts.ready;
    });
    // 直的圖照 9 公分高印，字可能小到看不清楚：放大到最小的字有 7.5 點（10 px），不超過版面寬與 13 公分高。
    await page.evaluate((least) => {
      for (const i of document.querySelectorAll('.mock-print figure img')) {
        const { width, height } = i.getBoundingClientRect();
        const part = least[new URL(i.src).pathname];
        const room = i.closest('figure').parentElement.getBoundingClientRect().width;
        const want = part ? Math.min(10 / part, room, (491 * width) / height) : 0;
        if (want > width) i.style.setProperty('width', `${want}px`, 'important');
      }
    }, small);
    const footer = `<div style="width:100%;text-align:center;font-family:'TW-Kai';font-size:9pt">第 <span class="pageNumber"></span> 頁　共 <span class="totalPages"></span> 頁　　${paper.id}　本站自製模擬卷，不是官方試題</div>`;
    const options = {
      format: 'A4', displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: footer, printBackground: true,
      margin: { top: `${MARGIN.top}mm`, bottom: `${MARGIN.bottom}mm`, left: `${MARGIN.side}mm`, right: `${MARGIN.side}mm` },
    };
    const layout = part === 'q' ? await fitLayout(page, options, small) : await fitTail(page, options);
    const seen = await page.evaluate(() => ({
      text: document.querySelector('.mock-print')?.textContent ?? '',
      broken: [...document.querySelectorAll('.mock-print img')].filter((i) => i.naturalWidth === 0).map((i) => i.getAttribute('src')),
      missing: (document.querySelector('.mock-print')?.textContent ?? '').includes('圖片暫時讀不到'),
      tex: document.querySelectorAll('.mock-print .katex-error').length,
      // 有的 SVG 沒寫寬高，會縮成一個點；naturalWidth 看不出來，要量畫出來的大小與比例。
      small: [...document.querySelectorAll('.mock-print img')].flatMap((i) => {
        const { width, height } = i.getBoundingClientRect();
        const want = Number(i.getAttribute('width')) / Number(i.getAttribute('height'));
        return width >= 60 && height >= 40 && Math.abs(width / height / want - 1) < 0.05 ? [] : [`${i.getAttribute('src')}（${Math.round(width)}×${Math.round(height)}）`];
      }),
      tables: [...document.querySelectorAll('.mock-print table')].filter((t) => t.getBoundingClientRect().width > (t.closest('.mp-item > div, .mp-stem, .mp-cover')?.getBoundingClientRect().width ?? Infinity) + 1).map((t) => (t.textContent ?? '').slice(0, 20)),
      tall: [...document.querySelectorAll('.mock-print [data-item], .mock-print .mp-stem')].map((el) => ({ name: el.getAttribute('data-item') ?? '題文', height: el.getBoundingClientRect().height, wide: el.scrollWidth - el.clientWidth })),
    }));
    if (seen.broken.length > 0 || seen.missing) problems.push(`圖沒有載到：${seen.broken.join('、')}`);
    if (seen.small.length > 0) problems.push(`圖印出來太小或變形：${seen.small.join('、')}`);
    if (seen.tables.length > 0) problems.push(`表格比版面寬：${seen.tables.join('｜')}`);
    if (seen.tex > 0) problems.push(`${seen.tex} 個公式排不出來`);
    for (const t of seen.tall) {
      if (t.height > PAGE.height && part === 'q') problems.push(`${t.name === '題文' ? '題文' : `第 ${t.name} 題`}高 ${Math.round(t.height)} px，超過一頁（${PAGE.height}）`);
      if (t.wide > 2) problems.push(`${t.name === '題文' ? '題文' : `第 ${t.name} 題`}超出版面 ${t.wide} px`);
    }
    if (part === 'q') {
      const body = plain(seen.text);
      const leaks = secrets(groups).filter((t) => body.includes(t));
      if (leaks.length > 0) problems.push(`題本裡有解答的文字：${leaks.slice(0, 3).join('｜')}`);
    }
    problems.push(...(await strayFonts(page)));
    const raw = await page.pdf(options);
    const title = `${paper.raw.title}${part === 'a' ? '　詳解' : ''}`;
    const pdf = stampPdf(raw, title, `paper=${paper.id} part=${part} paper_sha=${sha} print_sha=${prints}`);
    if (pdf.length > MOCK_BUDGETS.pdf) problems.push(`檔案 ${Math.round(pdf.length / 1024)} KB，超過 ${MOCK_BUDGETS.pdf / 1024} KB`);
    mkdirSync(path.dirname(out), { recursive: true });
    const tmp = `${out}.tmp`;
    writeFileSync(tmp, pdf);
    try {
      const pages = execFileSync('pdftotext', ['-layout', tmp, '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\f').slice(0, -1);
      pages.forEach((t, i) => {
        if (plain(t.replace(/第\s*\d+\s*頁\s*共[^\n]*/, '')).length < 3) problems.push(`第 ${i + 1} 頁是空白的`);
      });
      if (problems.length === 0) renameSync(tmp, out);
      return { pages: pages.length, bytes: pdf.length, problems, layout };
    } finally {
      rmSync(tmp, { force: true });
    }
  } finally {
    await page.close();
  }
}

async function main(argv) {
  const at = argv.indexOf('--out');
  const outDir = at >= 0 ? path.resolve(argv[at + 1] ?? '.') : null;
  const ids = argv.filter((_, i) => at < 0 || (i !== at && i !== at + 1));
  const lib = new MockLibrary(SUBJECTS_DIR);
  const papers = lib.papers().filter((p) => ids.length === 0 || ids.includes(p.id));
  const unknown = ids.filter((id) => !papers.some((p) => p.id === id));
  if (unknown.length > 0) throw new Error(`沒有這份卷子：${unknown.join('、')}`);
  if (!existsSync(path.join(WEB, 'dist', 'index.html'))) throw new Error('還沒有建置：先執行 MOCK_DRAFTS=1 npm run build');
  const { chromium } = require('@playwright/test');
  const { preview } = await import(require.resolve('vite').replace(/\.cjs$/, '.js'));
  const server = await preview({ root: WEB, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.httpServer.address()).port}`;
  const own = process.env.PLAYWRIGHT_CHROMIUM_PATH ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
  const browser = await chromium.launch(own ? { executablePath: own } : {});
  let failed = 0;
  try {
    for (const paper of papers)
      for (const part of PARTS) {
        const out = outDir ? path.join(outDir, `${paper.id}-${part}.pdf`) : pdfFile(paper.dir, paper.id, part);
        const r = await print(browser, base, lib, paper, part, out).catch((err) => ({ pages: 0, bytes: 0, problems: [String(err.message ?? err)] }));
        if (r.problems.length > 0) failed += 1;
        console.log(`${paper.id}-${part}　${r.problems.length > 0 ? '沒有寫檔' : `${r.pages} 頁、${Math.round(r.bytes / 1024)} KB${r.layout ? `（${r.layout}）` : ''}`}`);
        for (const p of r.problems) console.log(`  x ${p}`);
      }
  } finally {
    await browser.close();
    await server.close();
  }
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error(`錯誤：${err.message}`);
      process.exit(1);
    },
  );
}
