import { describe, expect, it } from 'vitest';
import { mathRenderer, readFoundation, readUnitLists } from '../../scripts/foundation-content.mjs';
import { ALL_GENERATORS } from './gen/all';
import { generate } from './generator';
import { FOUNDATION_SUBJECTS, type SkillId } from './ids';
import { SUBJECT_UNITS } from './units';
import { blockingNeeds, checkSkillMap, checkSubject, skillsOf } from './validate';

const content = readFoundation();
const maps = content.subjects.map((s) => s.map);
const math = mathRenderer();

describe('能力表', () => {
  it('十一個學科都有，格式、先備、路線與單元對應都通過', () => {
    expect(content.subjects.map((s) => s.subject).sort()).toEqual([...FOUNDATION_SUBJECTS].sort());
    expect(checkSkillMap(maps, content.links)).toEqual([]);
  });
  it('單元代碼和各科單元清單相同（data/subjects 合併進來之後才比對）', () => {
    const real = readUnitLists();
    if (real) for (const [s, codes] of Object.entries(real)) expect([...(SUBJECT_UNITS as unknown as Record<string, readonly string[]>)[s]!].sort(), s).toEqual([...codes].sort());
  });
  // 只選一科、什麼都沒做過的人，每一步都要有下一個能力可以學，而且學得完；別科的先備只建議，不擋。
  it.each(maps.map((m) => [m.subject, m] as const))('只選 %s 也不會卡住', (_s, map) => {
    const all = skillsOf([map]);
    const done = new Set<SkillId>();
    while (done.size < all.size) {
      const next = [...all.values()].find((s) => !done.has(s.id) && blockingNeeds(s).every((n) => done.has(n)));
      expect(next, `學完 ${done.size} 個之後沒有下一個`).toBeDefined();
      done.add(next!.id);
    }
  });
});

describe('第二個人重做過的', () => {
  it('重做之後沒有改過題目；改了就要再重做、再跑 --sign，或把 solver 清掉', () => {
    const changed = content.subjects.flatMap((s) => [
      ...s.lessons.filter(({ lesson: l }) => l.verification.solver !== null && l.verification.sha !== s.lessonSha(l)).map(({ lesson: l }) => l.id),
      ...Object.values(s.tables).filter((t) => t.verification.solver !== null && t.verification.sha !== s.tableSha(t)).map((t) => `${s.subject}/${t.id}`),
    ]);
    expect(changed).toEqual([]);
  });
});

describe('內容與產生器', () => {
  // CI 每級 100 個種子、公式只排前 5 題；發布前用 node tools/validate_foundation.mjs 跑 1,000 個。
  it.each(content.subjects.map((s) => [s.subject, s] as const))('%s', { timeout: 60_000 }, (_s, s) => {
    const r = checkSubject(s, ALL_GENERATORS[s.subject as keyof typeof ALL_GENERATORS] ?? [], { math, seeds: 100, mathSeeds: 5, lock: content.lock, known: new Set(skillsOf(maps).keys()) });
    expect(r.errors).toEqual([]);
  });
  it('答案是英文的英文題都標了英文：字體一樣，報讀用英文的聲音', () => {
    const en = content.subjects.find((s) => s.subject === 'en')!;
    const plain: string[] = [];
    for (const g of ALL_GENERATORS.en!) {
      const { item } = generate(g, 1, 7, g.table ? en.tables[g.table] : undefined);
      const texts = item.kind === 'single' || item.kind === 'multi' ? item.options.map((o) => o.text) : item.kind === 'text' ? item.accepted : [];
      if (texts.length > 0 && texts.every((t) => /[a-z]{2}/i.test(t) && !/[\u4e00-\u9fff]/.test(t)) && item.lang !== 'en') plain.push(`${g.skill}/${g.family}`);
    }
    expect(plain).toEqual([]);
  });
});
