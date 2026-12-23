/** 品牌：圖示＋站名，連回首頁。 */
import { Link } from 'react-router';
import { APP_NAME } from '../../modules';

export function Brand() {
  return (
    <Link to="/" className="flex min-h-11 min-w-0 items-center gap-2.5 text-[1.0625rem] font-extrabold tracking-tight">
      <img src="/icon.svg" alt="" width={28} height={28} className="size-7 shrink-0" />
      <span className="truncate">{APP_NAME}</span>
    </Link>
  );
}
