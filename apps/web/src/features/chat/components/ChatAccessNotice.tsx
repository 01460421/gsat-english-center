/** 不能請 AI 講解的原因與下一步。文案寫聊天能做什麼，判斷沿用 lib/access.ts。 */
import { AI_ERROR_MESSAGES, CHAT_LIMITS } from '@gsat/shared';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { loginHref } from '../../../lib/api';
import { welcomeHref } from '../../account/ui';
import { Notice } from '../../writing/components/ui';
import { AI_PAUSED_MESSAGE, formatResetTime } from '../../writing/lib/errors';
import { CHAT_POINTS, type ChatAccess } from '../lib/access';

const linkCls = 'inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2';

function content(access: ChatAccess, here: string): ReactNode {
  switch (access.state) {
    case 'loading':
    case 'ready':
      return null;
    case 'off':
    case 'closed':
      return <p>AI 講解還沒有開放。現在可以查單字，或問「哪裡可以練閱讀測驗」。</p>;
    case 'signed_out':
      return (
        <>
          <p>這個問題要請 AI 講解。請先登入，再申請使用 AI；你打的字會留在這台裝置。</p>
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
          <p>這個問題要請 AI 講解，使用前要先申請並通過核准。</p>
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
    case 'no_points': {
      const when = formatResetTime(access.resetsAt);
      return (
        <p>
          {access.period === 'day' ? '今天' : '這個月'}的點數不夠一次 AI 講解（{CHAT_POINTS} 點）{when ? `，${when}（台灣時間）重置` : ''}。
        </p>
      );
    }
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

export function ChatAccessNotice({ access }: { access: ChatAccess }) {
  const location = useLocation();
  const body = content(access, location.pathname);
  return body && <Notice tone={access.state === 'paused' || access.state === 'no_points' ? 'warn' : 'info'}>{body}</Notice>;
}
