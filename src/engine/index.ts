import {
  AlternativeSimulationBundle,
  DecisionInput,
  FullSimulationResult,
} from '../types/decision';
import { buildCausalConsequenceGraph } from './causalGraph';
import { computeInformationValue } from './infoValue';
import { runMonteCarlo } from './montecarlo';
import { computeRiskAndRegret } from './riskRegret';
import { runSensitivityAnalysis } from './sensitivity';
import { simulateCustomScenario, simulateScenario } from './simulator';

export function runFullSimulation(
  input: DecisionInput,
  sensitivityTargetAltId?: string
): FullSimulationResult {
  const customList = input.customScenarios || [];

  const bundlesPreRisk = input.alternatives.map((alt, idx) => {
    const optimistic = simulateScenario(input, alt, 'optimistic');
    const base = simulateScenario(input, alt, 'base');
    const pessimistic = simulateScenario(input, alt, 'pessimistic');
    const customOutcomes = customList.map((cs) =>
      simulateCustomScenario(input, alt, cs)
    );

    const { result: monteCarlo } = runMonteCarlo(
      input,
      alt,
      input.iterations,
      idx * 131
    );

    const consequenceGraph = buildCausalConsequenceGraph(
      input,
      alt,
      base,
      pessimistic
    );

    return {
      alternative: alt,
      scenarios: { optimistic, base, pessimistic },
      customOutcomes,
      monteCarlo,
      consequenceGraph,
    };
  });

  const riskAnalyses = computeRiskAndRegret(input, bundlesPreRisk);

  const alternatives: AlternativeSimulationBundle[] = bundlesPreRisk.map((b, i) => ({
    ...b,
    riskRegret: riskAnalyses[i],
  }));

  // Pick primary business alternative for sensitivity analysis (first non-keep_job, or selected)
  const targetAlt =
    input.alternatives.find((a) => a.id === sensitivityTargetAltId) ||
    input.alternatives.find((a) => a.employmentMode !== 'keep_job') ||
    input.alternatives[0];

  const sensitivityVars = targetAlt
    ? runSensitivityAnalysis(input, targetAlt, 256)
    : [];

  const infoValue = computeInformationValue(input, sensitivityVars, 240);

  // Identify Minimax Regret winner and Highest Expected Value (Monte Carlo Mean)
  let minimaxWinner = alternatives[0]?.alternative.id || '';
  let lowestMaxRegret = Infinity;
  let evWinner = alternatives[0]?.alternative.id || '';
  let highestEv = -Infinity;

  for (const b of alternatives) {
    if (b.riskRegret.maxRegret < lowestMaxRegret) {
      lowestMaxRegret = b.riskRegret.maxRegret;
      minimaxWinner = b.alternative.id;
    }
    if (b.monteCarlo.meanEndingSavings > highestEv) {
      highestEv = b.monteCarlo.meanEndingSavings;
      evWinner = b.alternative.id;
    }
  }

  return {
    versionId: `ver-${input.seed}-${Date.now().toString(36)}`,
    decisionId: input.id,
    seed: input.seed,
    iterations: input.iterations,
    horizonMonths: input.timeHorizonMonths,
    computedAt: new Date().toISOString(),
    alternatives,
    sensitivity: {
      targetAlternativeId: targetAlt?.id || '',
      variables: sensitivityVars,
      methodologyNote:
        'Computed via Saltelli/Sobol variance decomposition (S1 first-order, ST total-order) and One-At-A-Time Tornado bounds over the configured uncertainty intervals.',
    },
    infoValue,
    minimaxRegretWinnerId: minimaxWinner,
    highestExpectedValueId: evWinner,
    modelLimitations: [
      'Financial projections rely on simplified monthly cash-flow accounting and logistic customer ramp curves.',
      'Monte Carlo probabilities reflect subjective uncertainty ranges (PERT/Normal), not empirical market failure rates.',
      'Macroeconomic shifts, competitor reactions, and sudden regulatory changes are external to the endogenous model.',
      'Causal dependency chains distinguish calculated accounting mechanics from qualitative causal hypotheses.',
    ],
  };
}
