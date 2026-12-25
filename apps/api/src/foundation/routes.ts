/**
 * /api/foundation：基礎能力的進度存到帳號（docs/design/foundation.md §13.3）。
 *
 * 只要登入，不需要核准 AI，也不看 AI 的設定與暫停：這裡沒有任何 AI 呼叫。出題、對答案、排複習都在瀏覽器裡，伺服器只檢查格式與合併。
 * 開關 FOUNDATION_SYNC 只擋寫入：關閉之後仍然可以讀與刪除自己的進度；刪除另外不要求先同意新版條款（個資權利）。
 * 日誌與錯誤訊息都不含內容。
 */
import { FOUNDATION_SYNC_LIMITS, parsePutBody, type FoundationSnapshot } from '@gsat/shared/foundation/engine';
import { Hono } from 'hono';
import { z } from 'zod';
import { readJsonBody } from '../account/validate';
import { sessionUser } from '../assist/gate';
import { requireUser } from '../auth/session';
import { loadConfig } from '../config';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { foundationSyncAccess } from '../features';
import { nowSeconds } from '../time';
import { deleteFoundation, putFoundation, readFoundation } from './repo';

export const foundationRoutes = new Hono<AppEnv>();

foundationRoutes.get('/', requireUser(), async (c) => {
  const user = await sessionUser(c);
  return c.json((await readFoundation(c.env.DB, user.id, nowSeconds())) satisfies FoundationSnapshot);
});

foundationRoutes.put('/', requireUser(), async (c) => {
  const user = await sessionUser(c);
  if (!foundationSyncAccess(loadConfig(c.env), user.role).enabled) throw new ApiError(503, 'not_configured', '基礎能力的進度目前不能存到帳號，這台裝置上的進度不受影響');
  const parsed = parsePutBody(await readJsonBody(c, z.unknown(), FOUNDATION_SYNC_LIMITS.bodyBytes));
  if (!parsed.ok) throw new ApiError(400, 'bad_request', '進度的格式不對，這次沒有存', { field: parsed.reason });
  const out = await putFoundation(c.env.DB, user.id, nowSeconds(), parsed.body);
  if (out.kind === 'epoch') throw new ApiError(409, 'conflict', '帳號裡的進度已經在別的裝置刪除', { reason: 'epoch' });
  if (out.kind === 'busy') throw new ApiError(409, 'conflict', '別的裝置正在存，稍後會再試', { reason: 'busy' });
  if (out.kind === 'full') throw new ApiError(400, 'bad_request', '帳號裡的能力數量超過上限', { reason: 'full' });
  return c.json(out.snapshot satisfies FoundationSnapshot);
});

foundationRoutes.delete('/', requireUser({ allowPendingConsent: true }), async (c) => {
  const user = await sessionUser(c);
  return c.json((await deleteFoundation(c.env.DB, user.id, nowSeconds())) satisfies FoundationSnapshot);
});
