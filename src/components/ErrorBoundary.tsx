import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  sectionName?: string;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`[ErrorBoundary] Error capturado en sección ${this.props.sectionName || 'general'}:`, error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: undefined });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-3xl border border-red-200 dark:border-red-900/50 bg-red-50/80 dark:bg-red-950/30 p-6 sm:p-8 text-center my-4 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400 mb-4 shadow-sm">
            <AlertTriangle size={24} />
          </div>
          <h3 className="text-base font-bold text-red-900 dark:text-red-200 mb-1">
            Sección temporalmente no disponible {this.props.sectionName ? `(${this.props.sectionName})` : ''}
          </h3>
          <p className="text-xs text-red-700 dark:text-red-300 max-w-md mx-auto mb-5 leading-relaxed">
            Esta sección ha experimentado un error inesperado al renderizarse. El resto de la plataforma sigue operando con normalidad.
          </p>
          <button
            onClick={this.handleReset}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
          >
            <RefreshCw size={14} />
            <span>Reintentar cargar sección</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
