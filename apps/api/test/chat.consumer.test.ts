/**
 * 學習聊天的 consumer、後處理與提示（docs/design/chat.md §1、§2）。模型一律用假回應。
 */
import { CHAT_LINK_CODES, CHAT_LIMITS } from '@gsat/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetD8ForTests } from '../src/ai/d8';
import { OutputFilter } from '../src/ai/filter';
import { purgeExpiredAssist, reclaimStaleOps, repairOrphanChatTurns } from '../src/ai/housekeeping';
import { D8_HIDDEN_TEXT } from '../src/assist/output';
import { CHAT_OFF_TOPIC_TEXT, protectLessThan } from '../src/chat/output';
import { chatSystemText } from '../src/chat/prompt';
import { chatConversationText } from '../src/chat/requests';
import { FakeAnthropic } from './helpers/anthropic';
import { seedAssistCase, seedAssistOp, seedAssistTurn } from './helpers/assist';
import { chatBody, chatOutput, chatSetup, count, quiet, row, runMessage, send, type ChatSetup } from './helpers/chat';
import { FAKE_OFFICIAL_EN, FAKE_OFFICIAL_ZH, fakeFingerprintFile } from './helpers/customEssay';
import { ZH_DECOY_OFFICIAL, zhDecoyFingerprints } from './helpers/zh';

const fp = vi.hoisted(() => ({ file: {} as Record<string, unknown> }));
vi.mock('../src/generated/d8-fingerprints.json', () => ({ default: fp.file }));
const zh = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('../src/assist/subjects/chinese/d8', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/assist/subjects/chinese/d8')>();
  return { ...actual, requireZhFingerprints: async () => zh.value, zhFingerprints: () => zh.value };
});

beforeEach(() => {
  for (const k of Object.keys(fp.file)) delete fp.file[k];
  Object.assign(fp.file, fakeFingerprintFile());
  resetD8ForTests();
  zh.value = zhDecoyFingerprints();
});

const json = (output: unknown, o: Parameters<FakeAnthropic['json']>[1] = {}) => {
  const fake: FakeAnthropic = new FakeAnthropic(() => fake.json(output, o));
  return fake;
};

async function start(s: ChatSetup, over: Record<string, unknown> = {}): Promise<{ thread_id: string; message_id: string; op_id: string }> {
  const res = await send(s, 'POST', '/threads', chatBody(over));
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  return res.body;
}

const detail = async (s: ChatSetup, id: string) => (await send(s, 'GET', `/threads/${id}`)).body;

/** 送出一則、處理完，回傳這一則的回覆。 */
async function replyTo(output: unknown, s = chatSetup()) {
  const a = await start(s);
  await runMessage(s, json(output));
  return { s, a, message: (await detail(s, a.thread_id)).messages[0] };
}

describe('結算與退還', () => {
  it('正常：結算 0 點、寫回回覆、meta 的 task 還在；請求只有科目、方式與提問，沒有帳號資料', async () => {
    const s = chatSetup();
    const a = await start(s, { mode: 'guide' });
    const fake = json(chatOutput());
    expect((await runMessage(s, fake)).acked).toBe(true);
    expect(row(s.env, 'SELECT status, points_charged FROM ai_ops')).toEqual({ status: 'settled', points_charged: 0 });
    const m = (await detail(s, a.thread_id)).messages[0];
    expect(m).toMatchObject({ status: 'done', failure: null, mode: 'guide' });
    expect(m.reply).toEqual({ reply: '判別式等於 0，表示**兩根相等**。\n\n- 圖形和 x 軸相切', chips: ['小於 0 又代表什麼？'], links: ['assistant_new'], off_topic: false });
    const turn = row(s.env, 'SELECT meta_json, lease_until, prompt_version FROM assist_turns');
    expect(JSON.parse(turn.meta_json)).toMatchObject({ task: 'chat', rounds: 0, zh_fp: 'test-zh-decoy' });
    expect(turn.lease_until).toBeNull();
    expect(row(s.env, 'SELECT status, followups, analyses FROM assist_cases')).toEqual({ status: 'ready', followups: 0, analyses: 0 });
    const req = fake.requests[0]!;
    expect(req.body.messages).toHaveLength(1);
    expect(req.userText).toContain('Subject: math (數學).');
    expect(req.userText).toContain('Mode: guide.');
    for (const secret of [s.user.email, s.user.displayName, s.user.publicId, a.thread_id, a.op_id]) expect(JSON.stringify(req.body)).not.toContain(secret);
  });

  it('同一則訊息送兩次：只呼叫一次、只結算一次', async () => {
    const s = chatSetup();
    const a = await start(s);
    const fake = json(chatOutput());
    await runMessage(s, fake);
    expect((await runMessage(s, fake, { opId: a.op_id, attempts: 2 })).acked).toBe(true);
    expect(fake.requests).toHaveLength(1);
    expect(row(s.env, 'SELECT status, points_charged FROM ai_ops')).toEqual({ status: 'settled', points_charged: 0 });
  });

  it('拒答、截斷、格式不符、空的回覆：全額退還，這一則標成失敗，對話還能接著問', async () => {
    const cases: Array<[string, FakeAnthropic]> = [
      ['拒答', json({}, { stopReason: 'refusal', outputTokens: 5 })],
      ['截斷', json(chatOutput(), { stopReason: 'max_tokens' })],
      ['格式不符', json({ reply_zh: 1 })],
      ['空的回覆', json(chatOutput({ reply_zh: '  ' }))],
    ];
    for (const [name, fake] of cases) {
      const s = chatSetup();
      const a = await start(s);
      let msg = await runMessage(s, fake);
      for (let n = 2; msg.retried && n <= 4; n += 1) msg = await runMessage(s, fake, { attempts: n });
      expect(row(s.env, 'SELECT status, points_charged FROM ai_ops'), name).toEqual({ status: 'refunded', points_charged: 0 });
      const d = await detail(s, a.thread_id);
      expect(d, name).toMatchObject({ rounds: 0, pending: null, messages: [{ status: 'failed', reply: null, failure: expect.any(String) }] });
      expect(row(s.env, 'SELECT status FROM assist_cases').status, name).toBe('ready');
      expect((await send(s, 'POST', `/threads/${a.thread_id}/messages`, chatBody())).status, name).toBe(202);
    }
  });

  it('死信佇列與卡住 31 分鐘的預扣：都退還，這一則標成失敗', async () => {
    const dead = chatSetup();
    const a = await start(dead);
    await runMessage(dead, json(chatOutput()), { queue: 'ai-tasks-dlq' });
    expect(row(dead.env, 'SELECT status FROM ai_ops').status).toBe('refunded');
    expect((await detail(dead, a.thread_id)).messages[0].status).toBe('failed');

    const stuck = chatSetup();
    const b = await start(stuck);
    stuck.env.DB.sqlite.exec('UPDATE ai_ops SET created_at = created_at - 1860');
    expect(await quiet(() => reclaimStaleOps(stuck.env.DB, Date.now()))).toBe(1);
    expect(row(stuck.env, 'SELECT status, refund_reason FROM ai_ops')).toEqual({ status: 'refunded', refund_reason: 'expired' });
    expect((await detail(stuck, b.thread_id)).messages[0]).toMatchObject({ status: 'failed', failure: 'expired' });
  });

  it('操作已經退還、這一輪還在排隊（舊版 Worker 處理過）：同一題可以重問；修復後能刪、能到期', async () => {
    const s = chatSetup();
    const a = await start(s);
    expect(await repairOrphanChatTurns(s.env.DB, Date.now())).toBe(0);
    s.env.DB.sqlite.exec("UPDATE ai_ops SET status = 'refunded', refund_reason = 'internal', points_charged = 0");
    const again = await start(s);
    expect(again.thread_id).not.toBe(a.thread_id);
    expect(await repairOrphanChatTurns(s.env.DB, Date.now())).toBe(1);
    expect(await detail(s, a.thread_id)).toMatchObject({ pending: null, messages: [{ status: 'failed', failure: 'internal' }] });
    expect(await detail(s, again.thread_id)).toMatchObject({ pending: again.message_id });
    s.env.DB.sqlite.exec('UPDATE assist_cases SET created_at = created_at - 100, expires_at = created_at - 50');
    expect((await purgeExpiredAssist(s.env.DB, Date.now())).cases).toBe(1);
  });

  it('任務和案例對不上（聊天的任務指到學習助手的追問）：不呼叫、退還', async () => {
    const s = chatSetup();
    const caseId = seedAssistCase(s.env.DB, s.user.id);
    const turnId = crypto.randomUUID();
    const opId = seedAssistOp(s.env.DB, s.user.id, 'assist_chat', turnId, { points: 0 });
    seedAssistTurn(s.env.DB, s.user.id, caseId, { id: turnId, kind: 'followup', status: 'queued', opId });
    const fake = json(chatOutput());
    await runMessage(s, fake, { opId });
    expect(fake.requests).toHaveLength(0);
    expect(row(s.env, 'SELECT status, refund_reason FROM ai_ops')).toEqual({ status: 'refunded', refund_reason: 'internal' });
  });
});

describe('先前對話', () => {
  it('接著問時帶前面完成的輪，失敗的不帶；放在 <conversation>，不是 assistant 角色', async () => {
    const s = chatSetup();
    const a = await start(s);
    await runMessage(s, json(chatOutput()));
    await send(s, 'POST', `/threads/${a.thread_id}/messages`, chatBody({ text: '這一則會失敗' }));
    await runMessage(s, json({}, { stopReason: 'refusal' }));
    await send(s, 'POST', `/threads/${a.thread_id}/messages`, chatBody({ text: '小於 0 呢？' }));
    const fake = json(chatOutput());
    await runMessage(s, fake);
    const text = fake.requests[0]!.userText;
    expect(text).toMatch(/<conversation>\nStudent asked: 判別式等於 0 代表什麼？\nTutor answered: 判別式等於 0/);
    expect(text).not.toContain('這一則會失敗');
    expect(text).toMatch(/<student_text role="question">\n小於 0 呢？\n<\/student_text>$/);
    expect(fake.requests[0]!.body.messages.map((m: any) => m.role)).toEqual(['user']);
  });

  it('從最新往回取完整的輪、不超過上限；隱藏過的回覆不帶內容', () => {
    const rounds = Array.from({ length: 20 }, (_, i) => ({ question: `問題${i}`, reply: '答'.repeat(700) }));
    const text = chatConversationText(rounds);
    expect(text.length).toBeLessThanOrEqual(CHAT_LIMITS.contextChars);
    expect(text.match(/問題\d+/g)).toEqual(['問題15', '問題16', '問題17', '問題18', '問題19']);
    expect(chatConversationText([])).toBe('(no earlier messages)');
    expect(chatConversationText([{ question: 'a', reply: D8_HIDDEN_TEXT }])).toBe('Student asked: a\nTutor answered: (not shown to the student)');
  });
});

describe('回覆的後處理', () => {
  it('D8：英文、中文、國文指紋命中（中間插了粗體也算）：整則不給，退還、算內容退還、記一筆事件', async () => {
    for (const reply of [`說明：${FAKE_OFFICIAL_EN}`, `說明：${FAKE_OFFICIAL_ZH}`, `說明：${ZH_DECOY_OFFICIAL.slice(0, 7)}**${ZH_DECOY_OFFICIAL.slice(7, 14)}**${ZH_DECOY_OFFICIAL.slice(14)}`]) {
      const { s, message } = await replyTo(chatOutput({ reply_zh: reply }));
      expect(message, reply).toMatchObject({ status: 'failed', failure: 'invalid_output', reply: null });
      expect(row(s.env, 'SELECT status, refund_reason, points_charged FROM ai_ops')).toEqual({ status: 'refunded', refund_reason: 'invalid_output', points_charged: 0 });
      expect(row(s.env, "SELECT COUNT(*) AS n FROM ops_events WHERE kind = 'assist_d8_output'").n).toBe(1);
    }
  });

  it('整則被隱藏但有身心安全疑慮：照樣結算，求助資源的旗標還在', async () => {
    const { s, message } = await replyTo(chatOutput({ reply_zh: `說明：${FAKE_OFFICIAL_ZH}`, safety_flag: 'self_harm_risk' }));
    expect(message.reply).toEqual({ reply: D8_HIDDEN_TEXT, chips: [], links: [], off_topic: false, safety_flag: 'self_harm_risk' });
    expect(row(s.env, 'SELECT status FROM ai_ops').status).toBe('settled');
    expect(row(s.env, 'SELECT d8_hidden FROM assist_cases').d8_hidden).toBe(1);
  });

  it('不認得的連結代碼、重複的、超過 2 個的丟掉；追問最多 3 個、每個 30 字；不因此退還', async () => {
    const [x, y, z] = CHAT_LINK_CODES;
    const { s, message } = await replyTo(chatOutput({ link_codes: ['https://evil.example', x!, 'nope', x!, y!, z!], chips_zh: ['一', '一', '二', '', '字'.repeat(60), '四'] }));
    expect(message.reply.links).toEqual([x, y]);
    expect(message.reply.chips).toHaveLength(3);
    expect(message.reply.chips.slice(0, 2)).toEqual(['一', '二']);
    expect([...message.reply.chips[2]].length).toBeLessThanOrEqual(CHAT_LIMITS.chipMaxChars);
    expect(JSON.parse(row(s.env, 'SELECT meta_json FROM assist_turns').meta_json).counts).toMatchObject({ links_dropped: 4, chips_dropped: 3 });
  });

  it('網址與 HTML 拿掉、機構名稱換成官方、不當內容整則不給、退還並記安全事件；長度有上限', async () => {
    const { message } = await replyTo(chatOutput({ reply_zh: '大考中心常考。<b>重點</b>看 https://evil.example/x 這裡' }));
    expect(message.reply.reply).toContain('官方常考');
    expect(message.reply.reply).not.toMatch(/https|<b>|大考中心/);
    const bad = await replyTo(chatOutput({ reply_zh: '這裡是自殘的方法。' }));
    expect(bad.message).toMatchObject({ status: 'failed', failure: 'invalid_output', reply: null });
    expect(row(bad.s.env, 'SELECT kind FROM ai_safety_events').kind).toBe('output_filtered');
    const long = await replyTo(chatOutput({ reply_zh: '字'.repeat(3000) }));
    expect([...long.message.reply.reply].length).toBeLessThanOrEqual(CHAT_LIMITS.replyMaxChars);
  });

  it('數學的小於不會被當成 HTML 剝掉；真的標籤仍然剝掉', () => {
    const filter = new OutputFilter();
    const clean = (t: string) => filter.text(protectLessThan(t), 1200);
    expect(clean('若 $a<b$ 且 $c>d$，則成立')).toBe('若 $a< b$ 且 $c>d$，則成立');
    expect(clean('當 x<y 而且 z>w 時')).toBe('當 x< y 而且 z>w 時');
    expect(clean('<script>alert(1)</script>好')).not.toContain('<');
    expect(clean('<img src=x onerror=alert(1)>好')).not.toContain('<img');
  });

  it('離題：固定回覆、沒有追問與連結；有身心安全疑慮時保留模型的回覆，對話帶旗標並記一筆事件', async () => {
    const off = await replyTo(chatOutput({ off_topic: true, reply_zh: '隨便聊' }));
    expect(off.message.reply).toEqual({ reply: CHAT_OFF_TOPIC_TEXT, chips: [], links: [], off_topic: true });
    const risk = await replyTo(chatOutput({ off_topic: true, safety_flag: 'self_harm_risk', reply_zh: '謝謝你告訴我，請找信任的大人談談。', chips_zh: [], link_codes: [] }));
    expect(risk.message.reply).toEqual({ reply: '謝謝你告訴我，請找信任的大人談談。', chips: [], links: [], off_topic: false, safety_flag: 'self_harm_risk' });
    expect(row(risk.s.env, 'SELECT safety_flag FROM assist_cases').safety_flag).toBe('self_harm_risk');
    expect(row(risk.s.env, 'SELECT kind, category FROM ai_safety_events')).toEqual({ kind: 'wellbeing_flag', category: 'self_harm_risk' });
  });
});

describe('系統提示', () => {
  it('列出全部連結代碼，沒有網址；引導不給答案、解釋先講結論；不代寫、不宣稱看過成績、不重製官方文字', () => {
    const t = chatSystemText();
    for (const code of CHAT_LINK_CODES) expect(t).toContain(`- ${code} `);
    expect(t).not.toMatch(/https?:|大考中心|\/assistant/);
    expect(t).toMatch(/Mode guide: do not give the answer/);
    expect(t).toMatch(/Mode explain: state the conclusion first/);
    expect(t).toMatch(/Never write an essay, a composition paragraph, or a complete translation/);
    expect(t).toMatch(/Never claim that you have seen them/);
    expect(t).toMatch(/Do not reproduce official scoring guidelines/);
    expect(chatSystemText()).toBe(t);
  });
});

it('刪帳號時對話與訊息一起刪', async () => {
  const s = chatSetup();
  await start(s);
  s.env.DB.sqlite.prepare('DELETE FROM users WHERE id = ?').run(s.user.id);
  expect([count(s.env, 'assist_cases'), count(s.env, 'assist_turns')]).toEqual([0, 0]);
});
