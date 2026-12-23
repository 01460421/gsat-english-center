/**
 * /ai/apply：AI 未開啟時只有說明、點數規則、申請表（未滿 18 歲多一個勾選）、各狀態的中文說明、額度顯示與錯誤文案。
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AI_TASK_POINTS, ASSIST_LIMITS, EXEMPLAR_LIMITS, assistPoints, type AiQuotaResponse } from '@gsat/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { chinesePointRows } from './AiApplyPage';
import { resetOnboardingRedirectForTests } from './RequireAccount';
import { FEATURES_AUTH_ONLY, FEATURES_ON, VERSIONS, apiError, json, mockApi, renderApp, signedInMe } from './testing';

afterEach(() => resetOnboardingRedirectForTests());

const QUOTA: AiQuotaResponse = {
  ai_status: 'approved',
  tier: 'trial',
  points: { day_used: 3, day_limit: 10, month_used: 12, month_limit: 300 },
  essays: { day_used: 1, day_limit: 3 },
  concurrent: { active: 0, limit: 2 },
  site: { paused: false, budget_available: true },
  approval: { cap: 49, approved: 10, full: false },
  resets_at: { day: '2026-10-08T16:00:00Z', month: '2026-10-31T16:00:00Z' },
  task_points: { translation_grade: 3, essay_grade: 7, essay_ocr: 2, assist_ocr: 2, assist_analyze: 6, assist_followup: 3, assist_report: 10, essay_exemplars: 8, assist_zh_exemplar: 10, assist_chat: 2 },
};

async function openApply() {
  renderApp('/ai/apply');
  await screen.findByRole('heading', { level: 1, name: '申請 AI 批改' }, { timeout: 5000 });
  return screen.getByRole('main');
}

describe('說明與開關', () => {
  it('AI 未開啟：說明與點數規則照常顯示，申請表換成「即將開放」，不打 AI 相關 API', async () => {
    const api = mockApi({ 'GET /api/features': FEATURES_AUTH_ONLY, 'GET /api/me': signedInMe() });
    const main = await openApply();
    expect(await within(main).findByText('AI 批改即將開放')).toBeInTheDocument();
    expect(within(main).getByText('AI 批改，僅供參考')).toBeInTheDocument();
    const table = within(main).getByRole('table');
    expect(within(table).getByRole('row', { name: /中譯英批改.*3 點/ })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /英文作文批改.*7 點/ })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /手寫作文照片辨識.*2 點/ })).toBeInTheDocument();
    expect(within(main).getByText(/每天 30 點、每月 300 點/)).toBeInTheDocument();
    expect(within(main).queryByRole('heading', { name: '申請表' })).not.toBeInTheDocument();
    expect(api.callsTo('GET', '/api/ai/quota')).toHaveLength(0);
  });

  it('AI 開啟但未登入：請先登入', async () => {
    mockApi({ 'GET /api/features': FEATURES_ON, 'GET /api/me': { user: null } });
    const main = await openApply();
    expect(await within(main).findByRole('link', { name: '使用 Google 帳號登入' })).toHaveAttribute(
      'href',
      '/auth/google/start?next=%2Fai%2Fapply',
    );
  });

  it('已登入：「目前狀態」排在說明前面（手機上不用滑兩個螢幕才看得到），點數欄不斷行', async () => {
    mockApi({ 'GET /api/features': FEATURES_ON, 'GET /api/me': signedInMe({ user: { ai_status: 'pending' } }) });
    const main = await openApply();
    const status = await within(main).findByRole('heading', { name: '目前狀態' });
    const about = within(main).getByRole('heading', { name: 'AI 批改是什麼' });
    expect(status.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const cells = within(within(main).getByRole('table')).getAllByRole('cell').filter((c) => /點$/.test(c.textContent ?? ''));
    for (const cell of cells) expect(cell.className).toContain('whitespace-nowrap');
  });

  it('學習助手開放時：說明多一段、點數表多學習助手的幾列（拍照也開放時多拍照轉錄）；關著時沒有', async () => {
    mockApi({
      'GET /api/features': { ...FEATURES_ON, assistant: true, assistantPhoto: true },
      'GET /api/me': signedInMe({ user: { ai_status: 'pending' } }),
    });
    const main = await openApply();
    expect(await within(main).findByRole('link', { name: '學習助手' })).toHaveAttribute('href', '/assistant');
    expect(within(main).getByText(/從錯題或你拍照、貼上的題目請 AI 說明/)).toBeInTheDocument();
    const table = within(main).getByRole('table');
    expect(within(table).getByRole('row', { name: /學習助手：解析（同一個題組每多一題加 2 點，最多 14 點）.*6 點起/ })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /學習助手：追問一次.*3 點/ })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /學習助手：學習報告.*10 點/ })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /學習助手：拍照轉錄題目.*2 點/ })).toBeInTheDocument();
    // 上限與使用須知也涵蓋學習助手（服務條款「三」的每日上限）。
    expect(within(main).getByText('學習報告每天 2 份、拍照轉錄每天 6 次。')).toBeInTheDocument();
    expect(within(main).getByText(/學習助手說明題目考什麼、你錯在哪、正確解法與相關觀念/)).toBeInTheDocument();
    expect(within(main).getByText(/不要在題目、作答、提問、回饋或照片裡寫真實姓名/)).toBeInTheDocument();
  });

  it('學習助手開放、拍照關著（只關拍照的緊急模式）：解析、追問、報告照列，沒有拍照轉錄與「拍照、」', async () => {
    mockApi({
      'GET /api/features': { ...FEATURES_ON, assistant: true },
      'GET /api/me': signedInMe({ user: { ai_status: 'pending' } }),
    });
    const main = await openApply();
    expect(await within(main).findByRole('link', { name: '學習助手' })).toHaveAttribute('href', '/assistant');
    const intro = within(main).getByText(/從錯題或你貼上的題目請 AI 說明/);
    expect(intro.textContent).not.toContain('拍照、');
    const table = within(main).getByRole('table');
    expect(within(table).getByRole('row', { name: /學習助手：解析/ })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /學習助手：追問一次/ })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /學習助手：學習報告/ })).toBeInTheDocument();
    expect(within(table).queryByRole('row', { name: /拍照轉錄題目/ })).not.toBeInTheDocument();
    expect(within(main).getByText('學習報告每天 2 份。')).toBeInTheDocument();
    expect(within(main).getByText(/不要在題目、作答、提問或回饋裡寫真實姓名/)).toBeInTheDocument();
  });

  it('學習助手國文開放時：點數表多國文的幾列，每一列的數字都是 shared 的 assistPoints（條款不寫數字，docs/design/assistant-subjects.md §10）', async () => {
    // 純函式：每一列和 assistPoints 逐一比對（選擇題 6＋2(n−1)、簡答依小題、國寫、追問、拍照 1／2 張）。
    const choice = (n: number) => assistPoints('chinese', 'assist_analyze', { kind: 'zh_choice', items: n });
    const short = (n: number) => assistPoints('chinese', 'assist_analyze', { kind: 'zh_short', items: n });
    expect(chinesePointRows(true)).toEqual([
      [`學習助手國文：選擇題解析（每多一題加 ${choice(2) - choice(1)} 點，最多 ${choice(99)} 點）`, `${choice(1)} 點起`],
      [`學習助手國文：簡答解析（每多一個小題加 ${short(2) - short(1)} 點，最多 ${short(99)} 點）`, `${short(1)} 點起`],
      ['學習助手國文：國寫指導', `${assistPoints('chinese', 'assist_analyze', { kind: 'zh_writing' })} 點`],
      ['學習助手國文：追問一次', `${assistPoints('chinese', 'assist_followup')} 點`],
      ['學習助手國文：拍照轉錄題目', `${assistPoints('chinese', 'assist_ocr', { photos: 1 })} 點（2 張 ${assistPoints('chinese', 'assist_ocr', { photos: 2 })} 點）`],
    ]);
    // 拍照關著（只關國文拍照的緊急模式）時沒有拍照那一列。
    expect(chinesePointRows(false).map(([task]) => task)).not.toContain('學習助手國文：拍照轉錄題目');
    expect(chinesePointRows(false)).toHaveLength(4);

    mockApi({
      'GET /api/features': { ...FEATURES_ON, assistant: true, assistantPhoto: true, assistantSubjects: [{ subject: 'chinese', photo: true }] },
      'GET /api/me': signedInMe({ user: { ai_status: 'pending' } }),
    });
    const main = await openApply();
    await within(main).findByRole('link', { name: '學習助手' });
    const table = within(main).getByRole('table');
    for (const [task, value] of chinesePointRows(true)) {
      const row = within(table).getByRole('row', { name: new RegExp(task.replace(/[()（）]/g, '.')) });
      expect(row).toHaveTextContent(value);
    }
    // 國文的幾列也在表上時，英文那幾列標「學習助手英文」（英文的拍照 2 點不會被看成國文的）；學習報告不分科目。
    expect(within(table).getByRole('row', { name: /學習助手英文：解析（同一個題組每多一題加 2 點，最多 14 點）.*6 點起/ })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /學習助手英文：追問一次.*3 點/ })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /學習助手英文：拍照轉錄題目.*2 點/ })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /學習助手：學習報告.*10 點/ })).toBeInTheDocument();
    expect(within(table).queryByRole('row', { name: /^學習助手：(解析|追問一次|拍照轉錄題目)/ })).not.toBeInTheDocument();
  });

  it('國寫範文開放時（國寫範文設計 §8）：國文的幾列多「國寫範文」一列（點數是 AI_TASK_POINTS）與每天、每題的篇數；沒開時沒有', async () => {
    // 純函式：只在 exemplar 時多一列，點數只來自 shared 的常數。
    expect(chinesePointRows(false, true)).toContainEqual(['學習助手國文：國寫範文（整篇 AI 示範）', `${AI_TASK_POINTS.assist_zh_exemplar} 點`]);
    expect(chinesePointRows(false).map(([task]) => task)).not.toContain('學習助手國文：國寫範文（整篇 AI 示範）');

    mockApi({
      'GET /api/features': { ...FEATURES_ON, assistant: true, assistantSubjects: [{ subject: 'chinese', photo: false, exemplar: true }] },
      'GET /api/me': signedInMe({ user: { ai_status: 'pending' } }),
    });
    const main = await openApply();
    await within(main).findByRole('link', { name: '學習助手' });
    const table = within(main).getByRole('table');
    expect(within(table).getByRole('row', { name: new RegExp(`學習助手國文：國寫範文.整篇 AI 示範.*${AI_TASK_POINTS.assist_zh_exemplar} 點`) })).toBeInTheDocument();
    expect(
      within(main).getByText(`國寫範文每天最多 ${ASSIST_LIMITS.zhExemplarsPerDay} 篇、同一題最多 ${ASSIST_LIMITS.zhExemplarsPerCase} 篇（在國寫範文頁直接選題或貼上題目，或在學習助手看過國寫指導之後）。`),
    ).toBeInTheDocument();
  });

  it('國寫範文沒開（國文開著）：點數表沒有「國寫範文」那一列', async () => {
    mockApi({
      'GET /api/features': { ...FEATURES_ON, assistant: true, assistantSubjects: [{ subject: 'chinese', photo: false }] },
      'GET /api/me': signedInMe({ user: { ai_status: 'pending' } }),
    });
    const main = await openApply();
    await within(main).findByRole('link', { name: '學習助手' });
    expect(within(main).getByRole('row', { name: /學習助手國文：國寫指導/ })).toBeInTheDocument();
    expect(within(main).queryByText(/國寫範文/)).not.toBeInTheDocument();
  });

  it('作文範文開放時：說明多一段（連到作文範文）、點數表多一列（點數是 task_points／AI_TASK_POINTS）、每天的組數上限；關著時沒有', async () => {
    mockApi({
      'GET /api/features': { ...FEATURES_ON, essayExemplars: true },
      'GET /api/me': signedInMe({ user: { ai_status: 'pending' } }),
    });
    const main = await openApply();
    expect(await within(main).findByRole('link', { name: '作文範文' })).toHaveAttribute('href', '/writing/essay/exemplars');
    expect(within(main).getByText(/請不要當成自己的作品繳交/)).toBeInTheDocument();
    const table = within(main).getByRole('table');
    expect(within(table).getByRole('row', { name: new RegExp(`作文範文.*${AI_TASK_POINTS.essay_exemplars} 點`) })).toBeInTheDocument();
    expect(within(main).getByText(`作文範文每天最多 ${EXEMPLAR_LIMITS.setsPerDay} 組（共用的範文也算一組）。`)).toBeInTheDocument();
    expect(within(main).getByText('台灣時間 00:00 重置；批改或產生範文失敗會全額退還點數。')).toBeInTheDocument();
    // 使用須知：能做的加上作文範文；不能做的是「替你寫要繳交的作文」（作文範文只供參考）。
    expect(within(main).getByText(/AI 能做的/)).toHaveTextContent('作文範文依你選或輸入的題目寫出三個層級的範文與說明');
    expect(within(main).getByText(/AI 不能做的/)).toHaveTextContent('替你寫要繳交的作文（作文範文只供參考）');
  });

  it('學習聊天開放時：說明多一段（連到聊天、寫明可能有錯與不是諮商）、點數表多一列（點數是 task_points）；關著時沒有', async () => {
    mockApi({
      'GET /api/features': { ...FEATURES_ON, chat: true },
      'GET /api/me': signedInMe({ user: { ai_status: 'approved' } }),
      'GET /api/ai/quota': { ...QUOTA, task_points: { ...QUOTA.task_points, assist_chat: 0 } },
    });
    const main = await openApply();
    expect(await within(main).findByText(/直接打字問課業問題。回答由 AI 產生，可能有錯；它不是心理諮商或緊急求助服務/)).toBeInTheDocument();
    expect(within(main).getByRole('link', { name: '學習聊天' })).toHaveAttribute('href', '/chat');
    expect(await within(main).findByRole('row', { name: /學習聊天：請 AI 回答一次.*0 點/ })).toBeInTheDocument();
  });

  it('學習聊天關著：說明與點數表沒有學習聊天', async () => {
    mockApi({ 'GET /api/features': FEATURES_ON, 'GET /api/me': signedInMe({ user: { ai_status: 'approved' } }), 'GET /api/ai/quota': QUOTA });
    const main = await openApply();
    expect(within(main).getByRole('table')).not.toHaveTextContent('學習聊天');
    expect(within(main).queryByText(/直接打字問課業問題/)).not.toBeInTheDocument();
  });

  it('學習助手關著：說明與點數表沒有學習助手', async () => {
    mockApi({ 'GET /api/features': FEATURES_ON, 'GET /api/me': signedInMe({ user: { ai_status: 'pending' } }) });
    const main = await openApply();
    await within(main).findByRole('heading', { name: 'AI 批改是什麼' });
    expect(within(main).queryByText(/學習助手/)).not.toBeInTheDocument();
    // 作文範文也關著：沒有作文範文的說明與那一列。
    expect(within(main).queryByText(/作文範文/)).not.toBeInTheDocument();
    expect(within(main).getByText('台灣時間 00:00 重置；批改失敗會全額退還點數。')).toBeInTheDocument();
  });

  it('全站暫停中：狀態區塊提示 AI 功能暫停中', async () => {
    mockApi({ 'GET /api/features': { ...FEATURES_ON, aiPaused: true }, 'GET /api/me': signedInMe(), 'GET /api/ai/quota': QUOTA });
    const main = await openApply();
    expect(await within(main).findByText(/AI 功能暫停中/)).toBeInTheDocument();
  });
});

describe('申請', () => {
  it('18 歲以上：填用途並同意 AI 處理後送出，畫面改成審核中', async () => {
    const user = userEvent.setup();
    let status = 'none';
    const api = mockApi({
      'GET /api/features': FEATURES_ON,
      'GET /api/me': () => json(signedInMe({ user: { ai_status: status as 'none' } })),
      'GET /api/ai/quota': () => apiError('not_implemented', 501),
      'POST /api/ai/apply': () => {
        status = 'pending';
        return json({ ai_status: 'pending' });
      },
    });
    const main = await openApply();
    expect(await within(main).findByRole('heading', { level: 2, name: '申請表' })).toBeInTheDocument();
    expect(within(main).getByText('尚未申請')).toBeInTheDocument();
    expect(within(main).getByRole('heading', { level: 2, name: 'AI 處理說明' })).toBeInTheDocument();
    expect(within(main).queryByRole('checkbox', { name: /法定代理人/ })).not.toBeInTheDocument();

    const submit = within(main).getByRole('button', { name: '送出申請' });
    expect(submit).toBeDisabled();
    await user.type(within(main).getByRole('textbox', { name: /想用 AI 批改做什麼/ }), '準備學測作文');
    expect(submit).toBeDisabled();
    const consent = within(main).getByRole('checkbox', { name: new RegExp(`同意 AI 處理說明（${VERSIONS.ai} 版）`) });
    // 勾選文字和 AI 處理說明第一點同一個範圍：學習助手送出的內容也在裡面（docs/design/learning-assistant.md §4.17）。
    expect(consent).toHaveAccessibleName(
      /我使用 AI 批改、作文範文、學習助手等 AI 功能時，下面這些內容會傳給 Anthropic 的 API 處理，處理地點可能在台灣境外：AI 批改的翻譯與作文（手寫作文是照片）；產生作文範文時我輸入或貼上的題目文字（含圖片描述）；學習助手的題目照片、題目文字、我選的科目與題型、我的作答（含簡答與作文段落）、我提供的講義答案（選擇題）與提問；產生學習報告時/,
    );
    await user.click(consent);
    expect(submit).toBeEnabled();
    await user.click(submit);

    expect(await within(main).findByText('審核中')).toBeInTheDocument();
    expect(within(main).getByText(/正在等站主審核/)).toBeInTheDocument();
    expect(within(main).queryByRole('heading', { name: '申請表' })).not.toBeInTheDocument();
    // 核准前可以先回寫作練習用自我檢核。
    expect(within(main).getByRole('link', { name: '先用自我檢核練習寫作' })).toHaveAttribute('href', '/writing');
    expect(api.callsTo('POST', '/api/ai/apply')[0]?.body).toEqual({
      note: '準備學測作文',
      ai_consent_version: VERSIONS.ai,
      guardian_ack: false,
    });
  });

  it('未滿 18 歲：要多勾「已告知法定代理人」，送出 guardian_ack: true', async () => {
    const user = userEvent.setup();
    const api = mockApi({
      'GET /api/features': FEATURES_ON,
      'GET /api/me': signedInMe({ user: { age_band: 'under18' } }),
      'POST /api/ai/apply': { ai_status: 'waitlist' },
    });
    const main = await openApply();
    await user.type(await within(main).findByRole('textbox', { name: /想用 AI 批改做什麼/ }), '練翻譯');
    await user.click(within(main).getByRole('checkbox', { name: /同意 AI 處理說明/ }));
    const submit = within(main).getByRole('button', { name: '送出申請' });
    expect(submit).toBeDisabled();
    await user.click(within(main).getByRole('checkbox', { name: /已告知法定代理人/ }));
    await user.click(submit);
    expect(await within(main).findByText('候補中')).toBeInTheDocument();
    expect(within(main).getByText(/本月的 AI 批改名額已滿/)).toBeInTheDocument();
    expect(api.callsTo('POST', '/api/ai/apply')[0]?.body).toMatchObject({ guardian_ack: true });
  });

  it('申請太頻繁（rate_limited）：中文提示，可再送', async () => {
    const user = userEvent.setup();
    mockApi({
      'GET /api/features': FEATURES_ON,
      'GET /api/me': signedInMe({ user: { ai_status: 'rejected' } }),
      'POST /api/ai/apply': () => apiError('rate_limited', 429),
    });
    const main = await openApply();
    expect(await within(main).findByText('未通過')).toBeInTheDocument();
    expect(within(main).getByText(/最多申請 10 次/)).toBeInTheDocument();
    await user.type(within(main).getByRole('textbox', { name: /想用 AI 批改做什麼/ }), '再申請一次');
    await user.click(within(main).getByRole('checkbox', { name: /同意 AI 處理說明/ }));
    await user.click(within(main).getByRole('button', { name: '送出申請' }));
    expect(await within(main).findByRole('alert')).toHaveTextContent('申請太頻繁，或已達申請次數上限（每次至少間隔 60 秒、每個帳號最多 10 次）。');
  });

  it('AI 處理說明的版本和後端不同：停用送出', async () => {
    mockApi({
      'GET /api/features': FEATURES_ON,
      'GET /api/me': signedInMe({ consent_versions: { privacy: '2026-10-08', terms: '2026-10-08', ai: '2027-02-01' } }),
    });
    const main = await openApply();
    expect(await within(main).findByText('AI 處理說明剛剛更新了')).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: '送出申請' })).toBeDisabled();
  });
});

describe('各狀態', () => {
  it('已核准：顯示今日與本月用量（來自 /api/ai/quota）與寫作練習連結，上限也改用額度回應', async () => {
    mockApi({
      'GET /api/features': FEATURES_ON,
      'GET /api/me': signedInMe({ user: { ai_status: 'approved', ai_tier: 'trial' } }),
      'GET /api/ai/quota': QUOTA,
    });
    const main = await openApply();
    expect(await within(main).findByText('已用 3／10 點')).toBeInTheDocument();
    expect(within(main).getByText(/點（台灣時間 00:00 重置）/)).toHaveTextContent('7 點（台灣時間 00:00 重置）');
    expect(within(main).getByText('已用 12／300 點')).toBeInTheDocument();
    expect(within(main).getByText('已批改 1／3 篇')).toBeInTheDocument();
    expect(within(main).getByText(/每天 10 點、每月 300 點/)).toBeInTheDocument();
    expect(within(main).getByText('額度等級：試用')).toBeInTheDocument();
    expect(within(main).getByRole('link', { name: '前往寫作練習' })).toHaveAttribute('href', '/writing');
    expect(within(main).queryByRole('heading', { name: '申請表' })).not.toBeInTheDocument();
  });

  it('已核准但 AI 處理說明改版（pending_ai_consents）：重新勾選後送 POST /api/me/consents', async () => {
    const user = userEvent.setup();
    const api = mockApi({
      'GET /api/features': FEATURES_ON,
      'GET /api/me': signedInMe({
        user: { ai_status: 'approved', age_band: 'under18' },
        pending_ai_consents: ['ai_processing', 'guardian_ack'],
      }),
      'GET /api/ai/quota': QUOTA,
      'POST /api/me/consents': () =>
        json(signedInMe({ user: { ai_status: 'approved', age_band: 'under18' }, pending_ai_consents: [] })),
    });
    const main = await openApply();
    expect(await within(main).findByText('請重新確認 AI 處理說明')).toBeInTheDocument();
    expect(within(main).getByText(/重新同意後才能繼續使用 AI 批改、作文範文、學習助手等 AI 功能；其他功能不受影響/)).toBeInTheDocument();
    // 改了什麼：AI 處理說明這一版的 changes。
    expect(within(main).getByText(`${VERSIONS.ai} 版更新的內容：`)).toBeInTheDocument();
    expect(within(main).getByText(/範圍加上學習聊天/)).toBeInTheDocument();
    expect(within(main).getByRole('checkbox', { name: /同意 AI 處理說明/ })).toHaveAccessibleName(/學習聊天裡我打的訊息、這段對話先前的問答/);
    expect(within(main).getByRole('checkbox', { name: /同意 AI 處理說明/ })).toHaveAccessibleName(/學習助手的題目照片、題目文字、我選的科目與題型/);
    const submit = within(main).getByRole('button', { name: '同意並繼續使用' });
    await user.click(within(main).getByRole('checkbox', { name: /同意 AI 處理說明/ }));
    expect(submit).toBeDisabled();
    await user.click(within(main).getByRole('checkbox', { name: /已告知法定代理人/ }));
    await user.click(submit);
    await waitFor(() => expect(within(main).queryByText('請重新確認 AI 處理說明')).not.toBeInTheDocument());
    expect(api.callsTo('POST', '/api/me/consents')[0]?.body).toEqual({
      items: [
        { kind: 'ai_processing', version: VERSIONS.ai, granted: true },
        { kind: 'guardian_ack', version: VERSIONS.ai, granted: true },
      ],
    });
  });

  it('管理員（不限點數）：用量顯示「不限」，說明區仍顯示一般規則', async () => {
    const huge = 1_000_000_000;
    mockApi({
      'GET /api/features': FEATURES_ON,
      'GET /api/me': signedInMe({ user: { role: 'admin', ai_status: 'approved', ai_tier: 'unlimited' } }),
      'GET /api/ai/quota': {
        ...QUOTA,
        tier: 'unlimited',
        points: { day_used: 14, day_limit: huge, month_used: 40, month_limit: huge },
        essays: { day_used: 2, day_limit: huge },
      },
    });
    const main = await openApply();
    expect(await within(main).findByText('不限點數')).toBeInTheDocument();
    expect(within(main).getByText('已用 14 點（不限）')).toBeInTheDocument();
    expect(within(main).getByText('已批改 2 篇（不限）')).toBeInTheDocument();
    expect(within(main).getByText(/每天 30 點、每月 300 點/)).toBeInTheDocument();
    expect(within(main).queryByText(/1000000000/)).not.toBeInTheDocument();
  });

  it('名額已滿（approval.full）：申請表先說明會排入候補', async () => {
    mockApi({
      'GET /api/features': FEATURES_ON,
      'GET /api/me': signedInMe(),
      'GET /api/ai/quota': { ...QUOTA, ai_status: 'none', approval: { cap: 49, approved: 49, full: true } },
    });
    const main = await openApply();
    expect(await within(main).findByText('本月名額已滿')).toBeInTheDocument();
    expect(within(main).getByText(/會先排入候補/)).toBeInTheDocument();
    expect(within(main).getByRole('button', { name: '送出申請' })).toBeInTheDocument();
  });

  it('使用須知：能做、不能做、不要放個資、遇到不當內容怎麼辦', async () => {
    mockApi({ 'GET /api/features': FEATURES_ON, 'GET /api/me': { user: null } });
    const main = await openApply();
    // 收在 <details>（手機上不要把目前狀態與申請表擠到好幾個螢幕以下）；內容仍在頁面上。
    expect(await within(main).findByText(/^使用須知/, { selector: 'summary' })).toBeInTheDocument();
    expect(within(main).getByText(/AI 能做的/)).toBeInTheDocument();
    expect(within(main).getByText(/AI 不能做的/)).toBeInTheDocument();
    expect(within(main).getByText(/不要在題目或作答裡寫真實姓名/)).toBeInTheDocument();
    // 作文範文關著時：不能做的照樣是「替你寫要繳交的作文」，不提作文範文；能做的也沒有作文範文。
    expect(within(main).getByText(/AI 不能做的/)).toHaveTextContent('替你寫要繳交的作文。');
    expect(within(main).getByText(/AI 不能做的/).textContent).not.toContain('作文範文');
    expect(within(main).getByText(/AI 能做的/).textContent).not.toContain('作文範文');
    expect(within(main).getByText(/不恰當或讓你不舒服的內容/)).toBeInTheDocument();
  });

  it('已停用：只顯示狀態說明，沒有申請表', async () => {
    mockApi({ 'GET /api/features': FEATURES_ON, 'GET /api/me': signedInMe({ user: { ai_status: 'suspended' } }) });
    const main = await openApply();
    expect(await within(main).findByText('已停用')).toBeInTheDocument();
    expect(within(main).getByText(/AI 批改目前已停用/)).toBeInTheDocument();
    expect(within(main).queryByRole('button', { name: '送出申請' })).not.toBeInTheDocument();
  });
});
