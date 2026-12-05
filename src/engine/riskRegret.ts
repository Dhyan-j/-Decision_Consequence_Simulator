import {
  DecisionAlternative,
  DecisionInput,
  MonteCarloResult,
  RiskRegretAnalysis,
  ScenarioName,
  ScenarioOutcome,
} from '../types/decision';
import { clamp } from './math';

export function computeRiskAndRegret(
  input: DecisionInput,
  bundles: {
    alternative: DecisionAlternative;
    scenarios: Record<ScenarioName, ScenarioOutcome>;
    monteCarlo: MonteCarloResult;
  }[]
): RiskRegretAnalysis[] {
  const bestByScenario: Record<ScenarioName, number> = {
    optimistic: Math.max(...bundles.map((b) => b.scenarios.optimistic.endingSavings)),
    base: Math.max(...bundles.map((b) => b.scenarios.base.endingSavings)),
    pessimistic: Math.max(...bundles.map((b) => b.scenarios.pessimistic.endingSavings)),
  };

  const totalStartingBuffer = Math.max(
    1,
    input.finance.existingSavings + input.finance.emergencyFund
  );

  return bundles.map(({ alternative, scenarios, monteCarlo }) => {
    const isKeepJob = alternative.employmentMode === 'keep_job';
    const irreversibleCommitment = Math.round(
      alternative.initialInvestment * alternative.sunkCostRatio
    );

    // 1. Financial Risk Score (0-100):
    // Formula: 45 * P(exhaustSavings) + 25 * P(cashFlowShortfall) + 30 * (capexAtRisk / startingBuffer)
    const capexAtRiskRatio = clamp(irreversibleCommitment / totalStartingBuffer, 0, 1.5);
    const financialRiskScore = clamp(
      Math.round(
        45 * monteCarlo.probExhaustSavings +
          25 * monteCarlo.probCashFlowShortfall +
          30 * Math.min(1, capexAtRiskRatio)
      ),
      4,
      98
    );

    // 2. Career Risk Score (0-100):
    // Measures income discontinuity, re-entry penalty, and single-source dependency
    const salaryDropFactor = 1 - alternative.partTimeSalaryRatio;
    const recoveryPenalty =
      (1 - alternative.monthlyReturnJobSalaryRatio) * 100 +
      input.finance.alternativeJobRecoveryMonths * 3;
    const careerRiskScore = isKeepJob
      ? 18
      : clamp(
          Math.round(
            20 +
              salaryDropFactor * 35 +
              recoveryPenalty * 0.45 -
              (alternative.trialExitMonth !== null ? 10 : 0)
          ),
          10,
          95
        );

    // 3. Operational Risk Score (0-100):
    const operationalRiskScore = isKeepJob
      ? 10
      : clamp(
          Math.round(
            22 +
              alternative.revenueRampMonths * 2.2 +
              (alternative.partTimeSalaryRatio > 0 ? 14 : 0) +
              (alternative.monthlyOperatingCost /
                Math.max(1, alternative.targetMonthlyRevenue)) *
                25
          ),
          12,
          95
        );

    // 4. Reversibility Score (0-100, higher = easier to reverse):
    // Formula: 100 - [ 45 * (irreversibleCapex / buffer) + 30 * (lockInMonths / 24) + 25 * (1 - partTimeSalaryRatio) * (recoveryMonths / 12) ]
    const lockInPenalty = clamp(alternative.reversibilityLockInMonths / 24, 0, 1);
    const jobExitPenalty =
      (1 - alternative.partTimeSalaryRatio) *
      clamp(input.finance.alternativeJobRecoveryMonths / 12, 0, 1);
    const reversibilityScore = isKeepJob
      ? 92
      : clamp(
          Math.round(
            100 -
              (45 * Math.min(1, capexAtRiskRatio) +
                30 * lockInPenalty +
                25 * jobExitPenalty)
          ),
          8,
          96
        );

    // 5. Scenario Regrets: R(a, s) = max_{a'} V(a', s) - V(a, s)
    const regretOptimistic = Math.max(
      0,
      bestByScenario.optimistic - scenarios.optimistic.endingSavings
    );
    const regretBase = Math.max(
      0,
      bestByScenario.base - scenarios.base.endingSavings
    );
    const regretPessimistic = Math.max(
      0,
      bestByScenario.pessimistic - scenarios.pessimistic.endingSavings
    );

    const maxRegret = Math.max(regretOptimistic, regretBase, regretPessimistic);

    const recoveryOptions: string[] = [];
    if (isKeepJob) {
      recoveryOptions.push('Zero capital lock-in; free to launch side experiments anytime.');
      recoveryOptions.push('Maintain continuous salary & health insurance coverage.');
    } else {
      if (alternative.trialExitMonth !== null) {
        recoveryOptions.push(
          `Pre-defined exit checkpoint at Month ${alternative.trialExitMonth} limits downside duration.`
        );
      }
      if (alternative.partTimeSalaryRatio > 0) {
        recoveryOptions.push(
          'Retained employment income prevents acute cash burn while testing market demand.'
        );
      }
      if (alternative.sunkCostRatio < 0.5) {
        recoveryOptions.push(
          `${Math.round((1 - alternative.sunkCostRatio) * 100)}% of initial investment is estimated as recoverable/liquidatable.`
        );
      }
      recoveryOptions.push(
        `Estimated re-employment bridge requires ~${input.finance.alternativeJobRecoveryMonths} months of liquid runway.`
      );
    }

    return {
      alternativeId: alternative.id,
      alternativeTitle: `${alternative.code}. ${alternative.title}`,
      financialRiskScore,
      careerRiskScore,
      operationalRiskScore,
      reversibilityScore,
      opportunityCostVsBestBase: regretBase,
      irreversibleCommitmentAmount: irreversibleCommitment,
      worstCaseSavings: scenarios.pessimistic.endingSavings,
      regretByScenario: {
        optimistic: regretOptimistic,
        base: regretBase,
        pessimistic: regretPessimistic,
      },
      maxRegret,
      recoveryOptions,
      formulaExplanations: {
        financialRisk: `45 × P(Exhaust Savings ${(monteCarlo.probExhaustSavings * 100).toFixed(1)}%) + 25 × P(Shortfall ${(monteCarlo.probCashFlowShortfall * 100).toFixed(1)}%) + 30 × (Sunk Capex / Buffer ${Math.min(1, capexAtRiskRatio).toFixed(2)})`,
        reversibility: `100 − [45 × (Sunk Capex / Buffer) + 30 × (Lock-in ${alternative.reversibilityLockInMonths}m / 24m) + 25 × Income Loss × (Job Recovery ${input.finance.alternativeJobRecoveryMonths}m / 12m)]`,
        regret:
          'Scenario Regret R(a, s) = Best Ending Savings in Scenario s − Ending Savings of Alternative a in Scenario s; Minimax Regret selects lowest max R(a, s).',
      },
    };
  });
}
