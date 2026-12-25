-- 0006_tutor.sql：AI 家教的進度同步（docs/design/tutor.md §8）。
--
-- 為什麼要這次遷移：單元課、複習、讀書計畫平常存在學生的瀏覽器；學生自己打開同步後，才存到帳號，換裝置能接著用。
-- 只加一張表，不改任何既有表與 CHECK。一筆進度一列：
--   kind lesson＝一個單元最近的一堂課；item＝做錯要再出的一題；unit＝單元的隔天確認；plan＝讀書計畫；prefs＝考試日與目標等選項；
--   reset＝學生刪除帳號裡的進度（at_ms 以前的舊紀錄不再接受）。
-- data_json 只有題目代號、作答代號、對錯、日期與選項，不存題目文字，也不存學生打的字（寫入前用 cleanTutorRecord 重新組過）。
-- 合併規則：同一筆取 at_ms（學生動作的時間）較晚的，所以重送、換順序都沒有影響，不需要樂觀鎖。
-- user_id ON DELETE CASCADE；每一句查詢都帶 user_id（IDOR）與 expires_at。內容不進日誌、ops_events 與後台。
-- kind 會增加，不設 CHECK。保存天數見 TUTOR_RETENTION_DAYS；清理接在 housekeeping（沒有 Cron）。
-- 有 id 而不用 WITHOUT ROWID：housekeeping 的分批刪除靠 rowid。
-- 退版：舊版 Worker 不讀這張表，留著不影響；不需要反向遷移。
-- 注意：建表、建索引一律 IF NOT EXISTS，整支檔案可以重跑；不寫 PRAGMA 與 BEGIN／COMMIT（同 0001 的慣例）。

CREATE TABLE IF NOT EXISTS tutor_records (
  id         INTEGER PRIMARY KEY,  -- 分頁游標
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- 使用者
  kind       TEXT NOT NULL,  -- TutorRecordKind
  key        TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 100),  -- 科目/單元、題目代號，或 me
  at_ms      INTEGER NOT NULL,  -- 學生動作的時間（毫秒）；伺服器擋掉未來的時間
  data_json  TEXT CHECK (data_json IS NULL OR (json_valid(data_json) AND length(data_json) <= 65536)),  -- TutorRecordData；NULL＝刪掉了
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),  -- 伺服器收到的時間
  expires_at INTEGER NOT NULL,  -- at_ms + 保存天數（別的裝置重送舊紀錄不會延長）
  UNIQUE (user_id, kind, key)
) STRICT;
CREATE INDEX IF NOT EXISTS idx_tutor_records_expire ON tutor_records(expires_at);
