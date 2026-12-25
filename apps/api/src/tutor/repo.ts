/**
 * 家教進度的讀寫（表 tutor_records，docs/design/tutor.md §8）。每一句都帶 user_id 與 expires_at > 現在。
 *
 * 合併規則和前端的 mergeTutorRecords 相同，而且寫在 SQL 裡：同一筆取 at_ms 較晚的、一樣晚留現在的、不晚於 reset 的不收。
 * 所以兩台裝置同時送、重送、換順序，結果都一樣，不需要鎖。到期從學生動作的時間（at_ms）算起，不是收到的時間：
 * 別的裝置把舊紀錄再傳一次不會延長保存，也不會讓已經過期刪掉的資料回來。
 * 一批用一句 INSERT … SELECT FROM json_each(…)：100 筆只算一次查詢，不分次寫。
 */
import { cleanTutorRecord, TUTOR_LIMITS, TUTOR_RECORD_KINDS, TUTOR_RETENTION_DAYS, TUTOR_TOMBSTONE_DAYS, type TutorRecord } from '@gsat/shared';

/** data_json 的上限（同遷移 0006 的 CHECK）。 */
export const TUTOR_DATA_MAX_CHARS = 65_536;

export const tutorExpiresAt = (r: Pick<TutorRecord, 'kind' | 'at' | 'data'>): number =>
  Math.floor(r.at / 1000) + 86_400 * (r.data === null ? TUTOR_TOMBSTONE_DAYS : TUTOR_RETENTION_DAYS[r.kind]);

interface Row {
  id: number;
  kind: string;
  key: string;
  at_ms: number;
  data_json: string | null;
}

/** 資料庫的一列 → 紀錄；壞掉或舊格式的丟掉（和前端讀 localStorage 同一套檢查）。 */
function toRecord(row: Row): TutorRecord | null {
  try {
    return cleanTutorRecord({ kind: row.kind, key: row.key, at: row.at_ms, data: row.data_json === null ? null : JSON.parse(row.data_json) });
  } catch {
    return null;
  }
}
export const toRecords = (rows: readonly unknown[]): TutorRecord[] => (rows as Row[]).map(toRecord).filter((r) => r !== null);

export async function listTutorRecords(db: D1Database, userId: number, now: number, after: number): Promise<{ records: TutorRecord[]; next: number | null }> {
  const { results } = await db
    .prepare('SELECT id, kind, key, at_ms, data_json FROM tutor_records WHERE user_id = ?1 AND expires_at > ?2 AND id > ?3 ORDER BY id LIMIT ?4')
    .bind(userId, now, after, TUTOR_LIMITS.syncPage + 1)
    .all<Row>();
  const page = results.slice(0, TUTOR_LIMITS.syncPage);
  return { records: toRecords(page), next: results.length > page.length ? page.at(-1)!.id : null };
}

/** 匯出用（和 account/export.ts 的其他查詢放在同一個 batch）。 */
export const exportTutorStatement = (db: D1Database, userId: number, now: number): D1PreparedStatement =>
  db.prepare('SELECT id, kind, key, at_ms, data_json FROM tutor_records WHERE user_id = ?1 AND expires_at > ?2 ORDER BY id').bind(userId, now);

/** 這位學生最近一次刪除全部的時間；沒有是 0。 */
const RESET_AT = `COALESCE((SELECT at_ms FROM tutor_records WHERE user_id = ?1 AND kind = 'reset' AND key = 'me' AND expires_at > ?2), 0)`;

const DELETE_BEFORE_RESET = `DELETE FROM tutor_records WHERE user_id = ?1 AND kind <> 'reset' AND at_ms <= ${RESET_AT}`;

/**
 * ?1 使用者 ?2 現在（秒）?3 紀錄 [{k,y,a,d,x}] ?4 各種類的上限。
 * 上限分兩層：還在用的最多 cap 筆；連同刪掉的記號最多 cap × 2 列（記號只留 30 天，不能反覆新增再刪除把表塞滿）。
 * 同一批裡的新紀錄用累計數算，不會一次超過；最近的先收。
 */
const UPSERT = `INSERT INTO tutor_records (user_id, kind, key, at_ms, data_json, updated_at, expires_at)
WITH incoming AS (
  SELECT json_extract(value, '$.k') AS kind, json_extract(value, '$.y') AS key, json_extract(value, '$.a') AS at_ms,
         json_extract(value, '$.d') AS data_json, json_extract(value, '$.x') AS expires_at
    FROM json_each(?3)
), wanted AS (
  SELECT i.*, (o.id IS NULL) AS new_row, (i.data_json IS NOT NULL AND (o.id IS NULL OR o.data_json IS NULL OR o.expires_at <= ?2)) AS new_live
    FROM incoming i LEFT JOIN tutor_records o ON o.user_id = ?1 AND o.kind = i.kind AND o.key = i.key
   WHERE i.expires_at > ?2
     AND (i.kind = 'reset' OR i.at_ms > ${RESET_AT})
     AND (o.id IS NULL OR o.expires_at <= ?2 OR i.at_ms > o.at_ms)
), ranked AS (
  SELECT w.*, json_extract(?4, '$.' || w.kind) AS cap,
         SUM(w.new_row) OVER (PARTITION BY w.kind ORDER BY w.at_ms DESC, w.key ROWS UNBOUNDED PRECEDING) AS row_no,
         SUM(w.new_live) OVER (PARTITION BY w.kind ORDER BY w.at_ms DESC, w.key ROWS UNBOUNDED PRECEDING) AS live_no
    FROM wanted w
), used AS (
  SELECT kind, COUNT(*) AS total, SUM(data_json IS NOT NULL AND expires_at > ?2) AS live FROM tutor_records WHERE user_id = ?1 GROUP BY kind
)
SELECT ?1, r.kind, r.key, r.at_ms, r.data_json, ?2, r.expires_at
  FROM ranked r LEFT JOIN used u ON u.kind = r.kind
 WHERE (r.new_row = 0 OR COALESCE(u.total, 0) + r.row_no <= r.cap * 2)
   AND (r.new_live = 0 OR COALESCE(u.live, 0) + r.live_no <= r.cap)
ON CONFLICT (user_id, kind, key) DO UPDATE SET at_ms = excluded.at_ms, data_json = excluded.data_json, updated_at = excluded.updated_at, expires_at = excluded.expires_at
 WHERE excluded.at_ms > tutor_records.at_ms OR tutor_records.expires_at <= ?2`;

const CAPS = JSON.stringify(Object.fromEntries(TUTOR_RECORD_KINDS.map((k) => [k, TUTOR_LIMITS.records[k]])));

const upsert = (db: D1Database, userId: number, now: number, records: readonly TutorRecord[]): D1PreparedStatement =>
  db
    .prepare(UPSERT)
    .bind(userId, now, JSON.stringify(records.map((r) => ({ k: r.kind, y: r.key, a: r.at, d: r.data === null ? null : JSON.stringify(r.data), x: tutorExpiresAt(r) }))), CAPS);

export interface PutResult {
  /** 這次上傳的那幾筆現在在伺服器的樣子，另外一定帶 reset（有的話）：前端才知道哪些為什麼不見了。 */
  records: TutorRecord[];
  /** 有還沒過期、也不早於 reset 的紀錄因為筆數到上限沒收。 */
  limited: boolean;
}

/** 寫入一批（已經過 cleanTutorRecord、同一筆只有一個、時間已經修正）。整批在同一個 batch（交易）裡。 */
export async function putTutorRecords(db: D1Database, userId: number, now: number, records: readonly TutorRecord[]): Promise<PutResult> {
  const reset = records.filter((r) => r.kind === 'reset');
  const rest = records.filter((r) => r.kind !== 'reset');
  // 先處理刪除，再放新的：在上限時「移除一筆、加一筆」一次就成功。
  const dead = rest.filter((r) => r.data === null);
  const live = rest.filter((r) => r.data !== null);
  const statements = [
    ...(reset.length > 0 ? [upsert(db, userId, now, reset), db.prepare(DELETE_BEFORE_RESET).bind(userId, now)] : []),
    ...[dead, live].filter((list) => list.length > 0).map((list) => upsert(db, userId, now, list)),
    db
      .prepare(
        `SELECT r.id, r.kind, r.key, r.at_ms, r.data_json FROM tutor_records r
          WHERE r.user_id = ?1 AND r.expires_at > ?2 AND (r.kind = 'reset' OR EXISTS (SELECT 1 FROM json_each(?3) j WHERE json_extract(j.value, '$[0]') = r.kind AND json_extract(j.value, '$[1]') = r.key))
          ORDER BY r.id`,
      )
      .bind(userId, now, JSON.stringify(rest.map((r) => [r.kind, r.key]))),
  ];
  const saved = toRecords((await db.batch(statements)).at(-1)?.results ?? []);
  const byKey = new Map(saved.map((r) => [`${r.kind} ${r.key}`, r]));
  const resetAt = byKey.get('reset me')?.at ?? 0;
  const limited = live.some((r) => r.at > resetAt && tutorExpiresAt(r) > now && (byKey.get(`${r.kind} ${r.key}`)?.at ?? 0) < r.at);
  return { records: saved, limited };
}

/**
 * 刪除全部，留一筆 reset：別的裝置看到就不會把舊的傳回來。reset 的時間不早於已經存的任何一筆
 * （時鐘快幾分鐘的裝置存的時間會比現在晚一點）。
 */
export async function resetTutorRecords(db: D1Database, userId: number, nowMs: number): Promise<TutorRecord[]> {
  const now = Math.floor(nowMs / 1000);
  const expires = tutorExpiresAt({ kind: 'reset', at: nowMs, data: {} });
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO tutor_records (user_id, kind, key, at_ms, data_json, updated_at, expires_at)
         SELECT ?1, 'reset', 'me', MAX(?2, COALESCE((SELECT MAX(at_ms) FROM tutor_records WHERE user_id = ?1), 0)), '{}', ?3, ?4 WHERE true
         ON CONFLICT (user_id, kind, key) DO UPDATE SET at_ms = excluded.at_ms, data_json = excluded.data_json, updated_at = excluded.updated_at, expires_at = excluded.expires_at`,
      )
      .bind(userId, nowMs, now, expires),
    db.prepare(`DELETE FROM tutor_records WHERE user_id = ?1 AND kind <> 'reset'`).bind(userId),
    db.prepare(`SELECT id, kind, key, at_ms, data_json FROM tutor_records WHERE user_id = ?1 AND kind = 'reset' AND expires_at > ?2`).bind(userId, now),
  ]);
  return toRecords(results[2]?.results ?? []);
}

/** 到期清理每次最多刪幾列（ai/housekeeping.ts）。 */
export const TUTOR_PURGE_BATCH = 200;

export async function purgeExpiredTutor(db: D1Database, now: number): Promise<number> {
  const res = await db.prepare('DELETE FROM tutor_records WHERE rowid IN (SELECT rowid FROM tutor_records WHERE expires_at <= ?1 LIMIT ?2)').bind(now, TUTOR_PURGE_BATCH).run();
  return res.meta.changes ?? 0;
}

/** 過期卻還沒刪的列數（後台健康頁）；表還沒建好時是 null。 */
export async function expiredTutorRows(db: D1Database, now: number): Promise<number | null> {
  try {
    return (await db.prepare('SELECT COUNT(*) AS n FROM tutor_records WHERE expires_at <= ?1').bind(now).first<{ n: number }>())?.n ?? 0;
  } catch {
    return null;
  }
}
