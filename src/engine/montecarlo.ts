import {
  DecisionAlternative,
  DecisionInput,
  FanChartPoint,
  MonteCarloBin,
  MonteCarloResult,
} from '../types/decision';
import {
  createRng,
  cvarBottom10,
  mean,
  quantile,
  sampleNormal,
  samplePert,
  stdDev,
} from './math';
import { simulateScenario } from './simulator';

export interface MonteCarloRawRun {
  endingSavings: number[];
  hadShortfall: boolean[];
  exhaustedSavings: boolean[];
  sampledParams: {
    revenueFactor: number[];
    operatingCostFactor: number[];
    rampDelayDeltaMonths: number[];
    salaryFactor: number[];
    initialInvestmentFactor: number[];
    personalExpensesFactor: number[];
  };
}

export function runMonteCarlo(
  input: DecisionInput,
  alternative: DecisionAlternative,
  iterationsOverride?: number,
  seedOffset = 0
): { result: MonteCarloResult; raw: MonteCarloRawRun } {
  const iterations = Math.min(
    10000,
    Math.max(200, iterationsOverride ?? input.iterations ?? 2000)
  );
  const seed = (input.seed || 42) + seedOffset;
  const rng = createRng(seed);
  const unc = input.uncertainty;
  const horizon = Math.max(3, input.timeHorizonMonths);

  const endingSavings: number[] = [];
  const hadShortfall: boolean[] = [];
  const exhaustedSavings: boolean[] = [];
  const monthlyMatrix: number[][] = Array.from({ length: horizon }, () => []);

  const sampledParams = {
    revenueFactor: [] as number[],
    operatingCostFactor: [] as number[],
    rampDelayDeltaMonths: [] as number[],
    salaryFactor: [] as number[],
    initialInvestmentFactor: [] as number[],
    personalExpensesFactor: [] as number[],
  };

  const revVol = unc.revenueVolatilityPct / 100;
  const costVol = unc.operatingCostVolatilityPct / 100;
  const salVol = unc.salaryGrowthVolatilityPct / 100;

  for (let i = 0; i < iterations; i++) {
    const revFactor = samplePert(
      rng,
      Math.max(0.15, 1 - revVol),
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
    const salaryFactor = Math.max(0.65, sampleNormal(rng, 1.0, Math.max(0.02, salVol)));
    const capexFactor = samplePert(rng, 0.85, 1.0, 1.3);
    const personalFactor = samplePert(rng, 0.92, 1.0, 1.15);

    // Random unexpected expense shock modeled via annual probability converted to monthly avg
    const annualShockTriggered = rng() < unc.unexpectedExpenseAnnualProb;
    const unexpectedPerMonth = annualShockTriggered
      ? (unc.unexpectedExpenseAvgAmount * (0.6 + rng() * 0.8)) / 12
      : 0;

    sampledParams.revenueFactor.push(revFactor);
    sampledParams.operatingCostFactor.push(costFactor);
    sampledParams.rampDelayDeltaMonths.push(rampDelay);
    sampledParams.salaryFactor.push(salaryFactor);
    sampledParams.initialInvestmentFactor.push(capexFactor);
    sampledParams.personalExpensesFactor.push(personalFactor);

    const outcome = simulateScenario(input, alternative, 'base', {
      revenueFactor: revFactor,
      operatingCostFactor: costFactor,
      rampDelayDeltaMonths: rampDelay,
      salaryFactor,
      initialInvestmentFactor: capexFactor,
      personalExpensesFactor: personalFactor,
      unexpectedExpensePerMonth: unexpectedPerMonth,
    });

    endingSavings.push(outcome.endingSavings);
    hadShortfall.push(outcome.trajectory.some((pt) => pt.netCashFlow < 0));
    exhaustedSavings.push(outcome.monthSavingsExhausted !== null);

    for (let m = 0; m < horizon; m++) {
      monthlyMatrix[m].push(outcome.trajectory[m].savingsBalance);
    }
  }

  const sortedEnd = [...endingSavings].sort((a, b) => a - b);
  const avg = mean(endingSavings);
  const sd = stdDev(endingSavings, avg);
  const p10 = Math.round(quantile(sortedEnd, 0.1));
  const p25 = Math.round(quantile(sortedEnd, 0.25));
  const p50 = Math.round(quantile(sortedEnd, 0.5));
  const p75 = Math.round(quantile(sortedEnd, 0.75));
  const p90 = Math.round(quantile(sortedEnd, 0.9));
  const cvar10 = Math.round(cvarBottom10(sortedEnd));

  const probShortfall =
    hadShortfall.filter(Boolean).length / Math.max(1, iterations);
  const probExhaust =
    exhaustedSavings.filter(Boolean).length / Math.max(1, iterations);

  // Build 12-bin histogram
  const minVal = sortedEnd[0];
  const maxVal = sortedEnd[sortedEnd.length - 1];
  const binCount = 12;
  const span = Math.max(1, maxVal - minVal);
  const step = span / binCount;
  const bins: MonteCarloBin[] = [];

  for (let b = 0; b < binCount; b++) {
    const lo = minVal + b * step;
    const hi = b === binCount - 1 ? maxVal + 1 : minVal + (b + 1) * step;
    const count = endingSavings.filter((v) => v >= lo && v < hi).length;
    bins.push({
      rangeLabel: `${Math.round(lo / 1000)}k`,
      minVal: Math.round(lo),
      maxVal: Math.round(hi),
      count,
      frequencyPct: Number(((count / iterations) * 100).toFixed(1)),
    });
  }

  const fanChart: FanChartPoint[] = monthlyMatrix.map((col, idx) => {
    const s = [...col].sort((a, b) => a - b);
    return {
      month: idx + 1,
      p10: Math.round(quantile(s, 0.1)),
      p25: Math.round(quantile(s, 0.25)),
      p50: Math.round(quantile(s, 0.5)),
      p75: Math.round(quantile(s, 0.75)),
      p90: Math.round(quantile(s, 0.9)),
    };
  });

  return {
    result: {
      alternativeId: alternative.id,
      iterations,
      seed,
      p10EndingSavings: p10,
      p25EndingSavings: p25,
      p50EndingSavings: p50,
      p75EndingSavings: p75,
      p90EndingSavings: p90,
      meanEndingSavings: Math.round(avg),
      stdDevEndingSavings: Math.round(sd),
      cvar10EndingSavings: cvar10,
      probCashFlowShortfall: Number(probShortfall.toFixed(3)),
      probExhaustSavings: Number(probExhaust.toFixed(3)),
      histogram: bins,
      fanChart,
      assumptionNotice:
        `Simulated over ${iterations.toLocaleString()} seeded runs (seed=${seed}) using user inputs and explicit illustrative PERT/Normal uncertainty bounds. Probabilities reflect model assumptions, not empirical market forecasts.`,
    },
    raw: {
      endingSavings,
      hadShortfall,
      exhaustedSavings,
      sampledParams,
    },
  };
}
