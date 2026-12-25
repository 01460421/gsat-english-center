/** 歷屆試題各科首頁連到單元複習的一段。只有連結，不載入單元資料。 */
import { Row, Rows } from '../../components/ui/Card';

export function UnitReviewLinks({ subjects }: { subjects: readonly { code: string; name: string }[] }) {
  return (
    <Rows>
      {subjects.map((s) => (
        <Row key={s.code} to={`/review?s=${s.code}`} title={`${s.name}單元複習`} note="重點、例題和本站編寫的練習題，每個單元都有 10 分鐘版。" />
      ))}
    </Rows>
  );
}
