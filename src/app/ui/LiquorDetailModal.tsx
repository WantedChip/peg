import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { LiquorItem } from '../../core/types';
import { getLiquorCategorySvg } from '../../assets/liquor-categories';
import styles from './LiquorDetailModal.module.css';

export interface LiquorDetailModalProps {
  item: LiquorItem | null;
  onClose: () => void;
  'data-testid'?: string;
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function formatVolume(ml: number): string {
  if (ml >= 1000 && ml % 1000 === 0) {
    return `${ml / 1000}L`;
  }
  return `${Math.round(ml)}ML`;
}

/**
 * Editorial bottle overview modal matching the Mumbai Liquor Index reference layout.
 * Renders in a viewport portal over both the map and side panel.
 */
export const LiquorDetailModal: React.FC<LiquorDetailModalProps> = ({
  item,
  onClose,
  'data-testid': testId = 'liquor-detail-modal',
}) => {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!item || typeof document === 'undefined') return;

    const prevOverflow = document.body.style.overflow;
    const prevActive = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (prevActive && typeof prevActive.focus === 'function') {
        prevActive.focus();
      }
    };
  }, [item, onClose]);

  if (!item || typeof document === 'undefined') {
    return null;
  }

  const svgUrl = getLiquorCategorySvg(
    item.category_slug,
    item.name,
    item.type_label ?? undefined
  );

  const modalContent = (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="liquor-modal-title"
      data-testid={testId}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className={styles.dialog}>
        <button
          ref={closeBtnRef}
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label="Close bottle overview"
          data-testid="liquor-modal-close"
        >
          &times;
        </button>

        <div className={styles.leftStage}>
          <div className={styles.bottleAura} aria-hidden="true" />
          <img
            src={svgUrl}
            alt={`${item.brand_name} ${item.name}`}
            className={styles.bottleImg}
          />
        </div>

        <div className={styles.rightPane}>
          <span className={styles.brand}>{item.brand_name}</span>
          <h2 id="liquor-modal-title" className={styles.title}>
            {item.name}
          </h2>

          <div className={styles.badges}>
            <span className={styles.pricePill}>{formatInr(item.price_inr)}</span>
            <span className={styles.tagPill}>{formatVolume(item.volume_ml)}</span>
            <span className={styles.tagPill}>{item.category_name}</span>
            {item.type_label && item.type_label !== item.category_name && (
              <span className={styles.tagPill}>{item.type_label}</span>
            )}
          </div>

          {item.tasting_notes && (
            <div className={styles.tastingBox} data-testid="liquor-modal-tasting-notes">
              <span className={styles.tastingLabel}>Tasting notes</span>
              <p className={styles.tastingText}>{item.tasting_notes}</p>
            </div>
          )}

          <table className={styles.metaTable}>
            <tbody>
              <tr>
                <th>Brand</th>
                <td>{item.brand_name}</td>
              </tr>
              <tr>
                <th>Category</th>
                <td>{item.category_name}</td>
              </tr>
              <tr>
                <th>Type</th>
                <td>{item.type_label || '—'}</td>
              </tr>
              <tr>
                <th>Volume</th>
                <td>{formatVolume(item.volume_ml)}</td>
              </tr>
              <tr>
                <th>State MRP</th>
                <td>{formatInr(item.price_inr)} (Maharashtra)</td>
              </tr>
              <tr>
                <th>Key</th>
                <td className={styles.slugValue}>{item.slug}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};

export default LiquorDetailModal;
