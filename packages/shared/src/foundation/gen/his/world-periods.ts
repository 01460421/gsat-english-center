/** f.his.world-periods 世界史的分期與轉折。分期以歐洲為主線。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { factFamily } from './kit';
import { periodFamilies } from './periods';

const SKILL = sid('f.his.world-periods');
const CHAIN = '四個分界年：476、1453、1789、1914，把歷史切成五段。';
const NAMES = [
  { key: 'ancient', name: '古代（476 年以前）', about: '城邦與大帝國，還沒有以基督教會為中心。' },
  { key: 'medieval', name: '中世紀（476–1453 年）', about: '教會影響生活各方面，經濟以莊園為主，後期城市再興。' },
  { key: 'early', name: '近代早期（1453–1789 年）', about: '海外探險、宗教改革，並開始用理性檢討舊制度。' },
  { key: 'nineteenth', name: '革命與工業時代（1789–1914 年）', about: '政治革命、機器生產與海外擴張同時進行。' },
  { key: 'twentieth', name: '世界大戰與冷戰（1914 年以後）', about: '兩次大戰、兩大陣營對立與殖民地獨立。' },
] as const;
const nm = (k: string): string => NAMES.find((x) => x.key === k)!.name;
const about = (k: string): string => NAMES.find((x) => x.key === k)!.about;
const p = (key: string, from: number, to: number, span: string): { key: string; name: string; from: number; to: number; span: string; about: string } => ({ key, name: nm(key), from, to, span, about: about(key) });
const ideas = factFamily({
  skill: SKILL,
  family: 'scene-period',
  version: 1,
  table: 'world-ideas',
  cats: NAMES,
  ask: [(t) => `「${t}」最能代表西方歷史的哪一段？`, (n) => `下面哪一幅景象最能代表**${n}**？`, (t) => `「${t}」和下面哪一幅景象屬於同一段時期？`],
  hints: ['先找技術或制度的線索：有沒有印刷、蒸汽機、核子武器？', CHAIN],
});
export const WORLD_PERIODS: readonly GeneratorSpec[] = [
  ...periodFamilies({
    skill: SKILL,
    version: 1,
    table: 'world-events',
    noun: '西方歷史的哪一段',
    chain: CHAIN,
    cuts: CHAIN,
    gaps: [60, 30, 10],
    periods: [
      p('ancient', -9999, 475, '西元 476 年以前'),
      p('medieval', 476, 1452, '西元 476 到 1453 年'),
      p('early', 1453, 1788, '西元 1453 到 1789 年'),
      p('nineteenth', 1789, 1913, '西元 1789 到 1914 年'),
      p('twentieth', 1914, 9999, '西元 1914 年以後'),
    ],
  }),
  ideas,
];
