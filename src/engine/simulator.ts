import {
  CustomScenarioOutcome,
  CustomScenarioSpec,
  DecisionAlternative,
  DecisionInput,
  MonthlyProjection,
  ScenarioName,
  ScenarioOutcome,
  WhatIfOverrides,
} from '../types/decision';
import { clamp } from './math';

export interface SimulationModifiers {
  revenueFactor: number;
  operatingCostFactor: number;
  rampDelayDeltaMonths: number;
  salaryFactor: number;
  initialInvestmentFactor: number;
  personalExpensesFactor: number;
  unexpectedExpensePerMonth: number;
  startingSavingsOverride?: number;
  shockMonth?: number | null;
  shockAmount?: number;
}

export const SCENARIO_MODIFIERS: Record<ScenarioName, SimulationModifiers> = {
  optimistic: {
    revenueFactor: 1.28,
    operatingCostFactor: 0.9,
    rampDelayDeltaMonths: -2,
    salaryFactor: 1.06,
    initialInvestmentFactor: 0.92,
    personalExpensesFactor: 0.96,
    unexpectedExpensePerMonth: 0,
  },
  base: {
    revenueFactor: 1.0,
    operatingCostFactor: 1.0,
    rampDelayDeltaMonths: 0,
    salaryFactor: 1.0,
    initialInvestmentFactor: 1.0,
    personalExpensesFactor: 1.0,
    unexpectedExpensePerMonth: 0,
  },
  pessimistic: {
    revenueFactor: 0.62,
    operatingCostFactor: 1.25,
    rampDelayDeltaMonths: 4,
    salaryFactor: 0.94,
    initialInvestmentFactor: 1.18,
    personalExpensesFactor: 1.08,
    unexpectedExpensePerMonth: 2500,
  },
};

export function applyWhatIfToInput(
  input: DecisionInput,
  overrides: WhatIfOverrides
): DecisionInput {
  return {
    ...input,
    finance: {
      ...input.finance,
      currentMonthlySalary: Math.round(
        input.finance.currentMonthlySalary * overrides.salaryMultiplier
      ),
      monthlyPersonalExpenses: Math.round(
        input.finance.monthlyPersonalExpenses * overrides.personalExpensesMultiplier
      ),
    },
    alternatives: input.alternatives.map((alt) => {
      const isBusiness = alt.employmentMode !== 'keep_job';
      const nextPartTimeRatio = overrides.partTimeOverride && isBusiness
        ? Math.max(alt.partTimeSalaryRatio, 0.75)
        : alt.partTimeSalaryRatio;

      return {
        ...alt,
        initialInvestment: Math.round(
          alt.initialInvestment * overrides.initialInvestmentMultiplier
        ),
        monthlyOperatingCost: Math.round(
          alt.monthlyOperatingCost * overrides.operatingCostMultiplier
        ),
        targetMonthlyRevenue: isBusiness
          ? Math.max(
              0,
              Math.round(
                alt.targetMonthlyRevenue * overrides.revenueMultiplier +
                  overrides.majorCustomerBonusMonthly
              )
            )
          : 0,
        revenueRampMonths: Math.max(
          1,
          alt.revenueRampMonths + overrides.acquisitionDelayDeltaMonths
        ),
        partTimeSalaryRatio: nextPartTimeRatio,
      };
    }),
  };
}

/**
 * Logistic ramp curve (0 -> 1) representing gradual customer acquisition & retention.
 */
function logisticRamp(monthsActive: number, rampMonths: number): number {
  if (monthsActive <= 0) return 0;
  const effectiveRamp = Math.max(1, rampMonths);
  const progress = monthsActive / effectiveRamp;
  // At progress=1.0, reaches ~88% of target; saturates smoothly toward 105% in mature stage
  const raw = 1 / (1 + Math.exp(-4.0 * (progress - 0.55)));
  const zeroOffset = 1 / (1 + Math.exp(-4.0 * (0 - 0.55)));
  const normalized = (raw - zeroOffset) / (1 - zeroOffset);
  return clamp(normalized * 1.04, 0, 1.05);
}

export function simulateScenario(
  input: DecisionInput,
  alternative: DecisionAlternative,
  scenario: ScenarioName,
  customModifiers?: Partial<SimulationModifiers>
): ScenarioOutcome {
  const baseMod = SCENARIO_MODIFIERS[scenario];
  const mod: SimulationModifiers = {
    revenueFactor: customModifiers?.revenueFactor ?? baseMod.revenueFactor,
    operatingCostFactor:
      customModifiers?.operatingCostFactor ?? baseMod.operatingCostFactor,
    rampDelayDeltaMonths:
      customModifiers?.rampDelayDeltaMonths ?? baseMod.rampDelayDeltaMonths,
    salaryFactor: customModifiers?.salaryFactor ?? baseMod.salaryFactor,
    initialInvestmentFactor:
      customModifiers?.initialInvestmentFactor ?? baseMod.initialInvestmentFactor,
    personalExpensesFactor:
      customModifiers?.personalExpensesFactor ?? baseMod.personalExpensesFactor,
    unexpectedExpensePerMonth:
      customModifiers?.unexpectedExpensePerMonth ?? baseMod.unexpectedExpensePerMonth,
  };

  const horizon = Math.max(3, input.timeHorizonMonths);
  const finance = input.finance;
  const initialTotalSavings =
    customModifiers?.startingSavingsOverride !== undefined
      ? customModifiers.startingSavingsOverride
      : finance.existingSavings + finance.emergencyFund;
  let savings = initialTotalSavings;
  let cumulativeIncome = 0;
  let minSavings = savings;
  let monthSavingsExhausted: number | null = null;
  let breakEvenMonth: number | null = null;
  let exitedTrialToJob = false;
  let exitMonthReached = 0;

  const effectiveCapex = Math.round(
    alternative.initialInvestment * mod.initialInvestmentFactor
  );
  const effectiveRampMonths = Math.max(
    1,
    alternative.revenueRampMonths + mod.rampDelayDeltaMonths
  );
  const startMonth = alternative.transitionDelayMonths + 1;

  const trajectory: MonthlyProjection[] = [];

  for (let m = 1; m <= horizon; m++) {
    const yearIdx = Math.floor((m - 1) / 12);
    const annualGrowthMult = Math.pow(
      1 + finance.annualSalaryGrowthPct / 100,
      yearIdx
    );

    const hasBusinessStarted =
      alternative.employmentMode !== 'keep_job' && m >= startMonth && !exitedTrialToJob;

    // Check trial exit condition if timeboxed trial is active
    if (
      alternative.trialExitMonth !== null &&
      !exitedTrialToJob &&
      m === alternative.trialExitMonth + alternative.transitionDelayMonths
    ) {
      const monthsSinceStart = m - alternative.transitionDelayMonths;
      const currentRev =
        alternative.targetMonthlyRevenue *
        alternative.partTimeRevenueEfficiency *
        mod.revenueFactor *
        logisticRamp(monthsSinceStart, effectiveRampMonths);

      if (currentRev < alternative.targetMonthlyRevenue * alternative.exitRevenueThresholdRatio) {
        exitedTrialToJob = true;
        exitMonthReached = m;
      }
    }

    // Salary calculation
    let salaryRatio = 0;
    if (alternative.employmentMode === 'keep_job') {
      salaryRatio = 1.0;
    } else if (exitedTrialToJob) {
      // Allow re-employment job search lag
      const monthsSinceExit = m - exitMonthReached;
      salaryRatio =
        monthsSinceExit >= Math.max(1, Math.round(finance.alternativeJobRecoveryMonths / 2))
          ? alternative.monthlyReturnJobSalaryRatio
          : 0;
    } else if (m < startMonth) {
      // Still saving at full-time job before transitioning
      salaryRatio = 1.0;
    } else {
      salaryRatio = alternative.partTimeSalaryRatio;
    }

    const salaryIncome = Math.round(
      finance.currentMonthlySalary * salaryRatio * annualGrowthMult * mod.salaryFactor
    );

    // Business revenue
    let businessRevenue = 0;
    if (hasBusinessStarted) {
      const monthsActive = m - startMonth + 1;
      const ramp = logisticRamp(monthsActive, effectiveRampMonths);
      businessRevenue = Math.round(
        alternative.targetMonthlyRevenue *
          alternative.partTimeRevenueEfficiency *
          mod.revenueFactor *
          ramp
      );
    }

    // Operating cost & Capex
    const capexOutflow =
      alternative.employmentMode !== 'keep_job' && m === startMonth ? effectiveCapex : 0;

    const operatingCost = hasBusinessStarted
      ? Math.round(alternative.monthlyOperatingCost * mod.operatingCostFactor)
      : 0;

    // Personal living costs, EMI, and health insurance replacement if leaving full-time job
    const personalExpenses = Math.round(
      finance.monthlyPersonalExpenses * mod.personalExpensesFactor +
        mod.unexpectedExpensePerMonth
    );
    const losesEmployerInsurance =
      finance.hasEmployerHealthInsurance && salaryRatio < 0.5;
    const insuranceCost = losesEmployerInsurance
      ? finance.monthlyHealthInsuranceReplacementCost
      : 0;
    const emiAndInsurance = finance.monthlyEmiDebt + insuranceCost;

    const shockDelta =
      customModifiers?.shockMonth && m === customModifiers.shockMonth
        ? Math.round(customModifiers.shockAmount || 0)
        : 0;

    const netCashFlow =
      salaryIncome +
      businessRevenue +
      shockDelta -
      operatingCost -
      personalExpenses -
      emiAndInsurance -
      capexOutflow;

    savings += netCashFlow;
    cumulativeIncome += salaryIncome + businessRevenue + Math.max(0, shockDelta);

    if (savings < minSavings) minSavings = savings;
    if (monthSavingsExhausted === null && savings <= 0) {
      monthSavingsExhausted = m;
    }

    if (
      breakEvenMonth === null &&
      hasBusinessStarted &&
      businessRevenue >= operatingCost + personalExpenses + emiAndInsurance * 0.5 &&
      netCashFlow > 0
    ) {
      breakEvenMonth = m;
    }

    const monthlyBurn = Math.max(
      1,
      personalExpenses + emiAndInsurance + operatingCost - salaryIncome
    );
    const runwayMonths =
      netCashFlow >= 0
        ? 99
        : Math.max(0, Number((Math.max(0, savings) / monthlyBurn).toFixed(1)));

    const bufferRatio = savings / Math.max(1, finance.emergencyFund);
    const riskExposureIndex = clamp(
      Math.round(
        (netCashFlow < 0 ? 35 : 8) +
          (bufferRatio < 1 ? 30 : bufferRatio < 2 ? 12 : 0) +
          (hasBusinessStarted && salaryRatio === 0 ? 22 : 5)
      ),
      5,
      98
    );

    const careerDevelopmentIndex = clamp(
      Math.round(
        alternative.employmentMode === 'keep_job'
          ? 52 + m * 0.45
          : exitedTrialToJob
            ? 56 + m * 0.35
            : 58 + m * 0.85 + (businessRevenue > operatingCost ? 8 : 0)
      ),
      20,
      98
    );

    let milestone: string | null = null;
    if (shockDelta !== 0) {
      milestone =
        shockDelta > 0
          ? `Scenario windfall event (+${shockDelta.toLocaleString()})`
          : `Scenario shock event (${shockDelta.toLocaleString()})`;
    } else if (m === startMonth && alternative.employmentMode !== 'keep_job') {
      milestone = `Launch ${alternative.code}: initial capital deployed`;
    } else if (exitedTrialToJob && m === exitMonthReached) {
      milestone = 'Exit trigger activated: transition back toward employment';
    } else if (breakEvenMonth === m) {
      milestone = 'Monthly positive business-supported cash flow achieved';
    } else if (monthSavingsExhausted === m) {
      milestone = 'Cash reserves exhausted under these assumptions';
    }

    trajectory.push({
      month: m,
      salaryIncome,
      businessRevenue,
      operatingCost,
      personalExpenses,
      emiAndInsurance,
      capexOutflow,
      netCashFlow,
      cumulativeIncome,
      savingsBalance: Math.round(savings),
      runwayMonths,
      riskExposureIndex,
      careerDevelopmentIndex,
      milestone,
    });
  }

  const avgCashFlow =
    trajectory.reduce((acc, p) => acc + p.netCashFlow, 0) / trajectory.length;

  return {
    scenario,
    trajectory,
    endingSavings: Math.round(savings),
    endingNetWorthDelta: Math.round(savings - initialTotalSavings),
    minSavings: Math.round(minSavings),
    monthSavingsExhausted,
    totalCumulativeIncome: Math.round(cumulativeIncome),
    breakEvenMonth,
    averageMonthlyCashFlow: Math.round(avgCashFlow),
  };
}

/**
 * Module 8: Simulate future branch decisions starting from a simulated month state.
 */
export function simulateBranchFromState(
  input: DecisionInput,
  parentAlt: DecisionAlternative,
  branchAtMonth: number,
  startingSavings: number,
  currentBusinessRevenue: number,
  actionType: 'continue_operating' | 'restructure_cut_costs' | 'exit_return_to_job',
  scenario: ScenarioName
): ScenarioOutcome {
  const remainingMonths = Math.max(3, input.timeHorizonMonths - branchAtMonth);

  const syntheticInput: DecisionInput = {
    ...input,
    timeHorizonMonths: remainingMonths,
    finance: {
      ...input.finance,
      existingSavings: Math.max(0, startingSavings),
      emergencyFund: 0,
    },
  };

  let branchedAlt: DecisionAlternative;
  if (actionType === 'continue_operating') {
    branchedAlt = {
      ...parentAlt,
      transitionDelayMonths: 0,
      initialInvestment: 0,
      targetMonthlyRevenue: Math.max(
        parentAlt.targetMonthlyRevenue,
        currentBusinessRevenue * 1.3
      ),
      revenueRampMonths: Math.max(4, Math.round(parentAlt.revenueRampMonths * 0.6)),
      trialExitMonth: null,
    };
  } else if (actionType === 'restructure_cut_costs') {
    branchedAlt = {
      ...parentAlt,
      transitionDelayMonths: 0,
      initialInvestment: 0,
      monthlyOperatingCost: Math.round(parentAlt.monthlyOperatingCost * 0.65),
      targetMonthlyRevenue: Math.round(parentAlt.targetMonthlyRevenue * 0.88),
      revenueRampMonths: Math.max(3, Math.round(parentAlt.revenueRampMonths * 0.5)),
      partTimeSalaryRatio: Math.max(parentAlt.partTimeSalaryRatio, 0.35),
      trialExitMonth: null,
    };
  } else {
    // Exit business and re-enter salaried employment after recovery lag
    branchedAlt = {
      ...parentAlt,
      employmentMode: 'keep_job',
      transitionDelayMonths: 0,
      initialInvestment: 0,
      monthlyOperatingCost: 0,
      targetMonthlyRevenue: 0,
      partTimeSalaryRatio: parentAlt.monthlyReturnJobSalaryRatio,
      trialExitMonth: null,
    };
    syntheticInput.finance.currentMonthlySalary = Math.round(
      input.finance.currentMonthlySalary * parentAlt.monthlyReturnJobSalaryRatio
    );
  }

  const outcome = simulateScenario(syntheticInput, branchedAlt, scenario, {
    startingSavingsOverride: startingSavings,
  });
  // Shift month indices forward to match parent timeline
  return {
    ...outcome,
    trajectory: outcome.trajectory.map((pt) => ({
      ...pt,
      month: pt.month + branchAtMonth,
    })),
    monthSavingsExhausted:
      outcome.monthSavingsExhausted !== null
        ? outcome.monthSavingsExhausted + branchAtMonth
        : null,
    breakEvenMonth:
      outcome.breakEvenMonth !== null ? outcome.breakEvenMonth + branchAtMonth : null,
  };
}

/**
 * 5-Stage Scenario Execution Framework:
 * Executes any user-added custom scenario (serious, stress, playful, or wildcard)
 * deterministically through the monthly simulation engine.
 */
export function simulateCustomScenario(
  input: DecisionInput,
  alternative: DecisionAlternative,
  custom: CustomScenarioSpec
): CustomScenarioOutcome {
  const outcome = simulateScenario(input, alternative, 'base', {
    revenueFactor: custom.revenueFactor,
    operatingCostFactor: custom.operatingCostFactor,
    rampDelayDeltaMonths: custom.rampDelayDeltaMonths,
    salaryFactor: custom.salaryFactor,
    personalExpensesFactor: custom.personalExpensesFactor,
    shockMonth: custom.shockMonth,
    shockAmount: custom.shockAmount,
  });

  return {
    scenarioId: custom.id,
    scenarioName: custom.name,
    tone: custom.tone,
    alternativeId: alternative.id,
    outcome,
    directRipple: custom.directRipple,
    secondOrderRipple: custom.secondOrderRipple,
    wellbeingImpactNote: custom.wellbeingImpactNote,
  };
}

