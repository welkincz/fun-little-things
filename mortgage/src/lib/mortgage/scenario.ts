import { isHighRatio, isNotInsurable, loanToValue, minDownPayment } from "./down";
import { ontarioLtt, ontarioRebate, torontoMltt, torontoRebate } from "./ltt";
import { roundCents } from "./money";
import {
  balanceAfterPayments,
  frequencyMeta,
  monthlyEquivalent,
  mortgagePayment,
  periodsUntilPayoff,
  type Compounding,
  type FrequencyId,
} from "./payment";
import { cmhcPremiumRate, premiumAmount, pstOnPremium } from "./premium";
import { qualify, stressRate, type QualifyResult } from "./qualify";
import { renewalRows, type RenewalQuote } from "./renewal";
import { INSURED_PRICE_CAP, UNINSURED_AMORT_MAX } from "./rules";
import { termTotals, yearlySchedule, type YearRow } from "./schedule";

export type LocationId = "to" | "on" | "ot";
export type PropertyKind = "sfr" | "other";

export type CalculatorInput = {
  price: number;
  location: LocationId;
  property: PropertyKind;
  newBuild: boolean;
  firstTime: boolean;
  citizen: boolean;
  downPayment: number;
  ratePercent: number;
  /** Another lender's rate, in percent. Empty until the user types one. */
  otherRatePercent: number | null;
  rateType: "fixed" | "variable";
  variableCompounding: Compounding;
  termYears: number;
  /** Whole years into the term for a break estimate. 0 is today. */
  breakYear: number;
  /** Months left in the term. Null keeps the months remaining after breakYear. */
  breakMonthsLeft: number | null;
  /** Lender's rate today for the remaining term, in percent. Empty until entered. */
  comparisonRatePercent: number | null;
  amortYears: number;
  frequency: FrequencyId;
  payPremiumInCash: boolean;
  income: number | null;
  propertyTax: number | null;
  taxPeriod: "month" | "year";
  heat: number | null;
  condo: number | null;
  debts: number | null;
  revolving: number | null;
  otherClosing: number | null;
  renewalCustomPercent: number | null;
  lumpSum: number;
  /** Dollars added to every regular payment. Empty until the user types one. */
  topUp: number | null;
  /** Expected annual investment return, in percent. Empty until the user types one. */
  investReturnPercent: number | null;
  /** Marginal tax rate on non-registered growth, in percent. Empty until entered. */
  marginalTaxPercent: number | null;
  /** TFSA growth is tax-free. Non-registered growth is taxed each year. */
  investAccount: "tfsa" | "taxable";
};

export type BlockCode = "price" | "down-min" | "down-high" | "not-insurable";

export type CashLine = { label: string; amount: number };

export function cashNeededToClose(parts: {
  downPayment: number;
  premium: number;
  payPremiumInCash: boolean;
  pst: number;
  ontarioTax: number;
  ontarioRebate: number;
  torontoTax: number;
  torontoRebate: number;
  otherClosing: number;
  location: LocationId;
}): { lines: CashLine[]; total: number } {
  const lines: CashLine[] = [{ label: "Down payment", amount: parts.downPayment }];
  if (parts.payPremiumInCash && parts.premium > 0) {
    lines.push({ label: "Insurance premium", amount: parts.premium });
  }
  if (parts.pst > 0) {
    lines.push({ label: "Ontario sales tax on the premium", amount: parts.pst });
  }
  if (parts.location !== "ot") {
    lines.push({
      label: parts.ontarioRebate > 0 ? "Ontario land transfer tax, after rebate" : "Ontario land transfer tax",
      amount: parts.ontarioTax - parts.ontarioRebate,
    });
  }
  if (parts.location === "to") {
    lines.push({
      label: parts.torontoRebate > 0 ? "Toronto land transfer tax, after rebate" : "Toronto land transfer tax",
      amount: parts.torontoTax - parts.torontoRebate,
    });
  }
  lines.push({ label: "Other closing costs", amount: parts.otherClosing });
  const total = roundCents(lines.reduce((sum, item) => sum + item.amount, 0));
  return { lines, total };
}

export type Scenario = {
  blocked: BlockCode | null;
  minimumDown: number;
  ltv: number | null;
  premiumRate: number;
  premium: number;
  pst: number;
  baseLoan: number;
  loan: number;
  payment: number | null;
  monthlyEquivalent: number | null;
  standardMonthly: number | null;
  frequencyLabel: string;
  amortRequested: number;
  amortUsed: number;
  amortCapped: boolean;
  uninsuredAmortAssumption: boolean;
  insuredLongReason: "first-time" | "new-build" | "both" | null;
  stress: number | null;
  qualifyingPayment: number | null;
  qualify: QualifyResult | null;
  endBalance: number | null;
  termPrincipal: number | null;
  termInterest: number | null;
  payoffYears: number | null;
  yearsLeft: number | null;
  ontarioTax: number;
  ontarioRebate: number;
  torontoTax: number;
  torontoRebate: number;
  otherClosing: number;
  cashLines: CashLine[];
  cashToClose: number | null;
  renewal: RenewalQuote[] | null;
  years: YearRow[];
  chart: { year: number; balance: number }[];
  rebateEligible: boolean;
  compounding: Compounding;
};

export function defaultInput(): CalculatorInput {
  const price = 800_000;
  return {
    price,
    location: "to",
    property: "sfr",
    newBuild: false,
    firstTime: true,
    citizen: true,
    downPayment: minDownPayment(price),
    ratePercent: 4.5,
    otherRatePercent: null,
    rateType: "fixed",
    variableCompounding: "monthly",
    termYears: 5,
    breakYear: 0,
    breakMonthsLeft: null,
    comparisonRatePercent: null,
    amortYears: 25,
    frequency: "monthly",
    payPremiumInCash: false,
    income: null,
    propertyTax: null,
    taxPeriod: "year",
    heat: null,
    condo: null,
    debts: null,
    revolving: null,
    otherClosing: null,
    renewalCustomPercent: null,
    lumpSum: 0,
    topUp: null,
    investReturnPercent: null,
    marginalTaxPercent: null,
    investAccount: "tfsa",
  };
}

function empty(blocked: BlockCode, minimumDown: number): Scenario {
  return {
    blocked,
    minimumDown,
    ltv: null,
    premiumRate: 0,
    premium: 0,
    pst: 0,
    baseLoan: 0,
    loan: 0,
    payment: null,
    monthlyEquivalent: null,
    standardMonthly: null,
    frequencyLabel: "",
    amortRequested: 0,
    amortUsed: 0,
    amortCapped: false,
    uninsuredAmortAssumption: false,
    insuredLongReason: null,
    stress: null,
    qualifyingPayment: null,
    qualify: null,
    endBalance: null,
    termPrincipal: null,
    termInterest: null,
    payoffYears: null,
    yearsLeft: null,
    ontarioTax: 0,
    ontarioRebate: 0,
    torontoTax: 0,
    torontoRebate: 0,
    otherClosing: 0,
    cashLines: [],
    cashToClose: null,
    renewal: null,
    years: [],
    chart: [],
    rebateEligible: false,
    compounding: "semi",
  };
}

export function legalAmortYears(input: {
  price: number;
  downPayment: number;
  amortYears: number;
  firstTime: boolean;
  newBuild: boolean;
}): { used: number; capped: boolean; assumption: boolean; reason: Scenario["insuredLongReason"] } {
  const highRatio = isHighRatio(input.price, input.downPayment) && input.price < INSURED_PRICE_CAP;
  let max = UNINSURED_AMORT_MAX;
  let assumption = !highRatio;
  let reason: Scenario["insuredLongReason"] = null;
  if (highRatio) {
    assumption = false;
    if (input.firstTime || input.newBuild) {
      max = 30;
      reason =
        input.firstTime && input.newBuild ? "both" : input.firstTime ? "first-time" : "new-build";
    } else {
      max = 25;
      reason = null;
    }
  }
  const requested = Math.max(1, input.amortYears);
  const used = Math.min(requested, max);
  return { used, capped: requested > max, assumption, reason: used > 25 ? reason : null };
}

export function calculate(input: CalculatorInput): Scenario {
  const minimumDown = minDownPayment(input.price);
  if (!(input.price > 0)) return empty("price", minimumDown);
  if (input.downPayment > input.price + 0.001) return empty("down-high", minimumDown);
  if (isNotInsurable(input.price, input.downPayment) || (input.price >= INSURED_PRICE_CAP && roundCents(input.downPayment) < minimumDown)) {
    return empty("not-insurable", minimumDown);
  }
  if (roundCents(input.downPayment) < minimumDown - 0.001) return empty("down-min", minimumDown);

  const singleFamily = input.property === "sfr";
  const inOntario = input.location === "to" || input.location === "on";
  const inToronto = input.location === "to";
  const rebateEligible = input.firstTime && input.citizen;
  const ontarioTax = inOntario ? ontarioLtt(input.price, singleFamily) : 0;
  const torontoTax = inToronto ? torontoMltt(input.price, singleFamily) : 0;
  const ontRebate = ontarioRebate(ontarioTax, rebateEligible);
  const torRebate = torontoRebate(torontoTax, rebateEligible);

  const ltv = loanToValue(input.price, input.downPayment);
  const amort = legalAmortYears(input);
  const highRatioInsured = ltv > 0.8 + 1e-10 && input.price < INSURED_PRICE_CAP;
  const rate = highRatioInsured ? cmhcPremiumRate(ltv, amort.used, false) : 0;
  const baseLoan = roundCents(input.price - input.downPayment);
  const premium = premiumAmount(baseLoan, rate);
  const pst = pstOnPremium(premium, input.location);
  const loan = input.payPremiumInCash ? baseLoan : roundCents(baseLoan + premium);
  const otherClosing = input.otherClosing ?? 0;
  const cash = cashNeededToClose({
    downPayment: input.downPayment,
    premium,
    payPremiumInCash: input.payPremiumInCash,
    pst,
    ontarioTax,
    ontarioRebate: ontRebate,
    torontoTax,
    torontoRebate: torRebate,
    otherClosing,
    location: input.location,
  });

  const annual = input.ratePercent / 100;
  const compounding: Compounding =
    input.rateType === "variable" ? input.variableCompounding : "semi";
  const quote = mortgagePayment(loan, annual, amort.used, input.frequency, compounding);
  const monthlyQuote = mortgagePayment(loan, annual, amort.used, "monthly", compounding);
  const payoffPeriods = periodsUntilPayoff(
    loan,
    quote.periodicRate,
    quote.raw,
    quote.contractPeriods,
  );
  const payoffYears = payoffPeriods / quote.perYear;
  const term = termTotals(loan, quote, input.termYears, payoffPeriods);
  const years = yearlySchedule(loan, quote, payoffPeriods);
  const chart = [{ year: 0, balance: loan }, ...years.map((row) => ({ year: row.year, balance: row.balance }))];

  const stress = stressRate(annual);
  const qualifying = mortgagePayment(loan, stress, amort.used, "monthly", compounding);
  const qualifyResult = qualify({
    qualifyingPayment: qualifying.rounded,
    incomeAnnual: input.income,
    propertyTax: input.propertyTax,
    taxPeriod: input.taxPeriod,
    heatMonthly: input.heat,
    condoMonthly: input.condo,
    otherDebtsMonthly: input.debts,
    revolvingBalance: input.revolving,
  });

  const paidOffDuringTerm = term.balance === 0;
  const yearsLeft = paidOffDuringTerm ? 0 : (payoffPeriods - term.periods) / quote.perYear;
  const renewal = paidOffDuringTerm
    ? null
    : renewalRows({
        balance: term.balance,
        contractRate: annual,
        yearsLeft,
        frequency: input.frequency,
        compounding,
        currentPayment: quote.rounded,
        currentMonthly: monthlyEquivalent(quote.rounded, input.frequency),
        customPercent: input.renewalCustomPercent,
      });

  return {
    blocked: null,
    minimumDown,
    ltv,
    premiumRate: rate,
    premium,
    pst,
    baseLoan,
    loan,
    payment: quote.rounded,
    monthlyEquivalent: roundCents(monthlyEquivalent(quote.rounded, input.frequency)),
    standardMonthly: monthlyQuote.rounded,
    frequencyLabel: frequencyMeta(input.frequency).label,
    amortRequested: input.amortYears,
    amortUsed: amort.used,
    amortCapped: amort.capped,
    uninsuredAmortAssumption: amort.assumption,
    insuredLongReason: amort.reason,
    stress,
    qualifyingPayment: qualifying.rounded,
    qualify: qualifyResult,
    endBalance: term.balance,
    termPrincipal: term.principal,
    termInterest: term.interest,
    payoffYears,
    yearsLeft: paidOffDuringTerm ? null : yearsLeft,
    ontarioTax,
    ontarioRebate: ontRebate,
    torontoTax,
    torontoRebate: torRebate,
    otherClosing,
    cashLines: cash.lines,
    cashToClose: cash.total,
    renewal,
    years,
    chart,
    rebateEligible,
    compounding,
  };
}

export function exampleBalanceCheck(principal: number, annual: number, years: number, periods: number) {
  const quote = mortgagePayment(principal, annual, years, "monthly", "semi");
  return balanceAfterPayments(principal, quote.periodicRate, quote.raw, periods);
}
