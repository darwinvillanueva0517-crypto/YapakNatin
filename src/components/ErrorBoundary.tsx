import React from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Yapak Natin ErrorBoundary caught error:', error, info.componentStack);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="w-full h-full desk-surface flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#FFFDF8] border-2 border-[#D4BC96] shadow-2xl p-5 text-center space-y-3 text-[#382B22]">
          <div className="w-11 h-11 rounded-full bg-[#FCEEE8] text-[#C86D51] mx-auto flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
          <h2 className="font-display font-bold text-lg">May konting aberya sa screen</h2>
          <p className="text-xs text-[#6E5A4B] break-words">
            Safe pa rin ang saved scrapbook data mo. Subukan i-reload ang app.
          </p>
          {this.state.errorMessage && (
            <p className="text-[11px] bg-[#FBF6EB] border border-[#E5D7C3] rounded-xl p-2 text-[#8E3F29] break-words">
              {this.state.errorMessage}
            </p>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#C86D51] text-white text-xs font-bold shadow hover:brightness-105 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reload Yapak Natin</span>
          </button>
        </div>
      </div>
    );
  }
}
