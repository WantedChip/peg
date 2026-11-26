/**
 * src/app/ui/BillSplitter.tsx
 *
 * Interactive Bill Splitter Screen for PEG (v0.7.2).
 *
 * Coordinates:
 * - Three Split Modes: Equal Split, Itemized Fair-Share Split, and Crawl Stop Split.
 * - Group Member Management: quick count steppers, add/remove names, and payee UPI ID.
 * - Item Assignment: add custom food/drinks, assign to solo drinkers, subsets, or entire group.
 * - Non-Drinker Protection: alcohol VAT (10%) is automatically segregated from food GST (5%).
 * - Mathematical Invariant: Hamilton-Hare Largest Remainder Rounding strictly guarantees
 *   zero floating-point discrepancy and 100% balanced integer INR shares.
 * - Stop-by-Stop Pub Crawl Budget Allocation: carries unspent spillover forward across stops.
 * - Real-time SplitSummary with comparative spend bar chart and one-tap clipboard share.
 *
 * Adheres to:
 * - G1: Never Fabricate Data.
 * - G8: Currency is integer INR (whole rupees), time is Asia/Kolkata (IST).
 * - G12: Replaceable UI presentation architecture.
 */

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import type { Venue, DryDayItem, TaxProfile } from '../../core/types';
import { MOCK_VENUES } from '../../../fixtures';
import { useAppStore } from '../state/store';
import {
  splitBillEqual,
  splitBillItemized,
  type BillItem,
  type BillSplitResult,
} from '../../core/billSplit';
import {
  allocateBudgetAcrossStops,
  type StopSplitResult,
  type StopBudgetInput,
  type StopVenueLike,
} from '../../core/stopSplit';
import { isAlcoholCategory } from '../../core/tax';
import type { SharedSplitPlan } from '../../core/shareLink';
import { SplitSummary } from './SplitSummary';
import { ShareModal } from './ShareModal';
import { formatInr } from './budgetFormatters';
import {
  CheckIcon,
  CloseIcon,
  GlassIcon,
  ReceiptIcon,
  ScaleIcon,
  TrashIcon,
  UsersIcon,
  UtensilsIcon,
} from './icons';
import styles from './BillSplitter.module.css';

export type SplitterTab = 'equal' | 'itemized' | 'stop';

export interface BillSplitterProps {
  initialTab?: SplitterTab;
  initialTotalBillInr?: number;
  initialParticipants?: string[];
  initialPayeeUpiId?: string;
  initialPayeeName?: string;
  venues?: Venue[];
  dryDays?: DryDayItem[];
  referenceDate?: Date;
  className?: string;
  'data-testid'?: string;
}

const DEFAULT_PARTICIPANTS = ['You', 'Asha', 'Ravi', 'Neha'];

const SAMPLE_ITEMS: BillItem[] = [
  {
    id: 'sample_1',
    name: 'Craft Witbier Pint',
    priceInr: 340,
    quantity: 2,
    category: 'beer',
    assignedTo: ['You', 'Ravi'],
  },
  {
    id: 'sample_2',
    name: 'Gin & Tonic',
    priceInr: 460,
    quantity: 1,
    category: 'cocktail',
    assignedTo: ['Neha'],
  },
  {
    id: 'sample_3',
    name: 'Virgin Mojito (Mocktail)',
    priceInr: 220,
    quantity: 1,
    category: 'mocktail',
    assignedTo: ['Asha'],
  },
  {
    id: 'sample_4',
    name: 'Loaded Nachos (Shared)',
    priceInr: 380,
    quantity: 1,
    category: 'food',
    assignedTo: ['*'],
    isShared: true,
  },
  {
    id: 'sample_5',
    name: 'Chicken Tikka',
    priceInr: 420,
    quantity: 1,
    category: 'food',
    assignedTo: ['You', 'Ravi', 'Neha'],
  },
];

export const BillSplitter: React.FC<BillSplitterProps> = ({
  initialTab = 'equal',
  initialTotalBillInr = 2400,
  initialParticipants = DEFAULT_PARTICIPANTS,
  initialPayeeUpiId = '',
  initialPayeeName = 'Organizer',
  venues = MOCK_VENUES,
  dryDays,
  referenceDate,
  className = '',
  'data-testid': testId = 'bill-splitter',
}) => {
  const sharedSplitOptions = useAppStore((state) => state.sharedSplitOptions);

  // 1. Navigation Tab State
  const [activeTab, setActiveTab] = useState<SplitterTab>(
    sharedSplitOptions?.splitMode ?? initialTab
  );

  const splitterTabs: SplitterTab[] = ['equal', 'itemized', 'stop'];
  const splitterTablistRef = useRef<HTMLDivElement>(null);

  const handleSplitterTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    currentTab: SplitterTab
  ) => {
    const currentIndex = splitterTabs.indexOf(currentTab);
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % splitterTabs.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + splitterTabs.length) % splitterTabs.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = splitterTabs.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const target = splitterTabs[nextIndex];
      setActiveTab(target);
      const buttons = splitterTablistRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[role="tab"]'
      );
      buttons?.[nextIndex]?.focus();
    }
  };

  // 2. Shared Participant State
  const [participants, setParticipants] = useState<string[]>(
    sharedSplitOptions?.participantNames ?? initialParticipants
  );
  const [newParticipantName, setNewParticipantName] = useState<string>('');
  const [payeeUpiId, setPayeeUpiId] = useState<string>(
    sharedSplitOptions?.payeeUpiId ?? initialPayeeUpiId
  );
  const [payeeName] = useState<string>(initialPayeeName);

  // 3. Equal Split State
  const [equalTotalBillInr, setEqualTotalBillInr] = useState<number>(
    sharedSplitOptions?.totalBillInr ?? initialTotalBillInr
  );
  const [equalTaxProfile, setEqualTaxProfile] = useState<TaxProfile>(
    sharedSplitOptions?.taxProfile ?? 'standalone'
  );
  const [equalServiceChargePct, setEqualServiceChargePct] = useState<number>(
    sharedSplitOptions?.serviceChargePercent ?? 0
  );

  // 4. Itemized Split State
  const [items, setItems] = useState<BillItem[]>(() => {
    if (sharedSplitOptions?.items && sharedSplitOptions.items.length > 0) {
      return sharedSplitOptions.items.map((it, idx) => ({
        id: `item-shared-${idx}`,
        name: it.name,
        priceInr: it.priceInr,
        quantity: it.quantity,
        category: it.category ?? 'beer',
        assignedTo: it.assignedTo ?? [],
        isShared: it.isShared ?? true,
      }));
    }
    return SAMPLE_ITEMS;
  });
  const [itemizedTaxProfile, setItemizedTaxProfile] = useState<TaxProfile>(
    sharedSplitOptions?.taxProfile ?? 'standalone'
  );
  const [itemizedServiceChargePct, setItemizedServiceChargePct] = useState<number>(
    sharedSplitOptions?.serviceChargePercent ?? 0
  );
  const [printedBillOverride, setPrintedBillOverride] = useState<string>('');

  // Item Form State
  const [newItemName, setNewItemName] = useState<string>('');
  const [newItemPrice, setNewItemPrice] = useState<string>('');
  const [newItemQty, setNewItemQty] = useState<number>(1);
  const [newItemCategory, setNewItemCategory] = useState<string>('beer');
  const [newItemAssignees, setNewItemAssignees] = useState<string[]>([]);
  const [newItemIsShared, setNewItemIsShared] = useState<boolean>(true);

  // 5. Stop Split State
  const [crawlBudgetInr, setCrawlBudgetInr] = useState<number>(
    sharedSplitOptions?.crawlBudgetInr ?? 6000
  );
  const [crawlPeople, setCrawlPeople] = useState<number>(
    sharedSplitOptions?.peopleCount ?? 3
  );
  const [crawlCategory, setCrawlCategory] = useState<string>('all');
  const [crawlFoodReservePct, setCrawlFoodReservePct] = useState<number>(0);
  const [selectedStopVenueIds, setSelectedStopVenueIds] = useState<string[]>(() => {
    if (sharedSplitOptions?.stopVenueIds && sharedSplitOptions.stopVenueIds.length > 0) {
      return [...sharedSplitOptions.stopVenueIds];
    }
    return venues.slice(0, 3).map((v) => v.id);
  });
  const [candidateStopVenueId, setCandidateStopVenueId] = useState<string>(
    venues[0]?.id ?? ''
  );
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);

  // Sync state if shared split options update in store
  useEffect(() => {
    if (sharedSplitOptions) {
      if (sharedSplitOptions.splitMode) setActiveTab(sharedSplitOptions.splitMode);
      if (sharedSplitOptions.participantNames) setParticipants([...sharedSplitOptions.participantNames]);
      if (sharedSplitOptions.totalBillInr) setEqualTotalBillInr(sharedSplitOptions.totalBillInr);
      if (sharedSplitOptions.crawlBudgetInr) setCrawlBudgetInr(sharedSplitOptions.crawlBudgetInr);
      if (sharedSplitOptions.peopleCount) setCrawlPeople(sharedSplitOptions.peopleCount);
      if (sharedSplitOptions.taxProfile) {
        setEqualTaxProfile(sharedSplitOptions.taxProfile);
        setItemizedTaxProfile(sharedSplitOptions.taxProfile);
      }
      if (sharedSplitOptions.serviceChargePercent !== undefined) {
        setEqualServiceChargePct(sharedSplitOptions.serviceChargePercent);
        setItemizedServiceChargePct(sharedSplitOptions.serviceChargePercent);
      }
      if (sharedSplitOptions.payeeUpiId !== undefined) {
        setPayeeUpiId(sharedSplitOptions.payeeUpiId ?? '');
      }
      if (sharedSplitOptions.items && sharedSplitOptions.items.length > 0) {
        setItems(
          sharedSplitOptions.items.map((it, idx) => ({
            id: `item-shared-${idx}`,
            name: it.name,
            priceInr: it.priceInr,
            quantity: it.quantity,
            category: it.category ?? 'beer',
            assignedTo: it.assignedTo ?? [],
            isShared: it.isShared ?? true,
          }))
        );
      }
      if (sharedSplitOptions.stopVenueIds && sharedSplitOptions.stopVenueIds.length > 0) {
        setSelectedStopVenueIds([...sharedSplitOptions.stopVenueIds]);
      }
    }
  }, [sharedSplitOptions]);

  // -------------------------------------------------------------------------
  // Participant Actions
  // -------------------------------------------------------------------------

  const handleAddParticipant = useCallback(() => {
    const trimmed = newParticipantName.trim();
    if (!trimmed) return;
    if (!participants.includes(trimmed)) {
      setParticipants((prev) => [...prev, trimmed]);
    }
    setNewParticipantName('');
  }, [newParticipantName, participants]);

  const handleRemoveParticipant = useCallback(
    (nameToRemove: string) => {
      if (participants.length <= 1) return; // Keep at least 1 participant
      setParticipants((prev) => prev.filter((p) => p !== nameToRemove));
      // Clean up assignees in items
      setItems((prev) =>
        prev.map((item) => ({
          ...item,
          assignedTo: item.assignedTo?.filter((a) => a !== nameToRemove),
        }))
      );
    },
    [participants.length]
  );

  const handleStepParticipantCount = useCallback(
    (delta: number) => {
      if (delta > 0) {
        const nextIdx = participants.length + 1;
        const autoName = `Person ${nextIdx}`;
        setParticipants((prev) => [...prev, autoName]);
      } else if (delta < 0 && participants.length > 1) {
        const toRemove = participants[participants.length - 1];
        handleRemoveParticipant(toRemove);
      }
    },
    [participants, handleRemoveParticipant]
  );

  // -------------------------------------------------------------------------
  // Itemized Item Actions
  // -------------------------------------------------------------------------

  const handleToggleAssignee = useCallback((name: string) => {
    setNewItemIsShared(false);
    setNewItemAssignees((prev) => {
      if (prev.includes(name)) {
        return prev.filter((n) => n !== name);
      }
      return [...prev, name];
    });
  }, []);

  const handleAddItem = useCallback(() => {
    const trimmedName = newItemName.trim();
    const parsedPrice = Math.max(0, Math.round(Number(newItemPrice) || 0));
    if (!trimmedName || parsedPrice <= 0) return;

    const assignedTo = newItemIsShared || newItemAssignees.length === 0
      ? ['*']
      : [...newItemAssignees];

    const newItem: BillItem = {
      id: `item_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      name: trimmedName,
      priceInr: parsedPrice,
      quantity: Math.max(1, newItemQty),
      category: newItemCategory,
      assignedTo,
      isShared: newItemIsShared,
    };

    setItems((prev) => [...prev, newItem]);
    setNewItemName('');
    setNewItemPrice('');
    setNewItemQty(1);
    setNewItemIsShared(true);
    setNewItemAssignees([]);
  }, [
    newItemName,
    newItemPrice,
    newItemQty,
    newItemCategory,
    newItemAssignees,
    newItemIsShared,
  ]);

  const handleRemoveItem = useCallback((itemId?: string) => {
    if (!itemId) return;
    setItems((prev) => prev.filter((it) => it.id !== itemId));
  }, []);

  const handleLoadSampleItems = useCallback(() => {
    setItems(SAMPLE_ITEMS);
  }, []);

  const handleClearItems = useCallback(() => {
    setItems([]);
  }, []);

  // -------------------------------------------------------------------------
  // Stop Split Actions
  // -------------------------------------------------------------------------

  const handleAddStopVenue = useCallback(() => {
    if (!candidateStopVenueId) return;
    if (!selectedStopVenueIds.includes(candidateStopVenueId)) {
      setSelectedStopVenueIds((prev) => [...prev, candidateStopVenueId]);
    }
  }, [candidateStopVenueId, selectedStopVenueIds]);

  const handleRemoveStopVenue = useCallback(
    (idToRemove: string) => {
      if (selectedStopVenueIds.length <= 2) return; // Keep at least 2 stops for pub crawl
      setSelectedStopVenueIds((prev) => prev.filter((id) => id !== idToRemove));
    },
    [selectedStopVenueIds.length]
  );

  // -------------------------------------------------------------------------
  // Calculations (Equal, Itemized, Stop)
  // -------------------------------------------------------------------------

  const equalSplitResult: BillSplitResult = useMemo(() => {
    return splitBillEqual({
      totalBillInr: equalTotalBillInr,
      participants,
      taxOptions: {
        taxProfile: equalTaxProfile,
        serviceChargePercent: equalServiceChargePct,
      },
      payeeUpiId: payeeUpiId.trim() || undefined,
      payeeName,
    });
  }, [
    equalTotalBillInr,
    participants,
    equalTaxProfile,
    equalServiceChargePct,
    payeeUpiId,
    payeeName,
  ]);

  const itemizedSplitResult: BillSplitResult = useMemo(() => {
    const parsedOverride = printedBillOverride.trim()
      ? Math.max(0, Math.round(Number(printedBillOverride)))
      : undefined;

    return splitBillItemized({
      items,
      participants,
      totalBillInr: parsedOverride && parsedOverride > 0 ? parsedOverride : undefined,
      taxOptions: {
        taxProfile: itemizedTaxProfile,
        serviceChargePercent: itemizedServiceChargePct,
      },
      payeeUpiId: payeeUpiId.trim() || undefined,
      payeeName,
    });
  }, [
    items,
    participants,
    printedBillOverride,
    itemizedTaxProfile,
    itemizedServiceChargePct,
    payeeUpiId,
    payeeName,
  ]);

  const stopSplitResult: StopSplitResult = useMemo(() => {
    const stopsList: StopBudgetInput[] = selectedStopVenueIds
      .map((id) => venues.find((v) => v.id === id))
      .filter((v): v is Venue => Boolean(v))
      .map((v) => ({ venue: v as unknown as StopVenueLike }));

    const preferredCategories =
      crawlCategory === 'all' ? undefined : [crawlCategory];

    return allocateBudgetAcrossStops(crawlBudgetInr, stopsList, {
      people: crawlPeople,
      preferredCategories,
      foodReservePct: crawlFoodReservePct,
      isDryDay: false,
      dryDays,
      referenceTime: referenceDate ?? undefined,
    });
  }, [
    crawlBudgetInr,
    crawlPeople,
    crawlCategory,
    crawlFoodReservePct,
    selectedStopVenueIds,
    venues,
    dryDays,
    referenceDate,
  ]);

  const currentSplitPlan: SharedSplitPlan = useMemo(() => {
    if (activeTab === 'itemized') {
      return {
        type: 'split',
        splitMode: 'itemized',
        totalBillInr: itemizedSplitResult.totalBillInr,
        peopleCount: participants.length,
        participantNames: [...participants],
        taxProfile: itemizedTaxProfile,
        serviceChargePercent: itemizedServiceChargePct,
        payeeUpiId: payeeUpiId.trim() || undefined,
        items: items.map((it) => ({
          name: it.name,
          priceInr: it.priceInr,
          quantity: it.quantity ?? 1,
          category: it.category,
          assignedTo: it.assignedTo,
          isShared: it.isShared,
        })),
      };
    }

    if (activeTab === 'stop') {
      return {
        type: 'split',
        splitMode: 'stop',
        crawlBudgetInr,
        peopleCount: crawlPeople,
        stopVenueIds: [...selectedStopVenueIds],
      };
    }

    return {
      type: 'split',
      splitMode: 'equal',
      totalBillInr: equalTotalBillInr,
      peopleCount: participants.length,
      participantNames: [...participants],
      taxProfile: equalTaxProfile,
      serviceChargePercent: equalServiceChargePct,
      payeeUpiId: payeeUpiId.trim() || undefined,
    };
  }, [
    activeTab,
    equalTotalBillInr,
    itemizedSplitResult.totalBillInr,
    participants,
    equalTaxProfile,
    equalServiceChargePct,
    itemizedTaxProfile,
    itemizedServiceChargePct,
    payeeUpiId,
    items,
    crawlBudgetInr,
    crawlPeople,
    selectedStopVenueIds,
  ]);

  return (
    <div
      className={`${styles.splitterContainer} ${className}`.trim()}
      data-testid={testId}
      data-active-tab={activeTab}
    >
      {/* 1. Header & Tab Navigation */}
      <div className={styles.headerSection}>
        <div
          ref={splitterTablistRef}
          className={styles.tabList}
          role="tablist"
          aria-label="Bill Splitter Modes"
          data-testid="splitter-tab-list"
        >
          <button
            type="button"
            role="tab"
            id="tab-equal"
            aria-selected={activeTab === 'equal'}
            aria-controls="panel-equal"
            tabIndex={activeTab === 'equal' ? 0 : -1}
            className={`${styles.tabBtn} ${activeTab === 'equal' ? styles.tabBtnActive : ''}`.trim()}
            onClick={() => setActiveTab('equal')}
            onKeyDown={(e) => handleSplitterTabKeyDown(e, 'equal')}
            data-testid="tab-equal-btn"
          >
            <ScaleIcon size={14} />
            <span>Equal Split</span>
          </button>
          <button
            type="button"
            role="tab"
            id="tab-itemized"
            aria-selected={activeTab === 'itemized'}
            aria-controls="panel-itemized"
            tabIndex={activeTab === 'itemized' ? 0 : -1}
            className={`${styles.tabBtn} ${activeTab === 'itemized' ? styles.tabBtnActive : ''}`.trim()}
            onClick={() => setActiveTab('itemized')}
            onKeyDown={(e) => handleSplitterTabKeyDown(e, 'itemized')}
            data-testid="tab-itemized-btn"
          >
            <ReceiptIcon size={14} />
            <span>Fair-Share Itemized</span>
          </button>
          <button
            type="button"
            role="tab"
            id="tab-stop"
            aria-selected={activeTab === 'stop'}
            aria-controls="panel-stop"
            tabIndex={activeTab === 'stop' ? 0 : -1}
            className={`${styles.tabBtn} ${activeTab === 'stop' ? styles.tabBtnActive : ''}`.trim()}
            onClick={() => setActiveTab('stop')}
            onKeyDown={(e) => handleSplitterTabKeyDown(e, 'stop')}
            data-testid="tab-stop-btn"
          >
            <GlassIcon size={14} />
            <span>Crawl Stop Split</span>
          </button>
        </div>

        {/* Screen reader live announcement for splitter tab changes */}
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {`Switched to ${activeTab === 'equal' ? 'equal split' : activeTab === 'itemized' ? 'itemized split' : 'crawl stop split'} mode`}
        </div>
      </div>

      {/* --------------------------------------------------------------------
         Tab 1: Equal Split Panel
         -------------------------------------------------------------------- */}
      {activeTab === 'equal' && (
        <div
          role="tabpanel"
          id="panel-equal"
          aria-labelledby="tab-equal"
          className={styles.tabPanel}
          data-testid="panel-equal"
        >
          {/* Group & Bill Parameters */}
          <div className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h4 className={styles.sectionTitle}>
                <UsersIcon size={15} />
                <span>Group &amp; Bill Amount</span>
              </h4>
              <span className={styles.sectionSubtitle}>
                Hamilton-Hare Largest Remainder Rounding
              </span>
            </div>

            {/* Total Bill Input */}
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label htmlFor="equal-bill-input" className={styles.fieldLabel}>
                  Total Bill (₹ INR)
                </label>
                <input
                  id="equal-bill-input"
                  type="number"
                  min="0"
                  step="10"
                  className={styles.textInput}
                  value={equalTotalBillInr || ''}
                  onChange={(e) =>
                    setEqualTotalBillInr(Math.max(0, Math.round(Number(e.target.value) || 0)))
                  }
                  placeholder="e.g. 2400"
                  data-testid="equal-bill-input"
                />
              </div>

              {/* Service Charge */}
              <div className={styles.formField}>
                <label htmlFor="equal-service-select" className={styles.fieldLabel}>
                  Service Charge (%)
                </label>
                <select
                  id="equal-service-select"
                  className={styles.selectInput}
                  value={equalServiceChargePct}
                  onChange={(e) => setEqualServiceChargePct(Number(e.target.value))}
                  data-testid="equal-service-select"
                >
                  <option value={0}>0% (None)</option>
                  <option value={5}>5% Service Charge</option>
                  <option value={10}>10% Service Charge</option>
                </select>
              </div>

              {/* Tax Profile */}
              <div className={styles.formField}>
                <label htmlFor="equal-tax-profile-select" className={styles.fieldLabel}>
                  Tax Profile
                </label>
                <select
                  id="equal-tax-profile-select"
                  className={styles.selectInput}
                  value={equalTaxProfile}
                  onChange={(e) => setEqualTaxProfile(e.target.value as TaxProfile)}
                  data-testid="equal-tax-profile-select"
                >
                  <option value="standalone">Standalone Bar (10% VAT / 5% GST)</option>
                  <option value="star_hotel">5-Star Luxury (20% VAT / 18% GST)</option>
                </select>
              </div>

              {/* Payee UPI ID */}
              <div className={styles.formField}>
                <label htmlFor="equal-upi-input" className={styles.fieldLabel}>
                  Payee UPI ID (Optional)
                </label>
                <input
                  id="equal-upi-input"
                  type="text"
                  className={styles.textInput}
                  value={payeeUpiId}
                  onChange={(e) => setPayeeUpiId(e.target.value)}
                  placeholder="e.g. rohit@okhdfcbank"
                  data-testid="equal-upi-input"
                />
                <span className={styles.fieldHelp}>
                  Generates 1-tap NPCI payment links for each person
                </span>
              </div>
            </div>

            {/* Participant Management */}
            <div className={styles.participantControls}>
              <div className={styles.stepperRow}>
                <div className={styles.stepperLabelGroup}>
                  <span className={styles.fieldLabel}>Number of People</span>
                  <span className={styles.fieldHelp}>
                    Adjust count or add named friends below
                  </span>
                </div>
                <div className={styles.stepper}>
                  <button
                    type="button"
                    className={styles.stepperBtn}
                    onClick={() => handleStepParticipantCount(-1)}
                    disabled={participants.length <= 1}
                    aria-label="Decrease participants count"
                    data-testid="equal-stepper-minus"
                  >
                    −
                  </button>
                  <span
                    className={styles.stepperValue}
                    data-testid="equal-stepper-count"
                  >
                    {participants.length}
                  </span>
                  <button
                    type="button"
                    className={styles.stepperBtn}
                    onClick={() => handleStepParticipantCount(1)}
                    aria-label="Increase participants count"
                    data-testid="equal-stepper-plus"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Add Custom Name */}
              <div className={styles.addParticipantRow}>
                <input
                  type="text"
                  className={styles.textInput}
                  value={newParticipantName}
                  onChange={(e) => setNewParticipantName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddParticipant();
                    }
                  }}
                  placeholder="Add friend's name (e.g. Vikram)..."
                  aria-label="New participant name"
                  data-testid="equal-add-participant-input"
                />
                <button
                  type="button"
                  className={styles.addBtn}
                  onClick={handleAddParticipant}
                  data-testid="equal-add-participant-btn"
                >
                  + Add
                </button>
              </div>

              {/* Participant Chips */}
              <div
                className={styles.participantsList}
                data-testid="equal-participants-list"
              >
                {participants.map((name) => (
                  <span key={name} className={styles.participantChip}>
                    {name}
                    {participants.length > 1 && (
                      <button
                        type="button"
                        className={styles.removeChipBtn}
                        onClick={() => handleRemoveParticipant(name)}
                        aria-label={`Remove ${name}`}
                      >
                        <CloseIcon size={13} />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Results Summary & Breakdown */}
          <SplitSummary
            result={equalSplitResult}
            payeeUpiId={payeeUpiId}
            payeeName={payeeName}
            onSharePlan={() => setIsShareModalOpen(true)}
            data-testid="equal-split-summary"
          />
        </div>
      )}

      {/* --------------------------------------------------------------------
         Tab 2: Itemized Split Panel (Fair-Share)
         -------------------------------------------------------------------- */}
      {activeTab === 'itemized' && (
        <div
          role="tabpanel"
          id="panel-itemized"
          aria-labelledby="tab-itemized"
          className={styles.tabPanel}
          data-testid="panel-itemized"
        >
          {/* Group & UPI Controls */}
          <div className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h4 className={styles.sectionTitle}>
                <UsersIcon size={15} />
                <span>Group Members</span>
              </h4>
              <span className={styles.sectionSubtitle}>
                Non-drinker fair share: 0% alcohol VAT on food/mocktails
              </span>
            </div>

            <div className={styles.addParticipantRow}>
              <input
                type="text"
                className={styles.textInput}
                value={newParticipantName}
                onChange={(e) => setNewParticipantName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddParticipant();
                  }
                }}
                placeholder="Add friend's name (e.g. Vikram)..."
                aria-label="New participant name"
                data-testid="itemized-add-participant-input"
              />
              <button
                type="button"
                className={styles.addBtn}
                onClick={handleAddParticipant}
                data-testid="itemized-add-participant-btn"
              >
                + Add
              </button>
            </div>

            <div
              className={styles.participantsList}
              data-testid="itemized-participants-list"
            >
              {participants.map((name) => (
                <span key={name} className={styles.participantChip}>
                  {name}
                  {participants.length > 1 && (
                    <button
                      type="button"
                      className={styles.removeChipBtn}
                      onClick={() => handleRemoveParticipant(name)}
                      aria-label={`Remove ${name}`}
                    >
                      <CloseIcon size={13} />
                    </button>
                  )}
                </span>
              ))}
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label htmlFor="itemized-upi-input" className={styles.fieldLabel}>
                  Payee UPI ID (Optional)
                </label>
                <input
                  id="itemized-upi-input"
                  type="text"
                  className={styles.textInput}
                  value={payeeUpiId}
                  onChange={(e) => setPayeeUpiId(e.target.value)}
                  placeholder="e.g. rohit@okhdfcbank"
                  data-testid="itemized-upi-input"
                />
              </div>

              <div className={styles.formField}>
                <label htmlFor="printed-bill-override" className={styles.fieldLabel}>
                  Printed Bill Total Override (₹)
                </label>
                <input
                  id="printed-bill-override"
                  type="number"
                  min="0"
                  className={styles.textInput}
                  value={printedBillOverride}
                  onChange={(e) => setPrintedBillOverride(e.target.value)}
                  placeholder="Leave empty to calculate"
                  data-testid="printed-bill-override-input"
                />
              </div>

              <div className={styles.formField}>
                <label htmlFor="itemized-tax-select" className={styles.fieldLabel}>
                  Tax Profile
                </label>
                <select
                  id="itemized-tax-select"
                  className={styles.selectInput}
                  value={itemizedTaxProfile}
                  onChange={(e) => setItemizedTaxProfile(e.target.value as TaxProfile)}
                  data-testid="itemized-tax-select"
                >
                  <option value="standalone">Standalone Bar (10% VAT / 5% GST)</option>
                  <option value="star_hotel">Star Hotel (20% VAT / 18% GST)</option>
                </select>
              </div>

              <div className={styles.formField}>
                <label htmlFor="itemized-service-select" className={styles.fieldLabel}>
                  Service Charge (%)
                </label>
                <select
                  id="itemized-service-select"
                  className={styles.selectInput}
                  value={itemizedServiceChargePct}
                  onChange={(e) => setItemizedServiceChargePct(Number(e.target.value))}
                  data-testid="itemized-service-select"
                >
                  <option value={0}>0% (None)</option>
                  <option value={5}>5% Service Charge</option>
                  <option value={10}>10% Service Charge</option>
                </select>
              </div>
            </div>
          </div>

          {/* Add Item Form & Item Management */}
          <div className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h4 className={styles.sectionTitle}>
                <UtensilsIcon size={15} />
                <span>Itemized Drinks &amp; Dishes</span>
              </h4>
              <div className={styles.quickActionsRow}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={handleLoadSampleItems}
                  data-testid="load-sample-items-btn"
                >
                  <ReceiptIcon size={13} />
                  <span>Sample Bill</span>
                </button>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={handleClearItems}
                  data-testid="clear-items-btn"
                >
                  <TrashIcon size={13} />
                  <span>Clear All</span>
                </button>
              </div>
            </div>

            {/* Add Item Form */}
            <div className={styles.itemForm} data-testid="add-item-form">
              <div className={styles.itemFormRow}>
                <div className={styles.formField}>
                  <label htmlFor="item-name-input" className={styles.fieldLabel}>
                    Item Name
                  </label>
                  <input
                    id="item-name-input"
                    type="text"
                    className={styles.textInput}
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    placeholder="e.g. Craft IPA, Nachos, Gin Tonic..."
                    data-testid="item-name-input"
                  />
                </div>

                <div className={styles.formField}>
                  <label htmlFor="item-price-input" className={styles.fieldLabel}>
                    Price (₹)
                  </label>
                  <input
                    id="item-price-input"
                    type="number"
                    min="0"
                    className={styles.textInput}
                    value={newItemPrice}
                    onChange={(e) => setNewItemPrice(e.target.value)}
                    placeholder="e.g. 350"
                    data-testid="item-price-input"
                  />
                </div>

                <div className={styles.formField}>
                  <label htmlFor="item-category-select" className={styles.fieldLabel}>
                    Category
                  </label>
                  <select
                    id="item-category-select"
                    className={styles.selectInput}
                    value={newItemCategory}
                    onChange={(e) => setNewItemCategory(e.target.value)}
                    data-testid="item-category-select"
                  >
                    <option value="beer">Beer (10% VAT)</option>
                    <option value="cocktail">Cocktail (10% VAT)</option>
                    <option value="whisky">Whisky (10% VAT)</option>
                    <option value="wine">Wine (10% VAT)</option>
                    <option value="food">Food (5% GST)</option>
                    <option value="mocktail">Mocktail / Soft (5% GST)</option>
                  </select>
                </div>
              </div>

              {/* Assignees Selector */}
              <div className={styles.assigneeGroup}>
                <span className={styles.fieldLabel}>Who had this?</span>
                <div className={styles.assigneeChips} data-testid="assignee-chips">
                  <button
                    type="button"
                    className={`${styles.assigneeChip} ${newItemIsShared ? styles.assigneeChipSelected : ''}`.trim()}
                    onClick={() => {
                      setNewItemIsShared(true);
                      setNewItemAssignees([]);
                    }}
                    data-testid="assignee-everyone-chip"
                  >
                    <UsersIcon size={13} />
                    <span>Everyone (Split Equally)</span>
                  </button>
                  {participants.map((person) => {
                    const isSelected = !newItemIsShared && newItemAssignees.includes(person);
                    return (
                      <button
                        key={`assign-${person}`}
                        type="button"
                        className={`${styles.assigneeChip} ${isSelected ? styles.assigneeChipSelected : ''}`.trim()}
                        onClick={() => handleToggleAssignee(person)}
                        data-testid={`assignee-chip-${person}`}
                      >
                        {isSelected && <CheckIcon size={12} />}
                        <span>{person}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                className={styles.addBtn}
                onClick={handleAddItem}
                data-testid="add-item-btn"
              >
                + Add Item to Bill
              </button>
            </div>

            {/* Items List */}
            <div className={styles.itemList} data-testid="items-list">
              {items.map((item, idx) => {
                const isAlc = item.category ? isAlcoholCategory(item.category) : false;
                const assignedText =
                  item.isShared || !item.assignedTo || item.assignedTo.includes('*')
                    ? 'Everyone'
                    : item.assignedTo.join(', ');
                const lineTotal = item.priceInr * (item.quantity ?? 1);

                return (
                  <div
                    key={item.id ?? `item-${idx}`}
                    className={styles.itemCard}
                    data-testid={`item-card-${idx}`}
                  >
                    <div className={styles.itemMeta}>
                      <div className={styles.itemNameRow}>
                        <span className={styles.itemName}>{item.name}</span>
                        <span
                          className={`${styles.categoryBadge} ${isAlc ? styles.categoryBadgeAlcohol : styles.categoryBadgeFood}`}
                        >
                          {isAlc ? 'Alcohol (VAT)' : 'Food/Soft (GST)'}
                        </span>
                      </div>
                      <span className={styles.itemSubtext}>
                        {formatInr(item.priceInr)} × {item.quantity ?? 1} · Assigned: {assignedText}
                      </span>
                    </div>

                    <div className={styles.itemActions}>
                      <span className={styles.itemTotal}>
                        {formatInr(lineTotal)}
                      </span>
                      <button
                        type="button"
                        className={styles.deleteItemBtn}
                        onClick={() => handleRemoveItem(item.id)}
                        aria-label={`Remove ${item.name}`}
                        data-testid={`delete-item-${idx}`}
                      >
                        <CloseIcon size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Results Summary & Breakdown */}
          <SplitSummary
            result={itemizedSplitResult}
            payeeUpiId={payeeUpiId}
            payeeName={payeeName}
            onSharePlan={() => setIsShareModalOpen(true)}
            data-testid="itemized-split-summary"
          />
        </div>
      )}

      {/* --------------------------------------------------------------------
         Tab 3: Crawl Stop Split Panel
         -------------------------------------------------------------------- */}
      {activeTab === 'stop' && (
        <div
          role="tabpanel"
          id="panel-stop"
          aria-labelledby="tab-stop"
          className={styles.tabPanel}
          data-testid="panel-stop"
        >
          <div className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h4 className={styles.sectionTitle}>
                <GlassIcon size={15} />
                <span>Pub Crawl Budget &amp; Stops</span>
              </h4>
              <span className={styles.sectionSubtitle}>
                Sequential Knapsack &amp; Carry-Forward Spillover Engine
              </span>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label htmlFor="crawl-budget-input" className={styles.fieldLabel}>
                  Total Crawl Budget (₹ INR)
                </label>
                <input
                  id="crawl-budget-input"
                  type="number"
                  min="500"
                  step="500"
                  className={styles.textInput}
                  value={crawlBudgetInr || ''}
                  onChange={(e) =>
                    setCrawlBudgetInr(Math.max(0, Math.round(Number(e.target.value) || 0)))
                  }
                  data-testid="crawl-budget-input"
                />
              </div>

              <div className={styles.formField}>
                <label htmlFor="crawl-category-select" className={styles.fieldLabel}>
                  Preferred Category
                </label>
                <select
                  id="crawl-category-select"
                  className={styles.selectInput}
                  value={crawlCategory}
                  onChange={(e) => setCrawlCategory(e.target.value)}
                  data-testid="crawl-category-select"
                >
                  <option value="all">All Drinks</option>
                  <option value="beer">Craft Beer</option>
                  <option value="cocktail">Cocktails</option>
                  <option value="whisky">Whisky</option>
                </select>
              </div>

              <div className={styles.formField}>
                <label htmlFor="crawl-food-reserve-select" className={styles.fieldLabel}>
                  Food Reserve (%)
                </label>
                <select
                  id="crawl-food-reserve-select"
                  className={styles.selectInput}
                  value={crawlFoodReservePct}
                  onChange={(e) => setCrawlFoodReservePct(Number(e.target.value))}
                  data-testid="crawl-food-reserve-select"
                >
                  <option value={0}>0% (Drinks only)</option>
                  <option value={0.15}>15% Food Reserve</option>
                  <option value={0.2}>20% Food Reserve</option>
                </select>
              </div>
            </div>

            {/* Crawl People Stepper */}
            <div className={styles.stepperRow}>
              <div className={styles.stepperLabelGroup}>
                <span className={styles.fieldLabel}>People in Crawl</span>
                <span className={styles.fieldHelp}>
                  Per-person budgets calculated automatically
                </span>
              </div>
              <div className={styles.stepper}>
                <button
                  type="button"
                  className={styles.stepperBtn}
                  onClick={() => setCrawlPeople((prev) => Math.max(1, prev - 1))}
                  disabled={crawlPeople <= 1}
                  aria-label="Decrease crawl people"
                  data-testid="crawl-people-minus"
                >
                  −
                </button>
                <span
                  className={styles.stepperValue}
                  data-testid="crawl-people-count"
                >
                  {crawlPeople}
                </span>
                <button
                  type="button"
                  className={styles.stepperBtn}
                  onClick={() => setCrawlPeople((prev) => prev + 1)}
                  aria-label="Increase crawl people"
                  data-testid="crawl-people-plus"
                >
                  +
                </button>
              </div>
            </div>

            {/* Stop Venue Selection */}
            <div className={styles.formField}>
              <span className={styles.fieldLabel}>Crawl Stops</span>
              <div className={styles.stopsToolbar}>
                <select
                  className={styles.stopPickerSelect}
                  value={candidateStopVenueId}
                  onChange={(e) => setCandidateStopVenueId(e.target.value)}
                  aria-label="Select venue to add as stop"
                  data-testid="stop-venue-select"
                >
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.zone_id || 'MMR'})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={styles.addBtn}
                  onClick={handleAddStopVenue}
                  data-testid="add-stop-venue-btn"
                >
                  + Add Stop
                </button>
              </div>

              {/* Selected Stops List */}
              <div
                className={styles.selectedStopsList}
                data-testid="selected-stops-list"
              >
                {selectedStopVenueIds.map((stopId, idx) => {
                  const v = venues.find((venue) => venue.id === stopId);
                  return (
                    <div
                      key={`stop-venue-${stopId}`}
                      className={styles.stopItemRow}
                      data-testid={`stop-venue-row-${idx}`}
                    >
                      <span className={styles.stopItemName}>
                        Stop {idx + 1}: {v?.name ?? stopId}
                      </span>
                      {selectedStopVenueIds.length > 2 && (
                        <button
                          type="button"
                          className={styles.removeChipBtn}
                          onClick={() => handleRemoveStopVenue(stopId)}
                          aria-label={`Remove stop ${v?.name ?? stopId}`}
                          data-testid={`remove-stop-${idx}`}
                        >
                          <CloseIcon size={13} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Results Summary */}
          <SplitSummary
            stopResult={stopSplitResult}
            peopleCount={crawlPeople}
            onSharePlan={() => setIsShareModalOpen(true)}
            data-testid="stop-split-summary"
          />
        </div>
      )}

      {/* Share Split Plan Modal */}
      <ShareModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        plan={currentSplitPlan}
        title="Share Bill Split"
        data-testid="split-share-modal"
      />
    </div>
  );
};
