/**
 * 家教沒有對這位學生開放時（AI_TUTOR 是 off，或 admin 而他不是管理員），聊天送給模型的請求和家教上線前逐位元相同（docs/design/tutor.md §9）。
 * HASHES 是改動之前的程式算出來的（整個請求本體的 SHA-256）。有意改線上的聊天提示時才重算，並把 CHAT_TEMPLATE_VERSION 加一。
 * 2026-12-24 併入 main 的自然科（提示多一句 science 頁、CHAT_LINKS 多 science）後重算；把那兩處拿掉，算出來仍是併入前的五個值。
 * 同一天再併入分科數學（只有 CHAT_LINKS 改變），用同樣的方法核對後重算。CHAT_LINKS 改了就會跟著變。
 * 併入 101–110 舊卷與國綜後再重算：在還沒有家教程式的提交（31c6f70）跑同一支測試，五個值和合併後完全相同。
 */
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetD8ForTests } from '../src/ai/d8';
import { FakeAnthropic } from './helpers/anthropic';
import { chatBody, chatOutput, chatSetup, RD2, row, runMessage, send, VO1 } from './helpers/chat';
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

const weak = [{ section: 'cloze', total: 9, wrong: 4 }];
const CASES: Record<string, Array<Record<string, unknown>>> = {
  plain: [chatBody()],
  about_wrong: [chatBody({ subject: 'english', text: '為什麼不是我選的這個？', about: { ref: VO1, choice: 'B' } })],
  about_unanswered: [chatBody({ subject: 'english', text: '這一題怎麼想？', mode: 'guide', about: { ref: RD2, choice: null } })],
  weak: [chatBody({ subject: 'english', text: '我該先補哪裡？', weak })],
  second_round: [chatBody({ subject: 'english', text: '這一題怎麼想？', about: { ref: VO1, choice: 'B' } }), chatBody({ text: '那如果是另一個呢？' })],
};
const HASHES: Record<string, string> = {
  plain: '09a973c2efc3eda862a14ef7c1877770',
  about_wrong: 'db72863afea006b19bdfa51411a3f8d5',
  about_unanswered: '22f197d3ad6ed1ed24517187913176b8',
  weak: '22382e344e91e4438dd52c44c24f37fe',
  second_round: 'fdeaa1c2b11d4b691e842e233942ab49',
};

async function hashes(mode?: string) {
  const out: Record<string, string> = {};
  for (const [name, bodies] of Object.entries(CASES)) {
    const s = chatSetup(mode === undefined ? {} : { AI_TUTOR: mode });
    let thread = '';
    let sent = '';
    for (const body of bodies) {
      const res = await send(s, 'POST', thread === '' ? '/threads' : `/threads/${thread}/messages`, body);
      expect(res.status).toBe(202);
      expect(JSON.parse(row(s.env, 'SELECT meta_json FROM assist_turns ORDER BY seq DESC').meta_json)).toEqual({ task: 'chat', ...(body['about'] ? { about: body['about'] } : {}), ...(body['weak'] ? { weak: body['weak'] } : {}) });
      thread = res.body.thread_id;
      const fake: FakeAnthropic = new FakeAnthropic(() => fake.json(chatOutput()));
      await runMessage(s, fake);
      sent = JSON.stringify(fake.requests[0]!.body);
    }
    out[name] = createHash('sha256').update(sent).digest('hex').slice(0, 32);
  }
  return out;
}

describe('家教沒有開放時，聊天的請求和以前逐位元相同', () => {
  it('沒設定、off、admin（一般學生）', async () => {
    for (const mode of [undefined, 'off', 'admin']) expect(await hashes(mode), String(mode)).toEqual(HASHES);
  });
});
