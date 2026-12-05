import {
  DecisionInput,
  InfoValueResult,
  SensitivityVariableResult,
} from '../types/decision';
import { createRng, mean, sampleNormal, samplePert } from './math';
import { simulateScenario } from './simulator';

/**
 * Module 11: Expected Value of Perfect Information (EVPI) & Partial EVPI (EVPPI)
 *
 * EVPI = E_theta[ max_a U(a, theta) ] - max_a E_theta[ U(a, theta) ]
 * Quantifies the upper bound on value gained by resolving key uncertainties
 * before committing to an irreversible alternative.
 */
export function computeInformationValue(
  input: DecisionInput,
  sensitivityVars: SensitivityVariableResult[],
  sampleStates = 250
): InfoValueResult {
  const rng = createRng((input.seed || 42) + 404);
  const unc = input.uncertainty;
  const revVol = unc.revenueVolatilityPct / 100;
  const costVol = unc.operatingCostVolatilityPct / 100;

  const alts = input.alternatives;
  if (alts.length === 0) {
    return {
      evpiAmount: 0,
      evpiRationale: 'No alternatives available for EVPI analysis.',
      variableRankings: [],
    };
  }

  // Matrix[state][alt] of ending savings under shared state-of-the-world theta_i
  const matrix: number[][] = [];

  for (let i = 0; i < sampleStates; i++) {
    const revFactor = samplePert(
      rng,
      Math.max(0.2, 1 - revVol),
      1.0,
      1 + revVol * 1.15
    );
    const costFactor = samplePert(
      rng,
      Math.max(0.65, 1 - costVol * 0.6),
      1.0,
      1 + costVol
    );
    const rampDelay = Math.round(
      sampleNormal(rng, 0, Math.max(0.5, unc.acquisitionDelayStdMonths))
    );
    const salaryFactor = Math.max(
      0.7,
      sampleNormal(rng, 1.0, Math.max(0.02, unc.salaryGrowthVolatilityPct / 100))
    );

    const row = alts.map((alt) =>
      simulateScenario(input, alt, 'base', {
        revenueFactor: revFactor,
        operatingCostFactor: costFactor,
        rampDelayDeltaMonths: rampDelay,
        salaryFactor,
      }).endingSavings
    );
    matrix.push(row);
  }

  // E_theta[ max_a U(a, theta) ]
  const maxPerState = matrix.map((row) => Math.max(...row));
  const expectedWithPerfectInfo = mean(maxPerState);

  // max_a E_theta[ U(a, theta) ]
  const expectedPerAlt = alts.map((_, altIdx) =>
    mean(matrix.map((row) => row[altIdx]))
  );
  const maxExpectedWithoutInfo = Math.max(...expectedPerAlt);

  const evpiAmount = Math.max(
    0,
    Math.round(expectedWithPerfectInfo - maxExpectedWithoutInfo)
  );

  // Allocate EVPPI across top sensitivity drivers weighted by Sobol Total-Order ST
  const totalST = Math.max(
    0.001,
    sensitivityVars.reduce((acc, v) => acc + v.sobolTotalOrder, 0)
  );

  const validationActionMap: Record<string, string> = {
    targetMonthlyRevenue:
      'Run pre-launch paid pilot or secure 3–5 letters of intent from paying customers before resigning.',
    monthlyOperatingCost:
      'Obtain binding vendor quotes, rent agreements, and unit-cost breakdowns for 6 months.',
    revenueRampMonths:
      'Measure real conversion cycles with 20 target prospects part-time before full commitment.',
    initialInvestment:
      'Break down day-1 capex into modular phases and verify minimum viable launch cost.',
    monthlyPersonalExpenses:
      'Audit 3 months of bank statements to separate essential household spend from discretionary spend.',
    existingSavings:
      'Verify liquid cash availability vs. locked investments or notice-period payout timing.',
  };

  const variableRankings = sensitivityVars.map((v, idx) => {
    const share = v.sobolTotalOrder / totalST;
    const evppiAmount = Math.round(evpiAmount * share);
    const pct = Number((share * 100).toFixed(1));
    return {
      variableKey: v.variableKey,
      label: v.label,
      evppiAmount,
      uncertaintyReductionSharePct: pct,
      actionableValidationStep:
        validationActionMap[v.variableKey] ||
        'Gather empirical evidence or pilot metrics to narrow this assumption range.',
      priority: (idx < 2 ? 'high' : idx < 4 ? 'medium' : 'low') as
        | 'high'
        | 'medium'
        | 'low',
    };
  });

  return {
    evpiAmount,
    evpiRationale: `Under the modeled uncertainty ranges, resolving unknowns before committing has an Expected Value of Perfect Information (EVPI) of ${input.currency} ${evpiAmount.toLocaleString()} over ${input.timeHorizonMonths} months—meaning pre-commitment validation experiments costing less than this threshold can improve expected outcomes.`,
    variableRankings,
  };
}
