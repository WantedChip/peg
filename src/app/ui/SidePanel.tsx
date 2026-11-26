import React, { useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { BrandMarkIcon } from './icons';
import styles from './SidePanel.module.css';

export interface SidePanelProps {
  isOpen?: boolean;
  defaultOpen?: boolean;
  onToggle?: (isOpen: boolean) => void;
  width?: number | string;
  title?: string;
  header?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  'data-testid'?: string;
}

/**
 * SidePanel provides a 360px–400px width collapsible sidebar for tablet
 * and desktop viewports (>=640px). Features a dedicated toggle button with
 * minimum 44px touch target and interaction isolation.
 */
export const SidePanel: React.FC<SidePanelProps> = ({
  isOpen: controlledIsOpen,
  defaultOpen = true,
  onToggle,
  width = 380, // Default 380px within 360px-400px spec
  title,
  header,
  actions,
  children,
  className = '',
  'data-testid': testId = 'side-panel',
}) => {
  const [internalIsOpen, setInternalIsOpen] = useState<boolean>(defaultOpen);
  const isOpen = controlledIsOpen !== undefined ? controlledIsOpen : internalIsOpen;
  const inRouter = useInRouterContext();

  const handleToggle = () => {
    const nextState = !isOpen;
    if (controlledIsOpen === undefined) {
      setInternalIsOpen(nextState);
    }
    onToggle?.(nextState);
  };

  const handleIsolateEvents = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      handleToggle();
    }
  };

  const formattedWidth = typeof width === 'number' ? `${width}px` : width;

  return (
    <aside
      className={`${styles.sidePanel} ${isOpen ? styles.open : styles.collapsed} ${className}`.trim()}
      style={
        {
          width: isOpen ? formattedWidth : '0px',
          '--panel-width': formattedWidth,
        } as React.CSSProperties
      }
      data-testid={testId}
      data-open={isOpen}
      role="complementary"
      aria-label={title || 'Side Panel'}
      onMouseDown={handleIsolateEvents}
      onTouchStart={handleIsolateEvents}
      onTouchMove={handleIsolateEvents}
      onPointerDown={handleIsolateEvents}
    >
      {/* Floating edge toggle button accessible whether open or collapsed */}
      <button
        type="button"
        className={styles.toggleButton}
        onClick={handleToggle}
        onKeyDown={handleKeyDown}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Collapse side panel' : 'Expand side panel'}
        data-testid="side-panel-toggle"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`${styles.toggleIcon} ${isOpen ? '' : styles.iconRotated}`}
          aria-hidden="true"
        >
          <polyline points="15 18 9 12 15 6" />
        </svg>
      </button>

      {/* Screen reader live announcement for side panel state transitions */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {isOpen ? 'Side panel expanded' : 'Side panel collapsed'}
      </div>

      {/* Inner container with fixed width to prevent content reflow during transition */}
      <div className={styles.inner}>
        {(title || header || actions) && (
          <header className={styles.header}>
            {(title || actions) && (
              <div className={styles.headerTop}>
                <div className={styles.titleWrapper}>
                  {title &&
                    (() => {
                      const brandLockup = (
                        <span className={styles.brandLockup}>
                          <span className={styles.brandMark} aria-hidden="true">
                            <BrandMarkIcon size={15} />
                          </span>
                          <span className={styles.brandTextGroup}>
                            <h2 className={styles.title}>{title}</h2>
                            {title === 'PEG' && (
                              <small className={styles.brandMicro}>THE NIGHT GUIDE</small>
                            )}
                          </span>
                        </span>
                      );

                      return inRouter ? (
                        <Link
                          to="/"
                          className={styles.brandLink}
                          aria-label="Back to PEG home"
                        >
                          {brandLockup}
                        </Link>
                      ) : (
                        brandLockup
                      );
                    })()}
                </div>
                {actions && <div className={styles.headerActions}>{actions}</div>}
              </div>
            )}
            {header && <div className={styles.headerNavSlot}>{header}</div>}
          </header>
        )}

        <div className={styles.content} data-testid="side-panel-content">
          {children}
        </div>
      </div>
    </aside>
  );
};

export default SidePanel;
