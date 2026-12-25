/** 在對話裡打字追問時附哪一題（docs/design/chat-teaching.md §3 第 6 點）。純函式。 */
import { isTeachRef, isTutorRef, type ChatAbout, type ChatMessage, type TeachRef } from '@gsat/shared';

/**
 * 看最後一則：回覆附的新題目已經作答就是那一題；否則是那一則問的題目；都沒有時是還沒作答的新題目（例如想先要提示）。
 * 換了話題（最後一則和題目無關）就不附。
 */
export function followUpOf(messages: readonly ChatMessage[], answeredOf: (ref: TeachRef) => string | null): ChatAbout | null {
  const last = messages.at(-1);
  if (!last) return null;
  const item = isTeachRef(last.reply?.item_ref) ? last.reply.item_ref : null;
  const choice = item === null ? null : answeredOf(item);
  if (item !== null && choice !== null) return { ref: item, choice };
  if (last.about && isTeachRef(last.about.ref)) return { ref: last.about.ref, choice: last.about.choice ?? answeredOf(last.about.ref) };
  // 單元題：伺服器記著學生選了什麼（多選是 answer），原樣再附一次。
  if (last.about && isTutorRef(last.about.ref)) return last.about;
  return item === null ? null : { ref: item, choice: null };
}
