/**
 * 頁面清單的完成狀態：功能已經上線的模組要是 'ready'，頁首才不會再掛「開發中」。
 * 目前每一頁都上線了（「READY 涵蓋目前所有頁面」確認沒有 dev）；之後新增還沒完成的模組（status: 'dev'）時，
 * 不要把它加進 READY，並把那個測試改成只排除那一頁。
 */
import { STUDY_PREVIEW_KEY } from './features/study/open';
import { describe, expect, it, vi } from 'vitest';
import {
  EXAM_TABS,
  MENU_PAGES,
  PAGES,
  PHONE_MENU_PAGES,
  PHONE_TABS,
  SIDEBAR_NAV,
  enabledItems,
  getPage,
  isDevPage,
  isPageEnabled,
  practiceHubGroups,
  sidebarEntryOf,
  type PageFeatureFlags,
  type PagePath,
} from './modules';

const READY: readonly PagePath[] = [
  '/',
  '/chat',
  '/words',
  '/practice',
  '/review/today',
  '/review',
  '/foundation',
  '/zh',
  '/vocabulary',
  '/cloze',
  '/word-bank',
  '/structure',
  '/reading',
  '/mixed',
  '/translation',
  '/composition',
  '/writing',
  '/zh-writing',
  '/exams',
  '/mock',
  '/assistant',
  '/math',
  '/chinese',
  '/social',
  '/science',
  '/settings',
  '/about',
];

describe('modules.ts 的完成狀態', () => {
  it.each(READY)('%s 已上線（ready）', (path) => {
    expect(getPage(path).status).toBe('ready');
  });

  it('每一頁的狀態都是 dev 或 ready', () => {
    for (const page of PAGES) expect(['dev', 'ready']).toContain(page.status);
  });

  it('READY 涵蓋目前所有頁面：沒有頁面還掛著「開發中」', () => {
    expect(PAGES.filter((p) => isDevPage(p)).map((p) => p.path)).toEqual([]);
    expect([...READY].sort()).toEqual(PAGES.map((p) => p.path).sort());
  });

  it('每個學習模組的說明都不含其他學習模組的標題', () => {
    const modules = PAGES.filter((p) => !['/', '/chat', '/settings', '/about'].includes(p.path));
    for (const page of modules) {
      for (const other of modules) {
        if (other.path !== page.path) expect(page.summary, `${page.path} 的說明含「${other.title}」`).not.toContain(other.title);
      }
    }
  });
});

describe('學習聊天（docs/design/chat.md）', () => {
  it('緊接在首頁後面，不看功能開關', () => {
    expect(PAGES.slice(0, 2).map((p) => p.path)).toEqual(['/', '/chat']);
    expect(getPage('/chat')).toMatchObject({ title: '學習聊天', icon: 'chat' });
    expect(getPage('/chat').feature).toBeUndefined();
  });

  it('說明寫出兩層：查站內資料，以及問 AI（docs/design/chat.md §9 第 9 點）；不提廠商、模型與官方考試單位', () => {
    const { summary } = getPage('/chat');
    expect(summary).toContain('查單字');
    expect(summary).toContain('問 AI');
    expect(summary).toContain('學測五科與讀書方法');
    expect(summary).not.toMatch(/大考中心|CEEC|Anthropic|Claude/);
  });
});

describe('圖示', () => {
  it('每一頁的圖示都不同（側邊欄收合時只看得到圖示）；社會有自己的圖示', () => {
    expect(getPage('/social').icon).toBe('social');
    expect(getPage('/science').icon).toBe('science');
    expect(getPage('/chinese').icon).toBe('chinese');
    const icons = PAGES.map((p) => p.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });
});

describe('由功能開關控制的頁面（學習助手，docs/design/learning-assistant.md §5.1）', () => {
  it('/assistant 由 assistant 開關控制，掛在學習聊天下面', () => {
    const page = getPage('/assistant');
    expect(page).toMatchObject({ icon: 'assistant', feature: 'assistant', status: 'ready' });
    expect(SIDEBAR_NAV.find((e) => e.id === 'chat')?.children.map((c) => c.path)).toEqual(['/assistant']);
    expect(page.summary).not.toMatch(/大考中心|CEEC/);
  });

  const enabled = (flags: PageFeatureFlags) => PAGES.filter((p) => isPageEnabled(p, flags));

  it('開關關著時不列它，其他頁面不變；打開時才出現', () => {
    const gated = ['/assistant', '/zh-writing'];
    const off = enabled({ assistant: false }).map((p) => p.path);
    const on = enabled({ assistant: true }).map((p) => p.path);
    expect(off).not.toContain('/assistant');
    expect(on).toContain('/assistant');
    expect(off).toEqual(PAGES.filter((p) => !gated.includes(p.path)).map((p) => p.path));
    expect(on).toEqual(PAGES.filter((p) => p.path !== '/zh-writing').map((p) => p.path));
    expect(enabled({ assistant: true, zhExemplar: true }).map((p) => p.path)).toEqual(PAGES.map((p) => p.path));
    expect(isPageEnabled(getPage('/mock'), { assistant: false })).toBe(true);
  });
});

describe('基礎能力與單元複習的導覽（docs/design/one-study.md §4.1–4.3）', () => {
  it('側邊欄：今天的複習、單元複習、基礎短課', () => {
    expect(SIDEBAR_NAV.find((e) => e.id === 'foundation')).toMatchObject({ label: '基礎能力', path: '/foundation', kind: 'link' });
    expect(enabledItems(SIDEBAR_NAV.find((e) => e.id === 'foundation')!.children, { assistant: false }).map((c) => c.label)).toEqual(['今天的複習', '單元複習', '基礎短課']);
    expect(SIDEBAR_NAV.find((e) => e.id === 'practice')?.children.map((c) => c.path)).not.toContain('/review');
  });
  it('題型練習入口頁最上面一組是「單元與基礎」', () => {
    const [first] = practiceHubGroups({ assistant: false });
    expect(first?.label).toBe('單元與基礎');
    expect(first?.items.map((i) => i.path)).toEqual(['/review/today', '/review', '/foundation', '/zh']);
  });
  it('建置時沒有發布的短課：兩邊都不列；用預覽打開才有', () => {
    vi.stubEnv('VITE_FOUNDATION_READY', '0');
    const both = () => [enabledItems(SIDEBAR_NAV.find((e) => e.id === 'foundation')!.children, { assistant: false }), practiceHubGroups({ assistant: false })[0]!.items].map((l) => l.map((c) => c.path));
    try {
      expect(both()).toEqual([['/review/today', '/review'], ['/review/today', '/review', '/zh']]);
      localStorage.setItem(STUDY_PREVIEW_KEY, '1');
      expect(both()).toEqual([['/review/today', '/review', '/foundation'], ['/review/today', '/review', '/foundation', '/zh']]);
    } finally {
      localStorage.removeItem(STUDY_PREVIEW_KEY);
      vi.unstubAllEnvs();
    }
  });
});

describe('國寫範文的獨立頁（docs/design/assistant-subjects.md「國寫範文」的「獨立頁」）', () => {
  it('/zh-writing 由 zhExemplar 開關控制，在寫作那一組、排在寫作練習之後', () => {
    const page = getPage('/zh-writing');
    expect(page).toMatchObject({ title: '國寫範文', icon: 'zh-writing', feature: 'zhExemplar', status: 'ready' });
    const writing = SIDEBAR_NAV.find((e) => e.id === 'writing')?.children.map((c) => c.path) ?? [];
    expect(writing.indexOf('/zh-writing')).toBeGreaterThan(writing.indexOf('/writing'));
    expect(page.summary).not.toMatch(/大考中心|CEEC/);
  });

  it('國寫範文的開關只控制這一頁：沒給或 false 時不列，學習助手照原本', () => {
    expect(isPageEnabled(getPage('/zh-writing'), { assistant: true })).toBe(false);
    expect(isPageEnabled(getPage('/zh-writing'), { assistant: true, zhExemplar: false })).toBe(false);
    expect(isPageEnabled(getPage('/zh-writing'), { assistant: true, zhExemplar: true })).toBe(true);
    expect(isPageEnabled(getPage('/assistant'), { assistant: true, zhExemplar: false })).toBe(true);
  });
});

describe('導覽的結構（docs/design/highlighter-redesign.md §3）：每一頁都到得了', () => {
  const FLAGS: PageFeatureFlags[] = [{ assistant: false }, { assistant: true }, { assistant: true, zhExemplar: true }];
  const paths = (items: readonly { path: PagePath }[]) => items.map((i) => i.path);

  describe.each(FLAGS)('功能開關 %j', (flags) => {
    const wanted = PAGES.filter((p) => isPageEnabled(p, flags)).map((p) => p.path);

    // 手機：底部 5 項 → 題型練習入口頁的清單 → 歷屆試題的分頁 → 頭像選單。
    const phone = new Set<PagePath>([
      ...paths(PHONE_TABS),
      ...practiceHubGroups(flags).flatMap((g) => paths(g.items)),
      ...paths(EXAM_TABS),
      ...paths(enabledItems(PHONE_MENU_PAGES.map((path) => ({ path })), flags)),
    ]);
    // 桌機：側邊欄 7 項與子項 → 帳號選單。
    const desktop = new Set<PagePath>([
      ...SIDEBAR_NAV.flatMap((e) => (e.kind === 'link' ? [e.path] : [])),
      ...SIDEBAR_NAV.flatMap((e) => paths(enabledItems(e.children, flags))),
      ...MENU_PAGES,
    ]);

    it.each(wanted)('%s：手機與桌機都到得了', (path) => {
      expect(phone.has(path), '手機').toBe(true);
      expect(desktop.has(path), '桌機').toBe(true);
    });

    it('開關關著的頁兩邊都不出現', () => {
      const off = PAGES.filter((p) => !isPageEnabled(p, flags)).map((p) => p.path);
      expect(off.filter((p) => phone.has(p) || desktop.has(p))).toEqual([]);
    });
  });

  it('側邊欄 7 項、底部 5 項；底部每一項亮的範圍不重疊，側邊欄的每一項都有歸屬', () => {
    expect(SIDEBAR_NAV.map((e) => e.label)).toEqual(['首頁', '學習聊天', '單字', '題型練習', '寫作', '基礎能力', '歷屆試題']);
    expect(PHONE_TABS.map((t) => t.label)).toEqual(['首頁', '聊天', '單字', '題型練習', '歷屆試題']);
    expect(PHONE_TABS.flatMap((t) => t.owns).sort()).toEqual(SIDEBAR_NAV.map((e) => e.id).sort());
    expect(sidebarEntryOf('/mock')?.id).toBe('exams');
    expect(sidebarEntryOf('/composition')?.id).toBe('writing');
    expect(sidebarEntryOf('/assistant')?.id).toBe('chat');
    expect(sidebarEntryOf('/review/today')?.id).toBe('foundation');
    expect(sidebarEntryOf('/settings')).toBeNull();
  });
});
