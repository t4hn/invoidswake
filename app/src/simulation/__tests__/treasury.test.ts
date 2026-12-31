import { describe, expect, it } from 'vitest';
import {
  applyDailyTreasuryInterest,
  createInitialTreasuryState,
  depositToTreasury,
  getLocalCalendarDateKey,
  withdrawFromTreasury,
} from '../treasury';

function makeTreasuryTestState(credits: number) {
  return {
    credits,
    stationDecks: { TREASURY: 1 },
    treasury: createInitialTreasuryState(),
  } as any;
}

describe('Treasury simulation', () => {
  it('deposits and withdraws credits while recording ledger entries', () => {
    const state = makeTreasuryTestState(2000);

    const dep = depositToTreasury(state, 500, 1_700_000_000_000);
    expect(dep.ok).toBe(true);
    expect(dep.state.credits).toBe(1500);
    expect(dep.state.treasury.depositedCredits).toBe(500);
    expect(dep.state.treasury.ledger[0].category).toBe('DEPOSIT');

    const wd = withdrawFromTreasury(dep.state, 200, 1_700_000_010_000);
    expect(wd.ok).toBe(true);
    expect(wd.state.credits).toBe(1700);
    expect(wd.state.treasury.depositedCredits).toBe(300);
    expect(wd.state.treasury.ledger[0].category).toBe('WITHDRAWAL');
  });

  it('applies daily compound interest once per real-world calendar day', () => {
    const state = makeTreasuryTestState(5000);
    const day1 = Date.UTC(2026, 5, 1, 12, 0, 0);
    const dep = depositToTreasury(state, 1000, day1);
    expect(dep.ok).toBe(true);

    // Same day -> 0 interest
    const sameDay = applyDailyTreasuryInterest(dep.state, day1 + 3600_000);
    expect(sameDay.interestEarned).toBe(0);

    // Next day -> 2% of 1000 = 20
    const day2 = Date.UTC(2026, 5, 2, 12, 0, 0);
    const nextDay = applyDailyTreasuryInterest(dep.state, day2);
    expect(nextDay.daysApplied).toBe(1);
    expect(nextDay.interestEarned).toBe(20);
    expect(nextDay.state.treasury.depositedCredits).toBe(1020);
    expect(nextDay.state.treasury.lastInterestDateKey).toBe(
      getLocalCalendarDateKey(day2),
    );
    expect(nextDay.state.treasury.ledger[0].category).toBe('INTEREST');
  });
});
