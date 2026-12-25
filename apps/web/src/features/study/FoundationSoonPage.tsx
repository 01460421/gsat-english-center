/** /foundation：基礎短課還沒開放時的說明（docs/design/one-study.md §6.9）。不含基礎能力的程式，也不轉去別頁假裝有內容。 */
import { Link } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { documentTitle, getPage } from '../../modules';
import { REVIEW_PATH, TODAY_PATH } from '../tutor/paths';

const page = getPage('/foundation');

export default function FoundationSoonPage() {
  return (
    <section className="max-w-3xl lg:max-w-none">
      <title>{documentTitle(page)}</title>
      <h1 className="text-title lg:text-title-lg">{page.title}</h1>
      <p className="mt-2">基礎短課還在準備。先從單元的重點開始：每個單元都有 10 分鐘版。</p>
      <p className={`${buttonRowCls} mt-5`}>
        <Link to={TODAY_PATH} className={btn('primary', 'lg')}>
          今天的複習
        </Link>
        <Link to={REVIEW_PATH} className={btn('secondary', 'lg')}>
          單元複習
        </Link>
      </p>
    </section>
  );
}
