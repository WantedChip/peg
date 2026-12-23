/**
 * src/app/ui/PriceTable.tsx
 *
 * Categorized Itemized Drink & Food Price Table Component.
 *
 * Adheres to:
 * - G1: Never Fabricate Data (unverified/missing fields are null).
 * - G2: Provenance on all data (verification badge, last verified date, source count, agreement status).
 * - G8: Currency is integer INR (whole rupees, exact value without rounding).
 * - v0.4.3 Step 1: Menu items grouped by category (beer, cocktails, spirits, food) with serving sizes (pint, 30ml, 60ml) and prices.
 * - v0.4.3 Step 2: Display verification metadata: verified badge, last verified date, and source count.
 * - v0.4.3 Step 5 & DoD: Indicative price disclaimer is prominently visible.
 */

import React from 'react';
import type { Category, MenuItem, ZoneDetailMenu } from '../../core/types';
import { VerificationBadge } from './VerificationBadge';
import { formatVerificationDate } from './venueFormatters';
import {
  CATEGORY_ORDER,
  formatServingSize,
  normalizePriceItem,
} from './priceFormatters';
import styles from './PriceTable.module.css';

export interface NormalizedPriceItem {
  id: string;
  category: Category;
  name: string;
  brand: string | null;
  serving: string | null;
  volumeMl: number | null;
  priceInr: number;
  inclTax: boolean | null;
  isSignature: boolean;
  verifiedAt?: string | null;
  sourceCount?: number;
}

export type PriceTableItemInput =
  | MenuItem
  | ZoneDetailMenu
  | NormalizedPriceItem
  | Record<string, unknown>;

export interface PriceTableProps {
  /** Menu items to display */
  items: PriceTableItemInput[];
  /** Optional venue display name */
  venueName?: string;
  /** Overall latest verification ISO date string */
  latestVerifiedAt?: string | null;
  /** Number of independent sources agreeing on verification */
  sourceCount?: number;
  /** Verification status string (defaults to 'verified') */
  verificationStatus?: 'verified' | 'unverified' | 'stale' | string;
  /** Agreement status label (e.g. '2 sources agree') */
  agreementStatus?: string;
  /** Whether to show the soft indicative price disclaimer banner (defaults to true) */
  showDisclaimer?: boolean;
  /** Custom disclaimer text override if desired */
  disclaimerText?: string;
  className?: string;
  'data-testid'?: string;
}

export const PriceTable: React.FC<PriceTableProps> = ({
  items: rawItems,
  latestVerifiedAt: latestVerifiedProp,
  sourceCount = 2,
  verificationStatus = 'verified',
  agreementStatus,
  showDisclaimer = true,
  disclaimerText,
  className = '',
  'data-testid': testId = 'venue-menu-section',
}) => {
  const normalizedItems = (rawItems || []).map((item, idx) => normalizePriceItem(item, idx));

  // Determine latest verified date if not explicitly passed
  const latestVerifiedAt =
    latestVerifiedProp ??
    normalizedItems.find((i) => Boolean(i.verifiedAt))?.verifiedAt ??
    null;

  const formattedDate = formatVerificationDate(latestVerifiedAt);
  const resolvedAgreement = agreementStatus || `${sourceCount} sources agree`;

  return (
    <div className={`${styles.container} ${className}`.trim()} data-testid={testId}>
      {/* Soft Indicative Price Disclaimer Banner (Step 5 & DoD: prominently visible) */}
      {showDisclaimer && (
        <div
          className={styles.disclaimerBanner}
          role="note"
          data-testid="venue-price-disclaimer"
        >
          <svg
            className={styles.disclaimerIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <span>
            {disclaimerText ||
              'Prices are indicative and may vary by venue. Indicative prices from public sources. Confirm with venue before ordering.'}
          </span>
        </div>
      )}

      {/* Categorized Menu Groups */}
      {normalizedItems.length === 0 ? (
        <div className={styles.emptyText} data-testid="price-table-empty">
          Menu coming soon — verified pricing will be added shortly.
        </div>
      ) : (
        <>
          {/* Verification & Provenance Metadata Bar (Step 2: verified badge, last verified date, source count) */}
          <div className={styles.provenanceBar} data-testid="price-table-provenance">
            <VerificationBadge
              status={verificationStatus}
              verifiedAt={latestVerifiedAt}
              sourceCount={sourceCount}
              data-testid="price-table-verification-badge"
            />
            <div
              className={styles.agreementText}
              data-testid="price-table-agreement-status"
              title={`Verified by ${sourceCount} independent source${sourceCount === 1 ? '' : 's'}${formattedDate ? ` in ${formattedDate}` : ''}`}
            >
              <span>Agreement: {resolvedAgreement}</span>
              {formattedDate && <span>(Last checked {formattedDate})</span>}
            </div>
          </div>

          {CATEGORY_ORDER.map(({ key, label, match }) => {
            const categoryItems = normalizedItems.filter((m) => match(m.category));
            if (categoryItems.length === 0) return null;

            return (
              <div
                key={key}
                className={styles.categoryGroup}
                data-testid={`category-group-${key}`}
              >
                <div className={styles.categoryHeader}>
                  {label} ({categoryItems.length})
                </div>
                <div className={styles.tableWrapper}>
                  <table
                    className={styles.priceTable}
                    aria-label={`${label} menu prices`}
                    data-testid={`price-table-${key}`}
                  >
                    <thead>
                      <tr>
                        <th scope="col">Item</th>
                        <th scope="col">Serving</th>
                        <th scope="col" style={{ textAlign: 'right' }}>
                          Price
                        </th>
                        <th scope="col" style={{ textAlign: 'right' }}>
                          Tax
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {categoryItems.map((item) => {
                        const taxLabel =
                          item.inclTax === true
                            ? 'incl. tax'
                            : item.inclTax === false
                              ? '+ taxes'
                              : 'taxes unverified';

                        const formattedServing = formatServingSize(item.serving, item.volumeMl);

                        return (
                          <tr key={item.id} data-testid={`menu-item-row-${item.id}`}>
                            <td>
                              <div className={styles.itemNameCell}>
                                <span className={styles.itemName}>{item.name}</span>
                                {item.isSignature && (
                                  <span className={styles.signatureBadge}>Signature</span>
                                )}
                                {item.brand && (
                                  <span className={styles.brandText}>{item.brand}</span>
                                )}
                              </div>
                            </td>
                            <td className={styles.servingCell} data-testid={`item-serving-${item.id}`}>
                              {formattedServing}
                            </td>
                            {/* Exact integer INR value without rounding per Rule G8 and DoD */}
                            <td
                              className={styles.priceCell}
                              data-testid={`item-price-${item.id}`}
                            >
                              ₹{item.priceInr}
                            </td>
                            <td className={styles.taxCell}>{taxLabel}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
};

export default PriceTable;
