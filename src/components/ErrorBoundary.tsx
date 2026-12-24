import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-[#0f161d] p-6 text-slate-100">
          <div className="max-w-md w-full rounded-xl border border-slate-700/80 bg-[#16202a] p-6 shadow-2xl">
            <h1 className="font-display text-2xl font-bold tracking-tight text-amber-400">
              Mountain Drift · Error
            </h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Something went wrong while loading the game or leaderboard. Please try reloading.
            </p>
            <div className="mt-3 rounded-lg bg-slate-900/70 p-3 font-mono-tabular text-xs text-slate-400 break-words max-h-28 overflow-auto">
              {this.state.message}
            </div>
            <button
              onClick={this.handleReload}
              className="mt-5 w-full rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 cursor-pointer"
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
