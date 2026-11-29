import { describe, expect, it } from "vitest";
import { formatCAD, formatDollars } from "../../../format";
import { roundCents } from "../money";
import { calculate, defaultInput, type Scenario } from "../scenario";
import { amortTradeoff, formatAmortTradeoff } from "../tradeoff";

function lifeInterest(scenario: Scenario): number {
  return roundCents(scenario.years.reduce((sum, row) => sum + row.interest, 0));
}

describe("amortization trade-off", () => {
  it("compares a 30-year first-time buyer with 25 years", () => {
    const input = {
      ...defaultInput(),
      price: 800_000,
      downPayment: 80_000,
      firstTime: true,
      newBuild: false,
      amortYears: 30,
    };
    const current = calculate(input);
    const alternative = calculate({ ...input, amortYears: 25 });
    const trade = amortTradeoff(input);

    expect(current.amortUsed).toBe(30);
    expect(current.premium).toBeGreaterThan(alternative.premium);
    expect(trade).toMatchObject({
      currentYears: 30,
      alternativeYears: 25,
      payment: alternative.payment,
      paymentDelta: roundCents(alternative.payment! - current.payment!),
      interestDelta: roundCents(lifeInterest(alternative) - lifeInterest(current)),
    });
    expect(trade!.paymentDelta).toBeGreaterThan(0);
    expect(trade!.interestDelta).toBeLessThan(0);
  });

  it("compares an uninsured 25-year mortgage with 30 years", () => {
    const input = {
      ...defaultInput(),
      price: 1_500_000,
      downPayment: 300_000,
      firstTime: false,
      newBuild: false,
      amortYears: 25,
    };
    const current = calculate(input);
    const alternative = calculate({ ...input, amortYears: 30 });
    const trade = amortTradeoff(input);

    expect(current.blocked).toBeNull();
    expect(current.premium).toBe(0);
    expect(alternative.premium).toBe(0);
    expect(current.loan).toBe(alternative.loan);
    expect(trade).toMatchObject({
      currentYears: 25,
      alternativeYears: 30,
      payment: alternative.payment,
      paymentDelta: roundCents(alternative.payment! - current.payment!),
      interestDelta: roundCents(lifeInterest(alternative) - lifeInterest(current)),
    });
    expect(trade!.paymentDelta).toBeLessThan(0);
    expect(trade!.interestDelta).toBeGreaterThan(0);
  });

  it("allows five more years for an insured new build", () => {
    const input = {
      ...defaultInput(),
      price: 800_000,
      downPayment: 80_000,
      firstTime: false,
      newBuild: true,
      amortYears: 25,
    };
    const trade = amortTradeoff(input);
    const alternative = calculate({ ...input, amortYears: 30 });
    expect(alternative.amortUsed).toBe(30);
    expect(alternative.premium).toBeGreaterThan(calculate(input).premium);
    expect(trade?.alternativeYears).toBe(30);
    expect(trade?.payment).toBe(alternative.payment);
  });

  it("uses five years less when a longer insured amortization is not allowed", () => {
    const input = {
      ...defaultInput(),
      price: 800_000,
      downPayment: 80_000,
      firstTime: false,
      newBuild: false,
      amortYears: 25,
    };
    const current = calculate(input);
    const blockedLong = calculate({ ...input, amortYears: 30 });
    const alternative = calculate({ ...input, amortYears: 20 });
    const trade = amortTradeoff(input);

    expect(current.amortUsed).toBe(25);
    expect(blockedLong.amortUsed).toBe(25);
    expect(blockedLong.amortCapped).toBe(true);
    expect(trade).toMatchObject({
      currentYears: 25,
      alternativeYears: 20,
      payment: alternative.payment,
      paymentDelta: roundCents(alternative.payment! - current.payment!),
      interestDelta: roundCents(lifeInterest(alternative) - lifeInterest(current)),
    });
    expect(trade!.paymentDelta).toBeGreaterThan(0);
    expect(trade!.interestDelta).toBeLessThan(0);
  });

  it("says a longer amortization lowers the payment and costs interest", () => {
    expect(
      formatAmortTradeoff({
        currentYears: 25,
        alternativeYears: 30,
        payment: 3100.12,
        paymentDelta: -212.4,
        interestDelta: 48_000,
      }),
    ).toBe(
      `30 years lowers each payment by ${formatCAD(212.4)} to ${formatCAD(3100.12)} but costs ${formatDollars(48_000)} more interest.`,
    );
  });

  it("says a shorter amortization raises the payment and saves interest", () => {
    expect(
      formatAmortTradeoff({
        currentYears: 25,
        alternativeYears: 20,
        payment: 4000,
        paymentDelta: 200,
        interestDelta: -10_000,
      }),
    ).toBe(
      `20 years raises each payment by ${formatCAD(200)} to ${formatCAD(4000)} and saves ${formatDollars(10_000)} in interest.`,
    );
  });
});
