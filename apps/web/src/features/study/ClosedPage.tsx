/** 還沒開放的那幾頁（上課、讀書計畫、幫我挑、混合練習）：直接打網址時看到的。照實說，並連到現在就能用的地方。 */
import { Link } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { ChevronLeft } from 'lucide-react';
import { APP_NAME } from '../../modules';
import { REVIEW_PATH } from '../tutor/paths';

export function ClosedPage({ title, to, label, children }: { title: string; to: string; label: string; children: string }) {
  return (
    <section>
      <title>{`${title}｜${APP_NAME}`}</title>
      <Link to={REVIEW_PATH} className={btn('link', 'sm', 'no-underline hover:underline lg:mb-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        單元複習
      </Link>
      <h1 className="text-title lg:text-title-lg">{title}還沒開放</h1>
      <p className="mt-2">{children}</p>
      <Link to={to} className={btn('primary', 'lg', 'mt-4')}>
        {label}
      </Link>
    </section>
  );
}
