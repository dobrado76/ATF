import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = { children: ReactNode; label?: string };

export function PageBoundary({ name, children }: { name: string; children: ReactNode }) {
  return <ErrorBoundary key={name} label={name}>{children}</ErrorBoundary>;
}
type State = { error: Error | null };

/** Keeps the app shell alive when a single route throws during render. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[${this.props.label ?? 'page'}]`, error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <section className="panel">
          <h3>{this.props.label ?? 'Page'} failed to render</h3>
          <pre style={{ whiteSpace: 'pre-wrap', color: 'var(--color-danger)' }}>
            {this.state.error.message}
            {'\n'}
            {this.state.error.stack}
          </pre>
          <button type="button" className="btn" onClick={() => this.setState({ error: null })}>
            Retry
          </button>
        </section>
      );
    }
    return this.props.children;
  }
}
