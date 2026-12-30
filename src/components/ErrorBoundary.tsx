import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('CARAA BIRRII ErrorBoundary:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-caraa-canvas text-[#FAF9F3] flex items-center justify-center p-6">
          <div className="max-w-md w-full card-caraa-gold rounded-2xl p-6 text-center space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#F0C65C]">Rakkoon Uumameera</h1>
            <p className="text-sm text-[#C6D4CC]">
              Fuulli kun yeroo dhiyootti hin fe&apos;amne. Maaloo irra deebiin yaali.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl btn-gold text-sm font-semibold transition-all cursor-pointer"
            >
              Fuula Haaromsi
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
