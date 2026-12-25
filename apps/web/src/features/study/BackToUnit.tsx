/**
 * 從單元頁的「歷屆題」點進來的考卷：最上面多一個「回到〈三角〉」。網址帶 ?u=ma/trig，考卷重新整理、交卷之後都還在；
 * 名稱由單元清單對照，讀不到清單就寫「回到剛剛那個單元」。
 */
import { ChevronLeft } from 'lucide-react';
import { Suspense, use } from 'react';
import { Link, useSearchParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { findUnit, loadUnitIndex } from '../../data/units';
import { unitPath } from '../tutor/paths';
import { settled } from './settled';

/** 考題的網址加上從哪個單元來。 */
export function fromUnit(to: string, unit: string): string {
  const [path, hash] = to.split('#') as [string, string?];
  return path.startsWith('/writing/') ? to : `${path}${path.includes('?') ? '&' : '?'}u=${unit}${hash === undefined ? '' : `#${hash}`}`;
}

export function BackToUnit() {
  const m = /^([a-z]{2})\/([a-z0-9_]+)$/.exec(useSearchParams()[0].get('u') ?? '');
  if (!m) return null;
  const line = (name: string) => (
    <Link to={unitPath(m[1]!, m[2]!)} className={btn('link', 'sm', 'mr-4 mb-1 gap-1')}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      回到{name}
    </Link>
  );
  return (
    <Suspense fallback={line('剛剛那個單元')}>
      <Named subject={m[1]!} unit={m[2]!} line={line} />
    </Suspense>
  );
}
function Named({ subject, unit, line }: { subject: string; unit: string; line: (name: string) => React.ReactNode }) {
  const index = use(settled(loadUnitIndex()));
  const found = index && findUnit(index, subject, unit);
  return line(found ? `〈${found.unit.name}〉` : '剛剛那個單元');
}
