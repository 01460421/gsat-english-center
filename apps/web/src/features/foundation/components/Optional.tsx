import { Component, Suspense, type ReactNode } from 'react';

/** 可有可無的一塊：下載中不佔位置，失敗就不顯示。 */
export class Optional extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? null : <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}
