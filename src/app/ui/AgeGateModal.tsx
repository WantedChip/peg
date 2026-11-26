import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  DEFAULT_AGE_GATE_STORAGE_KEY,
  isAgeGateAccepted,
  setAgeGateAccepted,
} from './ageGateUtils';
import { AlertIcon, ScaleIcon } from './icons';
import styles from './AgeGateModal.module.css';

export interface AgeGateModalProps {
  /** Optional explicit open state override */
  isOpen?: boolean;
  /** Force show modal regardless of localStorage state (useful for tests and previews) */
  forceShow?: boolean;
  /** Callback when user confirms they meet the legal drinking age */
  onAccept?: () => void;
  /** Callback when user indicates they are under legal drinking age */
  onDecline?: () => void;
  /** Custom localStorage key (defaults to 'peg_age_gate_accepted') */
  storageKey?: string;
  /** Optional custom CSS class name */
  className?: string;
  /** Test identifier attribute */
  'data-testid'?: string;
}

/**
 * AgeGateModal
 *
 * One-time age verification modal for PEG.
 *
 * Requirements:
 * - Displays generic legal drinking age disclaimer & specific Maharashtra threshold notice
 *   (21+ for mild beer & wine, 25+ for spirits under the Bombay Prohibition Act).
 * - Displays the standard legal disclaimer: "Prices are indicative and may vary by venue.
 *   Timings and dry days can change. Please confirm with the venue. Drink responsibly; never drink and drive."
 * - Promotes responsible drinking and notes zero tolerance under Section 185 Motor Vehicles Act.
 * - Clarifies non-transactional nature (no alcohol retail, booking, or delivery).
 * - Persists acceptance in localStorage under `peg_age_gate_accepted` so returning users are not prompted.
 * - Complies with WCAG 2.1 AA accessibility (role="dialog", aria-modal="true", keyboard trapping, 44px touch targets).
 */
export const AgeGateModal: React.FC<AgeGateModalProps> = ({
  isOpen,
  forceShow = false,
  onAccept,
  onDecline,
  storageKey = DEFAULT_AGE_GATE_STORAGE_KEY,
  className = '',
  'data-testid': testId = 'age-gate-modal',
}) => {
  // SSR-safe initial state: open if explicitly forced, otherwise wait for client mount
  const [isOpenState, setIsOpenState] = useState<boolean>(Boolean(forceShow || isOpen));
  const [isUnderage, setIsUnderage] = useState<boolean>(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const acceptBtnRef = useRef<HTMLButtonElement>(null);

  // Synchronize open state from localStorage on client mount
  useEffect(() => {
    if (forceShow) {
      setIsOpenState(true);
      return;
    }
    if (isOpen !== undefined) {
      setIsOpenState(isOpen);
      return;
    }

    if (isAgeGateAccepted(storageKey)) {
      setIsOpenState(false);
    } else {
      setIsOpenState(true);
    }
  }, [forceShow, isOpen, storageKey]);

  // Lock body scroll and focus accept button when modal is open
  useEffect(() => {
    if (!isOpenState) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus primary CTA on open for keyboard navigation
    const timer = setTimeout(() => {
      acceptBtnRef.current?.focus();
    }, 50);

    return () => {
      document.body.style.overflow = originalOverflow;
      clearTimeout(timer);
    };
  }, [isOpenState]);

  // Handle acceptance
  const handleAccept = useCallback(() => {
    setAgeGateAccepted(storageKey);
    setIsOpenState(false);
    setIsUnderage(false);
    onAccept?.();
  }, [storageKey, onAccept]);

  // Handle decline (under legal drinking age)
  const handleDecline = useCallback(() => {
    setIsUnderage(true);
    onDecline?.();
  }, [onDecline]);

  // Handle exit when under legal age
  const handleExit = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.location.href = 'https://www.google.com';
    }
  }, []);

  // Trap focus & handle keyboard navigation
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        if (isUnderage) {
          setIsUnderage(false);
        } else {
          handleDecline();
        }
        return;
      }

      if (e.key === 'Tab') {
        const modal = modalRef.current;
        if (!modal) return;

        const focusableElements = modal.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement?.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement?.focus();
          }
        }
      }
    },
    [isUnderage, handleDecline]
  );

  if (!isOpenState) {
    return null;
  }

  return (
    <div
      className={`${styles.backdrop} ${className}`.trim()}
      data-testid="age-gate-backdrop"
      role="presentation"
      onKeyDown={handleKeyDown}
    >
      <div
        ref={modalRef}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="age-gate-title"
        aria-describedby="age-gate-description"
        data-testid={testId}
        tabIndex={-1}
      >
        {isUnderage ? (
          /* Underage Access Restriction Screen */
          <div className={styles.restrictedContent} data-testid="age-gate-underage-screen">
            <div className={styles.restrictedHeader}>
              <div className={styles.restrictedBadge} aria-hidden="true">
                <AlertIcon size={28} />
              </div>
              <h2 id="age-gate-title" className={styles.restrictedTitle}>
                Access Restricted
              </h2>
              <p className={styles.restrictedSubtitle}>
                You must meet the legal drinking age requirements to enter PEG.
              </p>
            </div>

            <div className={styles.modalBody} id="age-gate-description">
              <div className={styles.calloutRestricted}>
                <div className={styles.calloutTitle}>Legal Drinking Age Notice</div>
                <div className={styles.calloutText}>
                  Under the Bombay Prohibition Act and Maharashtra State Excise regulations, the legal
                  drinking age is <strong>21 years of age</strong> for mild beer and wine, and{' '}
                  <strong>25 years of age</strong> for spirits and hard liquor.
                </div>
              </div>
              <p className={styles.proseText}>
                PEG contains nightlife venue listings, drink menus, pricing details, and pub crawl
                planning tools intended strictly for adults of legal drinking age. Underage drinking is
                harmful and strictly prohibited by law.
              </p>
            </div>

            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.exitButton}
                onClick={handleExit}
                data-testid="age-gate-exit-btn"
              >
                Exit PEG
              </button>
              <button
                type="button"
                className={styles.backButton}
                onClick={() => setIsUnderage(false)}
                data-testid="age-gate-back-btn"
              >
                Go back to confirmation
              </button>
            </div>
          </div>
        ) : (
          /* Standard Legal Drinking Age Confirmation Screen */
          <>
            <div className={styles.modalHeader}>
              <div className={styles.eyebrow}>
                <span className={styles.eyebrowDot} aria-hidden="true" />
                <span>AGE VERIFICATION &middot; LEGAL NOTICE</span>
              </div>
              <h2 id="age-gate-title" className={styles.title}>
                Legal Drinking Age Confirmation
              </h2>
              <p className={styles.subtitle}>
                Please confirm your age before exploring Mumbai nightlife venues.
              </p>
            </div>

            <div className={styles.modalBody} id="age-gate-description">
              <div className={styles.callout}>
                <div className={styles.calloutTitle}>
                  <ScaleIcon size={14} />
                  <span>Legal Notice (Maharashtra)</span>
                </div>
                <div className={styles.calloutText}>
                  In Maharashtra, the legal drinking age is <strong>21 years of age</strong> for mild
                  beer and wine, and <strong>25 years of age</strong> for spirits and hard liquor
                  under the Bombay Prohibition Act.
                </div>
              </div>

              <div className={styles.prose}>
                <p>
                  PEG is an independent, non-commercial nightlife discovery and planning guide for
                  the Mumbai Metropolitan Region. To access venue timings, indicative drink menus,
                  and crawl routes, you must be of legal drinking age where you reside.
                </p>

                <div className={styles.disclaimerBox} data-testid="age-gate-standard-disclaimer">
                  <div className={styles.disclaimerLabel}>Standard Legal Disclaimer</div>
                  <p className={styles.disclaimerText}>
                    Prices are indicative and may vary by venue. Timings and dry days can change.
                    Please confirm with the venue. Drink responsibly; never drink and drive.
                  </p>
                </div>

                <div className={styles.safetyBox}>
                  <p className={styles.safetyText}>
                    <strong>Zero Tolerance:</strong> Under Section 185 of the Motor Vehicles Act,
                    operating any vehicle under the influence of alcohol is a punishable criminal
                    offence. Always plan your ride home.
                  </p>
                </div>

                <p className={styles.informationalNote}>
                  PEG does not sell, deliver, retail, or order alcohol, and facilitates no financial
                  transactions.
                </p>
              </div>
            </div>

            <div className={styles.modalFooter}>
              <button
                ref={acceptBtnRef}
                type="button"
                className={styles.acceptButton}
                onClick={handleAccept}
                data-testid="age-gate-accept-btn"
              >
                I am of legal drinking age (Enter PEG)
              </button>
              <button
                type="button"
                className={styles.declineButton}
                onClick={handleDecline}
                data-testid="age-gate-decline-btn"
              >
                I am under legal drinking age
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default AgeGateModal;
