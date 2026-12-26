/**
 * 主題相同的題組：不同題型各寫了一篇（例如自行車的演進有文意選填、篇章結構、閱讀、綜合測驗），
 * 緊接著做第二篇等於先看過內容。抽題時避開剛做過的主題（pick.ts）。
 * 只列英文主題不同寫法、程式比不出來的；題組換了代號或下架時由 topicFamilies.data.test.ts 提醒。
 */
export const TOPIC_FAMILIES: Readonly<Record<string, readonly string[]>> = {
  自行車: ['ai.wb.3c8e51', 'ai.st.06d3ea', 'ai.rd.5b3a62', 'ai.cz.8e05b2'],
  光害: ['ai.cz.0becb9', 'ai.wb.d5b4a7', 'ai.st.c06d09'],
  絲路: ['ai.st.a287bd', 'ai.wb.5e72c9'],
  鉛筆: ['ai.cz.f2954f', 'ai.wb.9a4f27'],
  兵馬俑: ['ai.cz.6c56fa', 'ai.wb.c97ff2'],
  食物浪費: ['ai.st.16ba2b', 'ai.wb.b2f483', 'ai.cz.f61a0c'],
  安慰劑效應: ['ai.cz.d27dfa', 'ai.st.db080a'],
  眼鏡: ['ai.st.652d17', 'ai.wb.c8c081'],
  青少年的睡眠: ['ai.st.47d418', 'ai.cz.5b6bf5'],
  修理咖啡館: ['ai.rd.dc6ce2', 'ai.mx.4b62cb'],
};

const FAMILY_OF = new Map(Object.entries(TOPIC_FAMILIES).flatMap(([name, uids]) => uids.map((uid) => [uid, name] as const)));

/** 題組屬於哪一個主題；沒有同主題的題組時是 null。 */
export function topicFamily(uid: string): string | null {
  return FAMILY_OF.get(uid) ?? null;
}
