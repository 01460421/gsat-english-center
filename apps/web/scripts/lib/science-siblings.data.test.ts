// @vitest-environment node
/** 五十三份卷子裡，單獨列出一題時還需要同題組哪幾題。逐題讀過題文核對的清單；加新卷子時要跟著看過再補。 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { SciencePaperBase } from '@gsat/shared';
import { expect, it } from 'vitest';
import { neededSiblings } from '../../src/features/science/siblings';

const DIR = path.resolve(import.meta.dirname, '../../../../data/exams/parsed-science');

it('只有真的要靠別題的題目才帶出別題', () => {
  const found: string[] = [];
  for (const f of readdirSync(DIR).filter((n) => /^(?:ast|gsat)-.+\.json$/.test(n)).sort()) {
    const paper = JSON.parse(readFileSync(path.join(DIR, f), 'utf8')) as SciencePaperBase;
    for (const g of paper.sections.flatMap((s) => s.groups)) {
      for (const item of g.items) {
        const needed = neededSiblings([item], g.items, g);
        if (needed.length > 0) found.push(`${paper.id} ${item.label}←${needed.map((i) => i.label).join()}`);
      }
      expect(neededSiblings(g.items, g.items, g)).toEqual([]);
    }
  }
  expect(found).toEqual([
    'ast-bio-102 一、4←一、3',
    'ast-bio-102 二、2←二、1',
    'ast-bio-103 28←27',
    'ast-bio-108 41←40',
    'ast-bio-109 一、2←一、1',
    'ast-bio-109 二、3←二、2',
    'ast-bio-109 三、3←三、2',
    'ast-bio-110 20←19',
    'ast-bio-114 28←27',
    'ast-bio-115 4←3',
    'ast-bio-115 45←44',
    'ast-chem-114 28←27',
    'ast-chem-115 27←26',
    'ast-phy-102 一、2←一、1',
    'ast-phy-102 一、3←一、1',
    'ast-phy-102 一、4←一、1,一、3',
    'ast-phy-102 二、3←二、2',
    'ast-phy-105 二、3←二、2',
    'ast-phy-109 一、2←一、1',
    'ast-phy-111 20←19',
    'ast-phy-111 21←19,20',
    'ast-phy-112 26←25',
    'ast-phy-113 23←22',
    'ast-phy-113 25←24',
    'ast-phy-113 26←24,25',
    'ast-phy-115 25←24',
    'gsat-nat-111 52←49',
    'gsat-nat-114 43←42',
  ]);
});
