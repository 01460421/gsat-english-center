// @ts-check
/**
 * 官方中譯英參考譯文與評分原則不外流（站主決定 D8）：build-data.mjs 輸出前的最後一道檢查。
 *
 * 這裡的說明會印進建置紀錄，而部署平台的紀錄很多人看得到，所以**只寫檔名、題號與 JSON 裡的位置**，
 * 不寫譯文、評分文字，也不寫和它們重疊的那幾個字。要看內容的人照位置去開原始檔。
 */
import { fileURLToPath } from 'node:url';
import { OFFICIAL_RUN_WORDS, wordRuns } from '../../../../packages/shared/scripts/bank-select.mjs';

/** 算進資料版本：規則改了，輸出就可能改變。 */
export const OFFICIAL_TEXT_SCRIPT = fileURLToPath(import.meta.url);

/** @typedef {Record<string, unknown>} JsonObject */
/** @param {unknown} v @returns {v is JsonObject} */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * 試題檔中不輸出的小題欄位。
 * scoring_notes 是大考中心非選擇題評分原則的逐字全文：04 文件 §4 判斷評分原則受著作權保護，
 * 「不轉載全文……App 內只摘要重點並附連結」。前端改用 official_files 連到官方評分原則 PDF。
 */
export const STRIPPED_QUESTION_FIELDS = ['scoring_notes'];

/**
 * 中譯英（mode: translation）小題另外不輸出的欄位：大考中心的官方參考譯文與其整理形式。
 * 站主決定 D8（docs/ROADMAP.md 決策表）：公開網站不顯示官方中譯英參考譯文（著作權風險，04 文件 §4.3），
 * 只顯示本站自撰的譯文並附官方評分原則連結。靜態檔任何人都下載得到，所以不能只在畫面上藏起來，資料檔本身就不能有。
 * 原始資料 data/exams/parsed 照舊保留，之後只在後端當 AI 批改的參考。
 * 選擇題代號答案、混合題填充／簡答的官方答案不受影響（題目本身的一部分，且多為一兩個字）。
 */
export const TRANSLATION_STRIPPED_FIELDS = ['answer', 'accepted_answers', 'answer_segments', 'answer_variants', 'answer_is_composite'];

/** 官方譯文比對的最短長度：太短的片段（"Scientists are"）可能正常出現在別處，比對只會誤判。 */
const MIN_MATCH = 20;

/** 單份考卷以外、放在 exams/ 底下的檔案（列表、級分對照）。 */
const EXAM_DIR_NON_EXAM_FILES = new Set(['index.json', 'score-scales.json']);
/** 輸出路徑是不是單份考卷（exams/{id}.json；exams/solutions/ 是本站詳解）。 @param {string} rel */
export function isExamFile(rel) {
  return rel.startsWith('exams/') && !rel.startsWith('exams/solutions/') && !EXAM_DIR_NON_EXAM_FILES.has(rel.slice('exams/'.length));
}

/**
 * 原始試題裡中譯英的官方譯文字串（answer、accepted_answers、answer_variants），給輸出後的比對用。
 * @param {JsonObject} raw
 * @returns {string[]}
 */
export function officialTranslationTexts(raw) {
  /** @type {string[]} */
  const texts = [];
  for (const s of /** @type {JsonObject[]} */ (raw.sections)) {
    for (const g of /** @type {JsonObject[]} */ (s.groups)) {
      for (const q of /** @type {JsonObject[]} */ (g.questions)) {
        if (q.mode !== 'translation') continue;
        for (const v of [q.answer, q.accepted_answers, q.answer_variants].flat()) {
          if (typeof v === 'string' && v.trim().length >= MIN_MATCH) texts.push(v.trim());
        }
      }
    }
  }
  return texts;
}

/**
 * 中譯英的句型提示（tags.patterns）偶爾直接抄了官方譯文的片段當例句（ref-102-a 中譯英2）：
 * 和官方譯文有連續 OFFICIAL_RUN_WORDS 個單字相同的不輸出，並提醒資料維護者改寫。
 * @param {unknown} patterns @param {readonly string[]} officialTexts @param {string} at  哪個檔案的哪一題
 * @returns {{ patterns: unknown, warnings: string[] }}
 */
export function safePatterns(patterns, officialTexts, at) {
  if (!Array.isArray(patterns)) return { patterns, warnings: [] };
  const runs = new Set(officialTexts.flatMap((t) => wordRuns(t)));
  /** @type {string[]} */
  const warnings = [];
  const kept = patterns.filter((p, i) => {
    if (typeof p !== 'string' || !wordRuns(p).some((r) => runs.has(r))) return true;
    warnings.push(`${at}的第 ${i + 1} 個句型提示含官方譯文片段，不輸出（請改寫資料的 tags.patterns[${i}]）`);
    return false;
  });
  return { patterns: kept, warnings };
}

/** JSON 裡所有的字串值與位置（sections[0].title）。 @param {unknown} value @param {string} [at] @returns {Generator<[string, string]>} */
function* strings(value, at = '') {
  if (typeof value === 'string') yield [at, value];
  else if (Array.isArray(value)) for (const [i, v] of value.entries()) yield* strings(v, `${at}[${i}]`);
  else if (isObject(value)) for (const [k, v] of Object.entries(value)) yield* strings(v, at === '' ? k : `${at}.${k}`);
}

/**
 * 直接看「要寫出去的 JSON 字串」，不信任前面的刪除邏輯：
 *   1. 每份考卷的中譯英小題都不能有 TRANSLATION_STRIPPED_FIELDS 或 scoring_notes；
 *   2. 原始資料裡的官方譯文整句不能出現在輸出的任何地方（防止之後有人把譯文搬進 explanation、tags 之類的新欄位）；
 *   3. 輸出的任何字串都不能和官方譯文有連續 OFFICIAL_RUN_WORDS 個單字相同（抓「改幾個字、其餘照抄」）。
 *      考卷檔對照該份考卷的譯文；彙整型的檔案（寫作練習索引、題庫、試題索引）對照所有考卷的譯文。
 * @param {ReadonlyMap<string, string>} files  相對路徑 → 輸出內容
 * @param {ReadonlyMap<string, string[]>} officialTextsById  考卷 id → 原始官方譯文
 * @returns {string[]}  有問題的位置；空陣列＝通過
 */
export function officialTextProblems(files, officialTextsById) {
  /** @type {string[]} */
  const problems = [];
  const all = [...officialTextsById].map(([id, texts]) => ({ id, texts }));
  /** 連續單字 → 出自哪幾份考卷。 @type {Map<string, Set<string>>} */
  const runs = new Map();
  for (const { id, texts } of all) for (const r of texts.flatMap((t) => wordRuns(t))) runs.set(r, (runs.get(r) ?? new Set()).add(id));
  /** @param {string} rel @param {string} content @param {unknown} parsed @param {typeof all} exams */
  const compare = (rel, content, parsed, exams) => {
    for (const { id, texts } of exams) {
      // 輸出是 JSON.stringify 的結果，比對前把譯文用同樣方式跳脫（引號、反斜線）。
      if (texts.some((t) => content.includes(JSON.stringify(t).slice(1, -1)))) problems.push(`${rel} 含有 ${id} 的官方中譯英參考譯文`);
    }
    if (runs.size === 0) return;
    for (const [at, text] of strings(parsed)) {
      const from = wordRuns(text).flatMap((r) => [...(runs.get(r) ?? [])]).find((id) => exams.some((e) => e.id === id));
      if (from) problems.push(`${rel} 的 ${at} 和 ${from} 的官方中譯英參考譯文有連續 ${OFFICIAL_RUN_WORDS} 個單字相同`);
    }
  };
  for (const [rel, content] of files) {
    // 單字檔（vocab/）只有詞彙表與 Tatoeba 例句，又是最大的幾個檔案，不逐句比對。
    if (rel.startsWith('vocab/')) continue;
    const parsed = /** @type {JsonObject} */ (JSON.parse(content));
    if (!isExamFile(rel)) {
      compare(rel, content, parsed, all);
      if (rel.startsWith('writing/')) {
        // 寫作練習的題目物件也不能帶受保護欄位。
        const banned = [...TRANSLATION_STRIPPED_FIELDS, ...STRIPPED_QUESTION_FIELDS];
        for (const set of Array.isArray(parsed.sets) ? /** @type {JsonObject[]} */ (parsed.sets) : []) {
          for (const item of Array.isArray(set.items) ? /** @type {JsonObject[]} */ (set.items) : []) {
            const found = banned.filter((k) => Object.hasOwn(item, k));
            if (found.length > 0) problems.push(`${rel} ${String(set.exam_id)} 第 ${String(item.label)} 題含有不能公開的欄位：${found.join('、')}`);
          }
        }
      }
      continue;
    }
    for (const s of /** @type {JsonObject[]} */ (parsed.sections)) {
      for (const g of /** @type {JsonObject[]} */ (s.groups)) {
        for (const q of /** @type {JsonObject[]} */ (g.questions)) {
          const banned = [...(q.mode === 'translation' ? TRANSLATION_STRIPPED_FIELDS : []), ...STRIPPED_QUESTION_FIELDS];
          const found = banned.filter((k) => Object.hasOwn(q, k));
          if (found.length > 0) problems.push(`${rel} 第 ${String(q.label)} 題含有不能公開的欄位：${found.join('、')}`);
        }
      }
    }
    compare(rel, content, parsed, all.filter((e) => e.id === String(parsed.id)));
  }
  return problems;
}
