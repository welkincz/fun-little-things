import { formatCAD, formatDollars } from "../../format";
import { roundCents } from "./money";
import { calculate, legalAmortYears, type CalculatorInput, type Scenario } from "./scenario";

export type AmortTradeoff = {
  currentYears: number;
  alternativeYears: number;
  /** Regular payment at the alternative amortization. */
  payment: number;
  /** Alternative payment minus the current payment, per period. */
  paymentDelta: number;
  /** Alternative interest minus current interest over each full amortization. */
  interestDelta: number;
};

export type AmortTradeoffCopy = {
  lead: string;
  payment: string;
  mid: string;
  interest: string;
  end: string;
};

function lifeInterest(scenario: Scenario): number {
  return roundCents(scenario.years.reduce((sum, row) => sum + row.interest, 0));
}

function amortAllowed(input: CalculatorInput, years: number): boolean {
  const legal = legalAmortYears({
    price: input.price,
    downPayment: input.downPayment,
    amortYears: years,
    firstTime: input.firstTime,
    newBuild: input.newBuild,
  });
  return legal.used === years;
}

/** 25 years when this loan is longer. Otherwise five years more, if that length is allowed, or five years less. */
function alternativeYears(input: CalculatorInput, used: number): number {
  if (used > 25) return 25;
  const shorter = Math.max(5, used - 5);
  const longer = used + 5;
  if (amortAllowed(input, longer)) return longer;
  return shorter;
}

/** Same purchase, rate, and frequency. The other amortization is priced with calculate(), including any insured premium. */
export function amortTradeoff(input: CalculatorInput): AmortTradeoff | null {
  const current = calculate(input);
  if (current.blocked || current.payment == null || !(current.amortUsed > 0)) return null;
  const years = alternativeYears(input, current.amortUsed);
  if (years === current.amortUsed) return null;
  const alternative = calculate({ ...input, amortYears: years });
  if (alternative.blocked || alternative.payment == null || alternative.amortUsed !== years) return null;
  const paymentDelta = roundCents(alternative.payment - current.payment);
  const interestDelta = roundCents(lifeInterest(alternative) - lifeInterest(current));
  return {
    currentYears: current.amortUsed,
    alternativeYears: years,
    payment: alternative.payment,
    paymentDelta,
    interestDelta,
  };
}

export function amortTradeoffCopy(trade: AmortTradeoff): AmortTradeoffCopy {
  const by = formatCAD(Math.abs(trade.paymentDelta));
  const payment = formatCAD(trade.payment);
  const interest = formatDollars(Math.abs(trade.interestDelta));
  const years = `${trade.alternativeYears} years`;
  if (trade.alternativeYears > trade.currentYears) {
    return {
      lead: `${years} lowers each payment by ${by} to `,
      payment,
      mid: " but costs ",
      interest,
      end: " more interest.",
    };
  }
  return {
    lead: `${years} raises each payment by ${by} to `,
    payment,
    mid: " and saves ",
    interest,
    end: " in interest.",
  };
}

export function formatAmortTradeoff(trade: AmortTradeoff): string {
  const copy = amortTradeoffCopy(trade);
  return `${copy.lead}${copy.payment}${copy.mid}${copy.interest}${copy.end}`;
}
