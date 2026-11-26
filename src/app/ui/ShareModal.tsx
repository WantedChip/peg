/**
 * src/app/ui/ShareModal.tsx
 *
 * Share Link & Accessible QR Code Modal Dialog for Peg (v0.7.3).
 *
 * Implements:
 * - Clean share dialog displaying generated URL-safe base64 share link.
 * - Accessible SVG QR code with scalable geometry and screen reader metadata.
 * - Single-tap clipboard copy button with dynamic visual feedback ("✓ Copied!").
 * - Native Web Share API trigger (navigator.share) with graceful fallback.
 * - Accessible ARIA dialog semantics (role="dialog", aria-modal="true", aria-labelledby).
 * - Keyboard navigation with Escape key dismissal and touch target compliance (>= 44px).
 *
 * Adheres to:
 * - G1: Never Fabricate Data.
 * - G12: Replaceable UI component.
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  type SharedPlan,
  buildShareUrl,
  getPlanSummary,
} from '../../core/shareLink';
import { generateQrSvg } from '../../core/qrCode';
import { CheckIcon, CloseIcon, CopyIcon, ShareDeviceIcon } from './icons';
import styles from './ShareModal.module.css';

export interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  plan?: SharedPlan | null;
  shareUrl?: string;
  title?: string;
  subtitle?: string;
  onCopySuccess?: (url: string) => void;
  className?: string;
  'data-testid'?: string;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  plan,
  shareUrl,
  title,
  subtitle,
  onCopySuccess,
  className = '',
  'data-testid': testId = 'share-modal',
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [shareError, setShareError] = useState<string | null>(null);

  // Derive canonical share URL and summary description
  const effectiveShareUrl = useMemo(() => {
    if (shareUrl) return shareUrl;
    if (plan) return buildShareUrl(plan);
    if (typeof window !== 'undefined' && window.location) {
      return window.location.href;
    }
    return 'https://peg.mishrasoham.com/app';
  }, [shareUrl, plan]);

  const planSummary = useMemo(() => {
    if (subtitle) return subtitle;
    if (plan) return getPlanSummary(plan);
    return 'Shared Itinerary Plan';
  }, [subtitle, plan]);

  const modalTitle = title ?? 'Share Plan';

  // Generate SVG QR code markup
  const qrSvgString = useMemo(() => {
    try {
      return generateQrSvg(effectiveShareUrl, {
        size: 180,
        margin: 2,
        ariaLabel: `Scan QR code to open ${planSummary}`,
        title: `QR Code: ${planSummary}`,
      });
    } catch {
      return null;
    }
  }, [effectiveShareUrl, planSummary]);

  // Clean up timeouts on unmount
  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  // Keyboard navigation: Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Focus dialog on open
  useEffect(() => {
    if (isOpen) {
      setIsCopied(false);
      setShareError(null);
      dialogRef.current?.focus();
    }
  }, [isOpen]);

  // Handle Copy Link
  const handleCopyLink = useCallback(async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(effectiveShareUrl);
      } else if (typeof document !== 'undefined') {
        const textarea = document.createElement('textarea');
        textarea.value = effectiveShareUrl;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }

      setIsCopied(true);
      onCopySuccess?.(effectiveShareUrl);

      if (copyTimeoutRef.current !== null) {
        clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = setTimeout(() => {
        setIsCopied(false);
      }, 2500);
    } catch {
      setShareError('Failed to copy to clipboard');
    }
  }, [effectiveShareUrl, onCopySuccess]);

  // Handle Web Share API (navigator.share)
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleNativeShare = useCallback(async () => {
    if (!canNativeShare) {
      await handleCopyLink();
      return;
    }

    try {
      await navigator.share({
        title: modalTitle,
        text: `Check out this plan on Peg: ${planSummary}`,
        url: effectiveShareUrl,
      });
    } catch (err) {
      // Ignore AbortError when user cancels native sheet
      if ((err as Error).name !== 'AbortError') {
        setShareError('Share dismissed or not completed');
      }
    }
  }, [canNativeShare, modalTitle, planSummary, effectiveShareUrl, handleCopyLink]);

  // Select all text when clicking URL input
  const handleInputClick = (e: React.MouseEvent<HTMLInputElement>) => {
    e.currentTarget.select();
  };

  if (!isOpen) return null;

  return (
    <div
      className={styles.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid={testId}
    >
      <div
        ref={dialogRef}
        className={`${styles.dialog} ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-modal-title"
        aria-label={modalTitle}
        tabIndex={-1}
        data-testid="share-modal-dialog"
      >
        {/* Screen reader live announcement for modal opening */}
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {`${modalTitle} dialog opened`}
        </div>

        {/* Header */}
        <header className={styles.header}>
          <div className={styles.titleArea}>
            <div className={styles.badgeRow}>
              <span className={`${styles.pillBadge} ${styles.acidBadge}`}>
                ZERO SERVER EXPOSURE
              </span>
              <span className={styles.pillBadge}>ON-DEVICE HASH</span>
            </div>
            <h3 id="share-modal-title" className={styles.title}>
              {modalTitle}
            </h3>
          </div>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Close share dialog"
            data-testid="share-modal-close-btn"
          >
            <CloseIcon size={16} />
          </button>
        </header>

        {/* URL Link Section */}
        <section className={styles.linkSection}>
          <label htmlFor="share-modal-url-input" className={styles.linkLabel}>
            {planSummary}
          </label>
          <div className={styles.urlInputGroup}>
            <input
              id="share-modal-url-input"
              type="text"
              readOnly
              value={effectiveShareUrl}
              className={styles.urlInput}
              onClick={handleInputClick}
              data-testid="share-modal-url-input"
              aria-label="Shareable plan link"
            />
            <button
              type="button"
              className={`${styles.copyButton} ${isCopied ? styles.copyButtonCopied : ''}`}
              onClick={handleCopyLink}
              data-testid="share-modal-copy-btn"
              aria-label={isCopied ? 'Link copied to clipboard' : 'Copy link to clipboard'}
            >
              {isCopied ? (
                <>
                  <CheckIcon size={14} />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <CopyIcon size={14} />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Web Share API Action */}
        <div className={styles.actionsRow}>
          <button
            type="button"
            className={styles.nativeShareButton}
            onClick={handleNativeShare}
            data-testid="share-modal-native-share-btn"
            aria-label={canNativeShare ? 'Share via apps' : 'Share or copy link'}
          >
            <ShareDeviceIcon size={14} />
            <span>{canNativeShare ? 'Share via...' : 'Share Plan Link'}</span>
          </button>
        </div>

        {/* QR Code Section */}
        {qrSvgString && (
          <section className={styles.qrSection} data-testid="share-modal-qr-section">
            <div
              className={styles.qrWrapper}
              data-testid="share-modal-qr-wrapper"
              dangerouslySetInnerHTML={{ __html: qrSvgString }}
            />
            <p className={styles.qrCaption}>
              Scan with your phone camera to open on mobile
            </p>
            <p className={styles.privacyNote}>
              Private &amp; portable: encoded entirely in URL hash without backend storage
            </p>
          </section>
        )}

        {/* Live notification for screen readers */}
        <div aria-live="polite" className={styles.srOnly}>
          {isCopied ? 'Plan share link copied to clipboard' : ''}
          {shareError ? shareError : ''}
        </div>
      </div>
    </div>
  );
};

export default ShareModal;
