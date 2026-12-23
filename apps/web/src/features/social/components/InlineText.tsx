/** 題文裡的文字片段：只有底線與粗體（標記的切分在 @gsat/shared 的 parseSocialText，不用 HTML 注入）。 */
import { parseSocialText, type SocialToken } from '@gsat/shared';
import { Fragment } from 'react';

export function TextToken({ token }: { token: Extract<SocialToken, { kind: 'text' }> }) {
  const body = token.bold ? <strong>{token.text}</strong> : token.text;
  return token.underline ? <u className="underline-offset-4">{body}</u> : <>{body}</>;
}

export function InlineText({ text }: { text: string }) {
  return (
    <>
      {parseSocialText(text).map((t, i) => (
        <Fragment key={i}>{t.kind === 'text' ? <TextToken token={t} /> : null}</Fragment>
      ))}
    </>
  );
}
