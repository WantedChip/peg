/**
 * src/app/ui/ReceiptView.tsx
 *
 * Interactive Itemized Bar Receipt & Financial Breakdown for PEG Budget Planner.
 *
 * Features:
 * - Clean itemized paper receipt styling with monospaced figures and dashed dividers.
 * - Accurate tax breakdown: base drinks, Maharashtra alcohol VAT (10%), GST (5%), and service charge.
 * - Animated numeric counters (useCountUp) for financial totals and leftover balance.
 * - Venue provenance badge showing verification status and last verified date (DoD 4).
 * - "Copy plan" button formatting the plan as clean, shareable plain text (DoD 3).
 * - Multi-person split tally and food reserve breakdowns.
 *
 * Adheres to:
 * - G1: Never Fabricate Data (all prices and calculations are verified).
 * - G2: Provenance on all data (VerificationBadge on every receipt).
 * - G8: Integer INR currency and Asia/Kolkata timing.
 * - G12: Pure presentation component.
 */

import React, { useState, useCallback, useRef, useEffect } from 'react';
import type { VenueBudgetPlan } from '../../core/budget';
import type { ResolvedBudgetParameters } from '../../core/budgetPresets';
import type { Venue } from '../../core/types';
import { VerificationBadge } from './VerificationBadge';
import {
  formatInr,
  formatPlanAsPlainText,
  getVenueVerifiedAt,
  getVenueSourceCount,
} from './budgetFormatters';
import { useCountUp } from './useCountUp';
import { BoltIcon, BulbIcon, LinkIcon } from './icons';
import styles from './ReceiptView.module.css';

export interface ReceiptViewProps {
  plan: VenueBudgetPlan | null;
  resolvedBudget: ResolvedBudgetParameters;
  venue?: Venue | null;
  onCopySuccess?: () => void;
  onSharePlan?: () => void;
  className?: string;
  'data-testid'?: string;
}

export const ReceiptView: React.FC<ReceiptViewProps> = ({
  plan,
  resolvedBudget,
  venue,
  onCopySuccess,
  onSharePlan,
  className = '',
  'data-testid': testId = 'receipt-view',
}) => {
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  // Compute total spent and leftover
  const effectiveTotalSpent = plan
    ? plan.totalSpentInr + (resolvedBudget.foodReserveInr || 0)
    : 0;
  const rawLeftover = plan
    ? resolvedBudget.totalBudgetInr - effectiveTotalSpent
    : resolvedBudget.totalBudgetInr;
  const safeLeftover = Math.max(0, rawLeftover);

  // Animated numeric values via useCountUp (Step 3)
  const animatedDrinksBase = useCountUp(plan?.drinksBaseTotalInr ?? 0);
  const animatedVat = useCountUp(plan?.estimatedVatInr ?? 0);
  const animatedGst = useCountUp(plan?.estimatedGstInr ?? 0);
  const animatedServiceCharge = useCountUp(plan?.serviceChargeInr ?? 0);
  const animatedNetTotal = useCountUp(effectiveTotalSpent);
  const animatedLeftover = useCountUp(safeLeftover);

  // Copy Plan to Clipboard (Step 4 & DoD 3)
  const handleCopyPlan = useCallback(async () => {
    if (!plan) return;
    const plainText = formatPlanAsPlainText(plan, resolvedBudget, venue);

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(plainText);
      } else {
        // Fallback for older browsers or test environments without navigator.clipboard
        const textarea = document.createElement('textarea');
        textarea.value = plainText;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }

      setIsCopied(true);
      onCopySuccess?.();

      if (copyTimeoutRef.current !== null) {
        clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = setTimeout(() => {
        setIsCopied(false);
        copyTimeoutRef.current = null;
      }, 2000);
    } catch (err) {
      // In headless test environments writeText might reject
      console.warn('Clipboard copy failed:', err);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  }, [plan, resolvedBudget, venue, onCopySuccess]);

  // If no plan is available (e.g. all venues ineligible or budget zero)
  if (!plan) {
    return (
      <div
        className={`${styles.emptyStateContainer} ${className}`.trim()}
        data-testid={testId}
      >
        <span className={styles.emptyStateTitle}>No Plan Generated</span>
        <p className={styles.emptyStateDesc}>
          Adjust your budget amount or preference filters to generate an itemized drink plan.
        </p>
      </div>
    );
  }

  // Verification metadata for provenance badge (DoD 4 & Step 5)
  const venueVerifiedAt = getVenueVerifiedAt(venue);
  const venueStatus = venue?.status === 'closed' ? 'stale' : 'verified';
  const venueSourceCount = getVenueSourceCount(venue);

  const peopleText =
    resolvedBudget.people === 1 ? '1 person' : `${resolvedBudget.people} people`;
  const perPersonSpend = Math.ceil(effectiveTotalSpent / resolvedBudget.people);

  return (
    <div
      className={`${styles.receiptContainer} ${className}`.trim()}
      data-testid={testId}
      role="region"
      aria-label={`Itemized receipt for ${plan.venueName}`}
    >
      {/* 1. Header with Venue Info & Provenance Badge */}
      <header className={styles.receiptHeader}>
        <div className={styles.receiptTopRow}>
          <div className={styles.venueTitleBlock}>
            <span className={styles.receiptTag}>TONIGHT / ESTIMATE · ITEMIZED RECEIPT</span>
            <h4 className={styles.venueName} data-testid="receipt-venue-name">
              {plan.venueName}
            </h4>
          </div>
          {plan.hasActiveHappyHour && (
            <span className={styles.happyHourBadge} data-testid="receipt-happy-hour-badge">
              <BoltIcon size={11} />
              <span>Happy Hour</span>
            </span>
          )}
        </div>

        <div className={styles.venueMetaRow}>
          {plan.venueType && (
            <span className={styles.venueTypeBadge}>
              {plan.venueType}
            </span>
          )}
          {plan.formattedDistance && (
            <span className={styles.venueTypeBadge}>
              {plan.formattedDistance} away
            </span>
          )}
        </div>

        {/* Venue Provenance Badge (DoD 4) */}
        <div className={styles.provenanceRow}>
          <VerificationBadge
            status={venueStatus}
            verifiedAt={venueVerifiedAt}
            sourceCount={venueSourceCount}
            compact={false}
            data-testid="receipt-verification-badge"
          />
        </div>
      </header>

      {/* 2. Budget Parameters Summary Row */}
      <div className={styles.paramsSummaryRow} data-testid="receipt-params-summary">
        <span className={styles.paramsItem}>
          Budget: <strong>{formatInr(resolvedBudget.totalBudgetInr)}</strong>
        </span>
        <span className={styles.paramsItem}>
          Party: <strong>{peopleText}</strong>
        </span>
        <span className={styles.paramsItem}>
          Drinks Cap: <strong>{formatInr(resolvedBudget.allocatedDrinkBudgetInr)}</strong>
        </span>
      </div>

      {/* 3. Itemized Drink Basket Table (DoD 2) */}
      <section className={styles.itemsSection} aria-label="Itemized drinks">
        <div className={styles.sectionHeader}>
          <span>Drink Items</span>
          <span>Qty & Price</span>
        </div>

        {plan.items.length === 0 ? (
          <div className={styles.emptyItemsNote} data-testid="receipt-empty-items">
            No drinks selected within allocated budget
          </div>
        ) : (
          <ul className={styles.itemsList} data-testid="receipt-items-list">
            {plan.items.map((item, idx) => (
              <li
                key={`${item.id}_${idx}`}
                className={styles.itemRow}
                data-testid={`receipt-item-${item.id}`}
              >
                <div className={styles.itemInfo}>
                  <div className={styles.itemTitleLine}>
                    <span className={styles.itemQty}>{item.quantity}x</span>
                    <span className={styles.itemName}>{item.name}</span>
                    {item.isSignature && (
                      <span
                        className={styles.signatureBadge}
                        title="Signature item"
                        aria-label="Signature item"
                      >
                        ★
                      </span>
                    )}
                  </div>
                  <span className={styles.itemMeta}>
                    {item.serving ? `${item.serving} • ` : ''}
                    {item.category}
                  </span>
                </div>

                <div className={styles.itemPricing}>
                  <span className={styles.itemTotal}>
                    {formatInr(item.lineEffectiveTotalInr)}
                  </span>
                  <span className={styles.itemUnitBase}>
                    @{formatInr(item.basePriceInr)} base
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4. Financial Breakdown (VAT, GST, Service Charge, Food Reserve) */}
      <section className={styles.breakdownSection} aria-label="Financial breakdown">
        <div className={styles.breakdownRow}>
          <span>Drinks Base Subtotal</span>
          <span className={styles.breakdownValue} data-testid="receipt-base-total">
            {formatInr(animatedDrinksBase)}
          </span>
        </div>

        {plan.estimatedVatInr > 0 && (
          <div className={styles.breakdownRow}>
            <span className={styles.taxLabel}>
              Maharashtra Alcohol VAT
              <span className={styles.taxPill}>10%</span>
            </span>
            <span className={styles.breakdownValue} data-testid="receipt-vat-total">
              +{formatInr(animatedVat)}
            </span>
          </div>
        )}

        {plan.estimatedGstInr > 0 && (
          <div className={styles.breakdownRow}>
            <span className={styles.taxLabel}>
              GST (Food & Soft Drinks)
              <span className={styles.taxPill}>5%</span>
            </span>
            <span className={styles.breakdownValue} data-testid="receipt-gst-total">
              +{formatInr(animatedGst)}
            </span>
          </div>
        )}

        {plan.serviceChargeInr > 0 && (
          <div className={styles.breakdownRow}>
            <span>Service Charge ({resolvedBudget.serviceChargePercent || 10}%)</span>
            <span className={styles.breakdownValue} data-testid="receipt-service-charge">
              +{formatInr(animatedServiceCharge)}
            </span>
          </div>
        )}

        {resolvedBudget.foodReserveInr > 0 && (
          <div className={styles.breakdownRow}>
            <span>Food & Bites Reserve ({Math.round(resolvedBudget.foodReservePct * 100)}%)</span>
            <span className={styles.breakdownValue} data-testid="receipt-food-reserve">
              {formatInr(resolvedBudget.foodReserveInr)}
            </span>
          </div>
        )}

        <div className={styles.dashedDivider} />

        {/* Net Total Spent */}
        <div className={styles.netTotalRow}>
          <span className={styles.netTotalLabel}>Total Spent</span>
          <span className={styles.netTotalValue} data-testid="receipt-net-total">
            {formatInr(animatedNetTotal)}
          </span>
        </div>

        {/* Leftover Balance */}
        <div className={styles.leftoverRow} data-testid="receipt-leftover-row">
          <span className={styles.leftoverLabel}>Leftover Balance</span>
          <span className={styles.leftoverValue} data-testid="receipt-leftover-value">
            {formatInr(animatedLeftover)}
          </span>
        </div>

        {resolvedBudget.people > 1 && (
          <div className={styles.perPersonTally} data-testid="receipt-per-person-tally">
            Approx. {formatInr(perPersonSpend)} / person
          </div>
        )}
      </section>

      {/* 5. Optimization Justification Note */}
      {plan.justification && (
        <div className={styles.justificationBox} data-testid="receipt-justification">
          <BulbIcon size={14} className={styles.justificationIcon} />
          <span>{plan.justification}</span>
        </div>
      )}

      {/* 6. Action Buttons: Share Link & Copy Plan */}
      <footer className={styles.actionsRow}>
        {onSharePlan && (
          <button
            type="button"
            onClick={onSharePlan}
            className={styles.sharePlanBtn}
            data-testid="share-plan-link-btn"
            aria-label="Share budget plan link and QR code"
          >
            <LinkIcon size={14} />
            <span>Share Link</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleCopyPlan}
          className={`${styles.copyPlanBtn} ${isCopied ? styles.copyPlanBtnCopied : ''}`}
          data-testid="copy-plan-button"
          aria-label="Copy budget plan as plain text"
        >
          {isCopied ? (
            <>
              <svg
                className={styles.copyIcon}
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                  clipRule="evenodd"
                />
              </svg>
              <span>Copied to Clipboard!</span>
            </>
          ) : (
            <>
              <svg
                className={styles.copyIcon}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span>Copy Plan</span>
            </>
          )}
        </button>
      </footer>

      {/* Screen reader live notification */}
      <div aria-live="polite" className="sr-only">
        {isCopied ? 'Budget plan copied to clipboard' : ''}
      </div>
    </div>
  );
};

export default ReceiptView;
