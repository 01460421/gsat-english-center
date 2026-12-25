/** 不能請 AI 講解的原因與下一步。文案寫聊天能做什麼，判斷沿用 lib/access.ts。 */
import { AI_ERROR_MESSAGES, CHAT_LIMITS } from '@gsat/shared';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { btn } from '../../../components/ui/buttons';
import { loginHref } from '../../../lib/api';
import { welcomeHref } from '../../account/ui';
import { Notice } from '../../writing/components/ui';
import { AI_PAUSED_MESSAGE } from '../../writing/lib/errors';
import type { ChatAccess } from '../lib/access';

const linkCls = btn('link', 'md');

function content(access: ChatAccess, here: string, what: string): ReactNode {
  switch (access.state) {
    case 'loading':
    case 'ready':
      return null;
    case 'off':
    case 'closed':
      return <p>AI 講解目前沒有開放。現在可以查單字，或問「哪裡可以練物理」。</p>;
    case 'signed_out':
      return (
        <>
          <p>{what}要請 AI 講解。請先登入，再申請使用 AI；{what === '這一題' ? '題目' : '你打的字'}會留在這台裝置。</p>
          <a href={loginHref(here)} className={linkCls}>
            用 Google 登入
          </a>
        </>
      );
    case 'account_suspended':
      return <p>你的帳號已停權，暫時不能請 AI 講解。</p>;
    case 'consent':
      return (
        <>
          <p>{AI_ERROR_MESSAGES.consent_required}。</p>
          <Link to={welcomeHref(here)} className={linkCls}>
            前往同意
          </Link>
        </>
      );
    case 'apply':
      if (access.aiStatus === 'pending') return <p>你的 AI 使用申請還在審核，核准後就能請 AI 講解。</p>;
      if (access.aiStatus === 'waitlist') return <p>目前名額已滿，你在候補名單上；有名額時會通知你。</p>;
      if (access.aiStatus === 'suspended') return <p>你的 AI 使用權限已停用；之前的對話仍然可以看與刪除。</p>;
      return (
        <>
          <p>{what}要請 AI 講解，使用前要先申請並通過核准。</p>
          <Link to="/ai/apply" className={linkCls}>
            申請使用 AI
          </Link>
        </>
      );
    case 'ai_consent':
      return (
        <>
          <p>AI 資料處理說明已經更新，重新同意後才能請 AI 講解。</p>
          <Link to="/ai/apply" className={linkCls}>
            前往重新同意
          </Link>
        </>
      );
    case 'paused':
      return <p>{AI_PAUSED_MESSAGE}。</p>;
    case 'quota':
      return access.period === 'day' ? <p>今天的聊天額度用完了，明天再來；查單字和找練習照常。</p> : <p>這個月的聊天額度用完了，下個月再來；查單字和找練習照常。</p>;
    case 'full':
      return (
        <>
          <p>這段對話已經問了 {CHAT_LIMITS.roundsPerThread} 輪，請開新對話繼續問。</p>
          <Link to="/chat" className={linkCls}>
            開新對話
          </Link>
        </>
      );
  }
}

/** about：帶著一題進來，句子說「這一題」。 */
export function ChatAccessNotice({ access, about = false }: { access: ChatAccess; about?: boolean }) {
  const location = useLocation();
  const body = content(access, location.pathname, about ? '這一題' : '這個問題');
  return body && <Notice tone={access.state === 'paused' || access.state === 'quota' ? 'warn' : 'info'}>{body}</Notice>;
}
