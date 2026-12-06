import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  AIExplanationPayload,
  CustomScenarioSpec,
  DecisionAlternative,
  DecisionInput,
  FullSimulationResult,
  MissingInfoItem,
  ScenarioTone,
} from '../src/types/decision';
import type { EverydayPath, EverydayWorkflowResult } from '../src/types/everyday';
import { createEverydayFallbackResult } from './localParser';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ParsedDecisionAIOutput {
  title: string;
  currency: string;
  locationContext: string;
  timeHorizonMonths: number;
  riskTolerance: 'low' | 'moderate' | 'high';
  goals: string[];
  constraints: string[];
  extractedSalaryMonthly: number | null;
  extractedSavingsTotal: number | null;
  extractedMonthlyExpenses: number | null;
  extractedInitialInvestment: number | null;
  missingInfo: MissingInfoItem[];
  alternatives: DecisionAlternative[];
}

export async function parseDecisionWithGemini(
  rawPrompt: string
): Promise<ParsedDecisionAIOutput> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Analyze this real-life or creative/playful decision prompt and extract structured decision modeling data.
User Prompt: "${rawPrompt}"

STRICT RULES:
1. This can be a serious financial/career decision OR a lighthearted, non-serious, creative, or everyday lifestyle dilemma. Model any decision rigorously using realistic financial/time/upkeep proxies in the user's currency.
2. Only set extractedSalaryMonthly, extractedSavingsTotal, extractedMonthlyExpenses, or extractedInitialInvestment if EXPLICITLY stated in the user prompt. Otherwise return null (do NOT invent user financial facts!).
3. Detect the 4 to 6 most important missing pieces of information across tiers: "essential" (2-3 items), "important" (1-2 items), and "optional" (1 item). Ask clear, concise, conversational follow-up questions. Prefer these canonical fieldKeys where applicable: "currentMonthlySalary", "monthlyPersonalExpenses", "existingSavings", "emergencyFund", "monthlyEmiDebt", "initialInvestment", "monthlyOperatingCost", "targetMonthlyRevenue", "alternativeJobRecoveryMonths". Always include a realistic numeric suggestedAssumption and unit (e.g., "INR/mo", "INR", "months").
4. Generate 4 to 5 realistic, distinct alternatives (codes A, B, C, D, E) covering status quo / continue current path, immediate commitment, part-time/hybrid, delayed save-and-validate, and lean/time-boxed trial.
5. Keep numbers grounded and coherent with the currency and location context.`,
    config: {
      systemInstruction:
        'You are a rigorous decision-analysis modeling assistant. Never fabricate empirical market forecasts or pretend hypothetical numbers are facts.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          currency: { type: Type.STRING },
          locationContext: { type: Type.STRING },
          timeHorizonMonths: { type: Type.INTEGER },
          riskTolerance: {
            type: Type.STRING,
            description: 'One of low, moderate, high',
          },
          goals: { type: Type.ARRAY, items: { type: Type.STRING } },
          constraints: { type: Type.ARRAY, items: { type: Type.STRING } },
          extractedSalaryMonthly: { type: Type.NUMBER, nullable: true },
          extractedSavingsTotal: { type: Type.NUMBER, nullable: true },
          extractedMonthlyExpenses: { type: Type.NUMBER, nullable: true },
          extractedInitialInvestment: { type: Type.NUMBER, nullable: true },
          missingInfo: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                fieldKey: { type: Type.STRING },
                label: { type: Type.STRING },
                tier: { type: Type.STRING },
                question: { type: Type.STRING },
                whyItMatters: { type: Type.STRING },
                suggestedAssumption: { type: Type.NUMBER, nullable: true },
                unit: { type: Type.STRING, nullable: true },
              },
            },
          },
          alternatives: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                code: { type: Type.STRING },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                employmentMode: {
                  type: Type.STRING,
                  description:
                    'One of keep_job, quit_immediate, part_time_hybrid, save_then_transition, lean_experiment, timeboxed_trial',
                },
                transitionDelayMonths: { type: Type.INTEGER },
                initialInvestment: { type: Type.NUMBER },
                monthlyOperatingCost: { type: Type.NUMBER },
                targetMonthlyRevenue: { type: Type.NUMBER },
                revenueRampMonths: { type: Type.INTEGER },
                partTimeSalaryRatio: { type: Type.NUMBER },
                partTimeRevenueEfficiency: { type: Type.NUMBER },
                trialExitMonth: { type: Type.INTEGER, nullable: true },
                exitRevenueThresholdRatio: { type: Type.NUMBER },
                reversibilityLockInMonths: { type: Type.INTEGER },
                sunkCostRatio: { type: Type.NUMBER },
                monthlyReturnJobSalaryRatio: { type: Type.NUMBER },
              },
            },
          },
        },
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as ParsedDecisionAIOutput;

  // Normalize missingInfo status based on whether user provided it
  const normalizedMissing: MissingInfoItem[] = (parsed.missingInfo || []).map(
    (item, idx) => ({
      id: item.id || `mi-${idx + 1}`,
      fieldKey: item.fieldKey || `field_${idx + 1}`,
      label: item.label,
      tier:
        item.tier === 'essential' || item.tier === 'important' || item.tier === 'optional'
          ? item.tier
          : 'important',
      question: item.question,
      whyItMatters: item.whyItMatters,
      status: 'missing',
      suggestedAssumption: item.suggestedAssumption ?? undefined,
      unit: item.unit ?? undefined,
    })
  );

  const validModes = new Set([
    'keep_job',
    'quit_immediate',
    'part_time_hybrid',
    'save_then_transition',
    'lean_experiment',
    'timeboxed_trial',
  ]);

  const normalizedAlts: DecisionAlternative[] = (parsed.alternatives || []).map(
    (alt, idx) => ({
      ...alt,
      id: alt.id || `alt-${idx + 1}`,
      code: alt.code || String.fromCharCode(65 + idx),
      employmentMode: validModes.has(alt.employmentMode)
        ? alt.employmentMode
        : idx === 0
          ? 'keep_job'
          : 'quit_immediate',
      transitionDelayMonths: Math.max(0, Number(alt.transitionDelayMonths) || 0),
      initialInvestment: Math.max(0, Number(alt.initialInvestment) || 0),
      monthlyOperatingCost: Math.max(0, Number(alt.monthlyOperatingCost) || 0),
      targetMonthlyRevenue: Math.max(0, Number(alt.targetMonthlyRevenue) || 0),
      revenueRampMonths: Math.max(1, Number(alt.revenueRampMonths) || 6),
      partTimeSalaryRatio: Math.min(1, Math.max(0, Number(alt.partTimeSalaryRatio) || 0)),
      partTimeRevenueEfficiency: Math.min(
        1,
        Math.max(0, Number(alt.partTimeRevenueEfficiency) || 1)
      ),
      trialExitMonth:
        alt.trialExitMonth !== null && alt.trialExitMonth !== undefined
          ? Math.max(1, Number(alt.trialExitMonth))
          : null,
      exitRevenueThresholdRatio: Math.min(
        1,
        Math.max(0, Number(alt.exitRevenueThresholdRatio) || 0.5)
      ),
      reversibilityLockInMonths: Math.max(0, Number(alt.reversibilityLockInMonths) || 6),
      sunkCostRatio: Math.min(1, Math.max(0, Number(alt.sunkCostRatio) || 0.5)),
      monthlyReturnJobSalaryRatio: Math.min(
        1.1,
        Math.max(0.5, Number(alt.monthlyReturnJobSalaryRatio) || 0.92)
      ),
    })
  );

  return {
    ...parsed,
    riskTolerance:
      parsed.riskTolerance === 'low' ||
      parsed.riskTolerance === 'moderate' ||
      parsed.riskTolerance === 'high'
        ? parsed.riskTolerance
        : 'moderate',
    timeHorizonMonths: Math.max(3, Math.min(120, Number(parsed.timeHorizonMonths) || 36)),
    missingInfo: normalizedMissing,
    alternatives: normalizedAlts,
  };
}

export async function explainSimulationWithGemini(
  input: DecisionInput,
  result: FullSimulationResult
): Promise<AIExplanationPayload> {
  const ai = getGeminiClient();

  // Feed ONLY verified engine outputs to Gemini—never ask Gemini to compute numbers
  const engineSummary = {
    decision: input.title,
    currency: input.currency,
    horizonMonths: result.horizonMonths,
    seed: result.seed,
    iterations: result.iterations,
    missingAssumedCount: input.missingInfo.filter((m) => m.status !== 'user_provided')
      .length,
    alternatives: result.alternatives.map((a) => ({
      id: a.alternative.id,
      title: `${a.alternative.code}. ${a.alternative.title}`,
      baseEndingSavings: a.scenarios.base.endingSavings,
      optimisticEndingSavings: a.scenarios.optimistic.endingSavings,
      pessimisticEndingSavings: a.scenarios.pessimistic.endingSavings,
      p10MonteCarlo: a.monteCarlo.p10EndingSavings,
      p50MonteCarlo: a.monteCarlo.p50EndingSavings,
      p90MonteCarlo: a.monteCarlo.p90EndingSavings,
      probShortfallPct: Number((a.monteCarlo.probCashFlowShortfall * 100).toFixed(1)),
      probExhaustPct: Number((a.monteCarlo.probExhaustSavings * 100).toFixed(1)),
      reversibilityScore: a.riskRegret.reversibilityScore,
      maxRegret: a.riskRegret.maxRegret,
    })),
    topSensitivityDrivers: result.sensitivity.variables.slice(0, 3).map((v) => ({
      label: v.label,
      sobolTotalOrder: v.sobolTotalOrder,
      swingMagnitude: v.swingMagnitude,
    })),
    evpiAmount: result.infoValue.evpiAmount,
    topValidationAction: result.infoValue.variableRankings[0]?.actionableValidationStep,
  };

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Explain the following computed decision simulation results to the user clearly and neutrally.

COMPUTED ENGINE OUTPUTS (AUTHORITATIVE — DO NOT ALTER OR INVENT NUMBERS):
${JSON.stringify(engineSummary, null, 2)}

RULES:
1. Do NOT tell the user which option to pick. Explain trade-offs, uncertainty, downside exposure, and reversibility.
2. Reference ONLY numbers present in the JSON above.
3. Explicitly note when assumptions are illustrative rather than user-verified facts.
4. Keep explanations sharp, analytical, and free of hype.`,
    config: {
      systemInstruction:
        'You are an objective decision-analysis explainer. Cite exact engine numbers, highlight uncertainties and model limitations, and never make the decision for the user.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSummary: { type: Type.STRING },
          alternativeComparisons: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                alternativeId: { type: Type.STRING },
                title: { type: Type.STRING },
                keyTakeaway: { type: Type.STRING },
                hiddenRisks: { type: Type.STRING },
              },
            },
          },
          uncertaintyGuidance: { type: Type.STRING },
          validationPriorities: { type: Type.STRING },
          disclaimer: { type: Type.STRING },
        },
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  return JSON.parse(text) as AIExplanationPayload;
}

export async function analyzeCustomScenarioWithGemini(
  scenarioPrompt: string,
  input: DecisionInput
): Promise<CustomScenarioSpec> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Translate this user-proposed scenario (which may be serious, stressful, lighthearted, playful, or an absurd wildcard) into explicit, structured simulation parameters for the decision below.

Decision Context:
- Title: ${input.title}
- Currency: ${input.currency}
- Horizon: ${input.timeHorizonMonths} months
- Current Salary: ${input.finance.currentMonthlySalary} ${input.currency}/mo
- Personal Expenses: ${input.finance.monthlyPersonalExpenses} ${input.currency}/mo

User Scenario Prompt: "${scenarioPrompt}"

RULES:
1. Treat ANY scenario—serious or non-serious/playful—with structured analytical rigor.
2. Map the scenario onto explicit multipliers around 1.0:
   - revenueFactor (0.2 to 3.0; 1.0 = no change)
   - operatingCostFactor (0.5 to 2.5; 1.0 = no change)
   - rampDelayDeltaMonths (-6 to +12; 0 = no change)
   - salaryFactor (0.4 to 1.6; 1.0 = no change)
   - personalExpensesFactor (0.7 to 2.0; 1.0 = no change)
   - shockMonth (integer between 1 and ${input.timeHorizonMonths}, or null if ongoing rather than a one-time event)
   - shockAmount (number in ${input.currency}; positive = windfall/grant/viral payout, negative = unexpected fine/repair/loss, 0 = none)
3. Classify tone as one of: "serious", "stress", "playful", "wildcard".
4. Provide crisp directRipple, secondOrderRipple, and wellbeingImpactNote describing how this scenario ripples through life & finances.`,
    config: {
      systemInstruction:
        'You convert any serious or playful scenario prompt into transparent, bounded numerical simulation modifiers and consequence ripples.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          description: { type: Type.STRING },
          tone: {
            type: Type.STRING,
            description: 'One of serious, stress, playful, wildcard',
          },
          revenueFactor: { type: Type.NUMBER },
          operatingCostFactor: { type: Type.NUMBER },
          rampDelayDeltaMonths: { type: Type.INTEGER },
          salaryFactor: { type: Type.NUMBER },
          personalExpensesFactor: { type: Type.NUMBER },
          shockMonth: { type: Type.INTEGER, nullable: true },
          shockAmount: { type: Type.NUMBER },
          wellbeingImpactNote: { type: Type.STRING },
          directRipple: { type: Type.STRING },
          secondOrderRipple: { type: Type.STRING },
        },
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<CustomScenarioSpec>;
  const validTones: ScenarioTone[] = ['serious', 'stress', 'playful', 'wildcard'];
  const tone: ScenarioTone = validTones.includes(parsed.tone as ScenarioTone)
    ? (parsed.tone as ScenarioTone)
    : 'playful';

  const clampNum = (v: unknown, min: number, max: number, fallback: number) => {
    const n = Number(v);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  return {
    id: `cs-${Date.now().toString(36)}`,
    name: (parsed.name || scenarioPrompt.slice(0, 42)).trim(),
    description: (parsed.description || scenarioPrompt).trim(),
    tone,
    revenueFactor: Number(clampNum(parsed.revenueFactor, 0.2, 3.0, 1.0).toFixed(2)),
    operatingCostFactor: Number(
      clampNum(parsed.operatingCostFactor, 0.5, 2.5, 1.0).toFixed(2)
    ),
    rampDelayDeltaMonths: Math.round(clampNum(parsed.rampDelayDeltaMonths, -6, 12, 0)),
    salaryFactor: Number(clampNum(parsed.salaryFactor, 0.4, 1.6, 1.0).toFixed(2)),
    personalExpensesFactor: Number(
      clampNum(parsed.personalExpensesFactor, 0.7, 2.0, 1.0).toFixed(2)
    ),
    shockMonth:
      parsed.shockMonth !== null && parsed.shockMonth !== undefined
        ? Math.round(clampNum(parsed.shockMonth, 1, input.timeHorizonMonths, 6))
        : null,
    shockAmount: Math.round(Number(parsed.shockAmount) || 0),
    wellbeingImpactNote:
      parsed.wellbeingImpactNote || 'Shifts emotional and lifestyle balance under this scenario.',
    directRipple: parsed.directRipple || 'Immediate shift in monthly cash flow assumptions.',
    secondOrderRipple:
      parsed.secondOrderRipple || 'Compounds buffer and optionality over the full horizon.',
    sourceClassification: 'ai_hypothesis',
    createdAt: new Date().toISOString(),
  };
}

export interface PromptClassification {
  workflow: 'serious' | 'everyday';
  confidence: number;
  reason: string;
}

export async function classifyPromptWithGemini(rawPrompt: string): Promise<PromptClassification> {
  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Classify this user prompt for routing to exactly one workflow.

User prompt: "${rawPrompt}"

Use "serious" for career, finance, investment, business, education, health, legal, major life, or high-impact decisions that may need structured assumptions and consequence analysis.
Use "everyday" for general questions, casual advice, recipes, coding help, explanations, greetings, entertainment, travel suggestions, and ordinary low-risk questions.

Be conservative: only use "serious" when the prompt is clearly decision-oriented or high-impact. Return a confidence from 0 to 1.`,
    config: {
      systemInstruction:
        'Route prompts accurately. Do not answer the prompt; only classify it.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          workflow: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
          reason: { type: Type.STRING },
        },
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<PromptClassification>;
  return {
    workflow: parsed.workflow === 'serious' ? 'serious' : 'everyday',
    confidence: Math.min(1, Math.max(0, Number(parsed.confidence) || 0.5)),
    reason: parsed.reason || 'Prompt was classified for the appropriate response workflow.',
  };
}

export async function answerEverydayPromptWithGemini(
  rawPrompt: string,
  additionalContext = '',
  isFollowUp = false
): Promise<EverydayWorkflowResult> {
  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Help the user complete this everyday task, question, or scenario.

Original prompt:
<prompt>${rawPrompt}</prompt>

Additional information supplied by the user:
<context>${additionalContext || '(none)'}</context>

Clarification mode: ${isFollowUp ? 'FOLLOW-UP: do not ask more questions; complete the task using the provided details and state any necessary assumptions.' : 'INITIAL: if one to three essential details are missing, ask concise follow-up questions before completing the task. Do not ask for details that are not needed.'}

Return:
- needsClarification and up to 3 focused clarificationQuestions. If no follow-up is necessary, set needsClarification false and return no questions.
- A practical answer that directly addresses the prompt.
- Exactly 3 distinct, actionable paths relevant to this specific prompt. For ordinary questions, paths can be different ways to accomplish the task; they do not have to be major life choices.
- Each path must include a concise title, summary, 2-4 ordered steps, and a realistic trade-off or consideration.
- Select exactly one recommendedPathIndex (0, 1, or 2) as the best fit for the user's stated goal and constraints. Give a brief recommendationReason; do not imply it is universally best.

Keep the answer practical and easy to understand. For health, legal, or other high-stakes topics, provide cautious general information and suggest appropriate professional help.`,
    config: {
      systemInstruction:
        'You are a helpful everyday assistant. Ask for genuinely necessary context, then give clear actionable guidance. Never invent user-specific facts.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          needsClarification: { type: Type.BOOLEAN },
          clarificationQuestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          answer: { type: Type.STRING },
          recommendedPathIndex: { type: Type.INTEGER },
          recommendationReason: { type: Type.STRING },
          paths: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                summary: { type: Type.STRING },
                steps: { type: Type.ARRAY, items: { type: Type.STRING } },
                tradeoffs: { type: Type.STRING },
              },
            },
          },
        },
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    needsClarification?: boolean;
    clarificationQuestions?: string[];
    answer?: string;
    recommendedPathIndex?: number;
    recommendationReason?: string;
    paths?: Partial<EverydayPath>[];
  };
  const clarificationQuestions = (parsed.clarificationQuestions || [])
    .filter((question): question is string => typeof question === 'string' && question.trim().length > 0)
    .slice(0, 3)
    .map((question) => question.trim());

  const isTravelPlan = /\b(trip|travel|itinerary|vacation|holiday)\b/i.test(rawPrompt);
  const hasDestination = /\b(?:to|in|around|near)\s+(?:the\s+)?[a-z][a-z'-]+(?:\s+[a-z][a-z'-]+){0,2}\b/i.test(
    rawPrompt
  );
  if (!isFollowUp && isTravelPlan && !hasDestination) {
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

  if (!isFollowUp && parsed.needsClarification && clarificationQuestions.length > 0) {
    return {
      status: 'clarify',
      clarificationQuestions,
      answer: '',
      paths: [],
      recommendedPathId: '',
      recommendationReason: '',
    };
  }

  const fallback = createEverydayFallbackResult(rawPrompt, additionalContext);
  const paths: EverydayPath[] = (parsed.paths || []).slice(0, 3).map((path, index) => ({
    id: `path-${index + 1}`,
    title:
      typeof path.title === 'string' && path.title.trim()
        ? path.title.trim()
        : fallback.paths[index].title,
    summary:
      typeof path.summary === 'string' && path.summary.trim()
        ? path.summary.trim()
        : fallback.paths[index].summary,
    steps:
      Array.isArray(path.steps) &&
      path.steps.some((step) => typeof step === 'string' && step.trim().length > 0)
        ? path.steps
            .filter((step): step is string => typeof step === 'string' && step.trim().length > 0)
            .slice(0, 4)
        : fallback.paths[index].steps,
    tradeoffs:
      typeof path.tradeoffs === 'string' && path.tradeoffs.trim()
        ? path.tradeoffs.trim()
        : fallback.paths[index].tradeoffs,
  }));
  while (paths.length < 3) {
    const fallbackPath = fallback.paths[paths.length];
    paths.push(fallbackPath);
  }

  const fallbackIndex = Math.max(
    0,
    fallback.paths.findIndex((path) => path.id === fallback.recommendedPathId)
  );
  const requestedIndex = Number(parsed.recommendedPathIndex);
  const recommendationIndex =
    Number.isInteger(requestedIndex) && requestedIndex >= 0 && requestedIndex < paths.length
      ? requestedIndex
      : fallbackIndex;

  return {
    status: 'complete',
    clarificationQuestions: [],
    answer:
      typeof parsed.answer === 'string' && parsed.answer.trim()
        ? parsed.answer.trim()
        : fallback.answer,
    paths,
    recommendedPathId: paths[recommendationIndex].id,
    recommendationReason:
      typeof parsed.recommendationReason === 'string' && parsed.recommendationReason.trim()
        ? parsed.recommendationReason.trim()
        : fallback.recommendationReason,
  };
}

