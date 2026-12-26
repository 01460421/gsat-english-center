import { BookOpenText } from 'lucide-react';
import { btn } from '../../../components/ui/buttons';

/** 手機的「看選文」「看原文」：黏在題目區下緣，題組看完就停在原處。 */
export function PassageButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <div className="pointer-events-none sticky bottom-[calc(var(--bottom-nav-h)+0.75rem)] z-[5] flex justify-end pb-1 lg:hidden">
      <button type="button" aria-haspopup="dialog" onClick={onClick} className={btn('secondary', 'md', 'pointer-events-auto shadow-(--shadow-pop)')}>
        <BookOpenText aria-hidden="true" className="size-4" />
        {label}
      </button>
    </div>
  );
}
