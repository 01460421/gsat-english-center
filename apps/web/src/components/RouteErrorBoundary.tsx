/**
 * 頁面層級的錯誤邊界。
 *
 * 最常見的情境不是程式錯誤，而是「重新部署後舊的分頁還開著」：頁面是按需載入的（React.lazy），
 * 舊版 HTML 參照的 /assets/xxx-<雜湊>.js 在新部署裡已經不存在，動態 import 會失敗。
 * 這時只要重新整理就好：先自動重新載入一次（lib/recover.ts；沒有網路或考卷在計時就不自動），沒有好再請學生按重新整理。
 * 沒有網路時不可以叫學生重新整理：離線重新整理會變成瀏覽器自己的錯誤頁。這時只說明狀況，連上線才重新整理。
 * 導覽列在邊界外面，壞掉的只有內容區，使用者仍然可以切到別頁。
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { autoReload, reloadNow } from '../lib/recover';
import { btn } from './ui/buttons';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  /** 按了再試一次，但還是沒有網路。 */
  still: boolean;
}

export class RouteErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, still: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('頁面發生錯誤', error, info.componentStack);
    autoReload(error);
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!navigator.onLine || this.state.still) {
      return (
        <section className="py-6 lg:pt-0">
          <h1 className="text-title">現在沒有網路</h1>
          <p className="mt-2 text-muted">做完的已經存好。這一頁還沒載過，連上網路後再試一次。</p>
          <button type="button" onClick={() => (navigator.onLine ? reloadNow(error) : this.setState({ still: true }))} className={btn('primary', 'md', 'mt-4')}>
            再試一次
          </button>
          <p role="status" className="mt-2">
            {this.state.still && !navigator.onLine ? '還是沒有網路。' : ''}
          </p>
        </section>
      );
    }
    return (
      <section className="py-6 lg:pt-0">
        <h1 className="text-title">這個頁面載入失敗</h1>
        <p className="mt-2 text-muted">可能是網站剛更新或網路不穩。請重新整理頁面再試一次。</p>
        <button
          type="button"
          onClick={() => reloadNow(error)}
          className={btn('primary', 'md', 'mt-4')}
        >
          重新整理
        </button>
      </section>
    );
  }
}
