// @vitest-environment node
/** 基礎能力的真資料：連結都指得到東西；單元代號和 data/subjects 一致。單元內容本身由 units-data.data.test.ts 檢查。 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT, readFoundation } from '../../../../packages/shared/scripts/foundation-content.mjs';
import { isAssistSkillCode } from '@gsat/shared';
import { allUnitRefs } from '@gsat/shared/foundation';
import { FOUNDATION_CODES, skillsForCodes } from '@gsat/shared/foundation/engine';
import { buildFoundationData, readExamItems } from './foundation-data.mjs';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const read = (f: string): Any => JSON.parse(readFileSync(path.join(ROOT, f), 'utf8'));
const content = readFoundation();
const skills = new Map<string, Any>(content.subjects.flatMap((s: Any) => s.map.groups.flatMap((g: Any) => g.skills.map((k: Any) => [k.id, k]))));

describe('考題 → 能力', () => {
  const links = read('data/foundation/exam-links.json').items as Record<string, string[]>;
  it('數A、數B 111–115 共 200 題每題都有對應', () => {
    const want: string[] = [];
    for (const track of ['matha', 'mathb'])
      for (const year of [111, 112, 113, 114, 115])
        for (const s of read(`data/exams/parsed-math/gsat-${track}-${year}.json`).sections) for (const g of s.groups) for (const q of g.items) want.push(`gsat-${track}-${year}#${q.no}`);
    expect(Object.keys(links).filter((k) => k.startsWith('gsat-math')).sort()).toEqual(want.sort());
  });
  it('每一列 1–3 個不重複的能力，能力存在，題號寫法和卷子頁一樣', () => {
    for (const [ref, ids] of Object.entries(links)) {
      expect(ref).toMatch(/^(gsat-(matha|mathb|chinese|nat|social)|ast-(phy|chem|bio))-11[1-5]#[1-9]\d?$/);
      expect(ids.length >= 1 && ids.length <= 3 && new Set(ids).size === ids.length, ref).toBe(true);
      for (const id of ids) expect(skills.has(id), `${ref} ${id}`).toBe(true);
    }
  });
  it('國綜、自然、社會、分科都有對應；考卷在這個分支時，每一列都指到有答案的選擇題', () => {
    const papers = new Set(Object.keys(links).map((k) => k.split('#')[0]!));
    for (const kind of ['gsat-chinese', 'gsat-nat', 'gsat-social', 'ast-phy', 'ast-chem', 'ast-bio'])
      for (const year of [111, 112, 113, 114, 115]) expect(papers.has(`${kind}-${year}`), `${kind}-${year}`).toBe(true);
    const items = new Set(readExamItems({ examsDir: path.join(ROOT, 'data/exams'), examLinks: links, unitLinks: {} }).items.map((x) => x.ref.slice(5)));
    for (const ref of Object.keys(links)) {
      const [id] = ref.split('#');
      const dir = id!.startsWith('gsat-chinese') ? 'parsed-chinese' : id!.startsWith('gsat-social') ? 'parsed-social' : 'parsed-science';
      if (!id!.startsWith('gsat-math') && existsSync(path.join(ROOT, 'data/exams', dir, `${id}.json`))) expect(items.has(ref), ref).toBe(true);
    }
  });
  it('110 指考英文：51 題選擇題都由標籤對到存在的能力，只給寫錯的人提示，不算進近五年', () => {
    const list = readExamItems({ examsDir: path.join(ROOT, 'data/exams'), examLinks: {}, unitLinks: {} }).items.filter((x) => x.ref.startsWith('exam:ast-110#'));
    expect(list).toHaveLength(51);
    for (const x of list) {
      expect(x.hint, x.ref).toBe(true);
      expect(x.skills.length >= 1 && x.skills.length <= 3, x.ref).toBe(true);
      for (const id of x.skills) expect(skills.has(id), `${x.ref} ${id}`).toBe(true);
    }
    expect(list.find((x) => x.no === 15)!.skills[0]).toBe('f.en.participle');
  });
  it('數B 的題目不指到只有數A 才學的能力', () => {
    for (const [ref, ids] of Object.entries(links).filter(([k]) => k.startsWith('gsat-math')))
      for (const id of ids) {
        const tracks = skills.get(id).tracks as string[] | undefined;
        if (tracks) expect(tracks.includes(ref.includes('matha') ? 'a' : 'b'), `${ref} ${id}`).toBe(true);
      }
  });
  it('英文技能代碼都存在，指到的能力也存在', () => {
    for (const c of FOUNDATION_CODES) {
      expect(isAssistSkillCode(c), c).toBe(true);
      const ids = skillsForCodes([c]);
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) expect(skills.has(id), `${c} ${id}`).toBe(true);
    }
    expect(skillsForCodes(['tp:grammar', 'gp:passive'])[0]).toBe('f.en.passive');
  });
});

describe('單元', () => {
  it('能力對照用的單元代號就是 data/subjects 的那些，一個不多、一個不少', () => {
    const subjects = [...new Set(allUnitRefs().map((u) => u.split('/')[0]!))];
    const own = subjects.flatMap((s) => (read(`data/subjects/${s}/units.json`).units as Any[]).map((u) => `${s}/${u.code}`));
    expect([...allUnitRefs()].sort()).toEqual(own.sort());
  });
});

describe('整份輸出', () => {
  const r = buildFoundationData({ drafts: true });
  it('讀得完、沒有超過大小上限、圖都在', () => {
    expect(r.published).toBeGreaterThanOrEqual(5);
    for (const f of r.assets.values()) expect(existsSync(f)).toBe(true);
  });
});
