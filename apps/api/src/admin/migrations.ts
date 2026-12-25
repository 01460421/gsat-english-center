/**
 * Worker 打包時「應該已經套用」的遷移檔（/api/admin/health 和 d1_migrations 比對）。負責：後端登入 A1。
 *
 * Worker 讀不到 migrations/ 目錄，所以檔名寫在這裡；test/admin.test.ts 會比對這份清單和 migrations/*.sql，
 * **新增遷移檔時要把檔名加進來**（測試會提醒）。順序和 wrangler 一樣依檔名排序。
 */
export const EXPECTED_MIGRATIONS: readonly string[] = [
  '0001_init.sql',
  '0002_ai_photo_temp.sql',
  '0003_custom_essay_prompts.sql',
  // 學習助手的四張表（docs/design/learning-assistant.md §4.6）。
  '0004_learning_assistant.sql',
  // 作文範文的一張表（docs/design/model-essays.md §6.1）。
  '0005_essay_exemplars.sql',
  // AI 家教進度的一張表（docs/design/tutor.md §8）。
  '0006_tutor.sql',
  // 基礎能力進度的兩張表（docs/design/foundation.md §13.3）。
  '0007_foundation.sql',
];
