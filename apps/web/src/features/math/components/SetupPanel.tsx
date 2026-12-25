/** 開始畫面的「選擇作答方式」（數學、社會的卷子頁共用）：練習模式或考試模式（可以改時間）。 */
import { useId, useState } from 'react';
import { btn } from '../../../components/ui/buttons';
import { Section } from '../../../components/ui/Card';
import { Check, choiceListCls } from '../../../components/ui/Check';
import { hintCls, labelCls, numberFieldCls } from '../../../components/ui/fields';
import type { AttemptMode } from '../../exams/attempt';

export function SetupPanel({
  timeMinutes,
  hints,
  onStart,
}: {
  timeMinutes: number;
  hints: Record<AttemptMode, string>;
  onStart: (mode: AttemptMode, limitSec: number | null) => void;
}) {
  const name = useId();
  const minutesId = useId();
  const [mode, setMode] = useState<AttemptMode>('practice');
  const [minutes, setMinutes] = useState(String(timeMinutes));
  const parsed = Number(minutes);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= 300;
  const options: { value: AttemptMode; label: string; hint: string }[] = [
    { value: 'practice', label: '練習模式', hint: hints.practice },
    { value: 'exam', label: '考試模式', hint: hints.exam },
  ];
  return (
    <Section title="選擇作答方式">
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === 'exam' && !valid) return;
          onStart(mode, mode === 'exam' ? parsed * 60 : null);
        }}
      >
        <fieldset>
          <legend className="sr-only">作答方式</legend>
          <div className={`${choiceListCls} max-w-xl lg:max-w-none`}>
            {options.map((opt) => (
              <Check
                key={opt.value}
                type="radio"
                card
                name={name}
                value={opt.value}
                checked={mode === opt.value}
                onChange={() => setMode(opt.value)}
                label={<span className="font-semibold">{opt.label}</span>}
                description={opt.hint}
              />
            ))}
          </div>
        </fieldset>
        {mode === 'exam' && (
          <div>
            <label htmlFor={minutesId} className={labelCls}>
              作答時間（分鐘）
            </label>
            <input
              id={minutesId}
              type="number"
              inputMode="numeric"
              min={1}
              max={300}
              value={minutes}
              onChange={(e) => setMinutes(e.currentTarget.value)}
              aria-invalid={!valid}
              aria-describedby={`${minutesId}-h`}
              className={numberFieldCls}
            />
            <p id={`${minutesId}-h`} className={valid ? hintCls : 'mt-1.5 text-meta text-bad'}>
              {valid ? `題本規定 ${timeMinutes} 分鐘。` : '請輸入 1 到 300 之間的整數。'}
            </p>
          </div>
        )}
        <button type="submit" className={btn('primary', 'lg', 'w-full sm:w-auto')}>
          開始作答
        </button>
        <p className="text-meta text-muted">作答進度自動存在這台裝置的瀏覽器：關掉頁面再回來可以接著寫（計時在離開頁面時暫停），也可以隨時清除重來。</p>
      </form>
    </Section>
  );
}
