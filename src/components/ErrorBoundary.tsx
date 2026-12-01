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
        <div className="h-screen w-screen flex items-center justify-center bg-[#F5F0E6] dark:bg-[#141918] text-[#1A2420] dark:text-[#F5F0E6] p-6">
          <div className="max-w-md w-full bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2E3C37] rounded-2xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-lg font-semibold">Something interrupted W Board</h2>
            <p className="text-sm text-[#4B5850] dark:text-[#B5BFB8] break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm rounded-lg bg-[#1E3B2F] hover:bg-[#284D3E] dark:bg-[#C8B48A] dark:hover:bg-[#D5C198] text-[#F5F0E6] dark:text-[#141918] transition-colors whitespace-nowrap"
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
