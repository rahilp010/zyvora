import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { Button, PANEL_CLASS } from './UiPrimitives';

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
  onError?: (error: Error) => void;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ZYVORA UI ErrorBoundary]', error, info.componentStack);
    this.props.onError?.(error);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <div className={`${PANEL_CLASS} mx-auto my-6 max-w-[560px] p-6`} role="alert">
        <div className="flex items-start gap-3.5">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] border border-[#F3C5C5] bg-[#FEF2F2] text-danger">
            <AlertCircle size={20} strokeWidth={1.65} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-[16px] font-semibold text-ink">
              {this.props.fallbackTitle ?? 'Something went wrong in this workspace view'}
            </h2>
            <p className="mt-1.5 mb-0 text-[13px] leading-[1.5] text-ink-secondary">
              {this.state.error.message || 'An unexpected rendering error occurred.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={this.handleReset}>
                <RotateCcw size={14} strokeWidth={1.65} /> Retry view
              </Button>
              <Button variant="secondary" onClick={() => window.location.reload()}>
                Reload window
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
