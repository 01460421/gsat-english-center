/** 登入同步的 API 形狀（docs/design/foundation.md §13.3）。瀏覽器與 Worker 共用。 */
import type { ProgressRow } from '../progress';
import { cleanPrefs, cleanRow, type FoundationPrefs } from './rows';

/** rowBytes 同遷移 0007 的 CHECK：16 筆作答加 80 題固定題最多約 5 KB。maxRows：一個帳號最多幾個能力。 */
export const FOUNDATION_SYNC_LIMITS = { rows: 60, bodyBytes: 256 * 1024, rowBytes: 8192, prefsBytes: 1024, retries: 3, maxRows: 400 } as const;

/** GET /api/foundation 與 PUT 的回應。epoch 每刪一次加 1；舊的 epoch 送上來會得到 409。 */
export interface FoundationSnapshot {
  epoch: number;
  prefs: FoundationPrefs | null;
  rows: ProgressRow[];
}
export interface FoundationPutBody {
  epoch: number;
  prefs?: FoundationPrefs | null;
  rows: ProgressRow[];
}
const isEpoch = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1;
/** 讀伺服器回應：壞的列略過。整體形狀不對回 null。 */
export function cleanSnapshot(v: unknown): FoundationSnapshot | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (!isEpoch(o['epoch']) || !Array.isArray(o['rows'])) return null;
  return { epoch: o['epoch'], prefs: cleanPrefs(o['prefs']), rows: o['rows'].map(cleanRow).filter((r): r is ProgressRow => r !== null) };
}
/** 讀請求：只要有一列不對就整個拒絕（回第幾列），不默默丟資料。 */
export function parsePutBody(v: unknown): { ok: true; body: FoundationPutBody } | { ok: false; reason: string } {
  if (typeof v !== 'object' || v === null) return { ok: false, reason: 'body' };
  const o = v as Record<string, unknown>;
  if (!isEpoch(o['epoch'])) return { ok: false, reason: 'epoch' };
  if (!Array.isArray(o['rows']) || o['rows'].length > FOUNDATION_SYNC_LIMITS.rows) return { ok: false, reason: 'rows' };
  const rows: ProgressRow[] = [];
  for (const [i, r] of o['rows'].entries()) {
    const row = cleanRow(r);
    if (!row) return { ok: false, reason: `rows[${i}]` };
    rows.push(row);
  }
  if (new Set(rows.map((r) => r.id)).size !== rows.length) return { ok: false, reason: 'duplicate' };
  const prefs = o['prefs'] === undefined || o['prefs'] === null ? null : cleanPrefs(o['prefs']);
  if (o['prefs'] && !prefs) return { ok: false, reason: 'prefs' };
  return { ok: true, body: { epoch: o['epoch'], prefs, rows } };
}
