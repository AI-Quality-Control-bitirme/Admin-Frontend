import { Component, type ReactNode } from 'react';
import { ErrorBox } from './ErrorBox';

/** Shows a message instead of an empty page when its content cannot be drawn. React logs the cause. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="panel">
      <ErrorBox title="Sayfa gösterilemedi" message="Beklenmeyen bir sorun oluştu."
        onRetry={() => this.setState({ failed: false })} />
    </section>;
  }
}
