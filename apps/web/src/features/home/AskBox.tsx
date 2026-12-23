/**
 * 首頁的提問框（docs/design/chat.md §3）：送出或按範例問題後帶著文字到 /chat（路由狀態 chatText），這裡不呼叫任何 API。
 * 範例都是聊天頁用本站資料就能回答的問題（查單字、找練習），沒登入也有用。
 * 手機上範例只占一列、捲到螢幕邊緣，第三個會露出一截，看得出還有。
 * 跟著首頁打包進主程式：只用 react-router 與共用樣式。
 */
import { CHAT_LIMITS } from '@gsat/shared';
import { ArrowUp } from 'lucide-react';
import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { fieldCls, labelCls } from '../../components/ui/fields';
import { chipCls, chipRowCls } from '../../components/ui/Tabs';

export const ASK_EXAMPLES = ['abandon 的意思？', '哪裡可以練閱讀測驗？', '哪裡可以複習單字？', '我想做歷屆試題'] as const;

export function AskBox() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const ask = (question: string) => navigate('/chat', { state: { chatText: question } });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const question = text.trim();
    if (question) ask(question);
    else inputRef.current?.focus();
  };

  // 中文輸入法選字中的 Enter 不送出（Safari 在選字結束後才發 keydown，這時只剩 keyCode 229 認得出來）。
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
  };

  return (
    <form onSubmit={submit} className="max-w-3xl">
      <label htmlFor="home-ask" className={labelCls}>
        查單字，或問想練的題型在哪裡
      </label>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          id="home-ask"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          maxLength={CHAT_LIMITS.messageMaxChars}
          autoComplete="off"
          enterKeyHint="send"
          placeholder="輸入問題或英文單字"
          className={fieldCls}
        />
        <button type="submit" aria-label="送出問題" className={btn('primary', 'icon', 'self-center')}>
          <ArrowUp aria-hidden="true" className="size-5" />
        </button>
      </div>
      <div role="group" aria-label="範例問題" className={`-mx-4 mt-2 px-4 lg:mx-0 lg:px-0 ${chipRowCls}`}>
        {ASK_EXAMPLES.map((question) => (
          <button key={question} type="button" onClick={() => ask(question)} className={chipCls(false)}>
            {question}
          </button>
        ))}
      </div>
    </form>
  );
}
