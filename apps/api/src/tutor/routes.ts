/**
 * /api/tutor/records：家教進度存到帳號（docs/design/tutor.md §8）。
 *
 * 只要登入，不需要核准 AI，也不看 AI 的設定與暫停：這裡沒有任何 AI 呼叫。上課、批改、排複習都在瀏覽器裡，伺服器只檢查格式與合併。
 * 開關 TUTOR_SYNC 只擋寫入：關閉之後仍然可以讀與刪除自己的進度（同學習聊天）；刪除另外不要求先同意新版條款（個資權利）。
 * 日誌與錯誤訊息都不含內容、題目代號或鍵。
 */
import { cleanTutorRecord, mergeTutorRecords, TUTOR_CLOCK_SKEW_MS, TUTOR_LIMITS, type TutorRecord, type TutorRecordsResponse } from '@gsat/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { readJsonBody } from '../account/validate';
import { sessionUser } from '../assist/gate';
import { requireUser } from '../auth/session';
import { loadConfig } from '../config';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { tutorSyncAccess } from '../features';
import { nowSeconds } from '../time';
import { listTutorRecords, putTutorRecords, resetTutorRecords, TUTOR_DATA_MAX_CHARS } from './repo';

/** 一次上傳的大小上限。 */
export const TUTOR_BODY_MAX = 256 * 1024;

const putSchema = z.object({ records: z.array(z.unknown()).min(1).max(TUTOR_LIMITS.syncBatch) }).strict();

const badRecord = () => new ApiError(400, 'bad_request', '進度的格式不對，這次沒有存');

/** 檢查、修正時間、同一筆只留較晚的。有一筆不對就整包不收。 */
export function acceptRecords(list: readonly unknown[], nowMs: number): TutorRecord[] {
  const records = list.map((raw) => {
    const r = cleanTutorRecord(raw);
    if (!r || (r.data !== null && JSON.stringify(r.data).length > TUTOR_DATA_MAX_CHARS)) throw badRecord();
    const at = r.at > nowMs + TUTOR_CLOCK_SKEW_MS ? nowMs : r.at;
    // reset 沒有「刪掉」這回事：帶 null 也當成 reset，免得把界線拿掉。
    return (r.kind === 'reset' ? { ...r, at, data: {} } : { ...r, at }) as TutorRecord;
  });
  return mergeTutorRecords([], records);
}

export const tutorRoutes = new Hono<AppEnv>();

tutorRoutes.get('/records', requireUser(), async (c) => {
  const user = await sessionUser(c);
  const cursor = c.req.query('cursor') ?? '0';
  if (!/^\d{1,15}$/.test(cursor)) throw new ApiError(400, 'bad_request', '分頁的位置不對');
  const { records, next } = await listTutorRecords(c.env.DB, user.id, nowSeconds(), Number(cursor));
  return c.json({ records, next_cursor: next === null ? null : String(next) } satisfies TutorRecordsResponse);
});

tutorRoutes.put('/records', requireUser(), async (c) => {
  const user = await sessionUser(c);
  if (!tutorSyncAccess(loadConfig(c.env), user.role).enabled) throw new ApiError(503, 'not_configured', '家教進度目前不能存到帳號，這台裝置上的進度不受影響');
  const body = await readJsonBody(c, putSchema, TUTOR_BODY_MAX);
  const nowMs = Date.now();
  const { records, limited } = await putTutorRecords(c.env.DB, user.id, nowSeconds(nowMs), acceptRecords(body.records, nowMs));
  if (limited) {
    throw new ApiError(429, 'assist_limit', '帳號裡的家教進度已經到上限，超過的沒有存進帳號，其他的已經存好。這台裝置上的進度不受影響', { reason: 'tutor_records' });
  }
  return c.json({ records, next_cursor: null } satisfies TutorRecordsResponse);
});

tutorRoutes.delete('/records', requireUser({ allowPendingConsent: true }), async (c) => {
  const user = await sessionUser(c);
  const records = await resetTutorRecords(c.env.DB, user.id, Date.now());
  return c.json({ records, next_cursor: null } satisfies TutorRecordsResponse);
});
