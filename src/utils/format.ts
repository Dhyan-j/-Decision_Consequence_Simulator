import { jsPDF } from 'jspdf';
import {
  AIExplanationPayload,
  DecisionInput,
  FullSimulationResult,
  FutureBranchCheckpoint,
} from '../types/decision';

export function formatMoney(amount: number, currency = 'INR', compact = false): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  if (compact) {
    const abs = Math.abs(amount);
    const sign = amount < 0 ? '-' : '';
    const sym = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : `${currency} `;
    if (currency === 'INR') {
      if (abs >= 10000000) return `${sign}${sym}${(abs / 10000000).toFixed(2)}Cr`;
      if (abs >= 100000) return `${sign}${sym}${(abs / 100000).toFixed(2)}L`;
      if (abs >= 1000) return `${sign}${sym}${(abs / 1000).toFixed(1)}k`;
      return `${sign}${sym}${Math.round(abs)}`;
    }
    if (abs >= 1000000) return `${sign}${sym}${(abs / 1000000).toFixed(2)}M`;
    if (abs >= 1000) return `${sign}${sym}${(abs / 1000).toFixed(1)}k`;
    return `${sign}${sym}${Math.round(abs)}`;
  }

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency.length === 3 ? currency : 'INR',
      maximumFractionDigits: 0,
    }).format(Math.round(amount));
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString(locale)}`;
  }
}

export function formatPct(ratio: number, decimals = 1): string {
  return `${(ratio * 100).toFixed(decimals)}%`;
}

export function formatSourceLabel(
  source: string
): string {
  const map: Record<string, string> = {
    user_fact: 'User Fact',
    verified_external: 'Verified External',
    user_estimate: 'User Estimate',
    illustrative_assumption: 'Illustrative Assumption',
    ai_hypothesis: 'AI Hypothesis',
    calculated_result: 'Calculated Result',
  };
  return map[source] || source;
}

export function exportSimulationPdf(
  input: DecisionInput,
  result: FullSimulationResult,
  explanation: AIExplanationPayload | null,
  branches: FutureBranchCheckpoint[]
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 50;

  const ensureSpace = (needed = 40) => {
    if (y + needed > pageHeight - 45) {
      doc.addPage();
      y = 50;
    }
  };

  const addHeading = (title: string) => {
    ensureSpace(36);
    y += 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    y += 6;
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  const addParagraph = (text: string, size = 9.5, muted = false) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(size);
    if (muted) {
      doc.setTextColor(71, 85, 105);
    } else {
      doc.setTextColor(30, 41, 59);
    }
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(16);
      doc.text(line, margin, y);
      y += size * 1.42;
    }
    y += 4;
  };

  // Title Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('AI Decision Consequence Simulation Report', margin, y);
  y += 20;

  addParagraph(
    `Decision: ${input.title} | Horizon: ${result.horizonMonths} months | Currency: ${input.currency} (${input.locationContext}) | Version: ${result.versionId} (Seed ${result.seed}, ${result.iterations.toLocaleString()} Monte Carlo runs)`,
    9,
    true
  );

  addHeading('1. Original Decision & Context');
  addParagraph(input.rawPrompt);
  addParagraph(
    `Confirmed Financial Inputs: Monthly Salary ${formatMoney(input.finance.currentMonthlySalary, input.currency)} · Personal Expenses ${formatMoney(input.finance.monthlyPersonalExpenses, input.currency)} · EMIs ${formatMoney(input.finance.monthlyEmiDebt, input.currency)} · Liquid Savings + Emergency ${formatMoney(input.finance.existingSavings + input.finance.emergencyFund, input.currency)}.`
  );

  const unresolvedCount = input.missingInfo.filter((m) => m.status !== 'user_provided').length;
  addHeading('2. Missing Information & Assumption Status');
  addParagraph(
    `${unresolvedCount} of ${input.missingInfo.length} diagnostic fields currently rely on labeled illustrative assumptions rather than verified personal figures:`
  );
  for (const item of input.missingInfo.slice(0, 8)) {
    addParagraph(
      `• [${item.tier.toUpperCase()}] ${item.label} (${item.status === 'user_provided' ? 'User Provided' : 'Illustrative Assumed'}): ${item.whyItMatters}`,
      8.5,
      true
    );
  }

  addHeading('3. Alternative Comparison (Scenarios & Monte Carlo)');
  for (const b of result.alternatives) {
    ensureSpace(58);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`${b.alternative.code}. ${b.alternative.title}`, margin, y);
    y += 14;
    addParagraph(
      `Scenarios (Ending Savings) — Optimistic: ${formatMoney(b.scenarios.optimistic.endingSavings, input.currency)} | Base: ${formatMoney(b.scenarios.base.endingSavings, input.currency)} | Pessimistic: ${formatMoney(b.scenarios.pessimistic.endingSavings, input.currency)}`,
      8.8
    );
    addParagraph(
      `Monte Carlo (Hypothetical Distributions) — P10: ${formatMoney(b.monteCarlo.p10EndingSavings, input.currency)} | Median P50: ${formatMoney(b.monteCarlo.p50EndingSavings, input.currency)} | P90: ${formatMoney(b.monteCarlo.p90EndingSavings, input.currency)} | P(Shortfall): ${formatPct(b.monteCarlo.probCashFlowShortfall)} | P(Exhaustion): ${formatPct(b.monteCarlo.probExhaustSavings)} | Reversibility: ${b.riskRegret.reversibilityScore}/100 | Max Regret: ${formatMoney(b.riskRegret.maxRegret, input.currency)}`,
      8.5,
      true
    );
  }

  addHeading('4. Sensitivity Drivers (Sobol Variance Decomposition) & EVPI');
  addParagraph(result.infoValue.evpiRationale, 9);
  for (const v of result.sensitivity.variables) {
    addParagraph(
      `#${v.rank} ${v.label}: Sobol Total-Order ST = ${v.sobolTotalOrder.toFixed(3)} · First-Order S1 = ${v.sobolFirstOrder.toFixed(3)} · OAT Swing = ${formatMoney(v.swingMagnitude, input.currency)}`,
      8.8
    );
  }

  if (branches.length > 0) {
    addHeading('5. Dynamic Future Branching Checkpoints');
    for (const br of branches) {
      addParagraph(
        `Checkpoint: ${br.stateLabel} (Starting Savings: ${formatMoney(br.initialState.savingsBalance, input.currency)})`,
        9
      );
      for (const opt of br.branches) {
        addParagraph(
          `  → ${opt.actionLabel}: Base Ending ${formatMoney(opt.scenarios.base.endingSavings, input.currency)} | Pessimistic Ending ${formatMoney(opt.scenarios.pessimistic.endingSavings, input.currency)}`,
          8.5,
          true
        );
      }
    }
  }

  if (explanation) {
    addHeading('6. Grounded AI Synthesis');
    addParagraph(explanation.executiveSummary, 9);
    addParagraph(`Uncertainty Guidance: ${explanation.uncertaintyGuidance}`, 8.8, true);
    addParagraph(`Validation Priority: ${explanation.validationPriorities}`, 8.8, true);
  }

  addHeading('7. Methodology, Uncertainty & Model Limitations');
  for (const lim of result.modelLimitations) {
    addParagraph(`• ${lim}`, 8.5, true);
  }
  addParagraph(
    'Disclaimer: This report simulates conditional possibilities from explicit assumptions and mathematical models. It is not personalized financial advice or a factual prediction.',
    8.5,
    true
  );

  doc.save(`${input.id}-simulation-report.pdf`);
}
