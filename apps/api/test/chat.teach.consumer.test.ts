/**
 * 學習聊天用站內資料教學（docs/design/chat-teaching.md）：about 與 weak 的檢查與保存、放進請求的區塊、item_ref 的驗證與洩題檢查、
 * 重送與站內資料故障、出過的題目、輸入 tokens 的估計。題目是本站為測試自己寫的句子，模型一律用假回應。
 */
import { ASSIST_SECTIONS, CHAT_LIMITS, type ChatWeakSpot } from '@gsat/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildExport } from '../src/account/export';
import { outgoingJsonSchema } from '../src/ai/client';
import { resetD8ForTests } from '../src/ai/d8';
import { taskConfig } from '../src/ai/tasks';
import { statesAnswer } from '../src/chat/output';
import { chatSystemText } from '../src/chat/prompt';
import { chatCallInput, missedLine } from '../src/chat/requests';
import { chatOutputSchema } from '../src/chat/schemas';
import { estimateTokens, parseTeachIntent, TEACH_BLOCK_MAX_TOKENS, weakestSection } from '../src/chat/teach';
import { loadConfig } from '../src/config';
import { errorResponse, FakeAnthropic } from './helpers/anthropic';
import { fakeSite } from './helpers/assistSite';
import { chatBody, chatOutput, chatSetup, count, RD2, row, runMessage, send, teachFiles, VO1, VO2, type ChatSetup } from './helpers/chat';
import { fakeFingerprintFile } from './helpers/customEssay';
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

const ask = (over: Record<string, unknown> = {}) => chatBody({ subject: 'english', text: '出一題詞彙題考我', ...over });
const json = (output: unknown, o: Parameters<FakeAnthropic['json']>[1] = {}) => {
  const fake: FakeAnthropic = new FakeAnthropic(() => fake.json(output, o));
  return fake;
};
/** 請求裡的第一個候選（挑哪幾題依這一輪的 id，測試不能寫死）。 */
const firstId = (userText: string): string => /^id: (\S+)$/m.exec(userText)![1]!;
/** 模型選請求裡的第一個候選。 */
const choosing = (output: Record<string, unknown> = {}) => {
  const fake: FakeAnthropic = new FakeAnthropic((r) => fake.json(chatOutput({ reply_zh: '試試看。', item_ref: firstId(r.userText), ...output })));
  return fake;
};
const meta = (s: ChatSetup) => JSON.parse(row(s.env, 'SELECT meta_json FROM assist_turns ORDER BY seq DESC').meta_json);
const messages = async (s: ChatSetup, id: string) => (await send(s, 'GET', `/threads/${id}`)).body.messages;
const STEM = 'Test sentence 1 needs the word';
const RD_STEM = 'How did last year’s winner keep her boat dry?';

/** 送出一則並處理完。threadId 有值時接著問。 */
async function turn(s: ChatSetup, body: Record<string, unknown>, output: Record<string, unknown> | 'choose' = {}, threadId?: string, extra: Record<string, unknown> = {}) {
  const res = await send(s, 'POST', threadId ? `/threads/${threadId}/messages` : '/threads', body);
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  const fake = output === 'choose' ? choosing(extra) : json(chatOutput(output));
  await runMessage(s, fake);
  const list = await messages(s, res.body.thread_id);
  return { id: res.body.thread_id as string, message: list[list.length - 1], text: fake.requests[0]?.userText ?? '' };
}

describe('送出時的檢查', () => {
  it('about、weak 的形狀不對：400，不預扣', async () => {
    const s = chatSetup();
    const bad: Array<Record<string, unknown>> = [
      { about: { ref: 'bank:nope', choice: null } },
      { about: { ref: VO1 } },
      { about: { ref: VO1, choice: 'tight' } },
      { about: { ref: VO1, choice: null, stem: '題目' } },
      { about: null },
      { weak: [{ section: 'math', total: 1, wrong: 1 }] },
      { weak: [{ section: 'cloze', total: 1, wrong: 2 }] },
      { weak: [{ section: 'cloze', total: 1.5, wrong: 1 }] },
      { weak: [{ section: 'cloze', total: 3, wrong: 1, name: 'x' }] },
      { weak: [{ section: 'cloze', total: 3, wrong: 1 }, { section: 'cloze', total: 3, wrong: 1 }] },
      { weak: ASSIST_SECTIONS.slice(0, 7).map((section) => ({ section, total: 3, wrong: 1 })) },
    ];
    for (const over of bad) expect((await send(s, 'POST', '/threads', ask(over))).status, JSON.stringify(over)).toBe(400);
    expect([count(s.env, 'ai_ops'), s.site.requests.length]).toEqual([0, 0]);
  });

  it('附的題目讀不到（不存在、或站內資料壞了）：預扣之前就拒絕，兩個端點都一樣，不留下任何東西', async () => {
    const s = chatSetup();
    const { id } = await turn(s, ask());
    const before = count(s.env, 'ai_ops');
    const gone = { about: { ref: 'bank:ai.vo.000000@1#1', choice: null } };
    for (const path of ['/threads', `/threads/${id}/messages`]) {
      expect(await send(s, 'POST', path, ask(gone))).toMatchObject({ status: 409, body: { error: { code: 'assist_source_unavailable', reason: 'about_unavailable' } } });
    }
    const down = chatSetup();
    down.site = fakeSite(Object.fromEntries(Object.keys(teachFiles()).map((k) => [k, 500])));
    expect((await send(down, 'POST', '/threads', ask({ about: { ref: VO1, choice: 'B' } }))).status).toBe(409);
    expect([count(s.env, 'ai_ops') - before, count(s.env, 'assist_cases'), count(down.env, 'ai_ops'), count(down.env, 'assist_cases')]).toEqual([0, 1, 0, 0]);
  });

  it('站內資料壞了：沒附題目的提問照常送出與回答，送出時完全不讀站內資料', async () => {
    const s = chatSetup();
    s.site = fakeSite(Object.fromEntries(Object.keys(teachFiles()).map((k) => [k, 'throw'])));
    const res = await send(s, 'POST', '/threads', ask());
    expect(res.status).toBe(202);
    expect(s.site.requests).toEqual([]);
    const fake = json(chatOutput());
    await runMessage(s, fake);
    expect((await messages(s, res.body.thread_id))[0].status).toBe('done');
    expect(fake.requests[0]!.userText).toContain('Website data: none');
    expect(fake.requests[0]!.userText).toContain('no matching question');
  });

  it('同一句話附不同的題目不是重複送出；同一題連送兩次才是', async () => {
    const s = chatSetup();
    const a = await send(s, 'POST', '/threads', ask({ about: { ref: VO1, choice: 'B' } }));
    expect(await send(s, 'POST', '/threads', ask({ about: { choice: 'B', ref: VO1 } }))).toEqual(a);
    const b = await send(s, 'POST', '/threads', ask({ about: { ref: VO1, choice: null } }));
    expect(b.status).toBe(202);
    expect(b.body.thread_id).not.toBe(a.body.thread_id);
    expect(count(s.env, 'assist_cases')).toBe(2);
  });
});

describe('學生正在問的那一題', () => {
  it('答錯：題目、選項、選擇與答案都在請求裡；存的只有代號與選項；詳情、匯出看得到 about', async () => {
    const s = chatSetup();
    const about = { ref: RD2, choice: 'A' };
    const sent = await send(s, 'POST', '/threads', ask({ text: '為什麼不是我選的這個？', about }));
    expect(meta(s)).toEqual({ task: 'chat', about });
    expect((await messages(s, sent.body.thread_id))[0]).toMatchObject({ status: 'queued', about });
    const fake = json(chatOutput());
    await runMessage(s, fake);
    const text = fake.requests[0]!.userText;
    expect(text).toContain(RD_STEM);
    expect(text).toMatch(/Student chose: \(A\)\nAnswer key: \(C\)\nResult: wrong/);
    expect(meta(s)).toMatchObject({ task: 'chat', about });
    expect((await messages(s, sent.body.thread_id))[0]).toMatchObject({ status: 'done', about });
    expect((await buildExport(s.env.DB, s.user.id))!.chats![0]).toMatchObject({ messages: [{ about }] });
    const stored = JSON.stringify([row(s.env, 'SELECT * FROM assist_cases'), row(s.env, 'SELECT * FROM assist_turns'), s.env.DB.sqlite.prepare('SELECT * FROM ops_events').all()]);
    expect(stored).not.toContain('winner keep her boat');
    expect(stored).not.toContain('covered it with wax');
  });

  it('還沒作答：請模型不要說出答案', async () => {
    const { text } = await turn(chatSetup(), ask({ text: '這一題怎麼想？', about: { ref: VO1, choice: null } }));
    expect(text).toContain('Student has not answered.');
    expect(text).toMatch(/do not state it or hint/);
  });

  it('送出後題目才讀不到：不呼叫模型，重送；恢復後照常回答；一直讀不到就退還，about 還在', async () => {
    const s = chatSetup();
    const files = s.site.files;
    const sent = await send(s, 'POST', '/threads', ask({ text: '這一題怎麼想？', about: { ref: VO1, choice: 'B' }, weak: [{ section: 'cloze', total: 9, wrong: 4 }] }));
    const fake = json(chatOutput());
    const down = fakeSite({});
    s.site = down;
    expect((await runMessage(s, fake)).retried).toBeTruthy();
    expect(fake.requests).toHaveLength(0);
    s.site = fakeSite(files);
    expect((await runMessage(s, fake, { attempts: 2 })).acked).toBe(true);
    expect(fake.requests[0]!.userText).toContain(STEM);
    expect((await messages(s, sent.body.thread_id))[0].status).toBe('done');

    const t = chatSetup();
    const lost = await send(t, 'POST', '/threads', ask({ text: '這一題怎麼想？', about: { ref: VO1, choice: 'B' }, weak: [{ section: 'cloze', total: 9, wrong: 4 }] }));
    t.site = down;
    for (let n = 1; n <= 4; n += 1) await runMessage(t, fake, { attempts: n });
    expect(fake.requests).toHaveLength(1);
    expect((await messages(t, lost.body.thread_id))[0]).toMatchObject({ status: 'failed', failure: 'internal', about: { ref: VO1, choice: 'B' } });
    expect(row(t.env, 'SELECT status, points_charged FROM ai_ops')).toEqual({ status: 'refunded', points_charged: 0 });
    // 錯題次數用不到了，一起拿掉。
    expect(meta(t)).toEqual({ task: 'chat', about: { ref: VO1, choice: 'B' } });
  });
});

describe('AI 附的練習題', () => {
  it('選候選裡的一題：回覆帶 item_ref；給模型看的候選沒有答案', async () => {
    const s = chatSetup();
    const { message, text } = await turn(s, ask(), 'choose', undefined, { reply_zh: '先看空格前後的搭配，再選。' });
    expect([VO1, VO2]).toContain(message.reply.item_ref);
    expect(message.reply.item_ref).toBe(firstId(text));
    expect(text).not.toMatch(/Answer key/);
    expect(meta(s).shown).toContain(message.reply.item_ref);
    expect(meta(s).counts.items_dropped).toBe(0);
  });

  it('不在候選裡的、編造的代號：不附，文字照常；空字串不算丟掉', async () => {
    for (const [ref, dropped] of [[RD2, 1], ['bank:ai.vo.ffffff@1#1', 1], ['隨便', 1], ['', 0]] as const) {
      const s = chatSetup();
      const { message } = await turn(s, ask(), { item_ref: ref });
      expect(message.reply, ref).not.toHaveProperty('item_ref');
      expect(message.reply.reply).toContain('判別式');
      expect(meta(s).counts.items_dropped, ref).toBe(dropped);
    }
  });

  it('回覆或追問先說出答案：不附那一題；有身心安全疑慮、離題時也不附', async () => {
    for (const output of [
      { reply_zh: '試試這題，答案是 (A)。' },
      { reply_zh: '試試這題。', chips_zh: ['為什麼要選 A？'] },
      { reply_zh: '有我在，先找信任的大人談談。', safety_flag: 'self_harm_risk' },
      { reply_zh: '離題', off_topic: true },
    ]) {
      const { message } = await turn(chatSetup(), ask(), 'choose', undefined, output);
      expect(message.status).toBe('done');
      expect(message.reply, JSON.stringify(output)).not.toHaveProperty('item_ref');
    }
  });

  it.each([
    ['答案是 B', true],
    ['正確答案：（Ｂ）', true],
    ['所以選 **B**。', true],
    ['應該選 (B) loose', true],
    ['(B) 才是對的', true],
    ['The correct answer is B.', true],
    ['正解就是「loose」', true],
    ['答案是 loosen 的變化', false],
    ['答案是 C', false],
    ['先看 (B) 和 (C) 的差別', false],
    ['loose 是「鬆的」，常見搭配是 loose clothes', false],
    ['Basic 的題目先練起', false],
  ])('洩題檢查：%s → %s', (text, expected) => {
    expect(statesAnswer(text, { answer: 'B', options: { A: 'tight', B: 'loose', C: 'empty', D: 'quiet' } })).toBe(expected);
  });

  it('選項有特殊字元也不出錯', () => {
    expect(statesAnswer('答案是 It costs $5 (or more).', { answer: 'A', options: { A: 'It costs $5 (or more).', B: 'x' } })).toBe(true);
  });

  it('同一則訊息送兩次：只呼叫、結算一次，附的題目不變', async () => {
    const s = chatSetup();
    const sent = await send(s, 'POST', '/threads', ask());
    const fake = choosing();
    await runMessage(s, fake);
    const saved = meta(s);
    await runMessage(s, choosing({ reply_zh: '換一題。' }), { opId: sent.body.op_id, attempts: 2 });
    expect(fake.requests).toHaveLength(1);
    expect(meta(s)).toEqual(saved);
    expect((await messages(s, sent.body.thread_id))[0].reply).toMatchObject({ reply: '試試看。', item_ref: firstId(fake.requests[0]!.userText) });
    expect(row(s.env, 'SELECT COUNT(*) AS n FROM ai_calls').n).toBe(1);
  });

  it('重送：每次能附的都是那一次請求裡的候選；第一次讀不到站內資料，下一次讀得到就有題目', async () => {
    const s = chatSetup();
    const files = s.site.files;
    const sent = await send(s, 'POST', '/threads', ask());
    s.site = fakeSite({});
    const limited = new FakeAnthropic(() => errorResponse(529, 'overloaded_error', 'busy'));
    expect((await runMessage(s, limited)).retried).toBeTruthy();
    expect(limited.requests[0]!.userText).not.toContain('<practice_candidates>');
    s.site = fakeSite(files);
    const fake = choosing();
    await runMessage(s, fake, { attempts: 2 });
    const ref = (await messages(s, sent.body.thread_id))[0].reply.item_ref;
    expect(fake.requests[0]!.userText).toContain(`id: ${ref}`);
    expect(meta(s).shown).toContain(ref);
  });

  it('格式不符在同一次投遞裡重試：兩次請求一樣，候選也一樣', async () => {
    const s = chatSetup();
    await send(s, 'POST', '/threads', ask());
    const fake: FakeAnthropic = new FakeAnthropic((r, i) => fake.json(i === 0 ? { reply_zh: 1 } : chatOutput({ reply_zh: '試試看。', item_ref: firstId(r.userText) })));
    await runMessage(s, fake);
    expect(fake.requests).toHaveLength(2);
    expect(fake.requests[1]!.userText).toBe(fake.requests[0]!.userText);
    expect(row(s.env, 'SELECT json_extract(output_json, \'$.item_ref\') AS r FROM assist_turns').r).toBe(firstId(fake.requests[0]!.userText));
  });
});

describe('先前的對話', () => {
  it('問過、出過的題目不再當候選；請求裡只有代號，沒有舊題目的文字', async () => {
    const s = chatSetup();
    const first = await turn(s, ask({ text: '這一題怎麼想？', about: { ref: VO1, choice: 'B' } }));
    expect(first.text).toContain(STEM);
    const second = await turn(s, ask(), { reply_zh: '試試看。', item_ref: VO2 }, first.id);
    expect(second.text).toContain(`about website question ${VO1}, student chose B`);
    expect(second.text).toContain(`id: ${VO2}`);
    expect(second.text).not.toContain(`id: ${VO1}`);
    expect(second.text).not.toContain(STEM);
    expect(second.message.reply.item_ref).toBe(VO2);
    const third = await turn(s, ask({ text: '再出一題詞彙題' }), {}, first.id);
    expect(third.text).toContain(`practice question ${VO2} under this reply`);
    expect(third.text).not.toContain(`id: ${VO2}`);
    const all = await messages(s, first.id);
    expect(all.map((m: any) => m.about?.ref ?? null)).toEqual([VO1, null, null]);
  });

  it('meta_json 被清空或壞掉的舊訊息不影響接著問', async () => {
    const s = chatSetup();
    const { id } = await turn(s, ask());
    s.env.DB.sqlite.exec(`UPDATE assist_turns SET meta_json = '{"task":"chat","about":{"ref":5}}'`);
    const next = await turn(s, ask({ text: '再來一題' }), {}, id);
    expect(next.message.status).toBe('done');
    expect((await messages(s, id))[0]).not.toHaveProperty('about');
  });
});

describe('錯題次數（weak）', () => {
  const weak: ChatWeakSpot[] = [{ section: 'vocabulary', total: 30, wrong: 3 }, { section: 'reading', total: 12, wrong: 6 }, { section: 'cloze', total: 1, wrong: 1 }, { section: 'structure', total: 9, wrong: 9 }];

  it('要一題但沒說哪一種：出答錯率最高、題數夠的大題；讀書方法裡說錯題也算英文', async () => {
    expect(weakestSection(weak)).toBe('reading');
    expect(weakestSection([{ section: 'cloze', total: 1, wrong: 1 }])).toBe('cloze');
    expect(weakestSection([{ section: 'structure', total: 9, wrong: 9 }, { section: 'reading', total: 9, wrong: 0 }])).toBeNull();
    for (const [subject, text] of [['english', '根據我的錯題，出一題我最需要練的'], ['study', '依我的錯題出一題給我練習']]) {
      const s = chatSetup();
      const res = await turn(s, ask({ subject, text, weak }), 'choose');
      expect(res.text.match(/^id: \S+$/gm), text).toEqual([`id: ${RD2}`]);
      expect(res.message.reply.item_ref).toBe(RD2);
    }
    // 沒有打開開關、或說了別科：照舊。
    const s = chatSetup();
    expect((await turn(s, ask({ subject: 'study', text: '依我的錯題出一題給我練習' }))).text).not.toContain('practice_candidates');
    expect((await turn(chatSetup(), ask({ text: '出一題詞彙題考我', weak }))).text).not.toContain(`id: ${RD2}`);
  });

  it('只有次數、沒有題目：任務行照實說，不說「沒有網站資料」', async () => {
    const res = await turn(chatSetup(), ask({ text: '我該先練什麼？', weak }));
    expect(res.text).toContain('Website data: only the counts in student_patterns. There is no practice question to choose from, so item_ref must be empty.');
    expect(res.text).not.toContain('Website data: none');
  });

  it('沒送就沒有這一塊；送了只有大題與次數；結算後不留下', async () => {
    const s = chatSetup();
    const plain = await turn(s, ask());
    expect(plain.text).not.toContain('student_patterns');
    const weak: ChatWeakSpot[] = [{ section: 'cloze', total: 20, wrong: 8 }, { section: 'reading', total: 0, wrong: 0 }];
    const res = await turn(s, ask({ text: '我該先練什麼？', weak }), {}, plain.id);
    expect(res.text).toContain('<student_patterns>\n- cloze (綜合測驗): 8 wrong out of 20 answered\n</student_patterns>');
    expect(meta(s)).not.toHaveProperty('weak');
  });
});

describe('提示與估計', () => {
  const intent = (text: string, subject: 'english' | 'math' = 'english') => parseTeachIntent(text, [], subject);

  it('指定年度、題號或要一題卻沒有候選時說明；只是問觀念、說不要題目時不說', () => {
    expect(missedLine(intent('113 年學測詞彙題 出一題'))).toMatch(/exam year 113; section 詞彙題\).*no matching question/);
    expect(missedLine(intent('篇章結構出一題給我'))).toContain('篇章結構');
    // 只提到年度、沒有要題目：不能說網站沒有，只提醒不要憑記憶說那一年的事。
    for (const t of ['113 學測的詞彙題難嗎？', '115 學測英文綜合測驗考了哪些重點', '113 年的詞彙題平均答對率多少', '111 年以後的英文作文有什麼改變', '我考完 112 學測了，閱讀一直錯怎麼辦', '117 學測英文會考幾題閱讀']) {
      expect(intent(t).want, t).not.toBe('question');
      expect(missedLine(intent(t)), t).toMatch(/did not look up exam data.*link code exams/);
    }
    // 點名的題目打不開：不說網站沒有這份考卷，也不能猜內容。
    expect(missedLine(intent('114 學測第 47 題怎麼寫'))).toMatch(/question number 47\).*Do not guess.*link code exams/);
    for (const t of ['affect 跟 effect 差在哪？', '不要出題，直接講解 allocate 的用法', '你好']) expect(missedLine(intent(t)), t).toBeNull();
    expect(missedLine(intent('三角函數怎麼念', 'math'))).toBeNull();
  });

  it.each([
    ['出一題翻譯題給我練習', '中譯英', 'translation'],
    ['我想練文意選填，來一題', '文意選填', 'word_bank'],
    ['篇章結構出一題給我', '篇章結構', 'structure'],
    ['給我一題混合題', '混合題', 'mixed'],
    ['出一題英文作文題目', '英文作文', 'essay'],
  ])('對話裡不能作答的大題，指到網站的練習頁：%s', (text, label, code) => {
    const line = missedLine(intent(text), text)!;
    expect(line).toContain(label);
    expect(line).toMatch(new RegExp(`add link code ${code},`));
    expect(line).not.toContain('no matching question');
  });

  it.each(['幫我寫一篇英文作文，題目是我最難忘的旅行，120字', '我最難忘的旅行這篇作文怎麼開頭', '幫我寫一篇英文作文，題目是校園塑膠垃圾', '幫我出英文作文題目的大綱'])('請人寫或改作文不是要題目：%s', (text) => {
    expect(intent(text).tier).toBeNull();
    expect(missedLine(intent(text), text)).toBeNull();
  });

  it('系統提示：題目怎麼用、不先說答案、沒有資料時照實說、英文的教法', () => {
    const t = chatSystemText();
    for (const re of [/Choose at most one, by its exact id in item_ref/, /Never say or hint which option is correct/, /why the chosen option was tempting/, /do not state the key/i, /this chat has no website data/, /say so honestly/, /Discourse logic/, /Sentence structure/, /Collocation/]) expect(t).toMatch(re);
  });

  it('還沒作答的題目只有一套規則；考試壓力不算離題；社會、國文、自然歷屆試題有頁面也有代碼', () => {
    const t = chatSystemText();
    expect(t).toContain('exception: a website question whose Result in <student_answer> is correct or wrong');
    expect(t).not.toMatch(/in either mode, unless/);
    expect(t).toMatch(/in mode explain, give it with the evidence; in mode guide, give one more hint and offer to reveal it/);
    expect(t).toMatch(/Exam stress, motivation, sleep before exams, and time management count as studying, so off_topic stays false/);
    expect(JSON.stringify(outgoingJsonSchema(chatOutputSchema, { inlineRefs: true }))).toContain('exam stress');
    expect(t).toMatch(/- social 做社會歷屆試題/);
    expect(t).toMatch(/- science 做自然歷屆試題/);
    expect(t).toMatch(/- chinese 做國文歷屆試題/);
    expect(t).not.toMatch(/no practice pages/);
  });

  it('最長的合法輸入不超過 inputTokensEstimate（estimateTokens 是保守估計），而且沒有高估太多', () => {
    const tc = taskConfig('assist_chat', loadConfig(chatSetup().env));
    const question = '字'.repeat(CHAT_LIMITS.messageMaxChars);
    const about = { ref: `exam:${'a'.repeat(40)}#999`, choice: 'A' };
    // 一輪剛好填滿 contextChars，和很多短輪，取大的。
    const head = `Student asked (about website question ${about.ref}, student chose A): \nTutor answered: `.length;
    const full = [{ question, reply: '字'.repeat(CHAT_LIMITS.contextChars - head - question.length), about }];
    const many = Array.from({ length: CHAT_LIMITS.roundsPerThread }, () => ({ question: '字'.repeat(60), reply: '字'.repeat(110) }));
    const weak = ASSIST_SECTIONS.slice(0, 6).map((section) => ({ section, total: 99_999, wrong: 99_999 }));
    const missing = { ...intent('篇章結構出一題給我'), years: Array.from({ length: 30 }, (_, i) => 83 + i), no: 99 };
    const schema = JSON.stringify(outgoingJsonSchema(chatOutputSchema, { inlineRefs: true }));
    const sizes = [full, many].map((rounds) => {
      const input = chatCallInput(tc, { subject: 'english', mode: 'explain', rounds, question, weak, teach: { block: '', candidates: [], about: null, intent: missing } });
      return estimateTokens(input.system) + estimateTokens(schema) + estimateTokens(input.content as string) + TEACH_BLOCK_MAX_TOKENS;
    });
    const longest = Math.max(...sizes);
    expect(estimateTokens(full[0]!.reply)).toBeGreaterThan(4_000);
    expect(longest).toBeLessThanOrEqual(tc.inputTokensEstimate);
    expect(longest).toBeGreaterThan(tc.inputTokensEstimate * 0.85);
  });
});
