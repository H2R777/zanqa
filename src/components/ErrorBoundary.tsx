import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('UI ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#130f21] text-[#faf4eb] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl bg-[#1d1731] border border-white/15 p-6 text-center">
            <h1 className="font-display text-3xl font-extrabold text-[#fbbf24]">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-[#c8b8a4]">
              Reload the page to reconnect to ZANQA.
            </p>
            {this.state.message && (
              <p className="mt-3 rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-[11px] font-mono text-[#fca5a5] break-words">
                {this.state.message.slice(0, 180)}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-5 py-2.5 rounded-lg bg-[#f59e0b] text-[#160e05] font-semibold text-sm"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
