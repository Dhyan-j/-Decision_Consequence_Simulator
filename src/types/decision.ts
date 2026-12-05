export type RiskTolerance = 'low' | 'moderate' | 'high';

export type SourceClassification =
  | 'user_fact'
  | 'verified_external'
  | 'user_estimate'
  | 'illustrative_assumption'
  | 'ai_hypothesis'
  | 'calculated_result';

export type MissingInfoTier = 'essential' | 'important' | 'optional';

export interface EvidenceRecord {
  id: string;
  variableKey: string;
  label: string;
  value: string | number;
  unit: string;
  sourceClassification: SourceClassification;
  uncertaintyRange?: string;
  timestamp: string;
  notes: string;
}

export interface MissingInfoItem {
  id: string;
  fieldKey: string;
  label: string;
  tier: MissingInfoTier;
  question: string;
  whyItMatters: string;
  status: 'missing' | 'user_provided' | 'illustrative_assumed';
  suggestedAssumption?: number | string;
  unit?: string;
}

export interface FinancialCircumstances {
  currentMonthlySalary: number;
  monthlyPersonalExpenses: number;
  monthlyEmiDebt: number;
  existingSavings: number;
  emergencyFund: number;
  annualSalaryGrowthPct: number;
  dependentsCount: number;
  hasEmployerHealthInsurance: boolean;
  monthlyHealthInsuranceReplacementCost: number;
  alternativeJobRecoveryMonths: number;
}

export interface UncertaintyConfig {
  revenueVolatilityPct: number; // +/- range for PERT/Triangular
  operatingCostVolatilityPct: number;
  acquisitionDelayStdMonths: number;
  unexpectedExpenseAnnualProb: number;
  unexpectedExpenseAvgAmount: number;
  salaryGrowthVolatilityPct: number;
}

export type EmploymentMode =
  | 'keep_job'
  | 'quit_immediate'
  | 'part_time_hybrid'
  | 'save_then_transition'
  | 'lean_experiment'
  | 'timeboxed_trial';

export interface DecisionAlternative {
  id: string;
  code: string;
  title: string;
  description: string;
  employmentMode: EmploymentMode;
  transitionDelayMonths: number;
  initialInvestment: number;
  monthlyOperatingCost: number;
  targetMonthlyRevenue: number;
  revenueRampMonths: number;
  partTimeSalaryRatio: number; // e.g., 1.0 full job, 0.5 part-time, 0.0 quit
  partTimeRevenueEfficiency: number; // e.g., 0.55 slower ramp while employed
  trialExitMonth: number | null; // if timeboxed trial fails threshold, return to job
  exitRevenueThresholdRatio: number; // e.g., 0.5 of target revenue at trialExitMonth
  reversibilityLockInMonths: number;
  sunkCostRatio: number; // fraction of initial investment unrecoverable on exit (0..1)
  monthlyReturnJobSalaryRatio: number; // e.g., 0.92 if re-entering job market after gap
}

export type ScenarioName = 'optimistic' | 'base' | 'pessimistic';

export interface MonthlyProjection {
  month: number;
  salaryIncome: number;
  businessRevenue: number;
  operatingCost: number;
  personalExpenses: number;
  emiAndInsurance: number;
  capexOutflow: number;
  netCashFlow: number;
  cumulativeIncome: number;
  savingsBalance: number;
  runwayMonths: number;
  riskExposureIndex: number; // 0..100
  careerDevelopmentIndex: number; // 0..100
  milestone: string | null;
}

export interface ScenarioOutcome {
  scenario: ScenarioName;
  trajectory: MonthlyProjection[];
  endingSavings: number;
  endingNetWorthDelta: number;
  minSavings: number;
  monthSavingsExhausted: number | null;
  totalCumulativeIncome: number;
  breakEvenMonth: number | null;
  averageMonthlyCashFlow: number;
}

export type ScenarioTone = 'serious' | 'stress' | 'playful' | 'wildcard';

export interface CustomScenarioSpec {
  id: string;
  name: string;
  description: string;
  tone: ScenarioTone;
  revenueFactor: number;
  operatingCostFactor: number;
  rampDelayDeltaMonths: number;
  salaryFactor: number;
  personalExpensesFactor: number;
  shockMonth: number | null;
  shockAmount: number;
  wellbeingImpactNote: string;
  directRipple: string;
  secondOrderRipple: string;
  sourceClassification: SourceClassification;
  createdAt: string;
}

export interface CustomScenarioOutcome {
  scenarioId: string;
  scenarioName: string;
  tone: ScenarioTone;
  alternativeId: string;
  outcome: ScenarioOutcome;
  directRipple: string;
  secondOrderRipple: string;
  wellbeingImpactNote: string;
}

export interface MonteCarloBin {
  rangeLabel: string;
  minVal: number;
  maxVal: number;
  count: number;
  frequencyPct: number;
}

export interface FanChartPoint {
  month: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
}

export interface MonteCarloResult {
  alternativeId: string;
  iterations: number;
  seed: number;
  p10EndingSavings: number;
  p25EndingSavings: number;
  p50EndingSavings: number;
  p75EndingSavings: number;
  p90EndingSavings: number;
  meanEndingSavings: number;
  stdDevEndingSavings: number;
  cvar10EndingSavings: number;
  probCashFlowShortfall: number; // 0..1
  probExhaustSavings: number; // 0..1
  histogram: MonteCarloBin[];
  fanChart: FanChartPoint[];
  assumptionNotice: string;
}

export interface SensitivityVariableResult {
  variableKey: string;
  label: string;
  unit: string;
  baseValue: number;
  lowValue: number;
  highValue: number;
  lowOutcomeSavings: number;
  highOutcomeSavings: number;
  swingMagnitude: number;
  sobolFirstOrder: number; // S1 (0..1)
  sobolTotalOrder: number; // ST (0..1)
  rank: number;
}

export interface InfoValueResult {
  evpiAmount: number;
  evpiRationale: string;
  variableRankings: {
    variableKey: string;
    label: string;
    evppiAmount: number;
    uncertaintyReductionSharePct: number;
    actionableValidationStep: string;
    priority: 'high' | 'medium' | 'low';
  }[];
}

export interface RiskRegretAnalysis {
  alternativeId: string;
  alternativeTitle: string;
  financialRiskScore: number; // 0..100
  careerRiskScore: number; // 0..100
  operationalRiskScore: number; // 0..100
  reversibilityScore: number; // 0..100 (higher = easier to reverse)
  opportunityCostVsBestBase: number;
  irreversibleCommitmentAmount: number;
  worstCaseSavings: number;
  regretByScenario: {
    optimistic: number;
    base: number;
    pessimistic: number;
  };
  maxRegret: number;
  recoveryOptions: string[];
  formulaExplanations: {
    financialRisk: string;
    reversibility: string;
    regret: string;
  };
}

export type ConsequenceOrder = 'direct' | 'indirect' | 'second_order';
export type ConsequenceDomain =
  | 'financial'
  | 'career'
  | 'personal_lifestyle'
  | 'social_family'
  | 'operational'
  | 'long_term_opportunity'
  | 'failure_condition';

export interface ConsequenceNode {
  id: string;
  alternativeId: string;
  title: string;
  order: ConsequenceOrder;
  domain: ConsequenceDomain;
  polarity: 'positive' | 'negative' | 'neutral';
  explanation: string;
  triggerCondition: string;
  relatedVariables: string[];
  potentialImpact: string;
  confidence: 'high' | 'moderate' | 'low';
  evidenceStatus: SourceClassification;
  causalType: 'calculated_mechanic' | 'causal_hypothesis' | 'correlated_assumption';
}

export interface ConsequenceEdge {
  id: string;
  source: string;
  target: string;
  mechanism: string;
  strength: 'strong' | 'moderate' | 'conditional';
}

export interface ConsequenceGraphData {
  alternativeId: string;
  nodes: ConsequenceNode[];
  edges: ConsequenceEdge[];
  limitationsNote: string;
}

export interface WhatIfOverrides {
  id: string;
  name: string;
  revenueMultiplier: number; // e.g., 0.8 for -20%
  operatingCostMultiplier: number; // e.g., 1.3 for +30%
  acquisitionDelayDeltaMonths: number; // e.g., +6
  initialInvestmentMultiplier: number; // e.g., 2.0
  salaryMultiplier: number; // e.g., 1.15
  partTimeOverride: boolean;
  majorCustomerBonusMonthly: number; // + or -
  personalExpensesMultiplier: number;
}

export interface FutureBranchCheckpoint {
  id: string;
  decisionId: string;
  parentAlternativeId: string;
  branchAtMonth: number;
  stateLabel: string;
  initialState: {
    savingsBalance: number;
    activeBusinessRevenue: number;
    month: number;
    cumulativeIncomeSoFar: number;
  };
  branches: {
    id: string;
    actionLabel: string;
    actionType: 'continue_operating' | 'restructure_cut_costs' | 'exit_return_to_job';
    description: string;
    scenarios: Record<ScenarioName, ScenarioOutcome>;
  }[];
}

export interface DecisionInput {
  id: string;
  title: string;
  rawPrompt: string;
  currency: string;
  locationContext: string;
  timeHorizonMonths: number;
  riskTolerance: RiskTolerance;
  goals: string[];
  constraints: string[];
  finance: FinancialCircumstances;
  uncertainty: UncertaintyConfig;
  alternatives: DecisionAlternative[];
  customScenarios?: CustomScenarioSpec[];
  missingInfo: MissingInfoItem[];
  evidenceRegister: EvidenceRecord[];
  seed: number;
  iterations: number;
  updatedAt: string;
}

export interface AlternativeSimulationBundle {
  alternative: DecisionAlternative;
  scenarios: Record<ScenarioName, ScenarioOutcome>;
  customOutcomes?: CustomScenarioOutcome[];
  monteCarlo: MonteCarloResult;
  consequenceGraph: ConsequenceGraphData;
  riskRegret: RiskRegretAnalysis;
}

export interface FullSimulationResult {
  versionId: string;
  decisionId: string;
  seed: number;
  iterations: number;
  horizonMonths: number;
  computedAt: string;
  alternatives: AlternativeSimulationBundle[];
  sensitivity: {
    targetAlternativeId: string;
    variables: SensitivityVariableResult[];
    methodologyNote: string;
  };
  infoValue: InfoValueResult;
  minimaxRegretWinnerId: string;
  highestExpectedValueId: string;
  modelLimitations: string[];
}

export interface AIExplanationPayload {
  executiveSummary: string;
  alternativeComparisons: {
    alternativeId: string;
    title: string;
    keyTakeaway: string;
    hiddenRisks: string;
  }[];
  uncertaintyGuidance: string;
  validationPriorities: string;
  disclaimer: string;
}
