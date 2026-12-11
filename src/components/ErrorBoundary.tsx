import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('W Board ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen flex items-center justify-center bg-th-bg text-th-fg p-6">
          <div className="max-w-md w-full bg-th-surface border border-th-border rounded-2xl p-6 space-y-4 shadow-2xl th-card">
            <h2 className="font-display text-lg font-semibold">Something interrupted W Board</h2>
            <p className="text-sm text-th-fg-2 break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm rounded-lg bg-th-accent hover:bg-th-accent-hover text-th-accent-fg transition-colors whitespace-nowrap th-btn-pop"
            >
              Reload W Board
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
