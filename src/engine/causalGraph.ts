import {
  ConsequenceEdge,
  ConsequenceGraphData,
  ConsequenceNode,
  DecisionAlternative,
  DecisionInput,
  ScenarioOutcome,
} from '../types/decision';

/**
 * Module 4: Causal Dependency Graph & Second-Order Consequence Engine
 * Builds an explicit DAG separating Direct -> Indirect -> Second-Order effects
 * across financial, career, personal, social, operational, and opportunity domains.
 */
export function buildCausalConsequenceGraph(
  input: DecisionInput,
  alternative: DecisionAlternative,
  baseOutcome: ScenarioOutcome,
  pessimisticOutcome: ScenarioOutcome
): ConsequenceGraphData {
  const idPrefix = alternative.id;
  const nodes: ConsequenceNode[] = [];
  const edges: ConsequenceEdge[] = [];
  const cur = input.currency;

  const addNode = (n: Omit<ConsequenceNode, 'alternativeId'>) => {
    nodes.push({ ...n, alternativeId: alternative.id });
  };
  const addEdge = (
    source: string,
    target: string,
    mechanism: string,
    strength: 'strong' | 'moderate' | 'conditional'
  ) => {
    edges.push({
      id: `${source}->${target}`,
      source,
      target,
      mechanism,
      strength,
    });
  };

  if (alternative.employmentMode === 'keep_job') {
    addNode({
      id: `${idPrefix}_d1`,
      title: 'Predictable Monthly Salary Retained',
      order: 'direct',
      domain: 'financial',
      polarity: 'positive',
      explanation: `Continuous ${cur} ${input.finance.currentMonthlySalary.toLocaleString()}/mo income covers living expenses and grows savings steadily.`,
      triggerCondition: 'Continuing current salaried employment',
      relatedVariables: ['currentMonthlySalary', 'annualSalaryGrowthPct'],
      potentialImpact: `Base ending savings: ${cur} ${baseOutcome.endingSavings.toLocaleString()}`,
      confidence: 'high',
      evidenceStatus: 'calculated_result',
      causalType: 'calculated_mechanic',
    });

    addNode({
      id: `${idPrefix}_d2`,
      title: 'Zero Entrepreneurial Capex Risk',
      order: 'direct',
      domain: 'operational',
      polarity: 'positive',
      explanation: 'No upfront capital deployed; existing emergency fund remains intact.',
      triggerCondition: 'No business investment committed',
      relatedVariables: ['existingSavings', 'emergencyFund'],
      potentialImpact: 'Avoids downside savings depletion',
      confidence: 'high',
      evidenceStatus: 'calculated_result',
      causalType: 'calculated_mechanic',
    });

    addNode({
      id: `${idPrefix}_i1`,
      title: 'Employer Health & Benefits Continuity',
      order: 'indirect',
      domain: 'personal_lifestyle',
      polarity: 'positive',
      explanation: input.finance.hasEmployerHealthInsurance
        ? `Retains employer insurance, avoiding ~${cur} ${input.finance.monthlyHealthInsuranceReplacementCost.toLocaleString()}/mo out-of-pocket replacement.`
        : 'Avoids operational stress of independent business compliance.',
      triggerCondition: 'Full-time employment status maintained',
      relatedVariables: ['hasEmployerHealthInsurance'],
      potentialImpact: 'Lower household vulnerability to medical shocks',
      confidence: 'high',
      evidenceStatus: 'user_fact',
      causalType: 'causal_hypothesis',
    });

    addNode({
      id: `${idPrefix}_i2`,
      title: 'Opportunity Cost of Deferred Business Ownership',
      order: 'indirect',
      domain: 'long_term_opportunity',
      polarity: 'negative',
      explanation: 'Income ceiling remains tied to salaried appraisal cycles rather than scalable business equity.',
      triggerCondition: 'Choosing salary certainty over venture upside',
      relatedVariables: ['annualSalaryGrowthPct', 'targetMonthlyRevenue'],
      potentialImpact: 'Lower upper-tail wealth ceiling over 3+ years',
      confidence: 'moderate',
      evidenceStatus: 'illustrative_assumption',
      causalType: 'causal_hypothesis',
    });

    addNode({
      id: `${idPrefix}_s1`,
      title: 'Expanded Optionality via Capital Accumulation',
      order: 'second_order',
      domain: 'career',
      polarity: 'positive',
      explanation: 'Monthly surpluses compound into a larger future launch buffer, enabling lower-stress entry later.',
      triggerCondition: 'Positive monthly cash flow sustained over 24–36 months',
      relatedVariables: ['endingSavings', 'runwayMonths'],
      potentialImpact: 'Increases future financial runway if transitioning later',
      confidence: 'high',
      evidenceStatus: 'calculated_result',
      causalType: 'calculated_mechanic',
    });

    addNode({
      id: `${idPrefix}_s2`,
      title: 'Potential Career Regret or Skill Stagnation Risk',
      order: 'second_order',
      domain: 'social_family',
      polarity: 'negative',
      explanation: 'Staying purely for safety without learning entrepreneurial skills may cause long-term dissatisfaction.',
      triggerCondition: 'Desire for autonomy remains unaddressed over 3 years',
      relatedVariables: ['riskTolerance'],
      potentialImpact: 'Motivational drag unless paired with side skill-building',
      confidence: 'low',
      evidenceStatus: 'ai_hypothesis',
      causalType: 'correlated_assumption',
    });

    addEdge(`${idPrefix}_d1`, `${idPrefix}_i1`, 'Active employment preserves group benefits', 'strong');
    addEdge(`${idPrefix}_d1`, `${idPrefix}_s1`, 'Surplus salary compounds liquid reserves', 'strong');
    addEdge(`${idPrefix}_d2`, `${idPrefix}_i2`, 'Avoided risk also forgoes equity upside', 'moderate');
    addEdge(`${idPrefix}_i2`, `${idPrefix}_s2`, 'Unexplored business intent can foster regret', 'conditional');
  } else {
    const isHybrid = alternative.partTimeSalaryRatio > 0;
    const isDelayed = alternative.transitionDelayMonths > 0;
    const hasTightRunway = pessimisticOutcome.monthSavingsExhausted !== null;

    // Direct Negative / Cost Node
    addNode({
      id: `${idPrefix}_d1`,
      title: isHybrid
        ? 'Partial Income Reduction & Split Focus'
        : isDelayed
          ? `Delayed Transition (${alternative.transitionDelayMonths}m Buffer Build)`
          : 'Immediate Loss of Regular Salary',
      order: 'direct',
      domain: 'financial',
      polarity: isDelayed ? 'neutral' : 'negative',
      explanation: isHybrid
        ? `Retains ${Math.round(alternative.partTimeSalaryRatio * 100)}% salary while capping business ramp efficiency at ${Math.round(alternative.partTimeRevenueEfficiency * 100)}%.`
        : isDelayed
          ? `Continues earning salary for ${alternative.transitionDelayMonths} months before deploying ${cur} ${alternative.initialInvestment.toLocaleString()} capex.`
          : `Drops predictable ${cur} ${input.finance.currentMonthlySalary.toLocaleString()}/mo paycheck while deploying ${cur} ${alternative.initialInvestment.toLocaleString()} upfront.`,
      triggerCondition: `Executing ${alternative.title}`,
      relatedVariables: ['currentMonthlySalary', 'initialInvestment', 'transitionDelayMonths'],
      potentialImpact: `Day-1 capex: ${cur} ${alternative.initialInvestment.toLocaleString()}`,
      confidence: 'high',
      evidenceStatus: 'calculated_result',
      causalType: 'calculated_mechanic',
    });

    // Direct Positive Node
    addNode({
      id: `${idPrefix}_d2`,
      title: 'Direct Market & Revenue Ownership',
      order: 'direct',
      domain: 'long_term_opportunity',
      polarity: 'positive',
      explanation: `Unlocks independent revenue scaling toward ${cur} ${alternative.targetMonthlyRevenue.toLocaleString()}/mo target capacity.`,
      triggerCondition: 'Business operations active',
      relatedVariables: ['targetMonthlyRevenue', 'revenueRampMonths'],
      potentialImpact: `Base ending savings: ${cur} ${baseOutcome.endingSavings.toLocaleString()}`,
      confidence: 'moderate',
      evidenceStatus: 'illustrative_assumption',
      causalType: 'causal_hypothesis',
    });

    // Indirect Negative Chain
    addNode({
      id: `${idPrefix}_i1`,
      title: 'Higher Dependence on Personal Savings',
      order: 'indirect',
      domain: 'financial',
      polarity: 'negative',
      explanation: `Monthly operating costs (${cur} ${alternative.monthlyOperatingCost.toLocaleString()}) plus household living expenses draw down savings during the ${alternative.revenueRampMonths}-month customer ramp.`,
      triggerCondition: 'Business revenue < total monthly obligations',
      relatedVariables: ['monthlyOperatingCost', 'monthlyPersonalExpenses', 'existingSavings'],
      potentialImpact: `Minimum base savings dips to ${cur} ${baseOutcome.minSavings.toLocaleString()}`,
      confidence: 'high',
      evidenceStatus: 'calculated_result',
      causalType: 'calculated_mechanic',
    });

    // Indirect Operational/Personal
    addNode({
      id: `${idPrefix}_i2`,
      title: isHybrid
        ? 'Time-Bandwidth Squeeze & Slower Customer Ramp'
        : 'Loss of Employer Insurance & Safety Net',
      order: 'indirect',
      domain: isHybrid ? 'operational' : 'personal_lifestyle',
      polarity: 'negative',
      explanation: isHybrid
        ? 'Balancing employment hours with customer delivery slows acquisition velocity and raises burnout risk.'
        : `Requires funding personal health cover (~${cur} ${input.finance.monthlyHealthInsuranceReplacementCost.toLocaleString()}/mo) and bearing EMI obligations independently.`,
      triggerCondition: isHybrid ? 'Dual job + venture schedule' : 'Exit from formal payroll',
      relatedVariables: ['partTimeRevenueEfficiency', 'monthlyHealthInsuranceReplacementCost'],
      potentialImpact: isHybrid ? 'Slower break-even timeline' : 'Higher fixed monthly burn',
      confidence: 'moderate',
      evidenceStatus: 'user_estimate',
      causalType: 'causal_hypothesis',
    });

    // Indirect Positive Chain
    addNode({
      id: `${idPrefix}_i3`,
      title: 'Accelerated Commercial & Operational Mastery',
      order: 'indirect',
      domain: 'career',
      polarity: 'positive',
      explanation: 'Direct responsibility for pricing, sales, and cash management builds high-leverage skills independent of employer roles.',
      triggerCondition: 'Active customer negotiation and delivery',
      relatedVariables: ['careerDevelopmentIndex'],
      potentialImpact: 'Increases long-term founder/senior operator marketability',
      confidence: 'moderate',
      evidenceStatus: 'ai_hypothesis',
      causalType: 'correlated_assumption',
    });

    // Second-Order Pressure / Failure Condition
    addNode({
      id: `${idPrefix}_s1`,
      title: hasTightRunway
        ? 'Runway Exhaustion & Reactive Decision Pressure'
        : 'Cash-Flow Compression Under Slow Ramp',
      order: 'second_order',
      domain: 'failure_condition',
      polarity: 'negative',
      explanation: hasTightRunway
        ? `In the pessimistic scenario, reserves exhaust at Month ${pessimisticOutcome.monthSavingsExhausted}, forcing premature discounting, emergency debt, or distressed exit.`
        : 'Shrinking cash buffers can pressure founders into taking low-margin clients or cutting critical marketing.',
      triggerCondition: 'Customer acquisition delayed +4 months or revenue -38%',
      relatedVariables: ['monthSavingsExhausted', 'runwayMonths'],
      potentialImpact: `Pessimistic ending savings: ${cur} ${pessimisticOutcome.endingSavings.toLocaleString()}`,
      confidence: 'moderate',
      evidenceStatus: 'calculated_result',
      causalType: 'calculated_mechanic',
    });

    // Second-Order Positive Upside
    addNode({
      id: `${idPrefix}_s2`,
      title: 'Compounding Customer Base & Financial Autonomy',
      order: 'second_order',
      domain: 'social_family',
      polarity: 'positive',
      explanation:
        baseOutcome.breakEvenMonth !== null
          ? `Reaching cash-flow break-even around Month ${baseOutcome.breakEvenMonth} stabilizes family finances and creates durable schedule autonomy.`
          : 'Once recurring customer retention stabilizes above fixed costs, financial stress drops markedly.',
      triggerCondition: 'Consistent break-even cash flow sustained beyond ramp',
      relatedVariables: ['breakEvenMonth', 'endingSavings'],
      potentialImpact: 'Long-term equity & income independence',
      confidence: 'low',
      evidenceStatus: 'illustrative_assumption',
      causalType: 'causal_hypothesis',
    });

    addEdge(`${idPrefix}_d1`, `${idPrefix}_i1`, 'Lower/absent salary shifts burn onto savings', 'strong');
    addEdge(`${idPrefix}_d1`, `${idPrefix}_i2`, 'Transition mode alters personal risk & time constraints', 'strong');
    addEdge(`${idPrefix}_i1`, `${idPrefix}_s1`, 'Depleting buffer amplifies urgency and failure risk', 'strong');
    addEdge(`${idPrefix}_i2`, `${idPrefix}_s1`, 'Fixed obligations or fatigue compound cash pressure', 'conditional');
    addEdge(`${idPrefix}_d2`, `${idPrefix}_i3`, 'Operating in market builds commercial capability', 'moderate');
    addEdge(`${idPrefix}_d2`, `${idPrefix}_s2`, 'Validated customer demand compounds recurring cash flow', 'conditional');
    addEdge(`${idPrefix}_i3`, `${idPrefix}_s2`, 'Stronger execution improves retention & unit economics', 'moderate');
  }

  return {
    alternativeId: alternative.id,
    nodes,
    edges,
    limitationsNote:
      'Causal chains combine deterministic accounting identities ("Calculated Mechanic") with structural hypotheses ("Causal Hypothesis"). Correlations in personal outcomes do not guarantee causation; external macro shocks are not endogenously modeled.',
  };
}
