/**
 * src/core/billSplit.test.ts
 *
 * Comprehensive Vitest & Property-Based Test Suite for Fair-Share Bill Splitter Engine.
 *
 * Covers:
 * 1. Largest Remainder Rounding Method (Hamilton-Hare method)
 * 2. Equal Split Mode (even splits, fractional rupees, tax/SC integration)
 * 3. Itemized Split Mode (solo consumption, shared items, proportional VAT/GST,
 *    non-drinker fairness, tax-inclusive vs exclusive, star hotel profiles, manual overrides)
 * 4. Custom Shares Mode (ratios, percentages, zero shares, fallback)
 * 5. UPI Payment Link Generation (NPCI compliance, URL encoding, validation)
 * 6. Summary Text Generation (WhatsApp / clipboard formatting)
 * 7. Property-Based Testing (1,500 randomized iterations verifying sum of shares === total)
 */

import { describe, expect, it } from 'vitest';
import {
  distributeWithLargestRemainder,
  splitBillEqual,
  splitBillItemized,
  splitBillCustom,
  splitBill,
  generateUpiPaymentUrl,
  generateBillSummaryText,
  normalizeParticipants,
  type BillItem,
  type BillSplitResult,
} from './billSplit';

describe('Fair-Share Bill Splitter Engine (v0.7.1)', () => {
  // ---------------------------------------------------------------------------
  // 1. Largest Remainder Rounding Method
  // ---------------------------------------------------------------------------
  describe('Largest Remainder Rounding (distributeWithLargestRemainder)', () => {
    it('divides evenly when target is divisible by recipient count', () => {
      const result = distributeWithLargestRemainder(300, [1, 1, 1]);
      expect(result).toEqual([100, 100, 100]);
      expect(result.reduce((a, b) => a + b, 0)).toBe(300);
    });

    it('distributes leftover 1-rupee unit to the first recipient when fractional remainders tie', () => {
      // 100 / 3 = 33.333... Floor sum = 99, remainder = 1.
      // Stable tie-break by original index gives +1 to index 0.
      const result = distributeWithLargestRemainder(100, [1, 1, 1]);
      expect(result).toEqual([34, 33, 33]);
      expect(result.reduce((a, b) => a + b, 0)).toBe(100);
    });

    it('distributes leftover 2-rupee units to top 2 recipients when dividing 100 by 6', () => {
      // 100 / 6 = 16.666... Floor sum = 96, remainder = 4.
      // First 4 recipients receive +1.
      const result = distributeWithLargestRemainder(100, [1, 1, 1, 1, 1, 1]);
      expect(result).toEqual([17, 17, 17, 17, 16, 16]);
      expect(result.reduce((a, b) => a + b, 0)).toBe(100);
    });

    it('allocates leftover rupees to recipient with strictly highest decimal remainder', () => {
      // Target: 100. Quotas: [10.8, 20.6, 68.6].
      // Floors: [10, 20, 68] = 98. Remainder = 2.
      // Remainders: idx 0 = 0.8, idx 1 = 0.6, idx 2 = 0.6.
      // Top 2: idx 0 (0.8) and idx 1 (0.6, tiebreak idx 1 vs idx 2).
      const result = distributeWithLargestRemainder(100, [10.8, 20.6, 68.6]);
      expect(result).toEqual([11, 21, 68]);
      expect(result.reduce((a, b) => a + b, 0)).toBe(100);
    });

    it('handles zero target total by returning all 0s', () => {
      const result = distributeWithLargestRemainder(0, [1, 2, 3]);
      expect(result).toEqual([0, 0, 0]);
    });

    it('handles negative target total by clamping to 0', () => {
      const result = distributeWithLargestRemainder(-500, [1, 1]);
      expect(result).toEqual([0, 0]);
    });

    it('handles empty weights array by returning empty array', () => {
      const result = distributeWithLargestRemainder(100, []);
      expect(result).toEqual([]);
    });

    it('falls back to equal distribution when all weights are 0', () => {
      const result = distributeWithLargestRemainder(100, [0, 0, 0]);
      expect(result).toEqual([34, 33, 33]);
      expect(result.reduce((a, b) => a + b, 0)).toBe(100);
    });

    it('awards 100% of the target to a single recipient', () => {
      const result = distributeWithLargestRemainder(4550, [1]);
      expect(result).toEqual([4550]);
    });

    it('handles 1-rupee bill across 10 people giving exactly ₹1 to person 0 and ₹0 to others', () => {
      const result = distributeWithLargestRemainder(1, new Array(10).fill(1));
      expect(result).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      expect(result.reduce((a, b) => a + b, 0)).toBe(1);
    });

    it('handles large budgets with zero truncation error', () => {
      const result = distributeWithLargestRemainder(10000000, [3, 7, 11]);
      expect(result.reduce((a, b) => a + b, 0)).toBe(10000000);
    });

    it('sanitizes floating point target total to integer INR', () => {
      const result = distributeWithLargestRemainder(100.4, [1, 1]);
      expect(result).toEqual([50, 50]);
      expect(result.reduce((a, b) => a + b, 0)).toBe(100);

      const result2 = distributeWithLargestRemainder(100.8, [1, 1]);
      expect(result2).toEqual([51, 50]);
      expect(result2.reduce((a, b) => a + b, 0)).toBe(101);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Participant Normalization
  // ---------------------------------------------------------------------------
  describe('Participant Normalization (normalizeParticipants)', () => {
    it('normalizes string names into objects with unique IDs', () => {
      const participants = normalizeParticipants(['Asha', 'Ravi', 'Meera']);
      expect(participants).toEqual([
        { id: 'Asha', name: 'Asha' },
        { id: 'Ravi', name: 'Ravi' },
        { id: 'Meera', name: 'Meera' },
      ]);
    });

    it('disambiguates duplicate participant names', () => {
      const participants = normalizeParticipants(['Alex', 'Alex', 'Alex']);
      expect(participants).toEqual([
        { id: 'Alex', name: 'Alex' },
        { id: 'Alex_2', name: 'Alex' },
        { id: 'Alex_3', name: 'Alex' },
      ]);
    });

    it('handles empty or undefined inputs gracefully', () => {
      expect(normalizeParticipants([])).toEqual([]);
      expect(normalizeParticipants(undefined)).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Equal Split Mode
  // ---------------------------------------------------------------------------
  describe('Equal Split Mode (splitBillEqual)', () => {
    it('splits ₹4,800 evenly among 4 people (₹1,200 each per landing sample)', () => {
      const result = splitBillEqual({
        totalBillInr: 4800,
        participants: ['Asha', 'Ravi', 'Kabir', 'Meera'],
      });

      expect(result.mode).toBe('equal');
      expect(result.totalBillInr).toBe(4800);
      expect(result.isBalanced).toBe(true);
      expect(result.participants).toHaveLength(4);
      for (const p of result.participants) {
        expect(p.totalInr).toBe(1200);
        expect(p.shareInr).toBe(1200);
      }
    });

    it('splits odd prime amounts with largest remainder rounding (₹10,000 / 3)', () => {
      const result = splitBillEqual({
        totalBillInr: 10000,
        participants: ['Asha', 'Ravi', 'Meera'],
      });

      expect(result.isBalanced).toBe(true);
      expect(result.participants.map((p) => p.totalInr)).toEqual([3334, 3333, 3333]);
      expect(result.participants.reduce((acc, p) => acc + p.totalInr, 0)).toBe(10000);
    });

    it('calculates total bill from items and distributes equally', () => {
      const items: BillItem[] = [
        { name: 'Pitcher Beer', priceInr: 1000, category: 'beer' }, // 10% VAT = 100
        { name: 'Nachos', priceInr: 400, category: 'food' }, // 5% GST = 20
      ];

      const result = splitBillEqual({
        items,
        participants: ['Asha', 'Ravi'],
        taxOptions: { taxProfile: 'standalone', serviceChargePercent: 10 },
      });

      // Base: 1400, VAT: 100, GST: 20, SC: 140 (10% of 1400)
      // Total: 1400 + 100 + 20 + 140 = 1660
      expect(result.baseTotalInr).toBe(1400);
      expect(result.vatTotalInr).toBe(100);
      expect(result.gstTotalInr).toBe(20);
      expect(result.serviceChargeTotalInr).toBe(140);
      expect(result.totalBillInr).toBe(1660);
      expect(result.isBalanced).toBe(true);
      expect(result.participants.map((p) => p.totalInr)).toEqual([830, 830]);
    });

    it('handles empty participants gracefully', () => {
      const result = splitBillEqual({
        totalBillInr: 1000,
        participants: [],
      });

      expect(result.participants).toEqual([]);
      expect(result.isBalanced).toBe(true);
      expect(result.totalBillInr).toBe(0);
    });

    it('attaches UPI payment URLs when payeeUpiId is provided', () => {
      const result = splitBillEqual({
        totalBillInr: 3000,
        participants: ['Asha', 'Ravi'],
        payeeUpiId: 'soham@okhdfcbank',
        payeeName: 'Soham',
      });

      expect(result.participants[0].upiUrl).toContain('upi://pay?');
      expect(result.participants[0].upiUrl).toContain('pa=soham%40okhdfcbank');
      expect(result.participants[0].upiUrl).toContain('am=1500');
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Itemized Split Mode
  // ---------------------------------------------------------------------------
  describe('Itemized Split Mode (splitBillItemized)', () => {
    it('attributes individual drinks and food to their respective consumers', () => {
      const items: BillItem[] = [
        { name: 'Old Fashioned', priceInr: 600, category: 'cocktail', assignedTo: ['Asha'] },
        { name: 'Kingfisher Pint', priceInr: 300, category: 'beer', assignedTo: ['Ravi'] },
      ];

      const result = splitBillItemized({
        items,
        participants: ['Asha', 'Ravi'],
        taxOptions: { taxProfile: 'standalone', serviceChargePercent: 0 },
      });

      // Standalone alcohol VAT is 10%:
      // Asha: 600 + 60 = 660
      // Ravi: 300 + 30 = 330
      // Total: 990
      expect(result.totalBillInr).toBe(990);
      expect(result.isBalanced).toBe(true);
      expect(result.participants.find((p) => p.name === 'Asha')?.totalInr).toBe(660);
      expect(result.participants.find((p) => p.name === 'Ravi')?.totalInr).toBe(330);
    });

    it('splits shared dishes equally among consumers while preserving solo items', () => {
      const items: BillItem[] = [
        { name: 'Cocktail', priceInr: 600, category: 'cocktail', assignedTo: ['Asha'] },
        { name: 'Beer', priceInr: 400, category: 'beer', assignedTo: ['Ravi'] },
        { name: 'Loaded Fries', priceInr: 300, category: 'food', assignedTo: ['Asha', 'Ravi'] },
      ];

      const result = splitBillItemized({
        items,
        participants: ['Asha', 'Ravi'],
        taxOptions: { taxProfile: 'standalone', serviceChargePercent: 0 },
      });

      // Asha base: 600 (cocktail) + 150 (half fries) = 750
      // Asha VAT: 600 * 0.10 = 60
      // Asha GST: 150 * 0.05 = 7.5
      // Asha exact: 750 + 60 + 7.5 = 817.5

      // Ravi base: 400 (beer) + 150 (half fries) = 550
      // Ravi VAT: 400 * 0.10 = 40
      // Ravi GST: 150 * 0.05 = 7.5
      // Ravi exact: 550 + 40 + 7.5 = 597.5

      // Total bill: 817.5 + 597.5 = 1415
      expect(result.totalBillInr).toBe(1415);
      expect(result.isBalanced).toBe(true);
      expect(result.participants.find((p) => p.name === 'Asha')?.totalInr).toBe(818);
      expect(result.participants.find((p) => p.name === 'Ravi')?.totalInr).toBe(597);
      expect(result.participants.reduce((acc, p) => acc + p.totalInr, 0)).toBe(1415);
    });

    it('strictly guarantees non-drinker pays ZERO alcohol VAT', () => {
      const items: BillItem[] = [
        { name: 'Single Malt Peg', priceInr: 1200, category: 'whisky', assignedTo: ['Asha'] },
        { name: 'Craft IPA', priceInr: 500, category: 'beer', assignedTo: ['Ravi'] },
        { name: 'Virgin Mojito', priceInr: 250, category: 'mocktail', assignedTo: ['Meera'] },
        { name: 'Paneer Tikka', priceInr: 400, category: 'food', assignedTo: ['Asha', 'Ravi', 'Meera'] },
      ];

      const result = splitBillItemized({
        items,
        participants: ['Asha', 'Ravi', 'Meera'],
        taxOptions: { taxProfile: 'standalone', serviceChargePercent: 10 },
      });

      const meera = result.participants.find((p) => p.name === 'Meera');
      expect(meera).toBeDefined();
      // Meera drank no alcohol: her VAT share must be 0
      expect(meera!.exactVatInr).toBe(0);
      expect(meera!.vatInr).toBe(0);

      // Meera only pays mocktail (250) + 1/3 tikka (133.33) + 5% GST + 10% SC
      expect(meera!.exactBaseInr).toBeCloseTo(250 + 400 / 3, 2);
      expect(result.isBalanced).toBe(true);
    });

    it('treats items marked isShared or with empty assignedTo as shared by all participants', () => {
      const items: BillItem[] = [
        { name: 'Party Nachos', priceInr: 600, category: 'food', isShared: true },
        { name: 'Garlic Bread', priceInr: 300, category: 'food', assignedTo: [] },
      ];

      const result = splitBillItemized({
        items,
        participants: ['Asha', 'Ravi', 'Meera'],
        taxOptions: { taxProfile: 'standalone', serviceChargePercent: 0 },
      });

      // Total base: 900. Shared equally by 3: 300 base each.
      // GST: 5% = 15 each. Total: 315 each.
      expect(result.totalBillInr).toBe(945);
      expect(result.isBalanced).toBe(true);
      for (const p of result.participants) {
        expect(p.totalInr).toBe(315);
      }
    });

    it('respects tax-inclusive items (priceIncludesTax: true) without adding duplicate tax', () => {
      const items: BillItem[] = [
        { name: 'Inclusive Beer', priceInr: 400, category: 'beer', priceIncludesTax: true, assignedTo: ['Asha'] },
        { name: 'Exclusive Beer', priceInr: 400, category: 'beer', priceIncludesTax: false, assignedTo: ['Ravi'] },
      ];

      const result = splitBillItemized({
        items,
        participants: ['Asha', 'Ravi'],
        taxOptions: { taxProfile: 'standalone', serviceChargePercent: 0 },
      });

      // Asha pays 400 (no tax added on top)
      // Ravi pays 400 + 40 (10% VAT) = 440
      // Total: 840
      expect(result.totalBillInr).toBe(840);
      expect(result.participants.find((p) => p.name === 'Asha')?.totalInr).toBe(400);
      expect(result.participants.find((p) => p.name === 'Ravi')?.totalInr).toBe(440);
      expect(result.isBalanced).toBe(true);
    });

    it('applies star hotel tax rates (20% VAT, 18% GST) when profile is star_hotel', () => {
      const items: BillItem[] = [
        { name: 'Cocktail', priceInr: 1000, category: 'cocktail', assignedTo: ['Asha'] },
        { name: 'Gourmet Dish', priceInr: 1000, category: 'food', assignedTo: ['Ravi'] },
      ];

      const result = splitBillItemized({
        items,
        participants: ['Asha', 'Ravi'],
        taxOptions: { taxProfile: 'star_hotel', serviceChargePercent: 0 },
      });

      // Asha: 1000 + 20% VAT = 1200
      // Ravi: 1000 + 18% GST = 1180
      // Total: 2380
      expect(result.totalBillInr).toBe(2380);
      expect(result.participants.find((p) => p.name === 'Asha')?.totalInr).toBe(1200);
      expect(result.participants.find((p) => p.name === 'Ravi')?.totalInr).toBe(1180);
      expect(result.isBalanced).toBe(true);
    });

    it('proportionally scales shares to an explicit printed totalBillInr override', () => {
      const items: BillItem[] = [
        { name: 'Drink A', priceInr: 500, category: 'beer', assignedTo: ['Asha'] },
        { name: 'Drink B', priceInr: 500, category: 'beer', assignedTo: ['Ravi'] },
      ];

      // Physical bill was rounded to ₹1,050
      const result = splitBillItemized({
        items,
        participants: ['Asha', 'Ravi'],
        totalBillInr: 1050,
      });

      expect(result.totalBillInr).toBe(1050);
      expect(result.isBalanced).toBe(true);
      expect(result.participants.map((p) => p.totalInr)).toEqual([525, 525]);
    });

    it('assigns ₹0 total to a participant who ordered nothing and consumed no shared items', () => {
      const items: BillItem[] = [
        { name: 'Cocktail', priceInr: 500, category: 'cocktail', assignedTo: ['Asha'] },
      ];

      const result = splitBillItemized({
        items,
        participants: ['Asha', 'Spectator'],
        taxOptions: { taxProfile: 'standalone', serviceChargePercent: 10 },
      });

      const spectator = result.participants.find((p) => p.name === 'Spectator');
      expect(spectator?.totalInr).toBe(0);
      expect(spectator?.exactShareInr).toBe(0);
      expect(result.isBalanced).toBe(true);
    });

    it('automatically extracts participant names when participants array is omitted', () => {
      const items: BillItem[] = [
        { name: 'Beer', priceInr: 300, category: 'beer', assignedTo: ['Kunal'] },
        { name: 'Wine', priceInr: 600, category: 'wine', assignedTo: ['Pooja'] },
      ];

      const result = splitBillItemized({ items });
      expect(result.participants.map((p) => p.name).sort()).toEqual(['Kunal', 'Pooja']);
      expect(result.isBalanced).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Custom Shares Mode
  // ---------------------------------------------------------------------------
  describe('Custom Shares Mode (splitBillCustom)', () => {
    it('splits ₹1,000 using custom weight ratios (2 : 1 : 1)', () => {
      const result = splitBillCustom({
        totalBillInr: 1000,
        participants: ['Asha', 'Ravi', 'Meera'],
        shares: { Asha: 2, Ravi: 1, Meera: 1 },
      });

      // Total weight: 4. Asha: 500, Ravi: 250, Meera: 250
      expect(result.mode).toBe('custom');
      expect(result.totalBillInr).toBe(1000);
      expect(result.isBalanced).toBe(true);
      expect(result.participants.find((p) => p.name === 'Asha')?.totalInr).toBe(500);
      expect(result.participants.find((p) => p.name === 'Ravi')?.totalInr).toBe(250);
      expect(result.participants.find((p) => p.name === 'Meera')?.totalInr).toBe(250);
    });

    it('splits ₹100 using equal custom weights with largest remainder tie-break', () => {
      const result = splitBillCustom({
        totalBillInr: 100,
        participants: ['Asha', 'Ravi', 'Meera'],
        shares: [1, 1, 1],
      });

      expect(result.participants.map((p) => p.totalInr)).toEqual([34, 33, 33]);
      expect(result.isBalanced).toBe(true);
      expect(result.participants.reduce((acc, p) => acc + p.totalInr, 0)).toBe(100);
    });

    it('allows 0-share participants while distributing total across others', () => {
      const result = splitBillCustom({
        totalBillInr: 600,
        participants: ['Asha', 'Ravi', 'Guest'],
        shares: { Asha: 1, Ravi: 1, Guest: 0 },
      });

      expect(result.participants.find((p) => p.name === 'Guest')?.totalInr).toBe(0);
      expect(result.participants.find((p) => p.name === 'Asha')?.totalInr).toBe(300);
      expect(result.participants.find((p) => p.name === 'Ravi')?.totalInr).toBe(300);
      expect(result.isBalanced).toBe(true);
    });

    it('falls back to equal split when all custom weights are 0', () => {
      const result = splitBillCustom({
        totalBillInr: 300,
        participants: ['Asha', 'Ravi', 'Meera'],
        shares: { Asha: 0, Ravi: 0, Meera: 0 },
      });

      expect(result.participants.map((p) => p.totalInr)).toEqual([100, 100, 100]);
      expect(result.isBalanced).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Unified Entry Point (splitBill)
  // ---------------------------------------------------------------------------
  describe('Unified Entry Point (splitBill)', () => {
    it('infers itemized mode when items are supplied', () => {
      const result = splitBill({
        items: [{ name: 'Gin', priceInr: 400, category: 'gin' }],
        participants: ['Asha'],
      });
      expect(result.mode).toBe('itemized');
      expect(result.isBalanced).toBe(true);
    });

    it('infers custom mode when shares are supplied without items', () => {
      const result = splitBill({
        totalBillInr: 500,
        participants: ['Asha', 'Ravi'],
        shares: [3, 2],
      });
      expect(result.mode).toBe('custom');
      expect(result.isBalanced).toBe(true);
      expect(result.participants.map((p) => p.totalInr)).toEqual([300, 200]);
    });

    it('defaults to equal mode when neither items nor shares are provided', () => {
      const result = splitBill({
        totalBillInr: 400,
        participants: ['Asha', 'Ravi'],
      });
      expect(result.mode).toBe('equal');
      expect(result.participants.map((p) => p.totalInr)).toEqual([200, 200]);
    });
  });

  // ---------------------------------------------------------------------------
  // 7. UPI Payment URL Generation & Formatting
  // ---------------------------------------------------------------------------
  describe('UPI URL Generation (generateUpiPaymentUrl)', () => {
    it('generates standard NPCI-compliant UPI deep link', () => {
      const url = generateUpiPaymentUrl({
        payeeUpiId: 'soham@okhdfcbank',
        payeeName: 'Soham',
        amountInr: 1200,
        note: 'Peg Bill Split - Asha',
      });

      expect(url).toBe(
        'upi://pay?pa=soham%40okhdfcbank&pn=Soham&am=1200&cu=INR&tn=Peg+Bill+Split+-+Asha'
      );
    });

    it('returns empty string when payee UPI ID is missing or invalid', () => {
      expect(generateUpiPaymentUrl({ payeeUpiId: '', amountInr: 500 })).toBe('');
      expect(generateUpiPaymentUrl({ payeeUpiId: 'invalid-no-at', amountInr: 500 })).toBe('');
    });

    it('returns empty string when amount is zero or negative', () => {
      expect(generateUpiPaymentUrl({ payeeUpiId: 'test@upi', amountInr: 0 })).toBe('');
      expect(generateUpiPaymentUrl({ payeeUpiId: 'test@upi', amountInr: -100 })).toBe('');
    });
  });

  // ---------------------------------------------------------------------------
  // 8. Summary Text Generation
  // ---------------------------------------------------------------------------
  describe('Summary Text Generation (generateBillSummaryText)', () => {
    it('formats readable summary text with totals and per-person amounts', () => {
      const splitResult: BillSplitResult = splitBillEqual({
        totalBillInr: 2400,
        participants: ['Asha', 'Ravi'],
      });

      const text = generateBillSummaryText(splitResult);
      expect(text).toContain('Peg Bill Split');
      expect(text).toContain('Total: ₹2,400 · 2 people (Equal Split)');
      expect(text).toContain('• Asha: ₹1,200');
      expect(text).toContain('• Ravi: ₹1,200');
      expect(text).toContain('Exact balance: ₹2,400 (100% matched)');
    });

    it('includes breakdown and item names when includeBreakdown is true', () => {
      const splitResult = splitBillItemized({
        items: [
          { name: 'Craft Beer', priceInr: 400, category: 'beer', assignedTo: ['Asha'] },
          { name: 'Veg Platter', priceInr: 600, category: 'food', assignedTo: ['Asha', 'Ravi'] },
        ],
        participants: ['Asha', 'Ravi'],
        taxOptions: { taxProfile: 'standalone' },
      });

      const text = generateBillSummaryText(splitResult, { includeBreakdown: true });
      expect(text).toContain('Base:');
      expect(text).toContain('VAT:');
      expect(text).toContain('GST:');
      expect(text).toContain('Craft Beer');
      expect(text).toContain('Veg Platter (1/2)');
    });
  });

  // ---------------------------------------------------------------------------
  // 9. Property-Based Testing Suite (1,500 Randomized Iterations)
  // ---------------------------------------------------------------------------
  describe('Property-Based Test Suite: Sum of Shares Invariant (1,500 Iterations)', () => {
    // Deterministic pseudo-random number generator for reproducible fuzz tests
    let seed = 42;
    function random(): number {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    }

    function randInt(min: number, max: number): number {
      return Math.floor(random() * (max - min + 1)) + min;
    }

    it('Property 1: Equal Split sum of shares strictly equals totalBill across 500 iterations', () => {
      for (let i = 0; i < 500; i++) {
        const participantCount = randInt(1, 50);
        const totalBillInr = randInt(0, 500000);
        const participantNames = Array.from(
          { length: participantCount },
          (_, idx) => `Person_${idx + 1}`
        );

        const result = splitBillEqual({
          totalBillInr,
          participants: participantNames,
        });

        const sumOfShares = result.participants.reduce((acc, p) => acc + p.totalInr, 0);

        expect(sumOfShares).toBe(totalBillInr);
        expect(result.isBalanced).toBe(true);
        expect(result.participants.every((p) => Number.isInteger(p.totalInr))).toBe(true);
        expect(result.participants.every((p) => p.totalInr >= 0)).toBe(true);

        if (totalBillInr === 0) {
          expect(result.participants.every((p) => p.totalInr === 0)).toBe(true);
        }
      }
    });

    it('Property 2: Itemized Split sum of shares strictly equals totalBill across 500 iterations', () => {
      const categories = ['beer', 'whisky', 'cocktail', 'food', 'mocktail', 'other'];

      for (let i = 0; i < 500; i++) {
        const participantCount = randInt(1, 20);
        const participants = Array.from(
          { length: participantCount },
          (_, idx) => `Person_${idx + 1}`
        );

        const itemCount = randInt(1, 25);
        const items: BillItem[] = [];

        for (let j = 0; j < itemCount; j++) {
          const priceInr = randInt(10, 3000);
          const quantity = randInt(1, 4);
          const category = categories[randInt(0, categories.length - 1)];

          // Random assignees
          const assigneeType = randInt(1, 4);
          let assignedTo: string[] | undefined;
          let isShared = false;

          if (assigneeType === 1) {
            // Solo assignee
            assignedTo = [participants[randInt(0, participantCount - 1)]];
          } else if (assigneeType === 2) {
            // Subset of assignees
            const subsetSize = randInt(1, participantCount);
            const shuffled = [...participants].sort(() => random() - 0.5);
            assignedTo = shuffled.slice(0, subsetSize);
          } else if (assigneeType === 3) {
            // Explicitly shared by all
            isShared = true;
          } else {
            // Unassigned (shared by all)
            assignedTo = undefined;
          }

          items.push({
            name: `Item_${j + 1}`,
            priceInr,
            quantity,
            category,
            assignedTo,
            isShared,
            priceIncludesTax: randInt(0, 2) === 0 ? true : randInt(0, 2) === 1 ? false : null,
          });
        }

        const taxProfile = randInt(0, 1) === 0 ? 'standalone' : 'star_hotel';
        const serviceChargePercent = randInt(0, 4) * 5; // 0, 5, 10, 15, 20

        const result = splitBillItemized({
          items,
          participants,
          taxOptions: {
            taxProfile,
            serviceChargePercent,
          },
        });

        const sumOfShares = result.participants.reduce((acc, p) => acc + p.totalInr, 0);

        expect(sumOfShares).toBe(result.totalBillInr);
        expect(result.isBalanced).toBe(true);
        expect(result.participants.every((p) => Number.isInteger(p.totalInr))).toBe(true);
        expect(result.participants.every((p) => p.totalInr >= 0)).toBe(true);
      }
    });

    it('Property 3: Custom Shares sum of shares strictly equals totalBill across 500 iterations', () => {
      for (let i = 0; i < 500; i++) {
        const participantCount = randInt(1, 30);
        const participants = Array.from(
          { length: participantCount },
          (_, idx) => `Person_${idx + 1}`
        );

        const totalBillInr = randInt(0, 500000);
        const shares: Record<string, number> = {};

        for (const p of participants) {
          shares[p] = randInt(0, 100);
        }

        const result = splitBillCustom({
          totalBillInr,
          participants,
          shares,
        });

        const sumOfShares = result.participants.reduce((acc, p) => acc + p.totalInr, 0);

        expect(sumOfShares).toBe(totalBillInr);
        expect(result.isBalanced).toBe(true);
        expect(result.participants.every((p) => Number.isInteger(p.totalInr))).toBe(true);
        expect(result.participants.every((p) => p.totalInr >= 0)).toBe(true);

        if (totalBillInr === 0) {
          expect(result.participants.every((p) => p.totalInr === 0)).toBe(true);
        }
      }
    });
  });
});
