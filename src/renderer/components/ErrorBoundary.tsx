import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected UI error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('[PureDisk ErrorBoundary]', error);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        className="h-full flex items-center justify-center p-8"
        style={{ background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      >
        <div className="apple-card max-w-md w-full p-6 text-center space-y-4">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ background: 'var(--protected-bg)', color: 'var(--protected-fg)' }}
          >
            <AlertTriangle className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-[17px] font-semibold">PureDisk UI Recovery</h1>
            <p className="text-[12.5px] mt-1.5" style={{ color: 'var(--text-secondary)' }}>
              {this.state.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="apple-btn-primary px-4 py-2 text-[13px] inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reload PureDisk</span>
          </button>
        </div>
      </div>
    );
  }
}
