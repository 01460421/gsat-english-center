/** 例句的出處標示：Tatoeba 逐句連結；本站寫的例句不冒用 Tatoeba、沒有連結。 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeExample } from '../testing/fixtures';
import { ExampleSentence } from './ExampleSentence';

describe('ExampleSentence', () => {
  it('Tatoeba 的句子：英文、中文各一個連結', () => {
    render(<ExampleSentence example={makeExample(500, 'She accomplished her mission.', '她完成了任務。')} />);
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.queryByText(/本站例句/)).not.toBeInTheDocument();
  });

  it('本站例句：只標「本站例句（AI 撰寫）」，沒有連結與 Tatoeba 編號', () => {
    const site = { ...makeExample(-3, 'The airline lost my suitcase.', '航空公司弄丟了我的行李箱。'), site: true as const, author: null, license: null, url: null, zh_author: null, zh_license: null };
    const { container } = render(<ExampleSentence example={site} />);
    expect(screen.getByText('本站例句（AI 撰寫）')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent('Tatoeba');
    expect(container).toHaveTextContent('航空公司弄丟了我的行李箱。');
  });
});
