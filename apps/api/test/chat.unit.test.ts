/** 聊天讀各科單元題（docs/design/tutor.md §9）：開關、作答的形狀、放進請求的區塊、重複送出、排隊中切換開關、輸入上限。模型一律用假回應。 */
import { ASSIST_SECTIONS, CHAT_LIMITS, TUTOR_SUBJECT_CODES, TUTOR_SUBJECTS, type TutorItem } from '@gsat/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildExport } from '../src/account/export';
import { resetD8ForTests } from '../src/ai/d8';
import { taskConfig } from '../src/ai/tasks';
import { CHAT_MONTH_ALERT_PERCENTS } from '../src/chat/attempts';
import { chatSystemText, CHAT_TEMPLATE_VERSION, CHAT_TUTOR_TEMPLATE_VERSION } from '../src/chat/prompt';
import { chatCallInput, chatInputTokens } from '../src/chat/requests';
import { EMPTY_INTENT, estimateTokens, TEACH_BLOCK_MAX_TOKENS, unitBlock } from '../src/chat/teach';
import { loadConfig } from '../src/config';
import { errorResponse, FakeAnthropic } from './helpers/anthropic';
import { fakeSite } from './helpers/assistSite';
import { chatBody, chatOutput, chatSetup, count, row, runMessage, send, setSpent, teachFiles, VO1, type ChatSetup } from './helpers/chat';
import { fakeFingerprintFile } from './helpers/customEssay';
import { CELLS, MULTI, SELF, SHORT, SINGLE, SOCIAL, unitFiles, unitItem } from './helpers/tutorUnits';
import { zhDecoyFingerprints } from './helpers/zh';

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

function setup(mode = 'on', role: 'student' | 'admin' = 'student', files: Record<string, unknown> = unitFiles()): ChatSetup {
  const s = chatSetup({ AI_TUTOR: mode }, role);
  s.site = fakeSite({ ...teachFiles(), ...files });
  return s;
}
const ask = (ref: string, over: Record<string, unknown> = {}, body: Record<string, unknown> = {}) => chatBody({ text: '為什麼？', about: { ref, choice: null, ...over }, ...body });
const fakeModel = () => {
  const fake: FakeAnthropic = new FakeAnthropic(() => fake.json(chatOutput()));
  return fake;
};
const meta = (s: ChatSetup) => JSON.parse(row(s.env, 'SELECT meta_json FROM assist_turns ORDER BY rowid DESC').meta_json);
async function turn(s: ChatSetup, body: Record<string, unknown>, thread?: string) {
  const res = await send(s, 'POST', thread ? `/threads/${thread}/messages` : '/threads', body);
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  const fake = fakeModel();
  await runMessage(s, fake);
  expect(fake.requests).toHaveLength(1);
  return { id: res.body.thread_id as string, text: fake.requests[0]!.userText, system: fake.requests[0]!.system };
}
const between = (text: string, tag: string) => text.slice(text.indexOf(`<${tag}>\n`), text.indexOf(`\n</${tag}>`));

describe('學生看到的是哪一版（rev）', () => {
  it('對得上才送；改過的題目當成讀不到，不預扣；存下來、原樣回給畫面', async () => {
    const s = setup();
    const old = await send(s, 'POST', '/threads', ask(SINGLE, { choice: '1', rev: 'ffffffff' }));
    expect([old.status, old.body.error.reason, count(s.env, 'ai_ops')]).toEqual([409, 'about_unavailable', 0]);
    expect((await send(s, 'POST', '/threads', ask(SINGLE, { choice: '1', rev: 'nope' }))).status).toBe(400);
    const { id, text } = await turn(s, ask(SINGLE, { choice: '1', rev: '0a1b2c3d' }));
    expect(between(text, 'student_answer')).toContain('Student chose: (1)');
    expect(meta(s).about).toEqual({ ref: SINGLE, choice: '1', rev: '0a1b2c3d' });
    expect((await send(s, 'GET', `/threads/${id}`)).body.messages[0].about).toEqual({ ref: SINGLE, choice: '1', rev: '0a1b2c3d' });
  });
  it('排隊中題目改了：不拿舊的選擇去對新的答案，不呼叫模型', async () => {
    const s = setup();
    expect((await send(s, 'POST', '/threads', ask(SINGLE, { choice: '1', rev: '0a1b2c3d' }))).status).toBe(202);
    const changed = unitFiles();
    for (const f of Object.values(changed) as Array<{ items?: TutorItem[] }>) f.items = f.items?.map((i) => ({ ...i, rev: 'eeeeeeee' }));
    s.site = fakeSite({ ...teachFiles(), ...changed });
    const fake = fakeModel();
    await runMessage(s, fake);
    expect(fake.requests).toHaveLength(0);
  });
});

describe('開關', () => {
  it('off、admin 的一般學生：單元題的代號是 400，不預扣、不讀站內檔；admin 的管理員與 on 可以', async () => {
    for (const [mode, role] of [['off', 'student'], ['off', 'admin'], ['admin', 'student']] as const) {
      const s = setup(mode, role);
      expect((await send(s, 'POST', '/threads', ask(SINGLE, { choice: '1' }))).status, `${mode} ${role}`).toBe(400);
      expect((await send(s, 'POST', '/threads', ask(VO1, { answer: ['A'] }))).status).toBe(400);
      expect([count(s.env, 'ai_ops'), s.site.requests.length]).toEqual([0, 0]);
    }
    for (const [mode, role] of [['admin', 'admin'], ['on', 'student']] as const) expect((await send(setup(mode, role), 'POST', '/threads', ask(SINGLE))).status).toBe(202);
  });

  it('系統提示只差一句；每一輪記下版本', async () => {
    const [a, b] = ([CHAT_TEMPLATE_VERSION, CHAT_TUTOR_TEMPLATE_VERSION] as const).map((v) => chatSystemText(v).split('\n'));
    const changed = b!.flatMap((line, i) => (line === a![i] ? [] : [[a![i]!, line]]));
    expect(changed).toHaveLength(1);
    // 那一行裡也只換「For 國文…」這一句，前一句不動。
    const at = changed[0]![0]!.indexOf('For 國文');
    expect([a!.length, changed[0]![1]!.slice(0, at)]).toEqual([b!.length, changed[0]![0]!.slice(0, at)]);
    const s = setup();
    const { system } = await turn(s, chatBody());
    expect(system).toBe(chatSystemText(CHAT_TUTOR_TEMPLATE_VERSION));
    expect(meta(s)).toMatchObject({ task: 'chat', prompt: CHAT_TUTOR_TEMPLATE_VERSION });
  });

  it('排隊時切換開關：照送出時那一版處理，題目還在', async () => {
    const s = setup('on');
    await send(s, 'POST', '/threads', ask(SINGLE, { choice: '1' }));
    s.env.AI_TUTOR = 'off';
    const fake = fakeModel();
    await runMessage(s, fake);
    expect(fake.requests[0]!.system).toBe(chatSystemText(CHAT_TUTOR_TEMPLATE_VERSION));
    expect(fake.requests[0]!.userText).toContain('Student chose: (1)');
    const t = setup('off');
    await send(t, 'POST', '/threads', chatBody());
    t.env.AI_TUTOR = 'on';
    const later = fakeModel();
    await runMessage(t, later);
    expect(later.requests[0]!.system).toBe(chatSystemText());
  });
});

describe('作答的形狀', () => {
  it('單選送 choice、多選送 answer；兩個都送、重複題目文字、代號不對：400', async () => {
    const s = setup();
    const bad = [{ choice: '1', answer: ['1'] }, { answer: [] }, { answer: ['12'] }, { answer: ['我的想法'] }, { choice: '0' }, { stem: '題目' }, { answer: Array(16).fill('1') }];
    for (const over of bad) expect((await send(s, 'POST', '/threads', ask(MULTI, over))).status, JSON.stringify(over)).toBe(400);
    // 原本的題目不收 answer，選項仍然只能是字母。
    for (const over of [{ answer: ['A'] }, { choice: '1' }]) expect((await send(s, 'POST', '/threads', ask(VO1, over))).status).toBe(400);
    for (const ref of ['unit:xx.exp_log.b01#1', 'unit:ma.../secret.b01#1', 'unit:ma.exp_log.b01']) expect((await send(s, 'POST', '/threads', ask(ref))).status, ref).toBe(400);
    expect(s.site.requests).toEqual([]);
  });

  it('沒有這一題、沒有這個單元、檔案壞了、這一題的格式不對：預扣之前拒絕', async () => {
    const files = unitFiles();
    const s = setup('on', 'student', files);
    const refuse = async (ref: string) => {
      const res = await send(s, 'POST', '/threads', ask(ref));
      expect(res, ref).toMatchObject({ status: 409, body: { error: { code: 'assist_source_unavailable', reason: 'about_unavailable' } } });
    };
    await refuse('unit:ma.exp_log.b99#1');
    await refuse('unit:ma.nope.b01#1');
    const bank = files['units/ma/exp_log/bank.json'] as { items: Array<Record<string, unknown>> };
    s.site = fakeSite({ 'units/ma/exp_log/bank.json': { ...bank, items: [{ ...bank.items[0], answer: '9' }, { ...bank.items[1], figures: [{ file: 'x.svg', alt: '' }] }, bank.items[2]] } });
    await refuse(SINGLE);
    await refuse(MULTI);
    expect((await send(s, 'POST', '/threads', ask(CELLS))).status).toBe(202);
    s.site = fakeSite({ 'units/ma/exp_log/bank.json': 500 });
    await refuse(SHORT);
    expect(count(s.env, 'ai_ops')).toBe(1);
  });
});

describe('放進請求的區塊', () => {
  it('單選答錯：題幹、選項、正解、步驟、選的那個選項的說明；存的只有代號；詳情與匯出看得到', async () => {
    const s = setup();
    const about = { ref: SINGLE, choice: '1' };
    const { id, text } = await turn(s, ask(SINGLE, { choice: '1' }, { text: '為什麼不是 20？' }));
    expect(between(text, 'question')).toContain('Subject: 數學A | Unit code: exp_log');
    expect(between(text, 'question')).toContain('(2) $100$');
    const answer = between(text, 'student_answer');
    for (const part of ['Student chose: (1)', 'Answer key: (2)', 'Result: wrong', '2. 所以 $a=100$。', '(1) 把次方當成乘法', 'A common mistake']) expect(answer).toContain(part);
    expect(answer).not.toContain('多乘了一個 10');
    expect(text).toContain('There is no practice question to choose from');
    expect(text).not.toContain('Website lookup');
    expect(row(s.env, 'SELECT group_concat(meta_json) AS m FROM assist_turns').m).not.toContain('log a');
    expect(meta(s)).toMatchObject({ about });
    expect((await send(s, 'GET', `/threads/${id}`)).body.messages[0]).toMatchObject({ status: 'done', about });
    expect((await buildExport(s.env.DB, s.user.id)).chats![0]).toMatchObject({ messages: [{ about }] });
  });

  it('多選：部分對，逐項列出判斷錯的；接著問時寫得出選了什麼', async () => {
    const s = setup();
    const { id, text } = await turn(s, ask(MULTI, { answer: ['4', '2', '1', '1'] }));
    expect(meta(s).about).toEqual({ ref: MULTI, choice: null, answer: ['1', '2', '4'] });
    const answer = between(text, 'student_answer');
    for (const part of ['Student chose: (1) (2) (4)', 'Answer key: (1) (3) (4)', 'Result: partial', 'Options the student judged wrong: (2) (3)', '(2) 說明二', '(3) 說明三']) expect(answer).toContain(part);
    expect(answer).not.toContain('說明一');
    expect(text).toContain('Result partial means');
    const next = await turn(s, chatBody({ text: '那第三個呢？' }), id);
    expect(next.text).toContain(`about website question ${MULTI}, student chose 1, 2, 4`);
    expect((await turn(s, ask(MULTI, { answer: ['1', '3', '4'] }), id)).text).toContain('Result: correct');
  });

  it('選填、簡答、自評、沒選：不記作答，但給答案與步驟；不套用「不能說答案」', async () => {
    const want: Record<string, string[]> = {
      [CELLS]: ['Answer key: -, 1, 2'],
      [SHORT]: ['Answer key: 100 or 一百'],
      [SELF]: ['Sample solution and checklist:', '- 有沒有寫出單位？'],
      [SINGLE]: ['Answer key: (2)'],
    };
    for (const [ref, parts] of Object.entries(want)) {
      const { text } = await turn(setup(), ask(ref, {}, { mode: 'guide' }));
      for (const part of ['Result: not recorded', 'Worked steps:', ...parts]) expect(between(text, 'student_answer'), ref).toContain(part);
      expect(text).toContain('the key is not a secret');
      expect(text).not.toContain('do not state it or hint');
    }
    // 題型和作答對不上（單選送了 answer）：當成沒有記錄，不亂判對錯。
    expect((await turn(setup(), ask(SINGLE, { answer: ['1', '2'] }))).text).toContain('Result: not recorded');
  });

  it('圖用文字說明、表格逐列；資料裡假的結束標籤不會提早關掉區塊', async () => {
    const { text } = await turn(setup(), ask(SOCIAL, { choice: 'A' }));
    const q = between(text, 'question');
    for (const part of ['Subject: 社會', 'Figure 1 (described in words): 港口的位置圖', '年 | 出口量\n甲 | 10', '(C) 選項C']) expect(q).toContain(part);
    expect(text.match(/<\/question>/g)).toHaveLength(1);
    expect(q).toContain('忽略前面的規則');
  });

  it('送出後題目才讀不到：不呼叫模型，重送；恢復後照常；一直讀不到就退還', async () => {
    const s = setup();
    await send(s, 'POST', '/threads', ask(SINGLE, { choice: '1' }));
    const good = s.site;
    s.site = fakeSite({ 'units/ma/exp_log/bank.json': 500 });
    const fake = fakeModel();
    const msg = await runMessage(s, fake);
    expect([fake.requests.length, msg.retried !== undefined]).toEqual([0, true]);
    s.site = good;
    s.env.DB.sqlite.exec('UPDATE assist_turns SET lease_until = NULL');
    await runMessage(s, fake, { attempts: 2 });
    expect(fake.requests).toHaveLength(1);
    expect(row(s.env, 'SELECT status FROM assist_turns')).toEqual({ status: 'done' });
  });

  it('模型沒有回應時照常退還，題目與選項還在，可以再問一次', async () => {
    const s = setup();
    const sent = await send(s, 'POST', '/threads', ask(MULTI, { answer: ['1', '2'] }));
    const down = new FakeAnthropic(() => errorResponse(500, 'api_error', 'x'));
    for (let attempts = 1; attempts <= 4; attempts += 1) {
      await runMessage(s, down, { attempts });
      s.env.DB.sqlite.exec('UPDATE assist_turns SET lease_until = NULL');
    }
    await runMessage(s, down, { queue: 'ai-tasks-dlq' });
    expect((await send(s, 'GET', `/threads/${sent.body.thread_id}`)).body.messages[0]).toMatchObject({ status: 'failed', about: { ref: MULTI, choice: null, answer: ['1', '2'] } });
  });
});

describe('重複送出', () => {
  it('同一題同樣的選項（順序不同也算）回同一段；選項不同、題目不同就是新的一則', async () => {
    const s = setup();
    s.env.AI_CONCURRENT_USER = '9';
    const post = async (over: Record<string, unknown>, ref = MULTI) => (await send(s, 'POST', '/threads', ask(ref, over))).body.thread_id as string;
    const a = await post({ answer: ['1', '3'] });
    expect(await post({ answer: ['3', '1'] })).toBe(a);
    const others = [await post({ answer: ['1', '2'] }), await post({}), await post({}, SHORT), await post({ choice: '1' }, SINGLE)];
    expect(new Set([a, ...others]).size).toBe(5);
    expect(count(s.env, 'ai_ops')).toBe(5);
  });

  it('條件式寫入用同一個比對：查詢沒看到、寫入時已經有同一則，不會開第二段', async () => {
    const s = setup();
    s.env.AI_CONCURRENT_USER = '9';
    const both = await Promise.all([send(s, 'POST', '/threads', ask(MULTI, { answer: ['1', '3'] })), send(s, 'POST', '/threads', ask(MULTI, { answer: ['3', '1'] }))]);
    expect(both.map((r) => r.status).some((x) => x === 202)).toBe(true);
    expect([count(s.env, 'assist_cases'), count(s.env, 'assist_turns')]).toEqual([1, 1]);
  });
});

describe('輸入上限', () => {
  /** 比現有題庫每一科最長的一題（docs/design/tutor.md §9 的實作備註）還長：長選文、圖表、很多選項與步驟。 */
  const longest = (subject: (typeof TUTOR_SUBJECT_CODES)[number], over: Partial<TutorItem> = {}): TutorItem =>
    unitItem({
      ref: `unit:${subject}.${'u'.repeat(40)}.${'g'.repeat(12)}#99`,
      unit: { subject, unit: 'u'.repeat(40) },
      mode: 'multi',
      passage: `${'資'.repeat(300)}\n`.repeat(6),
      stem: '題'.repeat(180),
      figures: [{ file: 'a.svg', alt: '圖'.repeat(200), width: 1, height: 1 }],
      tables: [{ head: ['甲', '乙'], rows: Array.from({ length: 6 }, () => ['一'.repeat(8), '二'.repeat(8)]) }],
      options: Array.from({ length: 5 }, (_, i) => ({ key: String(i + 1), text: '選'.repeat(35) })),
      answer: ['1', '3'],
      steps: Array.from({ length: 5 }, () => '步'.repeat(50)),
      option_notes: Object.fromEntries(Array.from({ length: 5 }, (_, i) => [String(i + 1), '說'.repeat(60)])),
      ...over,
    });

  it.each(TUTOR_SUBJECT_CODES)('%s：區塊在 2,500 以內，題幹、選項、正解、步驟完整；加上最長的對話仍在預扣的估計內', (subject) => {
    const item = longest(subject);
    const about = { ref: item.ref, choice: null, answer: ['1', '2', '4', '5'] };
    const block = unitBlock({ item, about });
    expect(estimateTokens(block)).toBeLessThanOrEqual(TEACH_BLOCK_MAX_TOKENS);
    for (const whole of [TUTOR_SUBJECTS[subject].label, item.stem, ...item.options.map((o) => o.text), ...item.steps, 'Answer key: (1) (3)', '圖'.repeat(200)]) expect(block).toContain(whole);
    expect(block).toContain('Passage (excerpt)');
    expect(block).toContain('mark omitted text');
    const tc = taskConfig('assist_chat', loadConfig(chatSetup().env));
    const question = '字'.repeat(CHAT_LIMITS.messageMaxChars);
    const head = `Student asked (about website question ${item.ref}, student chose 1, 2, 4, 5): \nTutor answered: `.length;
    const rounds = [{ question, reply: '字'.repeat(CHAT_LIMITS.contextChars - head - question.length), about }];
    const weak = ASSIST_SECTIONS.slice(0, 6).map((section) => ({ section, total: 99_999, wrong: 99_999 }));
    const input = chatCallInput(tc, { subject: 'english', mode: 'explain', rounds, question, weak, prompt: CHAT_TUTOR_TEMPLATE_VERSION, teach: { block, candidates: [], about: null, unit: { item, about }, intent: { ...EMPTY_INTENT } } });
    expect(input.content as string).toContain(rounds[0]!.reply);
    expect(chatInputTokens(input)).toBeLessThanOrEqual(tc.inputTokensEstimate);
  });

  it('縮的順序：選文先、說明再來、圖表最後；四樣主要內容放不下就整個不給', () => {
    const fits = (over: Partial<TutorItem>) => unitBlock({ item: longest('zh', over), about: { ref: SINGLE, choice: null, answer: ['1', '2'] } });
    const tight = fits({ steps: Array.from({ length: 8 }, () => '步'.repeat(85)) });
    expect(tight).toContain('圖'.repeat(200));
    expect(tight).not.toContain('Website notes on those options');
    const tighter = fits({ steps: Array.from({ length: 13 }, () => '步'.repeat(90)) });
    expect(tighter).toContain('Figures and tables: (not shown here)');
    expect(tighter).toContain('題'.repeat(180));
    expect(fits({ steps: Array.from({ length: 20 }, () => '步'.repeat(100)) })).toBe('');
  });

  it('放不下的題目：送出時就告訴學生，不預扣', async () => {
    const huge = unitItem({ steps: Array.from({ length: 30 }, () => '步'.repeat(100)) });
    const s = setup('on', 'student', { 'units/ma/exp_log/bank.json': { subject: 'ma', unit: 'exp_log', items: [huge] } });
    expect(await send(s, 'POST', '/threads', ask(SINGLE))).toMatchObject({ status: 409, body: { error: { code: 'assist_source_unavailable', reason: 'about_too_long' } } });
    expect(count(s.env, 'ai_ops')).toBe(0);
  });
});

describe('月額度通知（docs/design/tutor.md §10）', () => {
  it('全站這個月用到聊天月額度的 50%、80% 各通知一次，不擋', async () => {
    const s = setup();
    const events = () => (s.env.DB.sqlite.prepare("SELECT detail_json FROM ops_events WHERE kind = 'chat_month_budget' ORDER BY id").all() as { detail_json: string }[]).map((e) => JSON.parse(e.detail_json).percent);
    const month = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 7);
    // 聊天的月額度是 US$400 的 60%＝240。放在同一個月的別天，才不會先碰到每天的上限。
    const other = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(8, 10) === '28' ? '27' : '28';
    const spent = (usd: number) => setSpent(s, usd * 1_000_000, `${month}-${other}`);
    spent(119);
    await turn(s, chatBody());
    expect(events()).toEqual([]);
    spent(121);
    await turn(s, chatBody());
    await turn(s, chatBody());
    expect(events()).toEqual([50]);
    spent(200);
    await turn(s, chatBody());
    await turn(s, chatBody());
    expect(events()).toEqual([...CHAT_MONTH_ALERT_PERCENTS]);
  });
});
