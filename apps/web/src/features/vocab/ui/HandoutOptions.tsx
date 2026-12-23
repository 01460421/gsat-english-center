/**
 * 講義頁的「選項」（docs/design/vocab-handout.md §5.4）：常用的直接顯示，其餘收在「更多選項」（<details>）。
 * 只顯示目前類型用得到的選項（例如背誦版沒有欄數、測驗卷才有拼字與英選中）。句意填空不能關。
 */
import type { ReactNode } from 'react';
import { useId } from 'react';
import type { VocabHandoutKind } from '../../pdf/vocabTypes';
import { SORT_LABELS } from '../handout/labels';
import { CLOZE_COUNTS, HANDOUT_LIMITS, type HandoutOptions as Options } from '../handout/options';
import { HandoutSelect } from './HandoutSourcePicker';
import { sectionTitleCls } from './styles';
import { Check } from '../../../components/ui/Check';
import { Disclosure } from '../../../components/ui/Disclosure';

/** 勾選項：hint 是停用的原因。 */
function Option({ label, checked, onChange, disabled, hint }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; hint?: string }) {
  return <Check label={label} description={hint} checked={checked} disabled={disabled} onChange={(e) => onChange(e.currentTarget.checked)} />;
}

export function HandoutOptions({
  kind,
  options,
  onChange,
  disabled,
}: {
  kind: VocabHandoutKind;
  options: Options;
  onChange: (patch: Partial<Options>) => void;
  disabled?: boolean;
}) {
  const hideName = useId();
  const notes = kind === 'notes';
  const words = notes || kind === 'recite';
  const set =
    <K extends keyof Options>(key: K) =>
    (value: Options[K]) =>
      onChange({ [key]: value } as Partial<Options>);
  return (
    <fieldset className="min-w-0 space-y-2" disabled={disabled}>
      <legend className={sectionTitleCls}>選項</legend>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {notes && (
          <Option
            label="附例句"
            checked={options.examples && options.columns === 1}
            disabled={options.columns === 2}
            onChange={set('examples')}
            {...(options.columns === 2 ? { hint: '兩欄排版不印例句' } : {})}
          />
        )}
        {words && <Option label="附音標（IPA）" checked={options.ipa} onChange={set('ipa')} />}
        <Option label="句意填空：空格前印首字母" checked={options.firstLetter} onChange={set('firstLetter')} />
        <Option label="句意填空：顯示字母數" checked={options.letterCount} onChange={set('letterCount')} />
        <Option label="附答案（放在最後，另起一頁可拆下）" checked={options.answerKey} onChange={set('answerKey')} />
      </div>
      {kind === 'recite' && (
        <fieldset className="min-w-0">
          <legend className="text-meta text-muted">對折後遮住哪一邊</legend>
          <div className="flex flex-wrap gap-x-5">
            {(['zh', 'en'] as const).map((side) => (
              <Check
                key={side}
                type="radio"
                name={hideName}
                checked={options.hide === side}
                onChange={() => onChange({ hide: side })}
                label={side === 'zh' ? '遮中文（看英文想意思）' : '遮英文（看中文想單字）'}
              />
            ))}
          </div>
        </fieldset>
      )}
      <Disclosure summary="更多選項" variant="inline">
        <div className="space-y-4 pt-1">
          {notes && (
            <div className="grid gap-3 sm:grid-cols-2">
              <HandoutSelect
                label="欄數"
                value={options.columns}
                options={[
                  { value: 1, label: '一欄（附例句）' },
                  { value: 2, label: '兩欄（不附例句，較省紙）' },
                ]}
                onChange={set('columns')}
              />
              <HandoutSelect
                label="釋義"
                value={options.fullSenses ? 'full' : 'short'}
                options={[
                  { value: 'short', label: '精簡（每行前 3 個義項）' },
                  { value: 'full', label: '完整' },
                ]}
                onChange={(v) => onChange({ fullSenses: v === 'full' })}
              />
            </div>
          )}
          {words && (
            <div className="sm:max-w-xs">
              <HandoutSelect
                label="排序"
                value={options.sort}
                options={(['alpha', 'exam', 'source'] as const).map((value) => ({ value, label: SORT_LABELS[value] }))}
                onChange={set('sort')}
              />
            </div>
          )}
          <div className="grid gap-x-4 sm:grid-cols-2">
            {notes && <Option label="附不規則變化" checked={options.forms} onChange={set('forms')} />}
            {notes && <Option label="附同詞族" checked={options.family} onChange={set('family')} />}
            {notes && <Option label="附同義、反義詞（只列詞彙表內的字）" checked={options.synonyms} onChange={set('synonyms')} />}
            <Option label="句意填空：附中文翻譯當提示" checked={options.clozeZh} onChange={set('clozeZh')} />
            {kind === 'quiz' && <Option label="測驗卷：中翻英拼字（只出 Level 1–4）" checked={options.quizSpelling} onChange={set('quizSpelling')} />}
            {kind === 'quiz' && <Option label="測驗卷：英選中" checked={options.quizChoice} onChange={set('quizChoice')} />}
            <Option label="答案附詳解（整句、原形與翻譯）" checked={options.keyDetails} disabled={!options.answerKey} onChange={set('keyDetails')} />
            <Option label="班級、座號、姓名欄" checked={options.nameFields} onChange={set('nameFields')} />
            <Option label="雙面列印（每段從單數頁開始）" checked={options.duplex} onChange={set('duplex')} />
          </div>
          <div className="sm:max-w-xs">
            <HandoutSelect
              label="句意填空題數"
              value={options.clozeCount}
              options={CLOZE_COUNTS.map((value) => ({ value, label: value === 'all' ? `全部（最多 ${HANDOUT_LIMITS.cloze} 題）` : `${value} 題` }))}
              onChange={set('clozeCount')}
            />
          </div>
          <p className="text-meta text-muted">紙張：A4 直式（可以在印表機縮放成 B4）。</p>
        </div>
      </Disclosure>
    </fieldset>
  );
}
