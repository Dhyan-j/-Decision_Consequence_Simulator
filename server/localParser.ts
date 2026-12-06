import {
  AIExplanationPayload,
  CustomScenarioSpec,
  DecisionAlternative,
  DecisionInput,
  FullSimulationResult,
  MissingInfoItem,
  RiskTolerance,
  ScenarioTone,
} from '../src/types/decision';
import type { EverydayWorkflowResult } from '../src/types/everyday';
import type { ParsedDecisionAIOutput } from './gemini';

function detectCurrency(prompt: string): { currency: string; locationContext: string } {
  const lower = prompt.toLowerCase();
  if (/₹|rs\.?|inr|lakh|crore|bengaluru|bangalore|mumbai|delhi|india/i.test(prompt)) {
    return { currency: 'INR', locationContext: 'India' };
  }
  if (/\$|usd|dollar|us\b|new york|san francisco/i.test(lower)) {
    return { currency: 'USD', locationContext: 'United States' };
  }
  if (/€|eur|euro|europe/i.test(lower)) {
    return { currency: 'EUR', locationContext: 'Europe' };
  }
  if (/£|gbp|pound|london|uk\b/i.test(lower)) {
    return { currency: 'GBP', locationContext: 'United Kingdom' };
  }
  return { currency: 'INR', locationContext: 'India' };
}

function parseShorthandNumber(rawNum: string, suffix?: string): number {
  const cleaned = Number(rawNum.replace(/,/g, ''));
  if (Number.isNaN(cleaned)) return 0;
  const s = (suffix || '').toLowerCase();
  if (s === 'l' || s === 'lakh' || s === 'lakhs') return Math.round(cleaned * 100000);
  if (s === 'cr' || s === 'crore' || s === 'crores') return Math.round(cleaned * 10000000);
  if (s === 'k') return Math.round(cleaned * 1000);
  if (s === 'm' || s === 'million') return Math.round(cleaned * 1000000);
  return Math.round(cleaned);
}

function extractNumberNearKeywords(prompt: string, keywords: RegExp): number | null {
  const regex = /(?:₹|\$|€|£)?\s*(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|l|crores?|cr|k|m|million)?\b(?!\s*%)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(prompt)) !== null) {
    const start = Math.max(0, match.index - 18);
    const end = Math.min(prompt.length, match.index + match[0].length + 22);
    const afterText = prompt.slice(match.index + match[0].length, end);
    const fullWindow = prompt.slice(start, end);
    // Prefer immediate trailing descriptor first, then tight window
    if (keywords.test(afterText) || keywords.test(fullWindow)) {
      const val = parseShorthandNumber(match[1], match[2]);
      if (val > 0) return val;
    }
  }
  return null;
}

function detectHorizonMonths(prompt: string): number {
  const yrMatch = prompt.match(/(\d+(?:\.\d+)?)\s*[- ]?(?:year|years|yr|yrs)\b/i);
  if (yrMatch) {
    return Math.max(6, Math.min(120, Math.round(Number(yrMatch[1]) * 12)));
  }
  const moMatch = prompt.match(/(\d+)\s*[- ]?(?:month|months|mo|mos)\b/i);
  if (moMatch) {
    return Math.max(3, Math.min(120, Math.round(Number(moMatch[1]))));
  }
  return 36;
}

function detectRiskTolerance(prompt: string): RiskTolerance {
  const lower = prompt.toLowerCase();
  if (/low risk|conservative|safe|risk[- ]averse|cautious/.test(lower)) return 'low';
  if (/high risk|aggressive|bold|all[- ]in|moonshot/.test(lower)) return 'high';
  return 'moderate';
}

function cleanTitleFromPrompt(prompt: string): string {
  const trimmed = prompt.trim().replace(/\?+$/, '');
  if (trimmed.length <= 68) return trimmed;
  return `${trimmed.slice(0, 65).replace(/\s+\S*$/, '')}…`;
}

export function parseDecisionLocally(rawPrompt: string): ParsedDecisionAIOutput {
  const { currency, locationContext } = detectCurrency(rawPrompt);
  const timeHorizonMonths = detectHorizonMonths(rawPrompt);
  const riskTolerance = detectRiskTolerance(rawPrompt);
  const lower = rawPrompt.toLowerCase();

  const extractedSalaryMonthly = extractNumberNearKeywords(
    rawPrompt,
    /salary|income|earn|paycheck|per[- ]month|\/mo|\/month|analyst role/i
  );
  const extractedSavingsTotal = extractNumberNearKeywords(
    rawPrompt,
    /saving|savings|saved|cash|corpus|bank|reserve/i
  );
  const extractedMonthlyExpenses = extractNumberNearKeywords(
    rawPrompt,
    /expense|expenses|rent|burn|spend|living/i
  );
  const extractedInitialInvestment = extractNumberNearKeywords(
    rawPrompt,
    /loan|invest|investment|capex|seed|funding|tuition|fee|capital|raise/i
  );

  const isEducation = /mba|degree|masters|university|college|study|tuition|course/.test(lower);
  const isStartupRaise = /seed|funding|dilution|raise|investor|vc|saas|bootstrap/.test(lower);
  const isPlayfulOrLifestyle =
    /cat\s*caf[eé]|dog|husky|pet|bakery|coffee|van|truck|youtube|podcast|game|travel|sabbatical/.test(
      lower
    );

  const baseSalary = extractedSalaryMonthly ?? (currency === 'INR' ? 50000 : 4500);
  const baseCapex =
    extractedInitialInvestment ??
    (currency === 'INR'
      ? isEducation
        ? 1500000
        : isPlayfulOrLifestyle
          ? 250000
          : 150000
      : 15000);
  const unitMonth = `${currency}/mo`;

  const goals: string[] = isEducation
    ? [
        'Achieve post-program compensation growth that recoups tuition and lost income',
        'Avoid unmanageable debt repayment pressure during study years',
        'Preserve career flexibility across target industries',
      ]
    : isPlayfulOrLifestyle
      ? [
          'Launch a sustainable, joyful venture without draining safety reserves',
          'Validate real customer demand before scaling fixed overhead',
          'Keep an affordable exit or pivot path open if cash burn exceeds plan',
        ]
      : [
          `Build independent cash flow exceeding ${currency} ${baseSalary.toLocaleString()}/mo`,
          'Protect emergency runway against slow customer acquisition',
          'Maintain career recoverability if assumptions underperform',
        ];

  const constraints: string[] = [
    extractedSalaryMonthly
      ? `Confirmed current monthly income: ${currency} ${extractedSalaryMonthly.toLocaleString()}`
      : 'Current monthly income not yet confirmed by user',
    extractedSavingsTotal
      ? `Confirmed starting savings: ${currency} ${extractedSavingsTotal.toLocaleString()}`
      : 'Liquid savings & emergency buffer still need confirmation',
    `Evaluating trade-offs over a ${timeHorizonMonths}-month horizon (${riskTolerance} risk tolerance)`,
  ];

  const missingInfo: MissingInfoItem[] = [
    {
      id: 'mi-1',
      fieldKey: 'currentMonthlySalary',
      label: 'Current Monthly Income / Baseline Earnings',
      tier: 'essential',
      question: 'What is your current reliable monthly take-home income or baseline salary?',
      whyItMatters: 'Measures exact opportunity cost when transitioning away from current income.',
      status: extractedSalaryMonthly !== null ? 'user_provided' : 'missing',
      suggestedAssumption: baseSalary,
      unit: unitMonth,
    },
    {
      id: 'mi-2',
      fieldKey: 'monthlyPersonalExpenses',
      label: 'Monthly Essential Living Expenses',
      tier: 'essential',
      question: 'What are your non-negotiable monthly household and personal living expenses?',
      whyItMatters: 'Sets monthly cash burn and determines how quickly reserves deplete.',
      status: extractedMonthlyExpenses !== null ? 'user_provided' : 'missing',
      suggestedAssumption: Math.round(baseSalary * 0.55),
      unit: unitMonth,
    },
    {
      id: 'mi-3',
      fieldKey: 'existingSavings',
      label: 'Liquid Cash Savings Available',
      tier: 'essential',
      question: 'How much liquid cash savings and emergency buffer do you currently have?',
      whyItMatters: 'Defines your financial runway ceiling before requiring debt or exit.',
      status: extractedSavingsTotal !== null ? 'user_provided' : 'missing',
      suggestedAssumption: currency === 'INR' ? 300000 : 20000,
      unit: currency,
    },
    {
      id: 'mi-4',
      fieldKey: 'initialInvestment',
      label: isEducation ? 'Total Program Tuition / Upfront Cost' : 'Upfront Capital / Setup Cost',
      tier: 'important',
      question: isEducation
        ? 'What is the total tuition and upfront relocation cost required?'
        : 'How much upfront capital must be committed to launch this option?',
      whyItMatters: 'Upfront sunk costs lower reversibility and reduce post-launch cash buffer.',
      status: extractedInitialInvestment !== null ? 'user_provided' : 'missing',
      suggestedAssumption: baseCapex,
      unit: currency,
    },
    {
      id: 'mi-5',
      fieldKey: 'targetMonthlyRevenue',
      label: isEducation ? 'Expected Post-Program Monthly Earnings' : 'Realistic Monthly Revenue at Maturity',
      tier: 'important',
      question: isEducation
        ? 'What realistic monthly salary do you expect after completing the program?'
        : 'Once ramped up, what realistic monthly revenue can this venture generate?',
      whyItMatters: 'Revenue scale and ramp speed typically account for >60% of outcome variance.',
      status: 'missing',
      suggestedAssumption: Math.round(baseSalary * 2.1),
      unit: unitMonth,
    },
    {
      id: 'mi-6',
      fieldKey: 'monthlyOperatingCost',
      label: 'Ongoing Monthly Operating Overhead',
      tier: 'optional',
      question: 'What recurring monthly operating costs (rent, software, supplies) will apply?',
      whyItMatters: 'High fixed monthly burn increases vulnerability during slow revenue months.',
      status: 'missing',
      suggestedAssumption: Math.round(baseSalary * 0.45),
      unit: unitMonth,
    },
  ];

  const targetRev = Math.round(baseSalary * 2.2);
  const opCost = Math.round(baseSalary * 0.45);

  const alternatives: DecisionAlternative[] = isStartupRaise
    ? [
        {
          id: 'alt-a',
          code: 'A',
          title: 'Bootstrap Profitably (Zero Dilution)',
          description: 'Grow steadily from customer revenue with lean fixed overhead and 100% ownership.',
          employmentMode: 'lean_experiment',
          transitionDelayMonths: 0,
          initialInvestment: Math.round(baseCapex * 0.15),
          monthlyOperatingCost: Math.round(opCost * 0.7),
          targetMonthlyRevenue: Math.round(targetRev * 0.85),
          revenueRampMonths: 11,
          partTimeSalaryRatio: 0.4,
          partTimeRevenueEfficiency: 0.9,
          trialExitMonth: null,
          exitRevenueThresholdRatio: 0,
          reversibilityLockInMonths: 4,
          sunkCostRatio: 0.35,
          monthlyReturnJobSalaryRatio: 0.95,
        },
        {
          id: 'alt-b',
          code: 'B',
          title: 'Raise External Funding & Scale Fast',
          description: 'Commit upfront expansion capital and hire aggressively for faster revenue capture.',
          employmentMode: 'quit_immediate',
          transitionDelayMonths: 0,
          initialInvestment: baseCapex,
          monthlyOperatingCost: Math.round(opCost * 1.8),
          targetMonthlyRevenue: Math.round(targetRev * 1.65),
          revenueRampMonths: 8,
          partTimeSalaryRatio: 0,
          partTimeRevenueEfficiency: 1.0,
          trialExitMonth: null,
          exitRevenueThresholdRatio: 0,
          reversibilityLockInMonths: 14,
          sunkCostRatio: 0.75,
          monthlyReturnJobSalaryRatio: 0.92,
        },
        {
          id: 'alt-c',
          code: 'C',
          title: 'Validate 6 Months Lean, Then Raise',
          description: 'Prove repeatable traction before taking outside capital on stronger terms.',
          employmentMode: 'save_then_transition',
          transitionDelayMonths: 6,
          initialInvestment: Math.round(baseCapex * 0.65),
          monthlyOperatingCost: opCost,
          targetMonthlyRevenue: Math.round(targetRev * 1.3),
          revenueRampMonths: 7,
          partTimeSalaryRatio: 0.5,
          partTimeRevenueEfficiency: 0.85,
          trialExitMonth: null,
          exitRevenueThresholdRatio: 0,
          reversibilityLockInMonths: 7,
          sunkCostRatio: 0.5,
          monthlyReturnJobSalaryRatio: 0.95,
        },
        {
          id: 'alt-d',
          code: 'D',
          title: '12-Month Milestone-Gated Experiment',
          description: 'Test growth aggressively for 12 months with an explicit pivot/exit gate.',
          employmentMode: 'timeboxed_trial',
          transitionDelayMonths: 0,
          initialInvestment: Math.round(baseCapex * 0.45),
          monthlyOperatingCost: opCost,
          targetMonthlyRevenue: targetRev,
          revenueRampMonths: 9,
          partTimeSalaryRatio: 0,
          partTimeRevenueEfficiency: 1.0,
          trialExitMonth: 12,
          exitRevenueThresholdRatio: 0.5,
          reversibilityLockInMonths: 10,
          sunkCostRatio: 0.5,
          monthlyReturnJobSalaryRatio: 0.93,
        },
      ]
    : [
        {
          id: 'alt-a',
          code: 'A',
          title: 'Continue Current Path (Status Quo)',
          description: 'Stay in your current income path, avoiding upfront capital risk and preserving benefits.',
          employmentMode: 'keep_job',
          transitionDelayMonths: 0,
          initialInvestment: 0,
          monthlyOperatingCost: 0,
          targetMonthlyRevenue: 0,
          revenueRampMonths: 1,
          partTimeSalaryRatio: 1.0,
          partTimeRevenueEfficiency: 0,
          trialExitMonth: null,
          exitRevenueThresholdRatio: 0,
          reversibilityLockInMonths: 0,
          sunkCostRatio: 0,
          monthlyReturnJobSalaryRatio: 1.0,
        },
        {
          id: 'alt-b',
          code: 'B',
          title: isEducation ? 'Commit Full-Time Immediately' : 'Go Full-Time Immediately',
          description: 'Make the full switch in Month 1, investing upfront capital for maximum speed.',
          employmentMode: 'quit_immediate',
          transitionDelayMonths: 0,
          initialInvestment: baseCapex,
          monthlyOperatingCost: opCost,
          targetMonthlyRevenue: targetRev,
          revenueRampMonths: 10,
          partTimeSalaryRatio: 0,
          partTimeRevenueEfficiency: 1.0,
          trialExitMonth: null,
          exitRevenueThresholdRatio: 0,
          reversibilityLockInMonths: 12,
          sunkCostRatio: 0.7,
          monthlyReturnJobSalaryRatio: 0.9,
        },
        {
          id: 'alt-c',
          code: 'C',
          title: 'Part-Time Hybrid Alongside Income',
          description: 'Keep steady monthly income while testing the idea part-time with lower upfront spend.',
          employmentMode: 'part_time_hybrid',
          transitionDelayMonths: 0,
          initialInvestment: Math.round(baseCapex * 0.4),
          monthlyOperatingCost: Math.round(opCost * 0.55),
          targetMonthlyRevenue: Math.round(targetRev * 0.55),
          revenueRampMonths: 15,
          partTimeSalaryRatio: 1.0,
          partTimeRevenueEfficiency: 0.5,
          trialExitMonth: null,
          exitRevenueThresholdRatio: 0,
          reversibilityLockInMonths: 3,
          sunkCostRatio: 0.4,
          monthlyReturnJobSalaryRatio: 1.0,
        },
        {
          id: 'alt-d',
          code: 'D',
          title: 'Save 9 Months & Validate Before Switching',
          description: 'Build an extra cash buffer and validate demand before committing full-time.',
          employmentMode: 'save_then_transition',
          transitionDelayMonths: 9,
          initialInvestment: Math.round(baseCapex * 0.8),
          monthlyOperatingCost: Math.round(opCost * 0.9),
          targetMonthlyRevenue: Math.round(targetRev * 0.92),
          revenueRampMonths: 7,
          partTimeSalaryRatio: 0,
          partTimeRevenueEfficiency: 1.0,
          trialExitMonth: null,
          exitRevenueThresholdRatio: 0,
          reversibilityLockInMonths: 9,
          sunkCostRatio: 0.6,
          monthlyReturnJobSalaryRatio: 0.93,
        },
        {
          id: 'alt-e',
          code: 'E',
          title: '12-Month Time-Boxed Trial with Exit Rule',
          description: 'Test the switch for 12 months and automatically return to employment if below 50% target.',
          employmentMode: 'timeboxed_trial',
          transitionDelayMonths: 0,
          initialInvestment: Math.round(baseCapex * 0.6),
          monthlyOperatingCost: Math.round(opCost * 0.75),
          targetMonthlyRevenue: Math.round(targetRev * 0.85),
          revenueRampMonths: 9,
          partTimeSalaryRatio: 0,
          partTimeRevenueEfficiency: 1.0,
          trialExitMonth: 12,
          exitRevenueThresholdRatio: 0.5,
          reversibilityLockInMonths: 12,
          sunkCostRatio: 0.5,
          monthlyReturnJobSalaryRatio: 0.92,
        },
      ];

  return {
    title: cleanTitleFromPrompt(rawPrompt),
    currency,
    locationContext,
    timeHorizonMonths,
    riskTolerance,
    goals,
    constraints,
    extractedSalaryMonthly,
    extractedSavingsTotal,
    extractedMonthlyExpenses,
    extractedInitialInvestment,
    missingInfo,
    alternatives,
  };
}

export function analyzeCustomScenarioLocally(
  scenarioPrompt: string,
  input: DecisionInput
): CustomScenarioSpec {
  const lower = scenarioPrompt.toLowerCase();
  const isPositive = /viral|boom|win|grant|sponsor|deal|client|surge|doubl|tripl|hit|award|bonus/.test(
    lower
  );
  const isNegative = /crash|recession|rent|spike|fine|sick|lawsuit|delay|drop|cut|shortfall|loss/.test(
    lower
  );
  const isPlayful = /cat|dog|husky|meme|reel|tiktok|youtube|pizza|chai|coffee|lottery|alien|unicorn/.test(
    lower
  );

  const tone: ScenarioTone = isPlayful
    ? 'playful'
    : isNegative
      ? 'stress'
      : isPositive
        ? 'serious'
        : 'wildcard';

  const multMatch = scenarioPrompt.match(/(\d+(?:\.\d+)?)\s*[x×]/i);
  const pctMatch = scenarioPrompt.match(/(\d+(?:\.\d+)?)\s*%/);
  const parsedMult = multMatch
    ? Math.min(2.8, Math.max(0.3, Number(multMatch[1])))
    : pctMatch
      ? isNegative
        ? Math.max(0.4, 1 - Number(pctMatch[1]) / 100)
        : Math.min(2.5, 1 + Number(pctMatch[1]) / 100)
      : isPositive
        ? 1.45
        : isNegative
          ? 0.75
          : 1.2;

  const monthMatch = scenarioPrompt.match(/month\s*(\d+)/i);
  const shockMonth = monthMatch
    ? Math.max(1, Math.min(input.timeHorizonMonths, Number(monthMatch[1])))
    : 5;

  const explicitAmount = extractNumberNearKeywords(
    scenarioPrompt,
    /bonus|grant|sponsor|costing|cost|spend|fine|upfront|cash|crunch|buffer|shock|fee|prize/i
  );
  const isExpenseShock = /costing|cost|spend|fine|upfront|crunch|loss|repair/.test(lower);
  const shockAmount = explicitAmount
    ? isExpenseShock || (isNegative && !isPositive)
      ? -explicitAmount
      : explicitAmount
    : isPositive
      ? 35000
      : isNegative
        ? -35000
        : 0;

  return {
    id: `cs-${Date.now().toString(36)}`,
    name: cleanTitleFromPrompt(scenarioPrompt).slice(0, 44),
    description: scenarioPrompt.trim(),
    tone,
    revenueFactor: isNegative && !isPositive ? Math.min(1, parsedMult) : parsedMult,
    operatingCostFactor: isNegative ? 1.25 : isPositive ? 1.15 : 1.05,
    rampDelayDeltaMonths: isPositive ? -2 : isNegative ? 3 : 0,
    salaryFactor: 1.0,
    personalExpensesFactor: /dog|husky|pet|family|rent/.test(lower) ? 1.15 : 1.0,
    shockMonth: shockAmount !== 0 ? shockMonth : null,
    shockAmount,
    wellbeingImpactNote: isPlayful
      ? 'High novelty and emotional engagement, balanced against practical cash impact.'
      : isNegative
        ? 'Tests financial resilience and decision stress under adverse conditions.'
        : 'Rewards preparedness while reshaping medium-term momentum.',
    directRipple: `Revenue ×${(isNegative && !isPositive ? Math.min(1, parsedMult) : parsedMult).toFixed(2)}${shockAmount ? ` and Month-${shockMonth} cash impact ${shockAmount >= 0 ? '+' : ''}${shockAmount.toLocaleString()} ${input.currency}` : ''}.`,
    secondOrderRipple:
      'Compounds monthly runway reserves and alters relative advantage across alternatives.',
    sourceClassification: 'user_estimate',
    createdAt: new Date().toISOString(),
  };
}

export function explainSimulationLocally(
  input: DecisionInput,
  result: FullSimulationResult
): AIExplanationPayload {
  const sortedByMean = [...result.alternatives].sort(
    (a, b) => b.monteCarlo.meanEndingSavings - a.monteCarlo.meanEndingSavings
  );
  const topEv = sortedByMean[0];
  const lowestRegret =
    result.alternatives.find((a) => a.alternative.id === result.minimaxRegretWinnerId) ||
    result.alternatives[0];
  const topDriver = result.sensitivity.variables[0];

  return {
    executiveSummary: `Across ${result.iterations.toLocaleString()} seeded runs over ${result.horizonMonths} months for "${input.title}", ${topEv.alternative.code}. ${topEv.alternative.title} achieves the highest expected ending savings (${input.currency} ${topEv.monteCarlo.meanEndingSavings.toLocaleString()}), whereas ${lowestRegret.alternative.code}. ${lowestRegret.alternative.title} minimizes worst-case regret (${input.currency} ${lowestRegret.riskRegret.maxRegret.toLocaleString()} max regret, reversibility ${lowestRegret.riskRegret.reversibilityScore}/100).`,
    alternativeComparisons: result.alternatives.map((b) => ({
      alternativeId: b.alternative.id,
      title: `${b.alternative.code}. ${b.alternative.title}`,
      keyTakeaway: `Base ending savings: ${input.currency} ${b.scenarios.base.endingSavings.toLocaleString()} (Monte Carlo P10–P90: ${input.currency} ${b.monteCarlo.p10EndingSavings.toLocaleString()} to ${input.currency} ${b.monteCarlo.p90EndingSavings.toLocaleString()}).`,
      hiddenRisks: `Cash exhaustion probability is ${(b.monteCarlo.probExhaustSavings * 100).toFixed(1)}% with reversibility score ${b.riskRegret.reversibilityScore}/100.`,
    })),
    uncertaintyGuidance: `Downside uncertainty spans wide P10–P90 bands driven primarily by ${topDriver?.label || 'revenue assumptions'} (Sobol total-order ST = ${topDriver?.sobolTotalOrder ?? 0}).`,
    validationPriorities:
      result.infoValue.variableRankings[0]?.actionableValidationStep ||
      'Validate top revenue and personal burn assumptions before making irreversible commitments.',
    disclaimer:
      'Generated deterministically from computed engine outputs (local analytical summary; configure a valid GEMINI_API_KEY in Secrets for Gemini natural-language synthesis).',
  };
}

export function classifyPromptLocally(rawPrompt: string): {
  workflow: 'serious' | 'everyday';
  confidence: number;
  reason: string;
} {
  const lower = rawPrompt.toLowerCase();
  const seriousPatterns =
    /should i|should we|career|job|business|quit|mba|loan|invest|investment|salary|income|savings|budget|mortgage|funding|startup|education|insurance|debt|raise|bootstrap|financial|money|buy (a |an )?(house|car)|move to|retire|divorce|legal/i;

  if (seriousPatterns.test(lower)) {
    return {
      workflow: 'serious',
      confidence: 0.72,
      reason: 'The prompt contains decision or financial/career signals that benefit from structured analysis.',
    };
  }

  return {
    workflow: 'everyday',
    confidence: 0.7,
    reason: 'The prompt appears to be a general everyday question rather than a high-impact structured decision.',
  };
}

export function createEverydayFallbackResult(
  rawPrompt: string,
  additionalContext = ''
): EverydayWorkflowResult {
  const trimmed = rawPrompt.trim();
  const lower = trimmed.toLowerCase();
  const context = additionalContext.trim();
  const isTravelPlan = /\b(trip|travel|itinerary|vacation|holiday)\b/i.test(trimmed);
  const hasDestination = /\b(?:to|in|around|near)\s+(?:the\s+)?[a-z][a-z'-]+(?:\s+[a-z][a-z'-]+){0,2}\b/i.test(
    trimmed
  );
  if (isTravelPlan && !hasDestination && !context) {
    return {
      status: 'clarify',
      clarificationQuestions: [
        'Which city or area are you visiting, how long is the trip, and what interests or budget should I plan around?',
      ],
      answer: '',
      paths: [],
      recommendedPathId: '',
      recommendationReason: '',
    };
  }

  let answer: string;
  let titles: [string, string, string];
  let steps: [string[], string[], string[]];
  let tradeoffs: [string, string, string];
  let recommendedPathIndex = 0;

  if (/^hi\b|^hello\b|^hey\b/.test(lower)) {
    answer = 'Hello! Ask a general question or describe an everyday task, and I can suggest a few ways to handle it.';
    titles = ['Ask a direct question', 'Describe a task', 'Explore an idea'];
    steps = [
      ['State what you want to know.', 'Include any relevant context.'],
      ['Describe the task and desired result.', 'Mention any limits such as time or tools.'],
      ['Share the idea you want to explore.', 'Say what kind of help would be useful.'],
    ];
    tradeoffs = ['Fastest way to get a focused answer.', 'More context usually leads to more useful steps.', 'Best when you are still exploring possibilities.'];
  } else if (/recipe|cook|breakfast|lunch|dinner|meal/.test(lower)) {
    answer = context
      ? `For an easy vegetarian dinner for four, simmer pasta with tomato, chickpeas, and vegetable stock; stir in spinach near the end. Adjust the seasonings and ingredients to fit the details you shared: ${context}.`
      : 'For an easy vegetarian dinner, simmer pasta with tomato, chickpeas, and vegetable stock; stir in spinach near the end. Adjust the seasonings to taste.';
    titles = ['Quickest meal', 'Balanced meal', 'Use-what-you-have meal'];
    steps = [
      ['Choose a quick-cooking base.', 'Add a protein and one vegetable.', 'Season simply and serve.'],
      ['Combine a grain, protein, and vegetables.', 'Add a sauce or seasoning.', 'Adjust portions to suit the group.'],
      ['List what is already available.', 'Choose a flexible recipe using those ingredients.', 'Swap ingredients as needed.'],
    ];
    tradeoffs = ['Saves time but offers less variety.', 'More balanced but may require more ingredients.', 'Reduces waste but may need substitutions.'];
    recommendedPathIndex = 1;
  } else if (/travel|trip|itinerary|visit|destination/.test(lower)) {
    answer = context
      ? `Use the trip details you provided (${context}) to prioritize a manageable route and leave room for changes.`
      : 'A useful trip plan depends on destination, dates, budget, and the kinds of activities you enjoy.';
    titles = ['Relaxed itinerary', 'Activity-focused itinerary', 'Flexible itinerary'];
    steps = [
      ['Pick one main activity per day.', 'Group nearby places together.', 'Leave open time for rest.'],
      ['Choose top-priority activities first.', 'Check travel time between stops.', 'Book time-sensitive items in advance.'],
      ['Select a few anchor activities.', 'Keep optional alternatives nearby.', 'Adjust each day to weather and energy.'],
    ];
    tradeoffs = ['Less rushed, but covers fewer attractions.', 'Fits more in, but needs tighter timing.', 'Adapts easily, but requires on-the-day choices.'];
    recommendedPathIndex = 2;
  } else if (/code|programming|javascript|typescript|python|debug|error/.test(lower)) {
    answer = context
      ? `I can use the technical details you shared (${context}) to help narrow down the next debugging step.`
      : 'For a useful coding answer, include the relevant code, exact error, and what you expected to happen.';
    titles = ['Reproduce the issue', 'Inspect the failing code', 'Build a minimal example'];
    steps = [
      ['Run the same steps that trigger the error.', 'Record the exact output.', 'Check whether it happens consistently.'],
      ['Read the relevant code and stack trace.', 'Check inputs and assumptions.', 'Change one thing at a time.'],
      ['Reduce the code to the smallest failing case.', 'Test it independently.', 'Add pieces back until the cause is clear.'],
    ];
    tradeoffs = ['Confirms the conditions but may not reveal the cause.', 'Directly targets the likely fault but can miss hidden inputs.', 'Makes patterns easier to see but takes setup time.'];
  } else {
    answer = context
      ? `Considering the additional detail you provided (${context}), start with the smallest practical step that directly addresses your goal.`
      : `For "${trimmed.slice(0, 120)}", start by defining the outcome you want, then choose a small practical first step.`;
    titles = ['Simple first step', 'Structured approach', 'Alternative approach'];
    steps = [
      ['Clarify the immediate goal.', 'Take the smallest useful action.', 'Review whether it helped.'],
      ['Break the task into smaller steps.', 'Handle the most important step first.', 'Check progress before continuing.'],
      ['Try a different method or resource.', 'Compare it with the direct approach.', 'Keep the option that fits best.'],
    ];
    tradeoffs = ['Quick to try, though it may not cover every detail.', 'More thorough but takes extra time.', 'Can reveal new options but may involve some trial and error.'];
  }

  return {
    status: 'complete',
    clarificationQuestions: [],
    answer,
    paths: titles.map((title, index) => ({
      id: `path-${index + 1}`,
      title,
      summary: `A practical way to handle: ${trimmed.slice(0, 80)}${context ? ` Tailored to: ${context.slice(0, 70)}` : ''}`,
      steps: steps[index],
      tradeoffs: tradeoffs[index],
    })),
    recommendedPathId: `path-${recommendedPathIndex + 1}`,
    recommendationReason:
      recommendedPathIndex === 1
        ? 'This path is a balanced fit for the request, combining practicality with enough flexibility to adapt.'
        : recommendedPathIndex === 2
          ? 'This path preserves flexibility and is the most adaptable option for the scenario details provided.'
          : 'This path is the most direct way to make progress on the stated goal.',
  };
}

export function answerEverydayPromptLocally(
  rawPrompt: string,
  additionalContext = ''
): EverydayWorkflowResult {
  const result = createEverydayFallbackResult(rawPrompt, additionalContext);
  if (result.status === 'complete') {
    result.answer = `${result.answer} (Gemini is temporarily unavailable; this is a basic local fallback.)`;
  }
  return result;
}
