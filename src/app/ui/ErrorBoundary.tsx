/**
 * src/app/ui/ErrorBoundary.tsx
 *
 * React error boundary component capturing component render errors,
 * logging gracefully, and rendering a user-friendly fallback with a working
 * "Try again" retry button and optional error details inspection.
 */

import { Component, type ReactNode, type ErrorInfo } from 'react';
import styles from './ErrorBoundary.module.css';

export interface ErrorBoundaryFallbackProps {
  error: Error;
  errorInfo: ErrorInfo | null;
  resetError: () => void;
}

export interface ErrorBoundaryProps {
  children?: ReactNode;
  fallback?: ReactNode | ((props: ErrorBoundaryFallbackProps) => ReactNode);
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  onReset?: () => void;
  title?: string;
  description?: string;
  showDetails?: boolean;
  className?: string;
  'data-testid'?: string;
}

export interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showDetails: boolean;
}

/**
 * ErrorBoundary catches JavaScript errors anywhere in its child component tree,
 * logs them, and displays a fallback UI with an accessible retry trigger.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      showDetails: Boolean(props.showDetails),
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.state = { ...this.state, errorInfo };
    this.setState({ errorInfo });

    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    } else {
      // Graceful logging without throwing
      console.error('[PEG ErrorBoundary caught render error]:', error, errorInfo);
    }
  }

  resetError = (): void => {
    const nextState = {
      hasError: false,
      error: null,
      errorInfo: null,
      showDetails: false,
    };
    this.state = nextState;
    this.setState(nextState);
    this.props.onReset?.();
  };

  toggleDetails = (): void => {
    const nextShow = !this.state.showDetails;
    this.state = { ...this.state, showDetails: nextShow };
    this.setState({ showDetails: nextShow });
  };

  override render(): ReactNode {
    const { hasError, error, errorInfo, showDetails } = this.state;
    const {
      children,
      fallback,
      title = 'Something went wrong',
      description = 'An unexpected error occurred while rendering this view. You can try reloading the section.',
      className = '',
      'data-testid': testId = 'error-boundary',
    } = this.props;

    if (hasError && error) {
      if (typeof fallback === 'function') {
        return fallback({
          error,
          errorInfo,
          resetError: this.resetError,
        });
      }

      if (fallback) {
        return fallback;
      }

      return (
        <div
          role="alert"
          aria-live="assertive"
          className={`${styles.errorContainer} ${className}`.trim()}
          data-testid={testId}
        >
          {/* Warning Icon */}
          <div className={styles.iconWrapper} aria-hidden="true">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </div>

          {/* Error Message */}
          <div className={styles.headerText}>
            <h3 className={styles.title} data-testid="error-boundary-title">
              {title}
            </h3>
            <p className={styles.description} data-testid="error-boundary-description">
              {description}
            </p>
          </div>

          {/* Action Row */}
          <div className={styles.actionsRow}>
            <button
              type="button"
              className={styles.retryButton}
              onClick={this.resetError}
              aria-label="Try reloading this view"
              data-testid="error-boundary-retry"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                <path d="M3 3v5h5" />
                <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                <path d="M16 21h5v-5" />
              </svg>
              <span>Try again</span>
            </button>

            <button
              type="button"
              className={styles.detailsButton}
              onClick={this.toggleDetails}
              aria-expanded={showDetails}
              aria-controls="error-details-content"
              data-testid="error-boundary-details-toggle"
            >
              <span>{showDetails ? 'Hide details' : 'Show details'}</span>
            </button>
          </div>

          {/* Collapsible Details */}
          {showDetails && (
            <div
              id="error-details-content"
              className={styles.detailsContainer}
              data-testid="error-boundary-details"
            >
              <div className={styles.detailsSummary}>
                <strong>Error: </strong>
                {error.message}
              </div>
              {errorInfo?.componentStack && (
                <pre className={styles.errorStack} data-testid="error-boundary-stack">
                  {errorInfo.componentStack.trim()}
                </pre>
              )}
            </div>
          )}
        </div>
      );
    }

    return children ?? null;
  }
}

export default ErrorBoundary;
