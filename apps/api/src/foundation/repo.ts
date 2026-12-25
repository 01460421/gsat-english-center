/**
 * 基礎能力進度的讀寫（表 foundation_skills、foundation_sync；docs/design/foundation.md §13）。每一句都帶 user_id。
 *
 * 合併用和瀏覽器同一支 mergeProgress（誰先誰後、送幾次，結果都一樣），所以是「讀 → 合併 → 有條件地寫」：
 * 寫的條件是 rev 沒變而且 epoch 沒變；沒寫進去就重讀再合併，最多重試 FOUNDATION_SYNC_LIMITS.retries 次。
 * 內容沒有變的列不寫，所以別的裝置重送舊進度不會延長保存。
 */
import type { ProgressRow } from '@gsat/shared/foundation';
import { mergeProgress } from '@gsat/shared/foundation';
import { cleanPrefs, cleanRow, FOUNDATION_SYNC_LIMITS, mergePrefs, type FoundationPrefs, type FoundationPutBody, type FoundationSnapshot } from '@gsat/shared/foundation/engine';

/** 最後一次更新後保存幾天。 */
export const FOUNDATION_RETENTION_DAYS = 400;
const KEEP_SECONDS = FOUNDATION_RETENTION_DAYS * 86_400;

interface SkillRow {
  skill_id: string;
  row_json: string;
  rev: number;
  expires_at: number;
}
interface SyncRow {
  epoch: number;
  prefs_json: string | null;
  updated_at: number;
}

function parse<T>(text: string | null | undefined, clean: (v: unknown) => T | null): T | null {
  if (text === null || text === undefined) return null;
  try {
    return clean(JSON.parse(text));
  } catch {
    return null;
  }
}
const livePrefs = (s: SyncRow | undefined, now: number): FoundationPrefs | null => (s && s.updated_at + KEEP_SECONDS > now ? parse(s.prefs_json, cleanPrefs) : null);

/** 讀全部（或指定的能力）；過期還沒清的不回。 */
function readStatements(db: D1Database, userId: number, ids: readonly string[] | null): [D1PreparedStatement, D1PreparedStatement] {
  return [
    db.prepare('SELECT epoch, prefs_json, updated_at FROM foundation_sync WHERE user_id = ?1').bind(userId),
    ids === null
      ? db.prepare('SELECT skill_id, row_json, rev, expires_at FROM foundation_skills WHERE user_id = ?1 ORDER BY skill_id').bind(userId)
      : db.prepare('SELECT skill_id, row_json, rev, expires_at FROM foundation_skills WHERE user_id = ?1 AND skill_id IN (SELECT value FROM json_each(?2)) ORDER BY skill_id').bind(userId, JSON.stringify(ids)),
  ];
}
const toRows = (list: readonly SkillRow[], now: number): ProgressRow[] =>
  list.filter((r) => r.expires_at > now).map((r) => parse(r.row_json, cleanRow)).filter((r): r is ProgressRow => r !== null);

export async function readFoundation(db: D1Database, userId: number, now: number): Promise<FoundationSnapshot> {
  const [sync, skills] = await db.batch(readStatements(db, userId, null));
  const s = sync?.results[0] as SyncRow | undefined;
  return { epoch: s?.epoch ?? 1, prefs: livePrefs(s, now), rows: toRows((skills?.results ?? []) as SkillRow[], now) };
}

/** 匯出用（和 account/export.ts 的其他查詢放在同一個 batch）。 */
export const exportFoundationStatements = (db: D1Database, userId: number): [D1PreparedStatement, D1PreparedStatement] => readStatements(db, userId, null);
export function toFoundationExport(sync: readonly unknown[], skills: readonly unknown[], now: number): { prefs: FoundationPrefs | null; rows: ProgressRow[] } | null {
  const prefs = livePrefs(sync[0] as SyncRow | undefined, now);
  const rows = toRows(skills as SkillRow[], now);
  return prefs || rows.length > 0 ? { prefs, rows } : null;
}

export type PutOutcome = { kind: 'ok'; snapshot: FoundationSnapshot } | { kind: 'epoch'; epoch: number } | { kind: 'busy' } | { kind: 'full' };

/** epoch 沒變才寫：和 DELETE 同時發生時，舊的進度不會在刪完之後又寫進去。 */
const SAME_EPOCH = '(SELECT epoch FROM foundation_sync WHERE user_id = ?1) = ?2';

/** 合併一批（已經過 parsePutBody）。回這一批的能力合併後的樣子。 */
export async function putFoundation(db: D1Database, userId: number, now: number, body: FoundationPutBody): Promise<PutOutcome> {
  const ids = body.rows.map((r) => r.id);
  await db.prepare('INSERT INTO foundation_sync (user_id, epoch, updated_at) VALUES (?1, 1, ?2) ON CONFLICT (user_id) DO NOTHING').bind(userId, now).run();
  for (let attempt = 0; attempt <= FOUNDATION_SYNC_LIMITS.retries; attempt++) {
    const [syncRes, skillsRes, countRes] = await db.batch([
      ...readStatements(db, userId, ids),
      db.prepare('SELECT COUNT(*) AS n FROM foundation_skills WHERE user_id = ?1').bind(userId),
    ]);
    const sync = syncRes!.results[0] as SyncRow | undefined;
    if (!sync || sync.epoch !== body.epoch) return { kind: 'epoch', epoch: sync?.epoch ?? 1 };
    const have = new Map((skillsRes!.results as SkillRow[]).map((r) => [r.skill_id, r]));
    const total = (countRes!.results[0] as { n: number }).n + ids.filter((id) => !have.has(id)).length;
    if (total > FOUNDATION_SYNC_LIMITS.maxRows) return { kind: 'full' };

    const merged: ProgressRow[] = [];
    const writes: D1PreparedStatement[] = [];
    for (const row of body.rows) {
      const old = have.get(row.id);
      const stored = old && old.expires_at > now ? parse(old.row_json, cleanRow) : null;
      const next = stored ? mergeProgress(stored, row) : row;
      merged.push(next);
      const json = JSON.stringify(next);
      if (stored && json === old!.row_json) continue;
      writes.push(
        old
          ? db
              .prepare(`UPDATE foundation_skills SET row_json = ?5, rev = rev + 1, updated_at = ?6, expires_at = ?7 WHERE user_id = ?1 AND skill_id = ?3 AND rev = ?4 AND ${SAME_EPOCH}`)
              .bind(userId, body.epoch, row.id, old.rev, json, now, now + KEEP_SECONDS)
          : db
              .prepare(
                `INSERT INTO foundation_skills (user_id, skill_id, row_json, rev, updated_at, expires_at)
                 SELECT ?1, ?3, ?4, 1, ?5, ?6 WHERE ${SAME_EPOCH} ON CONFLICT (user_id, skill_id) DO NOTHING`,
              )
              .bind(userId, body.epoch, row.id, json, now, now + KEEP_SECONDS),
      );
    }
    const stored = livePrefs(sync, now);
    const prefs = body.prefs ? (stored ? mergePrefs(stored, body.prefs) : body.prefs) : stored;
    const prefsJson = prefs ? JSON.stringify(prefs) : null;
    if (prefsJson !== null && prefsJson !== sync.prefs_json) {
      writes.push(
        db.prepare('UPDATE foundation_sync SET prefs_json = ?3, updated_at = ?4 WHERE user_id = ?1 AND epoch = ?2 AND prefs_json IS ?5').bind(userId, body.epoch, prefsJson, now, sync.prefs_json),
      );
    }
    if (writes.length === 0) return { kind: 'ok', snapshot: { epoch: body.epoch, prefs, rows: merged } };
    const results = await db.batch(writes);
    if (results.every((r) => (r.meta.changes ?? 0) > 0)) return { kind: 'ok', snapshot: { epoch: body.epoch, prefs, rows: merged } };
  }
  return { kind: 'busy' };
}

/** 刪除全部：epoch 加 1，別的裝置拿舊的 epoch 上傳會被拒絕。 */
export async function deleteFoundation(db: D1Database, userId: number, now: number): Promise<FoundationSnapshot> {
  const [bump] = await db.batch([
    db
      .prepare(
        `INSERT INTO foundation_sync (user_id, epoch, updated_at) VALUES (?1, 2, ?2)
         ON CONFLICT (user_id) DO UPDATE SET epoch = foundation_sync.epoch + 1, prefs_json = NULL, updated_at = excluded.updated_at RETURNING epoch`,
      )
      .bind(userId, now),
    db.prepare('DELETE FROM foundation_skills WHERE user_id = ?1').bind(userId),
  ]);
  return { epoch: (bump!.results[0] as { epoch: number }).epoch, prefs: null, rows: [] };
}

/** 到期清理每次最多處理幾列（ai/housekeeping.ts）。 */
export const FOUNDATION_PURGE_BATCH = 200;

export async function purgeExpiredFoundation(db: D1Database, now: number): Promise<number> {
  const [skills] = await db.batch([
    db
      .prepare('DELETE FROM foundation_skills WHERE (user_id, skill_id) IN (SELECT user_id, skill_id FROM foundation_skills WHERE expires_at <= ?1 LIMIT ?2)')
      .bind(now, FOUNDATION_PURGE_BATCH),
    db
      .prepare('UPDATE foundation_sync SET prefs_json = NULL WHERE user_id IN (SELECT user_id FROM foundation_sync WHERE prefs_json IS NOT NULL AND updated_at <= ?1 LIMIT ?2)')
      .bind(now - KEEP_SECONDS, FOUNDATION_PURGE_BATCH),
  ]);
  return skills?.meta.changes ?? 0;
}
