/**
 * 學習聊天一輪的處理（docs/design/chat.md §1、§2）。租約、全站暫停、指紋、退還都在 assist/consumer.ts 的 handleAssistMessage，
 * 這裡只有：先前對話 → 呼叫（拒答、截斷、格式不符照 callWithPolicy 退還）→ 後處理 → 結算。
 * 整則回覆被隱藏或過濾時退還（invalid_output，算進每日內容退還上限）；有身心安全疑慮時照樣結算，求助資源才看得到。
 * 結算的語句都以 settle_token 為條件；案例只更新時間與旗標，不動 status、analyses、followups、errors_json。
 */
import { CHAT_LIMITS, CHAT_TURN_TASK, type ChatReplyView } from '@gsat/shared';
import { actionForFailures, callWithPolicy, log, recordFiltered, type Action } from '../ai/callPolicy';
import { FILTER_VERSION, OutputFilter } from '../ai/filter';
import { settleOp } from '../ai/guard';
import { opsEvent } from '../ai/ledger';
import { expiresFrom } from '../assist/repo';
import { opsEventIfSettled, safetyIfSettled, type ZhCtx } from '../assist/subjects/chinese/run';
import { parseJson } from '../submissions/repo';
import { nowSeconds } from '../time';
import { postprocessChat, type ChatPostprocessed } from './output';
import { chatModeOf, chatSubjectOf } from './repo';
import { chatCallInput, type ChatRound } from './requests';
import type { ChatOutput } from './schemas';

export async function runChat(ctx: ZhCtx): Promise<Action> {
  const { db, turn, caseRow, fp, zh, tc, op } = ctx;
  if (turn.input_text === null) return { kind: 'refund', reason: 'internal' };
  const earlier = await db
    .prepare(`SELECT input_text, output_json FROM assist_turns WHERE case_id = ?1 AND user_id = ?2 AND seq < ?3 AND status = 'done' ORDER BY seq DESC LIMIT ?4`)
    .bind(caseRow.id, op.user_id, turn.seq, CHAT_LIMITS.roundsPerThread)
    .all<{ input_text: string | null; output_json: string | null }>();
  const rounds: ChatRound[] = earlier.results.reverse().map((t) => ({ question: t.input_text ?? '', reply: parseJson<ChatReplyView>(t.output_json)?.reply ?? '' }));
  const input = chatCallInput(tc, { subject: chatSubjectOf(caseRow.ref_json), mode: chatModeOf(turn.mode), rounds, question: turn.input_text });
  ctx.callInput = () => input;
  const state: { post: ChatPostprocessed | null; filter: OutputFilter | null; model: string; promptVersion: string } = { post: null, filter: null, model: input.spec.model, promptVersion: '' };
  const result = await callWithPolicy(ctx, input, async (data, _callId, model, promptVersion) => {
    const filter = new OutputFilter();
    const post = postprocessChat(data as ChatOutput, filter, fp, zh);
    if (!post) return 'empty_reply';
    Object.assign(state, { post, filter, model, promptVersion });
    return null;
  });
  if (!result.ok) return actionForFailures([result]);
  const post = state.post!;
  if (post.hidden && post.safety === 'none') {
    if (state.filter) await recordFiltered(ctx, state.filter);
    if (post.meta.d8_hidden > 0) await opsEvent(db, 'assist_d8_output', 'warn', { op_id: op.id, chat: true, fields: post.meta.d8_hidden, refunded: true });
    return { kind: 'refund', reason: 'invalid_output' };
  }
  const nowMs = ctx.now();
  const now = nowSeconds(nowMs);
  const meta = { task: CHAT_TURN_TASK, filter_version: FILTER_VERSION, d8_fp: fp.version, zh_fp: zh.version, rounds: rounds.length, counts: post.meta };
  const settled = await settleOp(db, {
    opId: op.id,
    nowMs,
    extra: (token) => [
      db
        .prepare(
          `UPDATE assist_turns SET status = 'done', output_json = ?1, prompt_version = ?2, served_model = ?3, meta_json = ?4, lease_until = NULL, updated_at = ?5
            WHERE id = ?6 AND user_id = ?7 AND op_id = ?8 AND EXISTS (SELECT 1 FROM ai_ops WHERE id = ?8 AND settle_token = ?9)`,
        )
        .bind(JSON.stringify(post.view), state.promptVersion, state.model, JSON.stringify(meta), now, turn.id, op.user_id, op.id, token),
      db
        .prepare(
          `UPDATE assist_cases SET safety_flag = COALESCE(?1, safety_flag), d8_hidden = CASE WHEN ?2 = 1 THEN 1 ELSE d8_hidden END, updated_at = ?3, expires_at = ?4
            WHERE id = ?5 AND user_id = ?6 AND EXISTS (SELECT 1 FROM ai_ops WHERE id = ?7 AND settle_token = ?8)`,
        )
        .bind(post.safety === 'none' ? null : post.safety, post.meta.d8_hidden > 0 ? 1 : 0, now, expiresFrom(now), caseRow.id, op.user_id, op.id, token),
      ...(post.safety !== 'none' ? [safetyIfSettled(db, op.id, token, post.safety, ctx.userRef)] : []),
      ...(post.meta.d8_hidden > 0 ? [opsEventIfSettled(db, op.id, token, 'assist_d8_output', { op_id: op.id, chat: true, fields: post.meta.d8_hidden })] : []),
    ],
  });
  if (state.filter) await recordFiltered(ctx, state.filter);
  log('ai_settled', { op_id: op.id, task: op.task, settled });
  return { kind: 'done' };
}
