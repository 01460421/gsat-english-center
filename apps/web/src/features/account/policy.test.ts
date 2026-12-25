/**
 * 條款版本必須和後端的現行版本一致（apps/api/wrangler.toml 與 src/config.ts）：不一致時歡迎頁會停用同意按鈕，
 * 所有新使用者都卡在首次設定。改版時這個測試提醒三處一起改。另外測 next 參數的過濾。
 */
import { describe, expect, it } from 'vitest';
import configTs from '../../../../api/src/config.ts?raw';
import wranglerToml from '../../../../api/wrangler.toml?raw';
import { AI_TASK_POINTS, ASSIST_LIMITS, CHAT_LIMITS, EXEMPLAR_LIMITS, PHOTO_MAX_AGE_HOURS } from '@gsat/shared';
import {
  AI_CONSENT_VERSION,
  AI_PROCESSING_NOTICE,
  PRIVACY_POLICY,
  PRIVACY_POLICY_VERSION,
  TERMS_OF_SERVICE,
  TERMS_VERSION,
  formatVersionDate,
  type PolicyDoc,
} from './policy';
import { safeNext } from './ui';
import { aiConsentLabel } from './AiApplyPage';

/** 某一段的全文（標題以 heading 開頭）。 */
function sectionText(doc: PolicyDoc, heading: string): string {
  const sec = doc.sections.find((x) => x.heading.startsWith(heading));
  expect(sec, heading).toBeDefined();
  return [...(sec?.paragraphs ?? []), ...(sec?.bullets ?? [])].join('\n');
}

function tomlVar(name: string): string | undefined {
  return new RegExp(`^${name}\\s*=\\s*"([^"]*)"`, 'm').exec(wranglerToml)?.[1];
}

function configDefault(name: string): string | undefined {
  return new RegExp(`${name}:\\s*'([^']*)'`).exec(configTs)?.[1];
}

describe('條款版本與後端一致', () => {
  it.each([
    ['PRIVACY_POLICY_VERSION', PRIVACY_POLICY_VERSION],
    ['TERMS_VERSION', TERMS_VERSION],
    ['AI_CONSENT_VERSION', AI_CONSENT_VERSION],
  ])('%s', (name, version) => {
    expect(tomlVar(name)).toBe(version);
    expect(configDefault(name)).toBe(version);
  });

  it('內文物件帶的就是這些版本', () => {
    expect(PRIVACY_POLICY.version).toBe(PRIVACY_POLICY_VERSION);
    expect(TERMS_OF_SERVICE.version).toBe(TERMS_VERSION);
    expect(AI_PROCESSING_NOTICE.version).toBe(AI_CONSENT_VERSION);
    expect(formatVersionDate('2026-10-08')).toBe('2026 年 10 月 8 日');
  });

  it('隱私權說明涵蓋自訂作文題目（docs/design/custom-essay.md §6.10）', () => {
    const text = JSON.stringify(PRIVACY_POLICY.sections);
    expect(text).toContain('自己輸入或貼上的作文題目');
    expect(text).toContain('你自己在作答或自訂題目裡輸入的文字除外');
    expect(text).toContain('請不要在作答、自訂題目、提問或回饋中寫下');
  });

  it('自動遮掉聯絡方式的說法和實際範圍一致：只說「常見格式」，其他寫法請自己刪除（security-4）', async () => {
    const { normalizeCustomPromptText } = await import('@gsat/shared');
    const text = JSON.stringify(PRIVACY_POLICY);
    expect(text).not.toContain('題目裡的 email 與電話會自動遮掉');
    expect(text).toContain('常見格式的 email、手機與市話號碼會自動遮掉');
    expect(text).toContain('其他寫法的聯絡方式請自己刪除');
    // 「常見格式」真的會遮：email、手機、加括號、連字號、空白分隔或不分隔的市話。
    for (const contact of ['amy@example.com', '0912-345-678', '(02)2771-1234', '02-2771-1234', '02 2771 1234', '0227711234']) {
      expect(normalizeCustomPromptText(`聯絡：${contact}`).masked, contact).toBe(1);
    }
  });

  it('隱私權說明涵蓋必要事項：非營利、蒐集項目、Anthropic、照片刪除、匯出與刪除', () => {
    const text = JSON.stringify(PRIVACY_POLICY);
    for (const phrase of ['非營利', '不收費', 'Anthropic', '不含你的姓名、email', '立即刪除', '匯出我的資料', '刪除帳號', '個人資料保護法']) {
      expect(text, phrase).toContain(phrase);
    }
  });
});

/** 一份說明裡所有要同意的文字（重點、全文、改了什麼），一段一個字串。 */
function allTexts(doc: PolicyDoc): string[] {
  return [...doc.summary, ...doc.sections.flatMap((x) => [x.heading, ...(x.paragraphs ?? []), ...(x.bullets ?? [])]), ...doc.changes];
}
const DOCS = [PRIVACY_POLICY, TERMS_OF_SERVICE, AI_PROCESSING_NOTICE] as const;

describe('2026-12-23 升版：學習聊天開放給全部已核准的學生（docs/design/chat.md §8 第 6 點）', () => {
  it('三份說明同一天升版（比上一版 2026-10-30 新）；每一份都寫了改了什麼，已核准的學生要重新同意', () => {
    expect([PRIVACY_POLICY_VERSION, TERMS_VERSION, AI_CONSENT_VERSION]).toEqual(['2026-12-23', '2026-12-23', '2026-12-23']);
    for (const v of [PRIVACY_POLICY_VERSION, TERMS_VERSION, AI_CONSENT_VERSION]) expect(v > '2026-10-30').toBe(true);
    for (const doc of DOCS) {
      expect(doc.changes.length, doc.title).toBeGreaterThan(0);
      expect(doc.changes.join(''), doc.title).toContain('學習聊天');
    }
    // 已申請（等核准、候補）或已核准的學生要重新同意 AI 處理說明（session.ts 的 AI_STATUSES_NEEDING_CONSENT）；
    // 未滿 18 歲的 guardian_ack 也跟 AI 處理說明的版本（CONSENT_VERSION_SOURCE），重新同意的畫面會列出這一段。
    expect(AI_PROCESSING_NOTICE.changes).toContain(
      '已經申請或核准使用 AI 的同學要重新同意一次；未滿 18 歲的同學也要再確認一次已告知父母或監護人。',
    );
  });

  it('傳給 AI 的內容：訊息、先前的問答（上限和程式一致）、站內題目與選項；錯題題數只在打開開關時送。四處的範圍相同', () => {
    expect(CHAT_LIMITS.contextChars).toBe(4_000);
    const places = [
      PRIVACY_POLICY.summary.find((t) => t.startsWith('你在學習聊天')) ?? '',
      sectionText(PRIVACY_POLICY, '四、'),
      AI_PROCESSING_NOTICE.summary[0] ?? '',
      aiConsentLabel(AI_CONSENT_VERSION),
    ];
    for (const text of places) {
      for (const phrase of [/打的訊息、這段對話先前的問答/, /選的科目與回答方式/, /正在問的站內題目與(你|我)選的選項/, /打開「參考我的錯題」時/, /各大題最近的作答題數與答錯題數/]) {
        expect(text).toMatch(phrase);
      }
    }
    for (const text of places.slice(0, 3)) expect(text).toContain(`最多約 ${CHAT_LIMITS.contextChars.toLocaleString('en-US')} 字`);
    expect(sectionText(PRIVACY_POLICY, '二、')).toContain('「參考我的錯題」：預設關閉');
    expect(sectionText(PRIVACY_POLICY, '二、')).toContain('這些題數在回答產生後就從伺服器清掉');
    expect(sectionText(PRIVACY_POLICY, '四、')).toContain('沒有打開就不送');
    // 第一層（查單字、找練習）在瀏覽器裡回答。
    expect(sectionText(PRIVACY_POLICY, '四、')).toContain('在你的瀏覽器裡處理，你打的字不會傳到本站伺服器，也不會傳給 AI');
  });

  it('存了什麼、180 天、刪除與匯出、管理員看不到、安全紀錄', () => {
    expect(sectionText(PRIVACY_POLICY, '一、')).toContain('你在學習聊天請 AI 回答時，你打的訊息');
    const collected = sectionText(PRIVACY_POLICY, '二、');
    expect(collected).toContain('學習聊天：請 AI 回答時你打的訊息、AI 的回覆');
    expect(collected).toContain('不含你寫的內容');
    expect(sectionText(PRIVACY_POLICY, '三、')).toContain('提供學習聊天：');
    expect(sectionText(PRIVACY_POLICY, '六、')).toContain('還有學習聊天的訊息與回覆');
    const retention = sectionText(PRIVACY_POLICY, '七、');
    expect(retention).toContain(`學習聊天的對話：最後一次更新後 ${ASSIST_LIMITS.retentionDays} 天自動刪除，你也可以隨時自己刪除整段對話`);
    expect(retention).toContain('安全紀錄：不含你寫的內容，刪除對話或帳號時不會一起刪除');
    expect(sectionText(PRIVACY_POLICY, '八、')).toContain('包含學習聊天的對話');
    expect(sectionText(PRIVACY_POLICY, '十、')).toContain('學習聊天還沒送出的文字');
    // 打字追問時，勾著的那一題也會跟著送（ChatPage 的 followUp）。
    expect(sectionText(PRIVACY_POLICY, '十、')).toContain('或送出訊息時勾著「接著問這一題」（預設打勾，可以取消），才會送出那一題的代號與你選的選項');
  });

  it('三份都寫回答可能有錯、不是諮商服務；條款寫輪數（和程式一致）、不扣點數與求助專線', () => {
    for (const doc of DOCS) expect(doc.summary.some((t) => /學習聊天的回答由 AI 產生.*可能有錯；它不是心理諮商或緊急求助服務/.test(t)), doc.title).toBe(true);
    const three = sectionText(TERMS_OF_SERVICE, '三、');
    expect(three).toContain(`在學習聊天請 AI 回答不扣點數，但同時進行的數量、每段對話的輪數（${CHAT_LIMITS.roundsPerThread} 輪，滿了可以開新對話）`);
    expect(three).toContain('學習聊天不是心理諮商、醫療或緊急求助服務，沒有真人即時看你的訊息');
    for (const phone of ['1925', '113', '110', '119']) expect(three).toContain(phone);
    expect(sectionText(TERMS_OF_SERVICE, '五、')).toContain('你在學習聊天打的文字');
  });
});

describe('作文範文與學習助手國文的說明（2026-10-30 加入，現行版照樣涵蓋；docs/design/model-essays.md §6.3、docs/design/assistant-subjects.md §10）', () => {
  it('學習助手與作文範文的點數不寫數字：提到「學習助手」或「作文範文」的每一段都沒有「N 點」（0 點的規則除外）；點數在確認畫面與 AI 申請頁', () => {
    const pointNumber = /[1-9]\d*\s*點/;
    for (const doc of DOCS) {
      for (const text of allTexts(doc)) {
        if (text.includes('學習助手') || text.includes('作文範文')) expect(text, `${doc.title}：${text}`).not.toMatch(pointNumber);
      }
    }
    const three = sectionText(TERMS_OF_SERVICE, '三、');
    // 追問沒有確認畫面，點數寫在送出按鈕上（FollowupComposer「送出追問（用 N 點）」），所以寫「送出前，畫面上會先列出」。
    expect(three).toContain('使用學習助手也會扣點數：拍照轉錄、解析、追問與學習報告各自計點，解析的點數依科目、題型與題數而定；送出前，畫面上會先列出這次要用幾點，AI 申請頁有點數表。');
    expect(three).toContain('產生作文範文也會扣點數：送出前，畫面上會先列出這次要用幾點，AI 申請頁有點數表；網站上的題目已經有共用的範文時 0 點');
    expect(three).not.toContain('確認畫面');
    // 這個測試真的抓得到：舊版的學習助手點數句會失敗。
    expect('使用學習助手也會扣點數：拍照轉錄 2 點、解析 6 點起').toMatch(pointNumber);
  });

  it('範圍寫成「學測練習」，功能清單用「等」（之後加功能不必為了清單改字）；站名不改', () => {
    expect(sectionText(PRIVACY_POLICY, '一、')).toContain('「學測英文中心」（以下稱本站）是非營利的學測練習網站，所有功能免費。');
    expect(TERMS_OF_SERVICE.summary[0]).toBe('本站免費、非營利，提供學測練習，但不保證考試成績。');
    expect(sectionText(TERMS_OF_SERVICE, '一、')).toContain('本站提供單字、歷屆試題、寫作練習、AI 批改、作文範文與學習助手等學測練習功能，全部免費。');
    // 「改了什麼」會引用舊的字，只查現行的重點與全文。
    for (const doc of DOCS) {
      for (const text of allTexts(doc).filter((t) => !doc.changes.includes(t))) expect(text, text).not.toContain('學測英文練習');
    }
    expect(TERMS_OF_SERVICE.sections[2]?.heading).toBe('三、AI 批改、作文範文、學習助手等 AI 功能');
    expect(PRIVACY_POLICY.sections[3]?.heading).toBe('四、AI 功能與 Anthropic');
    expect(AI_PROCESSING_NOTICE.summary[0]).toContain('你使用 AI 批改、作文範文、學習助手等 AI 功能時');
    // 還沒做的功能（雜誌小考卷）不寫進這一版：它上線時要自己升版。
    for (const doc of DOCS) expect(JSON.stringify(doc), doc.title).not.toMatch(/雜誌|小考卷/);
  });

  it('作文範文：蒐集、用途、傳給 Anthropic、管理員看不到、保存期限（數字和 shared 的常數一致）、條款的聲明與使用規範', () => {
    expect(EXEMPLAR_LIMITS.retentionDays).toBe(180);
    // prompt_json 也存圖片描述、段數與字數（requests.ts 的 ExemplarCustomPrompt）；回報是「這組範文有問題」的按鈕，不是評分。
    expect(sectionText(PRIVACY_POLICY, '二、')).toContain(
      '作文範文：你輸入或貼上的作文題目（含圖片描述與段數、字數要求；選網站上的題目時只記題目代號）、AI 產生的三篇範文與說明，以及你對範文的回報（例如「這組範文有問題」）。',
    );
    expect(JSON.stringify(PRIVACY_POLICY)).not.toContain('你對範文的評分');
    expect(sectionText(PRIVACY_POLICY, '三、')).toContain('提供作文範文：依你輸入或選的題目，產生三個層級的範文與說明。');
    expect(sectionText(PRIVACY_POLICY, '四、')).toContain(
      '你產生作文範文時，你輸入或貼上的題目文字（含圖片描述與段數、字數要求）也會用同樣的方式傳送到 Anthropic 的 API 處理；選網站上的題目時，只送網站自己的題目，不送你的任何資料。',
    );
    expect(sectionText(PRIVACY_POLICY, '六、')).toContain('以及你輸入的作文範文題目與範文');
    const retention = sectionText(PRIVACY_POLICY, '七、');
    expect(retention).toContain(`作文範文：最後一次更新後 ${EXEMPLAR_LIMITS.retentionDays} 天自動刪除，你也可以隨時自己刪除（還在產生的那一組要等完成）。`);
    expect(retention).toContain('你自己輸入的題目不會存成共用的版本');
    // 保存期限寫的是共用（其他同學可能看到），點數規則在服務條款「三」。
    expect(retention).toContain('保存 180 天，其他同學選同一題時可能直接看到這份共用的範文');
    expect(retention).not.toContain('同一題已經有共用的範文時 0 點');
    // 共用的範文不保證命中（寫入條件嚴格），不寫成「下一位同學 0 點」。
    expect(retention).not.toMatch(/下一位|第二個人起/);
    expect(PRIVACY_POLICY.summary[1]).toContain('你的寫作、批改、作文範文與學習助手紀錄');
    expect(PRIVACY_POLICY.summary[2]).toContain('你產生作文範文時輸入的題目');
    expect(PRIVACY_POLICY.summary[4]).toContain('以及作文範文，在最後一次更新後 180 天自動刪除');
    expect(sectionText(TERMS_OF_SERVICE, '三、')).toContain('作文範文由 AI 產生，僅供學習參考，可能有錯；標示的分數帶是本站設定的目標，不是評分結果。');
    expect(sectionText(TERMS_OF_SERVICE, '四、使用規範')).toContain('把 AI 產生的範文當成自己的作品繳交作業、投稿或參加比賽。');
    const upload = sectionText(TERMS_OF_SERVICE, '六、你上傳的題目');
    expect(upload).toContain('你拍照、貼上或輸入的題目（包括作文範文的題目）只限你本人學習使用');
    expect(upload).toContain('免費共用的解析與範文只來自本站題庫與歷屆試題');
    expect(AI_PROCESSING_NOTICE.summary).toContain('作文範文由 AI 產生，僅供學習參考，可能有錯；請不要把範文當成自己的作品繳交。');
  });

  it('學習助手國文：科目與題型、簡答與作文段落、講義答案（隱私權說明重點、二、四；AI 處理說明第一點；勾選文字同一個範圍）', () => {
    // 「講義答案」是畫面上「我有講義答案」的說法（只有選擇題），不會和學生自己的「作答」混在一起。
    const collected = sectionText(PRIVACY_POLICY, '二、');
    expect(collected).toContain('題目文字、你選的科目與題型、你的作答（含簡答與作文段落）與疑問、你提供的講義答案（選擇題）、筆記、追問');
    expect(sectionText(PRIVACY_POLICY, '四、')).toContain('你選的科目與題型、你的作答（含簡答與作文段落）、你提供的講義答案（選擇題）、疑問與追問');
    expect(PRIVACY_POLICY.summary[2]).toContain('你選的科目與題型、作答（含簡答與作文段落）、你提供的講義答案（選擇題）與提問');
    expect(AI_PROCESSING_NOTICE.summary[0]).toContain('學習助手的題目照片、題目文字、你選的科目與題型、你的作答（含簡答與作文段落）、你提供的講義答案（選擇題）與提問');
    const label = aiConsentLabel(AI_CONSENT_VERSION);
    expect(label).toContain('學習助手的題目照片、題目文字、我選的科目與題型、我的作答（含簡答與作文段落）、我提供的講義答案（選擇題）與提問');
    expect(label).toContain('產生作文範文時我輸入或貼上的題目文字（含圖片描述）');
    expect(AI_PROCESSING_NOTICE.summary[0]).toContain('產生作文範文時你輸入或貼上的題目文字（含圖片描述）');
    // 「你提供的答案」單獨出現時讀起來像自己的作答：現行文字一律寫「講義答案」。
    for (const doc of DOCS) expect(JSON.stringify(doc), doc.title).not.toMatch(/(你|我)提供的答案/);
    expect(label).not.toMatch(/(你|我)提供的答案/);
  });

  it('原本只寫「AI 批改」的地方改成涵蓋所有 AI 功能（隱私權說明二、八、九；服務條款五）', () => {
    expect(sectionText(PRIVACY_POLICY, '二、')).toContain('AI 使用紀錄：每次使用 AI 功能（批改、作文範文、學習助手等）的時間、任務種類與點數');
    expect(sectionText(PRIVACY_POLICY, '八、')).toContain('撤回後本站不會再把你的內容送給 AI');
    expect(sectionText(PRIVACY_POLICY, '九、')).toContain('未滿 18 歲的使用者申請 AI 功能時');
    expect(sectionText(TERMS_OF_SERVICE, '五、你的作品')).toContain('（包括傳給 AI 批改、解析與計算統計）');
  });
});

describe('學習助手的說明（docs/design/learning-assistant.md §4.17；2026-10-23 加入，現行版照樣涵蓋）', () => {
  it('隱私權說明：適用範圍、蒐集項目、保存期限三行（數字和程式的常數一致）、只框題目的提醒', () => {
    expect(sectionText(PRIVACY_POLICY, '一、')).toContain('只存在你自己的瀏覽器裡；你使用學習助手時，你選擇送出的題目、作答與作答紀錄摘要會傳到本站伺服器');
    const collected = sectionText(PRIVACY_POLICY, '二、');
    for (const phrase of [
      '學習助手：題目照片（暫存',
      '題目文字',
      '你的作答（含簡答與作文段落）與疑問',
      '追問',
      'AI 解析與學習報告',
      '你對學習報告寫的回饋',
      '每週讀書時間、考試與段考日期',
      '提示次數、標記與先看答案的紀錄',
      // 摘要裡也有單字錯題本、複習卡與逐週計畫的勾選（summary.ts 的 vocab、plan_progress）。
      '單字錯題與複習進度',
      '逐週計畫完成情形',
    ]) {
      expect(collected, phrase).toContain(phrase);
    }
    // 三、資料的用途：學習助手是新的處理目的（ROADMAP D6）。
    const purposes = sectionText(PRIVACY_POLICY, '三、');
    expect(purposes).toContain('提供 AI 批改、作文範文與學習助手等 AI 功能，並控管每個人的點數與全站預算。');
    expect(purposes).toContain('提供學習助手：轉錄題目照片、解析你送出的題目、回答追問，並依你送出的作答紀錄摘要、目標與讀書時間產生學習報告與逐週計畫。');
    // 十、瀏覽器儲存：單字紀錄與學習助手的作答紀錄只有使用學習助手時才送出相關的部分（不再說「不會傳到伺服器」）。
    const storage = sectionText(PRIVACY_POLICY, '十、');
    expect(storage).not.toContain('單字學習紀錄存在你的瀏覽器裡，不會傳到伺服器');
    expect(storage).toContain('只有你使用學習助手（問單字、產生學習報告）時，相關的單字與錯誤次數、複習卡統計才會送到伺服器');
    expect(storage).toContain('產生學習報告時，會送出作答紀錄、單字錯題與複習卡、逐週計畫完成情形的摘要');
    const retention = sectionText(PRIVACY_POLICY, '七、');
    expect(ASSIST_LIMITS.retentionDays).toBe(180);
    expect(ASSIST_LIMITS.reportsKept).toBe(10);
    expect(PHOTO_MAX_AGE_HOURS).toBe(24);
    expect(retention).toContain(`最後一次更新後 ${ASSIST_LIMITS.retentionDays} 天自動刪除`);
    expect(retention).toContain(`學習報告每人只保留最近 ${ASSIST_LIMITS.reportsKept} 版`);
    expect(retention).toContain(`學習助手的題目照片：轉錄後立即刪除，最長 ${PHOTO_MAX_AGE_HOURS} 小時`);
    expect(retention).toContain(`你還沒確認的題目文字：最長 ${PHOTO_MAX_AGE_HOURS} 小時`);
    // 共用的解析不保證命中（快取只在第一次的結果合格時才寫入），不寫成「第二個人起 0 點」。
    expect(retention).toContain('共用的解析（同一題、同樣的作答已有共用的解析時 0 點）');
    expect(retention).not.toContain('第二個人起');
    expect(sectionText(PRIVACY_POLICY, '五、')).toContain('照片請只框題目，不要拍到姓名、學校');
    const four = sectionText(PRIVACY_POLICY, '四、');
    expect(four).toContain('你使用學習助手時');
    // 報告送出的設定與回饋（reportRequests.ts 的 <task> 與 <student_text role="feedback">）也寫出來。
    expect(four).toContain('產生學習報告時的目標、每週讀書時間、考試與段考日期、你寫的回饋與作答紀錄摘要');
  });

  it('服務條款：「三」的 AI 批改點數與上限和程式一致、學習助手的 0 點規則、AI 聲明、「四」改字、「你上傳的題目」、「五、你的作品」不變', () => {
    const three = sectionText(TERMS_OF_SERVICE, '三、');
    expect(three).toContain('已經有共用的解析，而且你沒有另外寫疑問時，解析 0 點（實際扣點以送出後的結果為準）');
    expect(three).not.toContain('之前有人問過');
    expect(three).toContain(`學習報告每天 ${ASSIST_LIMITS.reportsPerDay} 份、拍照轉錄每天 ${ASSIST_LIMITS.ocrPerDay} 次`);
    expect(three).toContain(`中譯英 ${AI_TASK_POINTS.translation_grade} 點、英文作文 ${AI_TASK_POINTS.essay_grade} 點、手寫作文照片辨識 ${AI_TASK_POINTS.essay_ocr} 點`);
    // 國文的講義、段考題沒有題目頁或官方答案：加上「老師的說明」。
    expect(three).toContain('學習助手的解析與報告由 AI 產生，僅供參考，可能有錯誤；答案以題目頁、官方公布或老師的說明為準。');
    expect(AI_PROCESSING_NOTICE.summary).toContain('學習助手的解析與學習報告由 AI 產生，僅供參考，可能有錯誤；答案以題目頁、官方公布或老師的說明為準。');
    const four = sectionText(TERMS_OF_SERVICE, '四、使用規範');
    expect(four).toContain('試圖讓 AI 產生與學習無關的內容。');
    expect(four).not.toContain('與批改無關');
    expect(sectionText(TERMS_OF_SERVICE, '五、你的作品')).toContain('你寫的作文與翻譯，著作權屬於你');
    const upload = sectionText(TERMS_OF_SERVICE, '六、你上傳的題目');
    for (const phrase of ['只限你本人學習使用', '不要上傳整份講義或書', '題目的權利屬於原作者，由上傳的人負責', '不公開、不分享給其他使用者', '只來自本站題庫與歷屆試題']) {
      expect(upload, phrase).toContain(phrase);
    }
    // 段號連續（一到十一），公開頁面的錨點 s-1…s-11 跟著順延。
    expect(TERMS_OF_SERVICE.sections.map((x) => x.heading.split('、')[0])).toEqual(['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一']);
    expect(PRIVACY_POLICY.sections.map((x) => x.heading.split('、')[0])).toEqual(['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二']);
  });

  it('AI 處理說明：第一點涵蓋學習助手送出的內容（含學習報告的設定與回饋），勾選文字同一個範圍', () => {
    // 依功能用「；」分開列（同一個範圍，比一長句好讀）。
    expect(AI_PROCESSING_NOTICE.summary[0]).toBe(
      '你使用 AI 批改、作文範文、學習助手等 AI 功能時，下面這些內容會傳給 Anthropic, PBC 的 API 處理，處理地點可能在台灣境外（例如美國）：AI 批改的翻譯與作文（手寫作文是照片）；產生作文範文時你輸入或貼上的題目文字（含圖片描述）；學習助手的題目照片、題目文字、你選的科目與題型、你的作答（含簡答與作文段落）、你提供的講義答案（選擇題）與提問；產生學習報告時的目標、每週讀書時間、考試與段考日期、你寫的回饋與作答紀錄的摘要；學習聊天裡你打的訊息、這段對話先前的問答（從最近的往回取，最多約 4,000 字）、你選的科目與回答方式，以及你正在問的站內題目與你選的選項，還有你打開「參考我的錯題」時各大題最近的作答題數與答錯題數。',
    );
    // 作文範文的自訂題目是學生自己打的：「題目」也列進不要留真實姓名的地方。
    expect(AI_PROCESSING_NOTICE.summary[1]).toContain('請不要在題目、作答、提問、回饋或照片裡留下真實姓名、學校、地址');
    const label = aiConsentLabel(AI_CONSENT_VERSION);
    expect(label).toContain('下面這些內容會傳給 Anthropic 的 API 處理，處理地點可能在台灣境外：AI 批改的翻譯與作文（手寫作文是照片）；');
    for (const phrase of ['翻譯', '作文', '題目照片', '題目文字', '圖片描述', '科目與題型', '作答', '講義答案', '提問', '目標', '每週讀書時間', '考試與段考日期', '回饋', '作答紀錄的摘要', 'Anthropic', '台灣境外']) {
      expect(AI_PROCESSING_NOTICE.summary[0], phrase).toContain(phrase);
      expect(label, phrase).toContain(phrase);
    }
  });

  it('這一版要重新同意的文字都沒有「大考中心」或 CEEC（只有服務條款「七」的題目出處與「沒有任何關係」的聲明例外）', () => {
    for (const doc of DOCS) {
      for (const text of allTexts(doc)) {
        if (doc === TERMS_OF_SERVICE && text === sectionText(TERMS_OF_SERVICE, '七、')) continue;
        expect(text, `${doc.title}：${text}`).not.toMatch(/大考中心|CEEC/i);
      }
    }
    expect(sectionText(TERMS_OF_SERVICE, '七、')).toContain('本站與大學入學考試中心沒有任何關係');
    expect(PRIVACY_POLICY.sections[3]?.bullets).toContain('AI 批改結果僅供參考，不是正式的考試評分。');
    const added = [
      ...PRIVACY_POLICY.changes,
      ...TERMS_OF_SERVICE.changes,
      ...AI_PROCESSING_NOTICE.changes,
      sectionText(TERMS_OF_SERVICE, '六、你上傳的題目'),
      ...DOCS.flatMap(allTexts).filter((t) => t.includes('學習助手') || t.includes('作文範文')),
    ].join('\n');
    expect(added).not.toMatch(/大考中心|CEEC/i);
  });
});

describe('safeNext', () => {
  it.each([
    ['/writing', '/writing'],
    ['/ai/apply?x=1', '/ai/apply?x=1'],
    [null, '/'],
    ['', '/'],
    ['writing', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['https://evil.example', '/'],
    ['/account/welcome', '/'],
    ['/account/welcome?next=/x', '/'],
  ])('%s → %s', (raw, expected) => {
    expect(safeNext(raw)).toBe(expected);
  });
});

it('隱私權說明寫明之前，基礎能力的進度不能存到帳號（docs/design/foundation.md §13.3）', () => {
  const text = JSON.stringify(PRIVACY_POLICY);
  if (tomlVar('FOUNDATION_SYNC') === 'off') return;
  for (const phrase of ['基礎能力進度', '400 天', '不會傳給 AI']) expect(text, phrase).toContain(phrase);
});
