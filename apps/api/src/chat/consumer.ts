/**
 * 學習聊天一輪的處理（docs/design/chat.md §1、§2）。租約、全站暫停、指紋、退還都在 assist/consumer.ts 的 handleAssistMessage，
 * 這裡只有：付費次數（attempts.ts，跨投遞累計）→ 先前對話 → 呼叫（拒答、截斷、格式不符照 callWithPolicy 退還）→ 後處理 → 結算。
 * 整則回覆被隱藏或過濾時退還（invalid_output，算進每日內容退還上限）；有身心安全疑慮時照樣結算，求助資源才看得到。
 * 站內資料（docs/design/chat-teaching.md）在這裡、每次投遞各讀一次（prepareTeach；種子是這一輪的 id，資料沒變就挑到同樣的題目）：
 *   - 同一個結果既放進請求、也用來檢查 item_ref，所以能附的一定是模型這次看到的候選；截斷或格式不符在同一次投遞裡重試時沿用同一份。
 *     Queue 重送會重讀：上一次讀不到、這次讀得到時就有題目，不會被一次故障鎖成沒有資料。
 *   - 讀不到站內資料照常回答；但學生附的那一題（about）讀不到就不呼叫模型，交給 Queue 重送，用完以 internal 退還。
 *   - 結算時 meta_json 留 about 與給模型看過的代號，錯題次數（weak）丟掉；題目文字從來不存。
 *   - 單元題（docs/design/tutor.md §9）只給那一題，不挑候選。
 * 結算的語句都以 settle_token 為條件；案例只更新時間與旗標，不動 status、analyses、followups、errors_json。
 */
import { CHAT_LIMITS, CHAT_TURN_TASK, type ChatReplyView } from '@gsat/shared';
import { actionForFailures, callWithPolicy, log, recordFiltered, type Action } from '../ai/callPolicy';
import { FILTER_VERSION, OutputFilter } from '../ai/filter';
import { settleOp, siteLimitsFor } from '../ai/guard';
import { opsEvent } from '../ai/ledger';
import { createSiteData } from '../assist/siteData';
import { expiresFrom } from '../assist/repo';
import { opsEventIfSettled, safetyIfSettled, type ZhCtx } from '../assist/subjects/chinese/run';
import { loadConfig } from '../config';
import { parseJson } from '../submissions/repo';
import { nowSeconds } from '../time';
import { alertChatMonth, alertHeavyChatUser, chatPaidAttempts } from './attempts';
import { postprocessChat, type ChatPostprocessed } from './output';
import { aboutOf, chatModeOf, chatSubjectOf, promptOf, weakOf } from './repo';
import { chatCallInput, chatInputTokens, type ChatRound } from './requests';
import type { ChatOutput } from './schemas';
import { CHAT_TEMPLATE_VERSION } from './prompt';
import { prepareTeach } from './teach';

export async function runChat(ctx: ZhCtx): Promise<Action> {
  const { db, turn, caseRow, fp, zh, tc, op } = ctx;
  if (turn.input_text === null) return { kind: 'refund', reason: 'internal' };
  const paid = await chatPaidAttempts(db, op.id);
  if (paid.remaining === 0) return { kind: 'refund', reason: paid.reason };
  const earlier = await db
    .prepare(`SELECT input_text, output_json, meta_json FROM assist_turns WHERE case_id = ?1 AND user_id = ?2 AND seq < ?3 AND status = 'done' ORDER BY seq DESC LIMIT ?4`)
    .bind(caseRow.id, op.user_id, turn.seq, CHAT_LIMITS.roundsPerThread)
    .all<{ input_text: string | null; output_json: string | null; meta_json: string | null }>();
  const rounds: ChatRound[] = earlier.results.reverse().map((t) => {
    const view = parseJson<ChatReplyView>(t.output_json);
    return { question: t.input_text ?? '', reply: view?.reply ?? '', about: aboutOf(t.meta_json), item: view?.item_ref ?? null };
  });
  const subject = chatSubjectOf(caseRow.ref_json);
  const about = aboutOf(turn.meta_json);
  const teach = await prepareTeach(ctx.deps.siteData ?? createSiteData({ origin: loadConfig(ctx.env).urls.siteDataOrigin }), {
    text: turn.input_text,
    history: rounds.map((r) => ({ text: r.question })),
    subject,
    about,
    seenRefs: rounds.flatMap((r) => [r.item, r.about?.ref]).filter((r) => typeof r === 'string'),
    seed: turn.id,
    nowMs: ctx.now(),
    weak: weakOf(turn.meta_json),
  });
  // 送出時讀得到、現在讀不到：沒看到題目就不能講解，不花錢呼叫。
  if (about && (!(teach.about || teach.unit) || teach.block === '')) return { kind: 'retry', reason: 'internal', detail: 'about_unavailable' };
  // 開關在排隊時切換也沒關係：照送出時記下的那一版提示處理（docs/design/tutor.md §9）。
  const prompt = promptOf(turn.meta_json);
  const input = chatCallInput(tc, { subject, mode: chatModeOf(turn.mode), rounds, question: turn.input_text, teach, weak: weakOf(turn.meta_json), prompt });
  // 預扣是照 inputTokensEstimate 算的；超過就是上限的計算有漏，寧可退還也不要花超過預扣的錢。
  const tokens = chatInputTokens(input);
  if (tokens > tc.inputTokensEstimate) {
    await opsEvent(db, 'chat_input_too_long', 'error', { op_id: op.id, tokens, limit: tc.inputTokensEstimate });
    return { kind: 'refund', reason: 'internal' };
  }
  ctx.callInput = () => input;
  const state: { post: ChatPostprocessed | null; filter: OutputFilter | null; model: string; promptVersion: string } = { post: null, filter: null, model: input.spec.model, promptVersion: '' };
  const result = await callWithPolicy(ctx, input, async (data, _callId, model, promptVersion) => {
    const filter = new OutputFilter();
    const post = postprocessChat(data as ChatOutput, filter, fp, zh, teach.candidates);
    if (!post) return 'empty_reply';
    Object.assign(state, { post, filter, model, promptVersion });
    return null;
  }, { contentAttempts: paid.remaining });
  if (!result.ok) return actionForFailures([result]);
  const post = state.post!;
  if (post.hidden && post.safety === 'none') {
    if (state.filter) await recordFiltered(ctx, state.filter);
    if (post.meta.d8_hidden > 0) await opsEvent(db, 'assist_d8_output', 'warn', { op_id: op.id, chat: true, fields: post.meta.d8_hidden, refunded: true });
    return { kind: 'refund', reason: 'invalid_output' };
  }
  const nowMs = ctx.now();
  const now = nowSeconds(nowMs);
  const meta = { task: CHAT_TURN_TASK, filter_version: FILTER_VERSION, d8_fp: fp.version, zh_fp: zh.version, rounds: rounds.length, counts: post.meta, ...(about ? { about } : {}), ...(prompt !== CHAT_TEMPLATE_VERSION ? { prompt } : {}), ...(teach.candidates.length > 0 ? { shown: teach.candidates.map((c) => c.ref) } : {}) };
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
  if (settled) {
    const share = siteLimitsFor(loadConfig(ctx.env), 'assist_chat');
    await alertHeavyChatUser(db, { userId: op.user_id, userRef: ctx.userRef, dayShareMicros: share.day, nowMs });
    await alertChatMonth(db, { monthShareMicros: share.month, nowMs });
  }
  return { kind: 'done' };
}
