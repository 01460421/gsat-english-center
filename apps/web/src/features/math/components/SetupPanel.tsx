/** 開始畫面的「選擇作答方式」（數學、社會的卷子頁共用）：練習模式或考試模式（可以改時間）。 */
import { useId, useState } from 'react';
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
    <section aria-labelledby={`${name}-t`} className="rounded-2xl border border-line bg-surface p-5 lg:p-6">
      <h2 id={`${name}-t`} className="text-lg font-semibold">
        選擇作答方式
      </h2>
      <form
        className="mt-3 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === 'exam' && !valid) return;
          onStart(mode, mode === 'exam' ? parsed * 60 : null);
        }}
      >
        <fieldset>
          <legend className="sr-only">作答方式</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {options.map((opt) => (
              <label key={opt.value} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
                <input type="radio" name={name} value={opt.value} checked={mode === opt.value} onChange={() => setMode(opt.value)} className="mt-1.5 accent-[var(--primary)]" />
                <span>
                  <span className="block font-medium">{opt.label}</span>
                  <span className="block text-sm text-muted">{opt.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {mode === 'exam' && (
          <div>
            <label htmlFor={minutesId} className="block text-sm font-medium">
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
              className="mt-1 min-h-11 w-28 rounded-lg border border-line bg-bg px-3 py-2"
            />
            <p id={`${minutesId}-h`} className={`mt-1 text-xs ${valid ? 'text-muted' : 'text-bad'}`}>
              {valid ? `題本規定 ${timeMinutes} 分鐘。` : '請輸入 1 到 300 之間的整數。'}
            </p>
          </div>
        )}
        <button type="submit" className="min-h-11 rounded-full bg-primary px-5 py-2 font-semibold text-on-primary">
          開始作答
        </button>
        <p className="text-sm text-muted">作答進度自動存在這台裝置的瀏覽器：關掉頁面再回來可以接著寫（計時在離開頁面時暫停），也可以隨時清除重來。</p>
      </form>
    </section>
  );
}
