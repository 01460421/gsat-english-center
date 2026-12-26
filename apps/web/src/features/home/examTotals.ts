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

/**
 * 數學、自然、社會、國綜每份卷子可以在網站上作答的題數（和各科列表頁「已答 5／18 題」同一個數字：不含非選擇題）。
 * scripts/lib/home-totals.data.test.ts 會和各科索引逐份比對。
 */
const SUBJECT_IDS_BY_TOTAL: Readonly<Record<number, readonly string[]>> = {
  10: [
    'ast-mathb-110 ast-mathb-109 ast-mathb-108 ast-mathb-107 ast-mathb-106 ast-mathb-104 ast-mathb-103 ast-mathb-102',
    'ast-mathb-101',
  ],
  11: [
    'ast-matha-110 ast-matha-109 ast-matha-108 ast-matha-107 ast-matha-106 ast-matha-105 ast-matha-104 ast-matha-103',
    'ast-matha-102 ast-matha-101 ast-mathb-105',
  ],
  12: [
    'ast-matha-115 ast-matha-114 ast-matha-113 ast-matha-112 ast-matha-111',
  ],
  14: [
    'ast-mathb-115 ast-mathb-114',
  ],
  18: [
    'gsat-matha-115 gsat-matha-114 gsat-matha-113 gsat-matha-112 gsat-matha-111 gsat-mathb-115 gsat-mathb-114 gsat-mathb-113',
    'gsat-mathb-112 gsat-mathb-111',
  ],
  20: [
    'gsat-math-110 gsat-math-109 gsat-math-108 gsat-math-107 gsat-math-106 gsat-math-105 gsat-math-104 gsat-math-103',
    'gsat-math-102 gsat-math-101 gsat-math-100',
  ],
  21: [
    'ast-phy-115 ast-phy-114 ast-phy-113 ast-chem-113 ast-chem-112 ast-chem-111',
  ],
  22: [
    'ast-phy-112 ast-phy-111 ast-chem-115 ast-chem-114',
  ],
  24: [
    'ast-phy-110 ast-phy-109 ast-phy-109r ast-phy-108 ast-phy-107 ast-phy-106 ast-phy-105 ast-phy-104',
    'ast-phy-103 ast-phy-102 ast-phy-101 ast-chem-110 ast-chem-109 ast-chem-109r ast-chem-108 ast-chem-102',
    'ast-chem-101',
  ],
  25: [
    'ast-chem-107 ast-chem-106 ast-chem-105 ast-chem-104',
  ],
  26: [
    'ast-chem-103',
  ],
  33: [
    'gsat-chinese-115 gsat-chinese-114 gsat-chinese-113',
  ],
  34: [
    'gsat-chinese-112 gsat-chinese-111',
  ],
  37: [
    'ast-bio-115 ast-bio-114 ast-bio-113 ast-bio-112',
  ],
  38: [
    'ast-bio-111',
  ],
  44: [
    'ast-bio-105 ast-bio-103 ast-bio-102 ast-bio-101',
  ],
  46: [
    'ast-bio-104',
  ],
  48: [
    'gsat-nat-115 gsat-nat-114 gsat-nat-113 ast-bio-110 ast-bio-109 ast-bio-109r ast-bio-108 ast-bio-107',
    'ast-bio-106',
  ],
  52: [
    'gsat-nat-112 gsat-nat-111',
  ],
  54: [
    'gsat-social-115 gsat-social-114 gsat-social-113',
  ],
  56: [
    'gsat-social-112',
  ],
  57: [
    'gsat-social-111',
  ],
};

const byId = (lists: Readonly<Record<number, readonly string[]>>) =>
  new Map(Object.entries(lists).flatMap(([total, lines]) => lines.flatMap((line) => line.split(' ').map((id) => [id, Number(total)] as const))));

const TOTALS = byId(IDS_BY_TOTAL);
const SUBJECT_TOTALS = byId(SUBJECT_IDS_BY_TOTAL);

export function examTotal(examId: string): number | null {
  return TOTALS.get(examId) ?? null;
}

export function subjectPaperTotal(paperId: string): number | null {
  return SUBJECT_TOTALS.get(paperId) ?? null;
}

/** 測試用：列到的考卷數。 */
export const EXAM_TOTAL_COUNT = TOTALS.size;
export const SUBJECT_TOTAL_COUNT = SUBJECT_TOTALS.size;
