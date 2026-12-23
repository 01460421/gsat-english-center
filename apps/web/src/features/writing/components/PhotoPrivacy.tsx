/** 拍照上傳的隱私說明與流程（三個作答頁共用；規則在 features/account/policy.ts 隱私權說明第五點）。 */
import { PHOTO_MAX_COUNT } from '@gsat/shared';
import { calloutCls } from '../../../components/ui/Card';

export function PhotoPrivacy({ ocrPoints, gradePoints }: { ocrPoints: number; gradePoints: number }) {
  return (
    <div className={`text-meta ${calloutCls}`}>
      <p className="font-semibold">照片隱私</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        <li>照片先在你的手機上縮小並去除拍攝資訊（EXIF，例如拍攝地點），才上傳。</li>
        <li>照片只用來辨識文字，辨識完成後立即刪除，最長保留 24 小時；不會給管理員看，也不會匯出。</li>
        <li>拍照前請遮住或不要入鏡姓名、學校等個人資料。</li>
      </ul>
      <p className="mt-2 text-muted">
        流程：上傳照片 → AI 辨識文字（{ocrPoints} 點）→ 你逐行確認、修正辨識錯誤 → AI 批改（{gradePoints} 點）。最多 {PHOTO_MAX_COUNT} 張。
      </p>
    </div>
  );
}
