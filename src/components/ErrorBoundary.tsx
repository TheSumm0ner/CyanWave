import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Ocurrió un error inesperado.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#050608] text-[#F1F5F9] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#0B0E13] border border-white/[0.08] rounded-2xl p-6 space-y-4">
            <h2 className="text-xl font-semibold text-white">
              Error en la aplicación
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Se detectó un problema al sincronizar los datos. Puedes recargar la
              aplicación para restablecer la sesión.
            </p>
            <pre className="text-xs font-mono-tabular bg-[#050608] border border-white/[0.07] rounded-xl p-3 overflow-x-auto text-cyan-400">
              {this.state.errorMessage}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl bg-cyan-400 text-[#050608] font-semibold text-sm hover:bg-cyan-300 transition-colors"
            >
              Recargar reproductor
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
