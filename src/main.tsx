import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

try {
  const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
  if (desc && !desc.set && desc.configurable !== false) {
    let currentFetch = window.fetch.bind(window);
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      enumerable: true,
      get: () => currentFetch,
      set: (fn) => {
        if (typeof fn === 'function') {
          currentFetch = fn;
        }
      },
    });
  }
} catch {
  // Ignore if descriptor is locked
}

interface StudioErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class StudioErrorBoundary extends React.Component<
  { children: React.ReactNode },
  StudioErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): StudioErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected workspace runtime error',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('[TDOCUT Studio Runtime Boundary]:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#0B0D12] text-[#F4F4F5] flex items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full rounded-2xl border border-[#232735] bg-[#131620] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <img
                src="/assets/logo.png"
                alt="TDOCUT"
                className="w-9 h-9 rounded-xl object-contain bg-white p-0.5"
              />
              <div>
                <h1 className="text-base font-bold text-white">TDOCUT Studio Recovery</h1>
                <p className="text-xs text-[#A1A1AA]">
                  Your local projects remain safely preserved in storage.
                </p>
              </div>
            </div>
            <p className="text-xs text-[#D4D4D8] bg-[#0B0D12] border border-[#232735] rounded-lg p-3 break-words font-mono">
              {this.state.errorMessage}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#2E3344] bg-[#1A1E2B] hover:bg-[#232838] text-white cursor-pointer"
              >
                Retry View
              </button>
              <button
                type="button"
                onClick={() => window.location.assign('/')}
                className="px-3.5 py-2 rounded-lg text-xs font-bold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] cursor-pointer"
              >
                Return to Home
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StudioErrorBoundary>
    <App />
  </StudioErrorBoundary>
);
