import { describe, expect, it } from "vitest";
import { calculate, cashNeededToClose, defaultInput, type CashLine } from "../scenario";

function cents(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) throw new Error(`not a number: ${value}`);
  return Math.round(value * 100);
}

function line(lines: CashLine[], label: string): CashLine | undefined {
  return lines.find((item) => item.label === label);
}

describe("cash needed to close", () => {
  it("includes Ontario sales tax on an insured premium", () => {
    const result = calculate(defaultInput());
    expect(result.blocked).toBeNull();
    expect(result.premium).toBeGreaterThan(0);
    expect(cents(result.pst)).toBe(238_400);
    expect(line(result.cashLines, "Insurance premium")).toBeUndefined();
    expect(cents(line(result.cashLines, "Down payment")?.amount)).toBe(5_500_000);
    expect(cents(line(result.cashLines, "Ontario sales tax on the premium")?.amount)).toBe(238_400);
    expect(cents(line(result.cashLines, "Ontario land transfer tax, after rebate")?.amount)).toBe(847_500);
    expect(cents(line(result.cashLines, "Toronto land transfer tax, after rebate")?.amount)).toBe(800_000);
    expect(cents(line(result.cashLines, "Other closing costs")?.amount)).toBe(0);
    expect(cents(result.cashToClose)).toBe(7_385_900);
    expect(cents(result.cashLines.reduce((sum, item) => sum + item.amount, 0))).toBe(cents(result.cashToClose));
  });

  it("charges no sales tax when the down payment is at least 20%", () => {
    const result = calculate({
      ...defaultInput(),
      downPayment: 160_000,
      firstTime: false,
    });
    expect(result.premium).toBe(0);
    expect(result.pst).toBe(0);
    expect(line(result.cashLines, "Ontario sales tax on the premium")).toBeUndefined();
    expect(line(result.cashLines, "Insurance premium")).toBeUndefined();
    expect(line(result.cashLines, "Ontario land transfer tax, after rebate")).toBeUndefined();
    expect(cents(line(result.cashLines, "Ontario land transfer tax")?.amount)).toBe(1_247_500);
    expect(cents(line(result.cashLines, "Toronto land transfer tax")?.amount)).toBe(1_247_500);
    expect(cents(result.cashToClose)).toBe(18_495_000);
  });

  it("adds Toronto land transfer tax only in the city", () => {
    const base = { ...defaultInput(), downPayment: 160_000, firstTime: false };
    const toronto = calculate({ ...base, location: "to" as const });
    const ontario = calculate({ ...base, location: "on" as const });
    const elsewhere = calculate({ ...base, location: "ot" as const });

    expect(cents(toronto.cashToClose)).toBe(18_495_000);
    expect(cents(ontario.cashToClose)).toBe(17_247_500);
    expect(cents((toronto.cashToClose ?? 0) - (ontario.cashToClose ?? 0))).toBe(1_247_500);
    expect(line(ontario.cashLines, "Toronto land transfer tax")).toBeUndefined();
    expect(cents(line(ontario.cashLines, "Ontario land transfer tax")?.amount)).toBe(1_247_500);
    expect(elsewhere.pst).toBe(0);
    expect(line(elsewhere.cashLines, "Ontario land transfer tax")).toBeUndefined();
    expect(line(elsewhere.cashLines, "Toronto land transfer tax")).toBeUndefined();
    expect(cents(elsewhere.cashToClose)).toBe(16_000_000);
  });

  it("adds other closing costs the buyer enters", () => {
    const result = calculate({
      ...defaultInput(),
      downPayment: 160_000,
      firstTime: false,
      otherClosing: 4_200,
    });
    expect(cents(line(result.cashLines, "Other closing costs")?.amount)).toBe(420_000);
    expect(cents(result.cashToClose)).toBe(18_915_000);
  });

  it("names land transfer tax after the rebate and adds a premium paid in cash", () => {
    const shared = {
      downPayment: 55_000,
      premium: 29_800,
      pst: 2_384,
      ontarioTax: 12_475,
      ontarioRebate: 4_000,
      torontoTax: 12_475,
      torontoRebate: 4_475,
      otherClosing: 0,
      location: "to" as const,
    };
    const financed = cashNeededToClose({ ...shared, payPremiumInCash: false });
    expect(financed.total).toBe(73_859);
    expect(financed.lines).toEqual([
      { label: "Down payment", amount: 55_000 },
      { label: "Ontario sales tax on the premium", amount: 2_384 },
      { label: "Ontario land transfer tax, after rebate", amount: 8_475 },
      { label: "Toronto land transfer tax, after rebate", amount: 8_000 },
      { label: "Other closing costs", amount: 0 },
    ]);

    const inCash = cashNeededToClose({ ...shared, payPremiumInCash: true });
    expect(inCash.lines[1]).toEqual({ label: "Insurance premium", amount: 29_800 });
    expect(inCash.total).toBe(103_659);
  });
});
