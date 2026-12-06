import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoIndiaBusinessDecision } from './demoData';
import { estimateDecisionImportance } from './importance';
import { runFullSimulation } from './index';
import { runMonteCarlo } from './montecarlo';
import {
  applyWhatIfToInput,
  simulateBranchFromState,
  simulateScenario,
} from './simulator';

test('decision importance is transparent and works without financial inputs', () => {
  const demo = createDemoIndiaBusinessDecision();
  demo.timeHorizonMonths = 24;
  demo.alternatives.forEach((alternative) => {
    alternative.reversibilityLockInMonths = 12;
  });
  demo.finance = {
    ...demo.finance,
    currentMonthlySalary: 0,
    monthlyPersonalExpenses: 0,
    monthlyEmiDebt: 0,
    existingSavings: 0,
    emergencyFund: 0,
    annualSalaryGrowthPct: 0,
    dependentsCount: 0,
    hasEmployerHealthInsurance: false,
    monthlyHealthInsuranceReplacementCost: 0,
    alternativeJobRecoveryMonths: 0,
  };
  const domains = ['career', 'personal_lifestyle'] as const;
  const graph = {
    nodes: domains.map((domain, index) => ({
      id: `node-${index}`,
      alternativeId: 'alt-a',
      title: `Impact ${index}`,
      order: 'direct' as const,
      domain,
      polarity: 'neutral' as const,
      explanation: '',
      triggerCondition: '',
      relatedVariables: [],
      potentialImpact: '',
      confidence: 'moderate' as const,
      evidenceStatus: 'user_fact' as const,
      causalType: 'causal_hypothesis' as const,
    })),
  };

  const estimate = estimateDecisionImportance(demo, [graph]);

  assert.deepEqual(estimate, {
    score: 43,
    affectedDomains: 2,
    irreversibilityPct: 50,
    durationPct: 40,
  });
});

test('keep-job deterministic scenario accumulates net cash flow accurately', () => {
  const demo = createDemoIndiaBusinessDecision();
  const keepJob = demo.alternatives.find((a) => a.employmentMode === 'keep_job')!;
  const base = simulateScenario(demo, keepJob, 'base');

  assert.equal(base.trajectory.length, 36);
  assert.equal(base.monthSavingsExhausted, null);
  assert.ok(
    base.endingSavings > demo.finance.existingSavings + demo.finance.emergencyFund,
    'Keeping job with surplus should grow savings'
  );
  assert.ok(base.totalCumulativeIncome > 0);
});

test('optimistic >= base >= pessimistic ending savings invariant holds', () => {
  const demo = createDemoIndiaBusinessDecision();
  const quitNow = demo.alternatives.find((a) => a.id === 'alt-b')!;

  const opt = simulateScenario(demo, quitNow, 'optimistic');
  const base = simulateScenario(demo, quitNow, 'base');
  const pess = simulateScenario(demo, quitNow, 'pessimistic');

  assert.ok(opt.endingSavings >= base.endingSavings);
  assert.ok(base.endingSavings >= pess.endingSavings);
});

test('Monte Carlo engine is 100% reproducible with the same seed and obeys P10 <= P50 <= P90', () => {
  const demo = createDemoIndiaBusinessDecision();
  const altB = demo.alternatives.find((a) => a.id === 'alt-b')!;

  const run1 = runMonteCarlo(demo, altB, 500, 0).result;
  const run2 = runMonteCarlo(demo, altB, 500, 0).result;

  assert.equal(run1.p50EndingSavings, run2.p50EndingSavings);
  assert.equal(run1.probExhaustSavings, run2.probExhaustSavings);
  assert.ok(run1.p10EndingSavings <= run1.p50EndingSavings);
  assert.ok(run1.p50EndingSavings <= run1.p90EndingSavings);
  assert.ok(run1.probExhaustSavings >= 0 && run1.probExhaustSavings <= 1);
  assert.ok(run1.probCashFlowShortfall >= 0 && run1.probCashFlowShortfall <= 1);
});

test('What-If overrides reduce ending savings when revenue drops 20% and cost rises 30%', () => {
  const demo = createDemoIndiaBusinessDecision();
  const altB = demo.alternatives.find((a) => a.id === 'alt-b')!;
  const baseline = simulateScenario(demo, altB, 'base').endingSavings;

  const modifiedInput = applyWhatIfToInput(demo, {
    id: 'w1',
    name: 'Stress test',
    revenueMultiplier: 0.8,
    operatingCostMultiplier: 1.3,
    acquisitionDelayDeltaMonths: 3,
    initialInvestmentMultiplier: 1.0,
    salaryMultiplier: 1.0,
    partTimeOverride: false,
    majorCustomerBonusMonthly: 0,
    personalExpensesMultiplier: 1.0,
  });
  const modAltB = modifiedInput.alternatives.find((a) => a.id === 'alt-b')!;
  const stressed = simulateScenario(modifiedInput, modAltB, 'base').endingSavings;

  assert.ok(stressed < baseline, 'Stress test must reduce ending savings');
});

test('Dynamic future branching projects from Month 12 state to horizon', () => {
  const demo = createDemoIndiaBusinessDecision();
  const altB = demo.alternatives.find((a) => a.id === 'alt-b')!;

  const branchExit = simulateBranchFromState(
    demo,
    altB,
    12,
    95000,
    25000,
    'exit_return_to_job',
    'base'
  );
  const branchContinue = simulateBranchFromState(
    demo,
    altB,
    12,
    95000,
    25000,
    'continue_operating',
    'pessimistic'
  );

  assert.equal(branchExit.trajectory[0].month, 13);
  assert.equal(branchExit.trajectory[branchExit.trajectory.length - 1].month, 36);
  assert.ok(branchExit.endingSavings > branchContinue.endingSavings);
});

test('Full simulation produces 6 alternatives, Sobol sensitivity, EVPI >= 0, and causal graphs', () => {
  const demo = createDemoIndiaBusinessDecision();
  demo.iterations = 400; // fast test run
  const full = runFullSimulation(demo);

  assert.equal(full.alternatives.length, 6);
  assert.ok(full.sensitivity.variables.length >= 5);
  assert.ok(full.infoValue.evpiAmount >= 0);
  for (const bundle of full.alternatives) {
    assert.ok(bundle.consequenceGraph.nodes.length >= 5);
    assert.ok(bundle.consequenceGraph.edges.length >= 4);
    assert.ok(
      bundle.riskRegret.reversibilityScore >= 0 &&
        bundle.riskRegret.reversibilityScore <= 100
    );
    assert.equal(bundle.customOutcomes?.length, 2);
  }
});

test('Custom scenario windfall and shock events apply accurately at specified month', () => {
  const demo = createDemoIndiaBusinessDecision();
  const baseAlt = demo.alternatives.find((a) => a.id === 'alt-a')!;
  const baseRes = simulateScenario(demo, baseAlt, 'base');

  demo.customScenarios = [
    {
      id: 'cs-test-windfall',
      name: 'Lottery / Bonus Surprise',
      description: 'Playful bonus in Month 6',
      tone: 'playful',
      revenueFactor: 1.0,
      operatingCostFactor: 1.0,
      rampDelayDeltaMonths: 0,
      salaryFactor: 1.0,
      personalExpensesFactor: 1.0,
      shockMonth: 6,
      shockAmount: 100000,
      wellbeingImpactNote: 'Exciting bonus month',
      directRipple: 'Immediate cash boost',
      secondOrderRipple: 'Extra runway cushion',
      sourceClassification: 'user_estimate',
      createdAt: new Date().toISOString(),
    },
  ];
  demo.iterations = 300;
  const full = runFullSimulation(demo);
  const altABundle = full.alternatives.find((a) => a.alternative.id === 'alt-a')!;
  const customOut = altABundle.customOutcomes?.[0].outcome!;

  assert.equal(customOut.endingSavings - baseRes.endingSavings, 100000);
  assert.ok(
    customOut.trajectory[5].milestone?.includes('windfall'),
    'Month 6 milestone should record windfall event'
  );
});
