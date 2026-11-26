/**
 * src/app/ui/SplitSummary.tsx
 *
 * Interactive Bill Split Summary & Comparative Breakdown Visualization for PEG (v0.7.2).
 *
 * Features:
 * - Comparative breakdown visualization showing food vs alcohol vs tax contributions per person.
 * - Non-drinker protection badge: highlights when participants pay ₹0 alcohol VAT.
 * - Largest remainder tie-break indicator (+₹1 remainder) for transparent math.
 * - "Copy breakdown" button producing a clean, WhatsApp/SMS-friendly plain text summary
 *   formatted in Indian Rupees (₹) with exact balance invariants.
 * - One-tap NPCI-compliant UPI payment deep links when payee UPI ID is configured.
 * - Stop Split summary mode for pub crawl budget allocations.
 *
 * Adheres to:
 * - G1: Never Fabricate Data.
 * - G8: Integer INR currency and standard Asia/Kolkata timing.
 * - G12: Pure presentation component.
 */

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import type { BillSplitResult } from '../../core/billSplit';
import { generateBillSummaryText } from '../../core/billSplit';
import type { StopSplitResult } from '../../core/stopSplit';
import {
  generateStopSummaryText,
  getPersonComponentSpend,
} from './splitFormatters';
import { formatInr } from './budgetFormatters';
import { BoltIcon, CarIcon, CheckIcon, CopyIcon, LinkIcon } from './icons';
import styles from './SplitSummary.module.css';

export interface SplitSummaryProps {
  result?: BillSplitResult | null;
  stopResult?: StopSplitResult | null;
  peopleCount?: number;
  payeeUpiId?: string;
  payeeName?: string;
  venueName?: string;
  onCopySuccess?: (text: string) => void;
  onSharePlan?: () => void;
  className?: string;
  'data-testid'?: string;
}

export const SplitSummary: React.FC<SplitSummaryProps> = ({
  result,
  stopResult,
  peopleCount = 1,
  payeeUpiId,
  payeeName,
  venueName,
  onCopySuccess,
  onSharePlan,
  className = '',
  'data-testid': testId = 'split-summary',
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

  // Compute maximum share among participants for comparative bar chart scaling
  const maxParticipantShare = useMemo(() => {
    if (!result || result.participants.length === 0) return 1;
    return Math.max(...result.participants.map((p) => p.totalInr), 1);
  }, [result]);

  // Handle Copy Breakdown to Clipboard
  const handleCopyBreakdown = useCallback(async () => {
    let plainText = '';

    if (result) {
      plainText = generateBillSummaryText(result, {
        includeBreakdown: true,
        includeUpiLinks: Boolean(payeeUpiId),
        appName: 'Peg',
      });
    } else if (stopResult) {
      plainText = generateStopSummaryText(stopResult, peopleCount, 'Peg');
    }

    if (!plainText) return;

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
      onCopySuccess?.(plainText);

      if (copyTimeoutRef.current !== null) {
        clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = setTimeout(() => {
        setIsCopied(false);
      }, 2500);
    } catch {
      // In case clipboard permissions are denied, fail gracefully
      setIsCopied(false);
    }
  }, [result, stopResult, peopleCount, payeeUpiId, onCopySuccess]);

  // Mode label determination
  const modeLabel = useMemo(() => {
    if (stopResult) return 'Pub Crawl Stop Split';
    if (!result) return 'Split Summary';
    switch (result.mode) {
      case 'itemized':
        return 'Fair-Share Itemized';
      case 'custom':
        return 'Custom Shares';
      case 'equal':
      default:
        return 'Equal Split';
    }
  }, [result, stopResult]);

  // Render Stop Split Mode Summary
  if (stopResult) {
    return (
      <div
        className={`${styles.summaryCard} ${className}`.trim()}
        data-testid={testId}
        data-mode="stop"
      >
        <div className={styles.headerRow}>
          <div className={styles.badgeRow}>
            <span className={styles.modeBadge} data-testid="mode-badge">
              PUB CRAWL STOP SPLIT
            </span>
            <span className={styles.balancedBadge} data-testid="balance-badge">
              <CheckIcon size={12} />
              <span>100% BALANCED</span>
            </span>
            {payeeName && (
              <span className={styles.modeBadge} data-testid="payee-badge">
                Payee: {payeeName}
              </span>
            )}
          </div>
          <div className={styles.buttonGroup}>
            {onSharePlan && (
              <button
                type="button"
                className={styles.shareBtn}
                onClick={onSharePlan}
                aria-label="Share pub crawl budget plan link"
                data-testid="share-stop-plan-btn"
              >
                <LinkIcon size={13} />
                <span>Share Link</span>
              </button>
            )}
            <button
              type="button"
              className={`${styles.copyBtn} ${isCopied ? styles.copyBtnCopied : ''}`.trim()}
              onClick={handleCopyBreakdown}
              aria-label="Copy crawl budget plan"
              data-testid="copy-breakdown-btn"
            >
              {isCopied ? (
                <>
                  <CheckIcon size={13} />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <CopyIcon size={13} />
                  <span>Copy Plan</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className={styles.totalSection}>
          <span className={styles.totalLabel}>Total Crawl Budget</span>
          <div className={styles.totalFigureRow}>
            <span className={styles.grandTotal} data-testid="grand-total">
              {formatInr(stopResult.totalBudgetInr)}
            </span>
            <span className={styles.participantsCount}>
              {peopleCount} {peopleCount === 1 ? 'person' : 'people'} · {stopResult.stops.length} stops
            </span>
          </div>
        </div>

        <div className={styles.statsRow}>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Total Spent</span>
            <span className={styles.statValue}>{formatInr(stopResult.totalSpentInr)}</span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Food Reserve</span>
            <span className={styles.statValue}>{formatInr(stopResult.totalFoodReserveInr)}</span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Retained Buffer</span>
            <span className={styles.statValue}>{formatInr(stopResult.finalLeftoverInr)}</span>
          </div>
        </div>

        <div className={styles.chartSection}>
          <div className={styles.chartHeader}>
            <h4 className={styles.chartTitle}>Stop-by-Stop Budget Breakdown</h4>
          </div>

          <div className={styles.stopStopsList} data-testid="stop-allocations-list">
            {stopResult.stops.map((stop, index) => {
              const perPersonInr = Math.round(stop.availableBudgetInr / Math.max(1, peopleCount));
              return (
                <div
                  key={`stop-${stop.stopIndex}-${stop.venueId}`}
                  className={styles.stopCard}
                  data-testid={`stop-card-${index}`}
                >
                  <div className={styles.stopCardHeader}>
                    <span className={styles.stopCardName}>
                      Stop {index + 1}: {stop.venueName}
                    </span>
                    <span className={styles.stopCardAllocation}>
                      {formatInr(stop.availableBudgetInr)}
                    </span>
                  </div>
                  <div className={styles.stopCardMeta}>
                    <span>{formatInr(perPersonInr)}/person</span>
                    <span>Median drink: {formatInr(stop.medianPriceInr)}</span>
                    {stop.spilloverInInr > 0 && (
                      <span className={styles.spilloverBadge}>
                        +{formatInr(stop.spilloverInInr)} spillover
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className={styles.rideHomeCard} data-testid="ride-home-card">
            <span className={styles.rideHomeLabel}>
              <CarIcon size={14} />
              <span>Retained for Ride Home (Buffer):</span>
            </span>
            <span className={styles.rideHomeAmount}>
              {formatInr(stopResult.finalLeftoverInr)}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // If no result is present
  if (!result || result.participants.length === 0) {
    return (
      <div
        className={`${styles.summaryCard} ${className}`.trim()}
        data-testid={testId}
        data-mode="empty"
      >
        <p className={styles.statLabel}>No participants or items added to bill split yet.</p>
      </div>
    );
  }

  return (
    <div
      className={`${styles.summaryCard} ${className}`.trim()}
      data-testid={testId}
      data-mode={result.mode}
    >
      {/* 1. Header Badges & Copy Button */}
      <div className={styles.headerRow}>
        <div className={styles.badgeRow}>
          <span className={styles.modeBadge} data-testid="mode-badge">
            {modeLabel}
          </span>
          {result.isBalanced ? (
            <span className={styles.balancedBadge} data-testid="balance-badge">
              <CheckIcon size={12} />
              <span>100% Matched · ₹0 Discrepancy</span>
            </span>
          ) : (
            <span className={styles.unbalancedBadge} data-testid="balance-badge">
              Unbalanced
            </span>
          )}
          {payeeName && (
            <span className={styles.modeBadge} data-testid="payee-badge">
              Payee: {payeeName}
            </span>
          )}
        </div>
        <div className={styles.buttonGroup}>
          {onSharePlan && (
            <button
              type="button"
              className={styles.shareBtn}
              onClick={onSharePlan}
              aria-label="Share bill split breakdown link"
              data-testid="share-split-link-btn"
            >
              <LinkIcon size={13} />
              <span>Share Link</span>
            </button>
          )}
          <button
            type="button"
            className={`${styles.copyBtn} ${isCopied ? styles.copyBtnCopied : ''}`.trim()}
            onClick={handleCopyBreakdown}
            aria-label="Copy bill split breakdown to clipboard"
            data-testid="copy-breakdown-btn"
          >
            {isCopied ? (
              <>
                <CheckIcon size={13} />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <CopyIcon size={13} />
                <span>Copy Breakdown</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2. Grand Total Figure */}
      <div className={styles.totalSection}>
        <span className={styles.totalLabel}>
          {venueName ? `${venueName} Total Bill` : 'Total Bill'}
        </span>
        <div className={styles.totalFigureRow}>
          <span className={styles.grandTotal} data-testid="grand-total">
            {formatInr(result.totalBillInr)}
          </span>
          <span className={styles.participantsCount} data-testid="participants-count">
            {result.participants.length}{' '}
            {result.participants.length === 1 ? 'person' : 'people'}
          </span>
        </div>
      </div>

      {/* 3. Base & Tax Summary Stats */}
      <div className={styles.statsRow} data-testid="stats-row">
        <div className={styles.statItem}>
          <span className={styles.statLabel}>Base Spend</span>
          <span className={styles.statValue}>{formatInr(result.baseTotalInr)}</span>
        </div>
        {result.vatTotalInr > 0 && (
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Alcohol VAT</span>
            <span className={styles.statValue}>{formatInr(result.vatTotalInr)}</span>
          </div>
        )}
        {result.gstTotalInr > 0 && (
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Food GST</span>
            <span className={styles.statValue}>{formatInr(result.gstTotalInr)}</span>
          </div>
        )}
        {result.serviceChargeTotalInr > 0 && (
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Service Charge</span>
            <span className={styles.statValue}>
              {formatInr(result.serviceChargeTotalInr)}
            </span>
          </div>
        )}
      </div>

      {/* 4. Comparative Spend Breakdown per Person (Bar Chart Visualization) */}
      <div className={styles.chartSection} data-testid="chart-section">
        <div className={styles.chartHeader}>
          <h4 className={styles.chartTitle}>Comparative Spend Breakdown</h4>
          <div className={styles.legendRow} aria-label="Breakdown color legend">
            <div className={styles.legendItem}>
              <span className={`${styles.legendDot} ${styles.legendFood}`} />
              <span>Food / Non-Alc</span>
            </div>
            <div className={styles.legendItem}>
              <span className={`${styles.legendDot} ${styles.legendAlcohol}`} />
              <span>Alcohol</span>
            </div>
            <div className={styles.legendItem}>
              <span className={`${styles.legendDot} ${styles.legendTax}`} />
              <span>Taxes</span>
            </div>
            {result.serviceChargeTotalInr > 0 && (
              <div className={styles.legendItem}>
                <span className={`${styles.legendDot} ${styles.legendService}`} />
                <span>Service</span>
              </div>
            )}
          </div>
        </div>

        {/* Per-Participant Stacked Comparison Bars */}
        <div className={styles.participantList} data-testid="participant-list">
          {result.participants.map((person, idx) => {
            const spend = getPersonComponentSpend(person, result);
            const personTotal = Math.max(1, person.totalInr);

            // Calculate widths for proportional stacked bar segments
            const foodPct = Math.round((spend.foodBaseInr / personTotal) * 100);
            const alcoholPct = Math.round((spend.alcoholBaseInr / personTotal) * 100);
            const taxPct = Math.round((spend.taxInr / personTotal) * 100);
            const servicePct = Math.round((spend.serviceChargeInr / personTotal) * 100);

            // Relative bar length compared to the max spender in group
            const relativeTrackWidthPct = Math.max(
              15,
              Math.min(100, Math.round((person.totalInr / maxParticipantShare) * 100))
            );

            // Non-drinker detection: 0 VAT paid while party had alcohol
            const isNonDrinker =
              person.vatInr === 0 &&
              result.vatTotalInr > 0 &&
              spend.alcoholBaseInr === 0;

            return (
              <div
                key={`person-${person.personId || idx}`}
                className={styles.participantRow}
                data-testid={`participant-row-${idx}`}
              >
                <div className={styles.participantMetaRow}>
                  <div className={styles.nameGroup}>
                    <span className={styles.participantName}>{person.name}</span>
                    {person.receivedRemainderUnit && (
                      <span
                        className={styles.remainderBadge}
                        title="Received +₹1 unit from largest remainder rounding tie-break"
                        data-testid={`remainder-badge-${idx}`}
                      >
                        +₹1 remainder
                      </span>
                    )}
                    {isNonDrinker && (
                      <span
                        className={styles.nonDrinkerBadge}
                        title="Fair-Share: Non-drinker pays 0% alcohol VAT"
                        data-testid={`non-drinker-badge-${idx}`}
                      >
                        Non-Drinker (₹0 VAT)
                      </span>
                    )}
                  </div>
                  <span className={styles.participantShare}>
                    {formatInr(person.totalInr)}
                  </span>
                </div>

                {/* Comparative Stacked Bar */}
                <div className={styles.barTrackWrapper}>
                  <div
                    className={styles.stackedBarTrack}
                    style={{ width: `${relativeTrackWidthPct}%` }}
                    aria-label={`Visual spend bar for ${person.name}: ${formatInr(person.totalInr)}`}
                  >
                    {foodPct > 0 && (
                      <div
                        className={styles.barSegmentFood}
                        style={{ width: `${foodPct}%` }}
                        title={`Food & Soft Drinks: ${formatInr(spend.foodBaseInr)} (${foodPct}%)`}
                      />
                    )}
                    {alcoholPct > 0 && (
                      <div
                        className={styles.barSegmentAlcohol}
                        style={{ width: `${alcoholPct}%` }}
                        title={`Alcohol: ${formatInr(spend.alcoholBaseInr)} (${alcoholPct}%)`}
                      />
                    )}
                    {taxPct > 0 && (
                      <div
                        className={styles.barSegmentTax}
                        style={{ width: `${taxPct}%` }}
                        title={`Taxes (VAT + GST): ${formatInr(spend.taxInr)} (${taxPct}%)`}
                      />
                    )}
                    {servicePct > 0 && (
                      <div
                        className={styles.barSegmentService}
                        style={{ width: `${servicePct}%` }}
                        title={`Service Charge: ${formatInr(spend.serviceChargeInr)} (${servicePct}%)`}
                      />
                    )}
                  </div>
                </div>

                {/* Text Breakdown Details */}
                <div className={styles.breakdownDetails}>
                  {spend.foodBaseInr > 0 && (
                    <span className={styles.detailChip}>
                      Food: {formatInr(spend.foodBaseInr)}
                    </span>
                  )}
                  {spend.alcoholBaseInr > 0 && (
                    <span className={styles.detailChip}>
                      Alc: {formatInr(spend.alcoholBaseInr)}
                    </span>
                  )}
                  {person.vatInr > 0 && (
                    <span className={styles.detailChip}>
                      VAT: {formatInr(person.vatInr)}
                    </span>
                  )}
                  {person.gstInr > 0 && (
                    <span className={styles.detailChip}>
                      GST: {formatInr(person.gstInr)}
                    </span>
                  )}
                  {person.serviceChargeInr > 0 && (
                    <span className={styles.detailChip}>
                      Service: {formatInr(person.serviceChargeInr)}
                    </span>
                  )}
                </div>

                {/* Assigned Items if Itemized Split */}
                {person.assignedItems.length > 0 && (
                  <div className={styles.assignedItemsList}>
                    {person.assignedItems.map((item, itemIdx) => {
                      const shareCountStr =
                        item.sharedWithCount > 1
                          ? ` (1/${item.sharedWithCount})`
                          : '';
                      return (
                        <span
                          key={`item-${item.itemId}-${itemIdx}`}
                          className={styles.assignedItemText}
                        >
                          • {item.name}
                          {shareCountStr} — {formatInr(item.individualBaseShareInr)}
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* 1-Tap UPI Link */}
                {person.upiUrl && (
                  <div className={styles.upiRow}>
                    <a
                      href={person.upiUrl}
                      className={styles.upiPayLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`upi-link-${idx}`}
                    >
                      <BoltIcon size={13} />
                      <span>Pay {formatInr(person.totalInr)} via UPI</span>
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
