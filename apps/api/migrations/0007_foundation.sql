-- 0007_foundation.sql：基礎能力的進度同步（docs/design/foundation.md §13.3）。接在家教的 0006 之後，兩張表互不相關，先後套用都可以。
--
-- 為什麼要這次遷移：基礎能力的進度平常只在學生的瀏覽器；學生自己按「把進度存到帳號」後才存到這裡，換裝置能接著用。
-- 只加兩張表，不改任何既有表與 CHECK。
--   foundation_skills：一個能力一列。row_json 是 ProgressRow（狀態、最近 16 次作答的題目代號與對錯、做過的固定題、日期），沒有題目文字，
--     也沒有學生打的字（寫入前用 cleanRow 重新組過）。rev 給條件更新用：兩台裝置同時送時，後到的重讀、合併再寫。
--   foundation_sync：一個使用者一列。epoch 每刪除一次加 1，舊 epoch 的上傳不收，刪掉的不會被別的裝置傳回來。
-- user_id ON DELETE CASCADE；每一句查詢都帶 user_id（IDOR）。內容不進日誌、ops_events 與後台。
-- 保存：能力與偏好都是最後一次更新後 400 天；清理接在 housekeeping（沒有 Cron）。epoch 留到刪帳號，只是一個數字。
-- WITHOUT ROWID：主鍵就是查詢鍵；分批刪除用主鍵，不用 rowid。
-- 退版：舊版 Worker 不讀這兩張表，留著不影響；不需要反向遷移。
-- 注意：建表、建索引一律 IF NOT EXISTS，整支檔案可以重跑；不寫 PRAGMA 與 BEGIN／COMMIT（同 0001 的慣例）。

CREATE TABLE IF NOT EXISTS foundation_skills (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- 使用者
  skill_id   TEXT NOT NULL CHECK (length(skill_id) BETWEEN 5 AND 32),  -- 能力代號（f.math.linear-eq）
  row_json   TEXT NOT NULL CHECK (json_valid(row_json) AND length(row_json) <= 8192),  -- ProgressRow
  rev        INTEGER NOT NULL DEFAULT 1,  -- 每寫一次加 1
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),  -- 伺服器收到的時間
  expires_at INTEGER NOT NULL,  -- updated_at + 400 天
  PRIMARY KEY (user_id, skill_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_foundation_skills_expire ON foundation_skills(expires_at);

CREATE TABLE IF NOT EXISTS foundation_sync (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,  -- 使用者
  epoch      INTEGER NOT NULL DEFAULT 1,  -- 刪除全部的次數＋1
  prefs_json TEXT CHECK (prefs_json IS NULL OR (json_valid(prefs_json) AND length(prefs_json) <= 1024)),  -- FoundationPrefs
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())  -- 偏好最後一次更新，或刪除全部的時間
) STRICT;
CREATE INDEX IF NOT EXISTS idx_foundation_sync_prefs ON foundation_sync(updated_at) WHERE prefs_json IS NOT NULL;
