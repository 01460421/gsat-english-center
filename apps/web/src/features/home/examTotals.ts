/**
 * 每份歷屆英文試題的總題數，給首頁「已答 20／53 題」用。首頁不下載 /data/，作答紀錄裡也沒有總題數，所以寫在這裡；
 * tests/overview.spec.ts 會和考卷索引逐份比對。沒列到的考卷只顯示已答幾題，不畫進度條。
 */
const IDS_BY_TOTAL: Readonly<Record<number, readonly string[]>> = {
  53: [
    'gsat-115 gsat-114 gsat-113 gsat-112 gsat-111 ref-115 ref-111 ref-110',
  ],
  54: [
    'ast-110 ast-109 ast-109-makeup ast-108 ast-107 ast-106 ast-105 ast-104 ast-103 ast-102 ast-101 ast-100',
    'ast-99 ast-98 ref-107-a ref-102-a ref-98-a',
  ],
  56: [
    'gsat-85 gsat-84 gsat-83',
  ],
  58: [
    'gsat-93',
  ],
  59: [
    'gsat-110 gsat-109 gsat-108 gsat-107 gsat-106 gsat-105 gsat-104 gsat-103 gsat-102 gsat-101 gsat-100',
    'gsat-99 gsat-98 gsat-97 gsat-96 gsat-95 gsat-94 ast-97 ast-96 ast-95 ast-94 ast-93 ast-93-makeup',
    'ref-107-b ref-102-b ref-98-b',
  ],
  61: [
    'gsat-92 gsat-92-makeup gsat-91 gsat-91-makeup gsat-90 gsat-89 gsat-88 gsat-86 ast-92',
  ],
  66: [
    'gsat-87 ast-91',
  ],
};

const TOTALS = new Map(
  Object.entries(IDS_BY_TOTAL).flatMap(([total, lines]) => lines.flatMap((line) => line.split(' ').map((id) => [id, Number(total)] as const))),
);

export function examTotal(examId: string): number | null {
  return TOTALS.get(examId) ?? null;
}

/** 測試用：列到的考卷數。 */
export const EXAM_TOTAL_COUNT = TOTALS.size;
