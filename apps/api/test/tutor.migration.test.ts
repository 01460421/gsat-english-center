/** 遷移 0006（docs/design/tutor.md §8）：可重跑、刪帳號、約束，以及 §8 寫的合併與清理 SQL 真的能跑。 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CASCADE_TABLES } from '../src/account/delete';
import { createTestD1 } from './helpers/d1';

const SQL = readFileSync(new URL('../migrations/0006_tutor.sql', import.meta.url), 'utf8');
const EXP = 4_000_000_000;
/** §8 的寫入：同一筆取 at_ms 較晚的。 */
const PUT = `INSERT INTO tutor_records (user_id, kind, key, at_ms, data_json, updated_at, expires_at) VALUES (?, 'unit', 'ma/exp_log', ?, ?, 1, ?)
  ON CONFLICT (user_id, kind, key) DO UPDATE SET at_ms = excluded.at_ms, data_json = excluded.data_json, updated_at = excluded.updated_at, expires_at = excluded.expires_at
  WHERE excluded.at_ms > tutor_records.at_ms`;

function setup() {
  const db = createTestD1().sqlite;
  db.exec(`INSERT INTO users (id, public_id, google_sub, email) VALUES (1, 'p1', 'a', 'a@example.com'), (2, 'p2', 'b', 'b@example.com')`);
  for (const u of [1, 2]) db.prepare(PUT).run(u, 5, '{"stage":1}', EXP);
  return db;
}
const rows = (db: ReturnType<typeof setup>) => db.prepare('SELECT user_id, at_ms, data_json FROM tutor_records ORDER BY user_id').all();

describe('0006_tutor.sql', () => {
  it('可以重跑，資料還在', () => {
    const db = setup();
    db.exec(SQL);
    expect(rows(db)).toHaveLength(2);
  });

  it('刪帳號只刪自己的，而且列在刪除的計數清單', () => {
    const db = setup();
    db.exec('DELETE FROM users WHERE id = 1');
    expect(rows(db)).toEqual([{ user_id: 2, at_ms: 5, data_json: '{"stage":1}' }]);
    expect(CASCADE_TABLES).toContain('tutor_records');
  });

  it('較舊或重送的不蓋掉現在的；較新的取代；刪除的記號是 NULL', () => {
    const db = setup();
    db.prepare(PUT).run(1, 4, '{"stage":0}', EXP);
    db.prepare(PUT).run(1, 5, '{"stage":0}', EXP);
    expect(rows(db)[0]).toMatchObject({ at_ms: 5, data_json: '{"stage":1}' });
    db.prepare(PUT).run(1, 6, null, EXP);
    expect(rows(db)[0]).toMatchObject({ at_ms: 6, data_json: null });
    expect(rows(db)[1]).toMatchObject({ at_ms: 5 });
  });

  it('到期清理用分批刪除（rowid）真的刪得到', () => {
    const db = setup();
    db.exec('UPDATE tutor_records SET expires_at = 10 WHERE user_id = 1');
    db.prepare('DELETE FROM tutor_records WHERE rowid IN (SELECT rowid FROM tutor_records WHERE expires_at < ? LIMIT ?)').run(11, 200);
    expect(rows(db)).toMatchObject([{ user_id: 2 }]);
  });

  it('不是 JSON、太長的內容與太長的 key 寫不進去', () => {
    const db = setup();
    expect(() => db.prepare(PUT).run(1, 9, 'x', EXP)).toThrow();
    expect(() => db.prepare(PUT).run(1, 9, JSON.stringify('x'.repeat(65_536)), EXP)).toThrow();
    expect(() => db.prepare('UPDATE tutor_records SET key = ?').run('k'.repeat(101))).toThrow();
  });
});
