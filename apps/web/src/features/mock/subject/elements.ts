/** 化學卷附的元素週期表（1～36 號）：原子量取一位小數，和歷屆試題封面相同。排版用 science/components/ElementTable.tsx。 */
import type { ElementCell } from '../../science/elements';

const LIST =
  'H 1.0 He 4.0 Li 6.9 Be 9.0 B 10.8 C 12.0 N 14.0 O 16.0 F 19.0 Ne 20.2 Na 23.0 Mg 24.3 Al 27.0 Si 28.1 P 31.0 S 32.1 Cl 35.5 Ar 40.0 K 39.1 Ca 40.1 Sc 45.0 Ti 47.9 V 50.9 Cr 52.0 Mn 54.9 Fe 55.8 Co 58.9 Ni 58.7 Cu 63.5 Zn 65.4 Ga 69.7 Ge 72.6 As 74.9 Se 79.0 Br 79.9 Kr 83.8'.split(' ');
export const ELEMENTS: readonly ElementCell[] = Array.from({ length: LIST.length / 2 }, (_, i) => ({ no: i + 1, symbol: LIST[i * 2]!, mass: LIST[i * 2 + 1]! }));
