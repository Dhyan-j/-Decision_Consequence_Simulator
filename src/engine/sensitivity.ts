import {
  DecisionAlternative,
  DecisionInput,
  SensitivityVariableResult,
} from '../types/decision';
import { createRng, mean, variance } from './math';
import { simulateScenario } from './simulator';

interface ParamSpec {
  variableKey: string;
  label: string;
  unit: string;
  baseValue: number;
  lowValue: number;
  highValue: number;
  applyValue: (
    baseInput: DecisionInput,
    baseAlt: DecisionAlternative,
    val: number
  ) => { input: DecisionInput; alt: DecisionAlternative };
}

/**
 * Computes both One-At-A-Time (OAT) Tornado bounds and Sobol Variance-Based
 * First-Order (S1) and Total-Order (ST) sensitivity indices (Saltelli estimator).
 */
export function runSensitivityAnalysis(
  input: DecisionInput,
  alternative: DecisionAlternative,
  sampleBaseN = 256
): SensitivityVariableResult[] {
  const unc = input.uncertainty;
  const revSwing = unc.revenueVolatilityPct / 100;
  const costSwing = unc.operatingCostVolatilityPct / 100;

  const specs: ParamSpec[] = [
    {
      variableKey: 'targetMonthlyRevenue',
      label: 'Target Monthly Business Revenue',
      unit: input.currency,
      baseValue: alternative.targetMonthlyRevenue,
      lowValue: Math.round(alternative.targetMonthlyRevenue * Math.max(0.2, 1 - revSwing)),
      highValue: Math.round(alternative.targetMonthlyRevenue * (1 + revSwing)),
      applyValue: (inp, alt, val) => ({
        input: inp,
        alt: { ...alt, targetMonthlyRevenue: val },
      }),
    },
    {
      variableKey: 'monthlyOperatingCost',
      label: 'Monthly Operating Expenses',
      unit: input.currency,
      baseValue: alternative.monthlyOperatingCost,
      lowValue: Math.round(alternative.monthlyOperatingCost * Math.max(0.5, 1 - costSwing * 0.6)),
      highValue: Math.round(alternative.monthlyOperatingCost * (1 + costSwing)),
      applyValue: (inp, alt, val) => ({
        input: inp,
        alt: { ...alt, monthlyOperatingCost: val },
      }),
    },
    {
      variableKey: 'revenueRampMonths',
      label: 'Customer Acquisition Ramp Time',
      unit: 'months',
      baseValue: alternative.revenueRampMonths,
      lowValue: Math.max(1, alternative.revenueRampMonths - 4),
      highValue: alternative.revenueRampMonths + 6,
      applyValue: (inp, alt, val) => ({
        input: inp,
        alt: { ...alt, revenueRampMonths: Math.max(1, Math.round(val)) },
      }),
    },
    {
      variableKey: 'initialInvestment',
      label: 'Initial Business Capex',
      unit: input.currency,
      baseValue: alternative.initialInvestment,
      lowValue: Math.round(alternative.initialInvestment * 0.75),
      highValue: Math.round(alternative.initialInvestment * 1.5),
      applyValue: (inp, alt, val) => ({
        input: inp,
        alt: { ...alt, initialInvestment: Math.max(0, val) },
      }),
    },
    {
      variableKey: 'monthlyPersonalExpenses',
      label: 'Monthly Personal Living Expenses',
      unit: input.currency,
      baseValue: input.finance.monthlyPersonalExpenses,
      lowValue: Math.round(input.finance.monthlyPersonalExpenses * 0.82),
      highValue: Math.round(input.finance.monthlyPersonalExpenses * 1.22),
      applyValue: (inp, alt, val) => ({
        input: {
          ...inp,
          finance: { ...inp.finance, monthlyPersonalExpenses: Math.max(0, val) },
        },
        alt,
      }),
    },
    {
      variableKey: 'existingSavings',
      label: 'Starting Total Cash Buffer',
      unit: input.currency,
      baseValue: input.finance.existingSavings + input.finance.emergencyFund,
      lowValue: Math.round(
        (input.finance.existingSavings + input.finance.emergencyFund) * 0.7
      ),
      highValue: Math.round(
        (input.finance.existingSavings + input.finance.emergencyFund) * 1.35
      ),
      applyValue: (inp, alt, val) => ({
        input: {
          ...inp,
          finance: {
            ...inp.finance,
            existingSavings: Math.max(0, val - inp.finance.emergencyFund),
          },
        },
        alt,
      }),
    },
  ];

  // Evaluate model Y(vec) for Sobol Saltelli matrices A, B, and A_B^(i)
  const k = specs.length;
  const rng = createRng((input.seed || 42) + 991);

  const evalVec = (vec: number[]): number => {
    let curInput = input;
    let curAlt = alternative;
    for (let j = 0; j < k; j++) {
      const updated = specs[j].applyValue(curInput, curAlt, vec[j]);
      curInput = updated.input;
      curAlt = updated.alt;
    }
    return simulateScenario(curInput, curAlt, 'base').endingSavings;
  };

  const A: number[][] = [];
  const B: number[][] = [];
  for (let i = 0; i < sampleBaseN; i++) {
    const rowA: number[] = [];
    const rowB: number[] = [];
    for (let j = 0; j < k; j++) {
      rowA.push(specs[j].lowValue + (specs[j].highValue - specs[j].lowValue) * rng());
      rowB.push(specs[j].lowValue + (specs[j].highValue - specs[j].lowValue) * rng());
    }
    A.push(rowA);
    B.push(rowB);
  }

  const yA = A.map(evalVec);
  const yB = B.map(evalVec);
  const totalVar = Math.max(1, variance(yA.concat(yB), mean(yA.concat(yB))));

  const rawResults: Omit<SensitivityVariableResult, 'rank'>[] = specs.map((spec, j) => {
    // OAT Tornado bounds
    const lowEval = spec.applyValue(input, alternative, spec.lowValue);
    const highEval = spec.applyValue(input, alternative, spec.highValue);
    const lowOutcomeSavings = simulateScenario(
      lowEval.input,
      lowEval.alt,
      'base'
    ).endingSavings;
    const highOutcomeSavings = simulateScenario(
      highEval.input,
      highEval.alt,
      'base'
    ).endingSavings;

    // Saltelli Sobol matrix A_B^(j)
    const yABj = A.map((rowA, idx) => {
      const mix = [...rowA];
      mix[j] = B[idx][j];
      return evalVec(mix);
    });

    // Jansen / Saltelli estimators for S1 and ST
    let s1Sum = 0;
    let stSum = 0;
    for (let i = 0; i < sampleBaseN; i++) {
      s1Sum += yB[i] * (yABj[i] - yA[i]);
      const diff = yA[i] - yABj[i];
      stSum += diff * diff;
    }

    const s1 = Math.max(0, Math.min(1, s1Sum / sampleBaseN / totalVar));
    const st = Math.max(s1, Math.min(1, stSum / (2 * sampleBaseN) / totalVar));

    return {
      variableKey: spec.variableKey,
      label: spec.label,
      unit: spec.unit,
      baseValue: spec.baseValue,
      lowValue: spec.lowValue,
      highValue: spec.highValue,
      lowOutcomeSavings,
      highOutcomeSavings,
      swingMagnitude: Math.abs(highOutcomeSavings - lowOutcomeSavings),
      sobolFirstOrder: Number(s1.toFixed(3)),
      sobolTotalOrder: Number(st.toFixed(3)),
    };
  });

  // Rank by Total-Order Sobol index, tie-broken by OAT swing magnitude
  rawResults.sort((a, b) => {
    if (b.sobolTotalOrder !== a.sobolTotalOrder) {
      return b.sobolTotalOrder - a.sobolTotalOrder;
    }
    return b.swingMagnitude - a.swingMagnitude;
  });

  return rawResults.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}
