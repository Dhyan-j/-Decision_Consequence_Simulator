import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  DecisionAlternative,
  DecisionInput,
  EmploymentMode,
  MissingInfoItem,
  RiskTolerance,
} from '../types/decision';
import { createDemoIndiaBusinessDecision } from '../engine/demoData';

export type WizardStep = 'intake' | 'clarify' | 'paths';

interface NewDecisionWizardProps {
  step: WizardStep;
  onStepChange: (step: WizardStep) => void;
  draft: DecisionInput;
  onChangeDraft: React.Dispatch<React.SetStateAction<DecisionInput>>;
  onRunSimulation: (updated: DecisionInput) => Promise<void>;
  simulating: boolean;
  onEverydayPrompt: (prompt: string, reason: string) => void;
}

const SAMPLE_PROMPTS = [
  {
    label: 'Leave ₹40k/mo Job for Business',
    prompt:
      'Should I leave my ₹40,000-per-month job in India and start my own business over the next 3 years? My risk tolerance is moderate.',
  },
  {
    label: 'Take ₹18L Loan for 2-Year MBA',
    prompt:
      'Should I take a ₹18,00,000 education loan to pursue a 2-year full-time MBA or stay in my ₹75,000/month analyst role?',
  },
  {
    label: 'Open a Rooftop Cat Café (Playful)',
    prompt:
      'Should I quit my desk job and use ₹4,00,000 savings to open a cozy neighborhood rooftop cat café in Bengaluru?',
  },
  {
    label: 'Raise ₹50L Seed vs Bootstrap',
    prompt:
      'Should our 4-person SaaS team raise ₹50,00,000 seed funding at 20% dilution or bootstrap profitably for 24 months?',
  },
  {
    label: 'Plan a Simple Dinner',
    prompt: 'Suggest a simple vegetarian dinner for four people using ingredients I can find locally.',
  },
];

export function createEmptyDecisionDraft(): DecisionInput {
  return {
    id: `dec-${Date.now().toString(36)}`,
    title: '',
    rawPrompt: '',
    currency: 'INR',
    locationContext: 'India',
    timeHorizonMonths: 36,
    riskTolerance: 'moderate',
    goals: [],
    constraints: [],
    finance: {
      currentMonthlySalary: 0,
      monthlyPersonalExpenses: 0,
      monthlyEmiDebt: 0,
      existingSavings: 0,
      emergencyFund: 0,
      annualSalaryGrowthPct: 8,
      dependentsCount: 0,
      hasEmployerHealthInsurance: true,
      monthlyHealthInsuranceReplacementCost: 1800,
      alternativeJobRecoveryMonths: 4,
    },
    uncertainty: {
      revenueVolatilityPct: 40,
      operatingCostVolatilityPct: 25,
      acquisitionDelayStdMonths: 2.5,
      unexpectedExpenseAnnualProb: 0.3,
      unexpectedExpenseAvgAmount: 30000,
      salaryGrowthVolatilityPct: 5,
    },
    alternatives: [],
    customScenarios: [],
    missingInfo: [],
    evidenceRegister: [],
    seed: 2026,
    iterations: 2000,
    updatedAt: new Date().toISOString(),
  };
}

export const NewDecisionWizard: React.FC<NewDecisionWizardProps> = ({
  step,
  onStepChange,
  draft,
  onChangeDraft,
  onRunSimulation,
  simulating,
  onEverydayPrompt,
}) => {
  const [aiParsing, setAiParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showContextEdit, setShowContextEdit] = useState(false);
  const [showAllMissingTiers, setShowAllMissingTiers] = useState(true);
  const [showBaselineFinance, setShowBaselineFinance] = useState(false);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});

  const handleAiParse = async () => {
    if (draft.rawPrompt.trim().length < 8) {
      setParseError('Please enter at least a short sentence describing your decision or scenario.');
      return;
    }
    setAiParsing(true);
    setParseError(null);
    setAiNotice(null);
    setValidationError(null);
    try {
      const classifyRes = await fetch('/api/ai/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: draft.rawPrompt.trim() }),
      });
      const classifyData = await classifyRes.json();
      if (!classifyRes.ok) {
        throw new Error(classifyData.error || 'Failed to classify scenario.');
      }

      if (classifyData.classification?.workflow === 'everyday') {
        onEverydayPrompt(
          draft.rawPrompt.trim(),
          classifyData.classification.reason || 'Routed to the everyday answer workflow.'
        );
        if (classifyData.aiNotice) {
          setAiNotice(classifyData.aiNotice);
        }
        return;
      }

      const res = await fetch('/api/ai/parse-decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: draft.rawPrompt.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to analyze scenario with AI.');
      }
      if (data.aiNotice) {
        setAiNotice(data.aiNotice);
      }

      const p = data.parsed;
      const now = new Date().toISOString();
      const newId = `dec-${Date.now().toString(36)}`;

      const nextSalary =
        p.extractedSalaryMonthly !== null && p.extractedSalaryMonthly !== undefined
          ? Number(p.extractedSalaryMonthly)
          : 0;
      const nextSavings =
        p.extractedSavingsTotal !== null && p.extractedSavingsTotal !== undefined
          ? Number(p.extractedSavingsTotal)
          : 0;
      const nextExpenses =
        p.extractedMonthlyExpenses !== null && p.extractedMonthlyExpenses !== undefined
          ? Number(p.extractedMonthlyExpenses)
          : 0;

      const updatedMissing: MissingInfoItem[] = (p.missingInfo || []).map(
        (m: MissingInfoItem) => {
          const isProvided =
            (m.fieldKey === 'currentMonthlySalary' && p.extractedSalaryMonthly !== null) ||
            (m.fieldKey === 'existingSavings' && p.extractedSavingsTotal !== null) ||
            (m.fieldKey === 'monthlyPersonalExpenses' && p.extractedMonthlyExpenses !== null) ||
            (m.fieldKey === 'initialInvestment' && p.extractedInitialInvestment !== null);
          return {
            ...m,
            status: isProvided ? 'user_provided' : 'missing',
          };
        }
      );

      const confirmedEvidence = [
        {
          id: `ev-prompt-${Date.now()}`,
          variableKey: 'rawPrompt',
          label: 'Decision Statement',
          value: draft.rawPrompt.trim().slice(0, 90),
          unit: 'text',
          sourceClassification: 'user_fact' as const,
          timestamp: now,
          notes: 'Extracted via Gemini structured decision parser.',
        },
        ...(p.extractedSalaryMonthly !== null && p.extractedSalaryMonthly !== undefined
          ? [
              {
                id: `ev-sal-${Date.now()}`,
                variableKey: 'currentMonthlySalary',
                label: 'Current Monthly Income',
                value: Number(p.extractedSalaryMonthly),
                unit: p.currency || 'INR',
                sourceClassification: 'user_fact' as const,
                timestamp: now,
                notes: 'Explicitly stated in user scenario prompt.',
              },
            ]
          : []),
        ...(p.extractedSavingsTotal !== null && p.extractedSavingsTotal !== undefined
          ? [
              {
                id: `ev-sav-${Date.now()}`,
                variableKey: 'existingSavings',
                label: 'Existing Liquid Savings',
                value: Number(p.extractedSavingsTotal),
                unit: p.currency || 'INR',
                sourceClassification: 'user_fact' as const,
                timestamp: now,
                notes: 'Explicitly stated in user scenario prompt.',
              },
            ]
          : []),
        ...(p.extractedMonthlyExpenses !== null && p.extractedMonthlyExpenses !== undefined
          ? [
              {
                id: `ev-exp-${Date.now()}`,
                variableKey: 'monthlyPersonalExpenses',
                label: 'Monthly Personal Expenses',
                value: Number(p.extractedMonthlyExpenses),
                unit: p.currency || 'INR',
                sourceClassification: 'user_fact' as const,
                timestamp: now,
                notes: 'Explicitly stated in user scenario prompt.',
              },
            ]
          : []),
      ];

      onChangeDraft((prev) => ({
        ...prev,
        id: newId,
        title: p.title || draft.rawPrompt.trim().slice(0, 56),
        currency: p.currency || prev.currency || 'INR',
        locationContext: p.locationContext || prev.locationContext || 'Global',
        timeHorizonMonths: p.timeHorizonMonths || 36,
        riskTolerance: p.riskTolerance || 'moderate',
        goals: p.goals?.length ? p.goals : [],
        constraints: p.constraints?.length ? p.constraints : [],
        finance: {
          ...prev.finance,
          currentMonthlySalary: nextSalary,
          existingSavings: nextSavings,
          monthlyPersonalExpenses: nextExpenses,
          emergencyFund: 0,
          monthlyEmiDebt: 0,
        },
        missingInfo: updatedMissing,
        alternatives: p.alternatives || [],
        customScenarios: [],
        evidenceRegister: confirmedEvidence,
        updatedAt: now,
      }));
      setAnswerDrafts({});
      onStepChange('clarify');
    } catch (err) {
      setParseError((err as Error).message);
    } finally {
      setAiParsing(false);
    }
  };

  const handleLoadManualFallback = () => {
    const demo = createDemoIndiaBusinessDecision();
    const raw = draft.rawPrompt.trim();
    const cleanTitle = raw
      ? raw.length > 56
        ? `${raw.slice(0, 56).replace(/\s+\S*$/, '')}`
        : raw
      : demo.title;
    onChangeDraft({
      ...demo,
      id: `dec-${Date.now().toString(36)}`,
      rawPrompt: raw || demo.rawPrompt,
      title: cleanTitle,
      missingInfo: demo.missingInfo.map((m) => ({
        ...m,
        status: 'missing',
      })),
    });
    setParseError(null);
    onStepChange('clarify');
  };

  const applyFieldAssignment = (
    item: MissingInfoItem,
    rawVal: string,
    classification: 'user_provided' | 'illustrative_assumed'
  ) => {
    const numericVal = Number(rawVal);
    const isNum = rawVal.trim() !== '' && !Number.isNaN(numericVal) && numericVal >= 0;

    onChangeDraft((prev) => {
      const nextFinance = { ...prev.finance };
      if (isNum) {
        if (item.fieldKey === 'monthlyPersonalExpenses') {
          nextFinance.monthlyPersonalExpenses = numericVal;
        } else if (item.fieldKey === 'existingSavings') {
          nextFinance.existingSavings = numericVal;
        } else if (item.fieldKey === 'emergencyFund') {
          nextFinance.emergencyFund = numericVal;
        } else if (item.fieldKey === 'monthlyEmiDebt') {
          nextFinance.monthlyEmiDebt = numericVal;
        } else if (item.fieldKey === 'hasEmployerHealthInsurance') {
          nextFinance.monthlyHealthInsuranceReplacementCost = numericVal;
        } else if (item.fieldKey === 'alternativeJobRecoveryMonths') {
          nextFinance.alternativeJobRecoveryMonths = numericVal;
        } else if (item.fieldKey === 'currentMonthlySalary') {
          nextFinance.currentMonthlySalary = numericVal;
        }
      }

      const nextAlts = prev.alternatives.map((alt) => {
        if (!isNum || alt.employmentMode === 'keep_job') return alt;
        if (item.fieldKey === 'initialInvestment') {
          return {
            ...alt,
            initialInvestment:
              alt.employmentMode === 'lean_experiment'
                ? Math.round(numericVal * 0.45)
                : numericVal,
          };
        }
        if (item.fieldKey === 'targetMonthlyRevenue') {
          return {
            ...alt,
            targetMonthlyRevenue:
              alt.employmentMode === 'part_time_hybrid'
                ? Math.round(numericVal * 0.65)
                : numericVal,
          };
        }
        if (item.fieldKey === 'monthlyOperatingCost') {
          return {
            ...alt,
            monthlyOperatingCost:
              alt.employmentMode === 'part_time_hybrid' || alt.employmentMode === 'lean_experiment'
                ? Math.round(numericVal * 0.6)
                : numericVal,
          };
        }
        return alt;
      });

      const nextMissing = prev.missingInfo.map((m) =>
        m.id === item.id ? { ...m, status: classification } : m
      );

      const evClass =
        classification === 'user_provided' ? 'user_estimate' : 'illustrative_assumption';

      const nextEvidence = [
        ...prev.evidenceRegister.filter((e) => e.variableKey !== item.fieldKey),
        {
          id: `ev-${item.fieldKey}-${Date.now()}`,
          variableKey: item.fieldKey,
          label: item.label,
          value: isNum ? numericVal : rawVal || String(item.suggestedAssumption ?? ''),
          unit: item.unit || prev.currency,
          sourceClassification: evClass as 'user_estimate' | 'illustrative_assumption',
          timestamp: new Date().toISOString(),
          notes:
            classification === 'user_provided'
              ? 'Provided by user during guided clarification step.'
              : 'Explicitly accepted as illustrative assumption by user.',
        },
      ];

      return {
        ...prev,
        finance: nextFinance,
        alternatives: nextAlts,
        missingInfo: nextMissing,
        evidenceRegister: nextEvidence,
      };
    });
  };

  const handleUseIllustrativeForRemaining = () => {
    const unresolved = draft.missingInfo.filter((m) => m.status === 'missing');
    unresolved.forEach((item) => {
      const val =
        item.suggestedAssumption !== undefined ? String(item.suggestedAssumption) : '0';
      applyFieldAssignment(item, val, 'illustrative_assumed');
      setAnswerDrafts((prev) => ({ ...prev, [item.id]: val }));
    });
  };

  const handleProceedToPaths = () => {
    const unresolvedEssential = draft.missingInfo.filter(
      (m) => m.tier === 'essential' && m.status === 'missing'
    );
    if (unresolvedEssential.length > 0) {
      setValidationError(
        `Please answer or mark "Use Illustrative" for the ${unresolvedEssential.length} essential question(s) before continuing.`
      );
      return;
    }
    // Auto-mark any remaining optional/important unanswered items ONLY if user clicks continue, or show warning?
    // Never silently assume! Only mark if user explicitly used the button or answered them.
    const unresolvedAny = draft.missingInfo.filter((m) => m.status === 'missing');
    if (unresolvedAny.length > 0) {
      setValidationError(
        `You still have ${unresolvedAny.length} unanswered question(s). Answer them or click "Use Illustrative for Remaining" so assumptions remain explicit.`
      );
      return;
    }
    setValidationError(null);
    onStepChange('paths');
  };

  const handleAddAlternative = () => {
    const nextCode = String.fromCharCode(65 + draft.alternatives.length);
    const newAlt: DecisionAlternative = {
      id: `alt-${Date.now().toString(36)}`,
      code: nextCode,
      title: 'Custom Alternative Path',
      description: 'User-defined decision option.',
      employmentMode: 'lean_experiment',
      transitionDelayMonths: 0,
      initialInvestment: 75000,
      monthlyOperatingCost: 15000,
      targetMonthlyRevenue: 70000,
      revenueRampMonths: 9,
      partTimeSalaryRatio: 0,
      partTimeRevenueEfficiency: 1,
      trialExitMonth: null,
      exitRevenueThresholdRatio: 0.5,
      reversibilityLockInMonths: 6,
      sunkCostRatio: 0.5,
      monthlyReturnJobSalaryRatio: 0.92,
    };
    onChangeDraft((prev) => ({
      ...prev,
      alternatives: [...prev.alternatives, newAlt],
    }));
  };

  const handleSubmitSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      setValidationError('Decision title is required.');
      return;
    }
    if (draft.alternatives.length === 0) {
      setValidationError('Please define at least one decision path to simulate.');
      return;
    }
    setValidationError(null);
    await onRunSimulation(draft);
  };

  // =========================================================================
  // STEP 1: ENTER DECISION SCENARIO (Calm, Focused Intake Only)
  // =========================================================================
  if (step === 'intake') {
    return (
      <div className="max-w-3xl mx-auto py-8 sm:py-12">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-6 shadow-xs">
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
              What are you thinking about?
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Ask an everyday question or describe a high-impact decision. We’ll route everyday
              questions to a separate assistant and guide serious decisions through analysis.
            </p>
          </div>

          <div className="space-y-3">
            <label
              htmlFor="decision-prompt"
              className="block text-xs font-medium text-slate-700"
            >
              Your Scenario or Decision
            </label>
            <textarea
              id="decision-prompt"
              rows={4}
              value={draft.rawPrompt}
              onChange={(e) => {
                setParseError(null);
                onChangeDraft({ ...draft, rawPrompt: e.target.value });
              }}
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none leading-relaxed"
              placeholder='e.g., "Should I change careers?" or "Suggest an easy dinner for four."'
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs text-slate-500">Try a quick example:</div>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_PROMPTS.map((sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setParseError(null);
                    onChangeDraft({ ...draft, rawPrompt: sample.prompt });
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors text-left"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          {parseError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{parseError}</span>
              </div>
              <div>
                <button
                  type="button"
                  onClick={handleLoadManualFallback}
                  className="text-xs font-semibold text-red-900 underline underline-offset-4 hover:text-red-700"
                >
                  Continue with manual setup template instead
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Step 1 of 4 · Nothing is simulated until your assumptions are clarified.
            </span>
            <button
              type="button"
              disabled={aiParsing}
              onClick={handleAiParse}
              className="px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-xl hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2"
            >
              {aiParsing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Understanding Scenario...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  Understand Scenario with AI
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // STEP 2: AI UNDERSTANDING + MISSING INFO QUESTIONS
  // =========================================================================
  if (step === 'clarify') {
    const essentialItems = draft.missingInfo.filter((m) => m.tier === 'essential');
    const secondaryItems = draft.missingInfo.filter((m) => m.tier !== 'essential');
    const visibleMissing = showAllMissingTiers ? draft.missingInfo : essentialItems;
    const answeredCount = draft.missingInfo.filter((m) => m.status !== 'missing').length;
    const missingCount = draft.missingInfo.length - answeredCount;

    return (
      <div className="max-w-4xl mx-auto py-4 space-y-6">
        {aiNotice && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{aiNotice}</span>
          </div>
        )}
        {/* Part A: What AI Understood */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-blue-700">
                Step 2 · What AI Understood From Your Scenario
              </div>
              <h2 className="text-xl font-semibold text-slate-900">{draft.title}</h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{draft.locationContext}</span>
                <span aria-hidden="true">·</span>
                <span>{draft.currency}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{draft.timeHorizonMonths}-month horizon</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{draft.riskTolerance} risk tolerance</span>
                <span aria-hidden="true">·</span>
                <span>{draft.alternatives.length} candidate paths drafted</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowContextEdit((v) => !v)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              Adjust Framing
              {showContextEdit ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          {(draft.goals.length > 0 || draft.constraints.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs">
              {draft.goals.length > 0 && (
                <div>
                  <div className="font-semibold text-slate-800 mb-1.5">Extracted Goals</div>
                  <ul className="space-y-1 text-slate-600 list-disc pl-4">
                    {draft.goals.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                </div>
              )}
              {draft.constraints.length > 0 && (
                <div>
                  <div className="font-semibold text-slate-800 mb-1.5">
                    Extracted Constraints & Confirmed Facts
                  </div>
                  <ul className="space-y-1 text-slate-600 list-disc pl-4">
                    {draft.constraints.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {showContextEdit && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-200">
              <div>
                <label htmlFor="dec-title" className="block text-xs font-medium text-slate-700 mb-1">
                  Decision Title
                </label>
                <input
                  id="dec-title"
                  type="text"
                  value={draft.title}
                  onChange={(e) => onChangeDraft({ ...draft, title: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="dec-currency" className="block text-xs font-medium text-slate-700 mb-1">
                  Currency & Location
                </label>
                <div className="flex gap-2">
                  <input
                    id="dec-currency"
                    type="text"
                    value={draft.currency}
                    onChange={(e) => onChangeDraft({ ...draft, currency: e.target.value })}
                    className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                  />
                  <input
                    aria-label="Location context"
                    type="text"
                    value={draft.locationContext}
                    onChange={(e) =>
                      onChangeDraft({ ...draft, locationContext: e.target.value })
                    }
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="dec-horizon" className="block text-xs font-medium text-slate-700 mb-1">
                  Time Horizon
                </label>
                <select
                  id="dec-horizon"
                  value={draft.timeHorizonMonths}
                  onChange={(e) =>
                    onChangeDraft({ ...draft, timeHorizonMonths: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
                >
                  <option value={6}>6 Months</option>
                  <option value={12}>12 Months (1 Year)</option>
                  <option value={24}>24 Months (2 Years)</option>
                  <option value={36}>36 Months (3 Years)</option>
                  <option value={60}>60 Months (5 Years)</option>
                </select>
              </div>
              <div>
                <label htmlFor="dec-risk" className="block text-xs font-medium text-slate-700 mb-1">
                  Risk Tolerance
                </label>
                <select
                  id="dec-risk"
                  value={draft.riskTolerance}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draft,
                      riskTolerance: e.target.value as RiskTolerance,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="low">Low</option>
                  <option value="moderate">Moderate</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>
          )}
        </section>

        {/* Part B: Clarifying Questions for Detected Missing Information */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-blue-700" aria-hidden="true" />
                Clarifying Questions ({answeredCount} of {draft.missingInfo.length} answered)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                AI detected these missing details in your scenario. Answer with your real figures or
                explicitly choose an illustrative assumption—nothing is assumed behind the scenes.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {secondaryItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllMissingTiers((v) => !v)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  {showAllMissingTiers
                    ? `Focus Essential (${essentialItems.length})`
                    : `Show All (${draft.missingInfo.length})`}
                </button>
              )}
              {missingCount > 0 && (
                <button
                  type="button"
                  onClick={handleUseIllustrativeForRemaining}
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
                >
                  Use Illustrative for Remaining ({missingCount})
                </button>
              )}
            </div>
          </div>

          {visibleMissing.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 border border-slate-200 rounded-xl">
              No additional missing questions detected for this scenario.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
              {visibleMissing.map((item) => {
                const currentInput =
                  answerDrafts[item.id] ??
                  (item.status !== 'missing' && item.suggestedAssumption !== undefined
                    ? String(item.suggestedAssumption)
                    : '');

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold uppercase tracking-wide ${
                            item.tier === 'essential'
                              ? 'text-red-700'
                              : item.tier === 'important'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {item.tier}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-900 text-sm">{item.label}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            item.status === 'user_provided'
                              ? 'text-emerald-700 font-medium inline-flex items-center gap-1'
                              : item.status === 'illustrative_assumed'
                                ? 'text-blue-700 font-medium'
                                : 'text-amber-700 font-medium'
                          }
                        >
                          {item.status === 'user_provided' && (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {item.status === 'user_provided'
                            ? 'Answered'
                            : item.status === 'illustrative_assumed'
                              ? 'Illustrative Assumption'
                              : 'Needs Answer'}
                        </span>
                      </div>
                      <p className="text-sm text-slate-800">{item.question}</p>
                      <p className="text-xs text-slate-500">Why it matters: {item.whyItMatters}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div className="flex items-center gap-1.5">
                        <input
                          aria-label={`Answer for ${item.label}`}
                          type={typeof item.suggestedAssumption === 'number' ? 'number' : 'text'}
                          value={currentInput}
                          placeholder={
                            item.suggestedAssumption !== undefined
                              ? `e.g., ${item.suggestedAssumption}`
                              : 'Enter value'
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            setAnswerDrafts((prev) => ({ ...prev, [item.id]: val }));
                            if (val.trim() !== '') {
                              applyFieldAssignment(item, val, 'user_provided');
                            }
                          }}
                          className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        {item.unit && (
                          <span className="text-xs text-slate-500 font-mono">{item.unit}</span>
                        )}
                      </div>

                      {item.suggestedAssumption !== undefined && (
                        <button
                          type="button"
                          onClick={() => {
                            const val = String(item.suggestedAssumption);
                            setAnswerDrafts((prev) => ({ ...prev, [item.id]: val }));
                            applyFieldAssignment(item, val, 'illustrative_assumed');
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                        >
                          Use Illustrative ({item.suggestedAssumption})
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Optional Direct Baseline Cash Review */}
          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowBaselineFinance((v) => !v)}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5"
            >
              {showBaselineFinance ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Review or fine-tune baseline financial snapshot ({draft.currency})
            </button>

            {showBaselineFinance && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-3">
                <div>
                  <label htmlFor="fin-salary" className="block text-xs text-slate-600 mb-1">
                    Monthly Salary
                  </label>
                  <input
                    id="fin-salary"
                    type="number"
                    min={0}
                    value={draft.finance.currentMonthlySalary}
                    onChange={(e) =>
                      onChangeDraft({
                        ...draft,
                        finance: {
                          ...draft.finance,
                          currentMonthlySalary: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="fin-exp" className="block text-xs text-slate-600 mb-1">
                    Living Expenses / mo
                  </label>
                  <input
                    id="fin-exp"
                    type="number"
                    min={0}
                    value={draft.finance.monthlyPersonalExpenses}
                    onChange={(e) =>
                      onChangeDraft({
                        ...draft,
                        finance: {
                          ...draft.finance,
                          monthlyPersonalExpenses: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="fin-emi" className="block text-xs text-slate-600 mb-1">
                    Monthly EMIs
                  </label>
                  <input
                    id="fin-emi"
                    type="number"
                    min={0}
                    value={draft.finance.monthlyEmiDebt}
                    onChange={(e) =>
                      onChangeDraft({
                        ...draft,
                        finance: {
                          ...draft.finance,
                          monthlyEmiDebt: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="fin-sav" className="block text-xs text-slate-600 mb-1">
                    Liquid Savings
                  </label>
                  <input
                    id="fin-sav"
                    type="number"
                    min={0}
                    value={draft.finance.existingSavings}
                    onChange={(e) =>
                      onChangeDraft({
                        ...draft,
                        finance: {
                          ...draft.finance,
                          existingSavings: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="fin-emerg" className="block text-xs text-slate-600 mb-1">
                    Emergency Fund
                  </label>
                  <input
                    id="fin-emerg"
                    type="number"
                    min={0}
                    value={draft.finance.emergencyFund}
                    onChange={(e) =>
                      onChangeDraft({
                        ...draft,
                        finance: {
                          ...draft.finance,
                          emergencyFund: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>

          {validationError && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-3">
              <span>{validationError}</span>
              {missingCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    handleUseIllustrativeForRemaining();
                    setValidationError(null);
                  }}
                  className="px-3 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 font-semibold rounded-lg whitespace-nowrap"
                >
                  Mark All Remaining Illustrative
                </button>
              )}
            </div>
          )}

          <div className="pt-2 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                setValidationError(null);
                onStepChange('intake');
              }}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-xl hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Scenario
            </button>
            <button
              type="button"
              onClick={handleProceedToPaths}
              className="px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-xl hover:bg-blue-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              Continue to Decision Paths
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // STEP 3: REVIEW & CUSTOMIZE DECISION PATHS
  // =========================================================================
  return (
    <form onSubmit={handleSubmitSimulation} className="max-w-5xl mx-auto py-4 space-y-6">
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-blue-700">
              Step 3 · Review & Customize Decision Paths
            </div>
            <h2 className="text-xl font-semibold text-slate-900 mt-0.5">
              Compare {draft.alternatives.length} Strategic Alternatives for “{draft.title}”
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Adjust assumptions, remove options that don’t apply, or add your own custom path before running the simulation engine.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddAlternative}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add Path
          </button>
        </div>

        <div className="space-y-4">
          {draft.alternatives.map((alt, idx) => (
            <div key={alt.id} className="p-4 border border-slate-200 rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                  <span className="text-xs font-mono font-semibold text-slate-500 w-5">
                    {alt.code}.
                  </span>
                  <input
                    aria-label={`Title for alternative ${alt.code}`}
                    type="text"
                    value={alt.title}
                    onChange={(e) => {
                      const next = [...draft.alternatives];
                      next[idx] = { ...alt, title: e.target.value };
                      onChangeDraft({ ...draft, alternatives: next });
                    }}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-900"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Mode for alternative ${alt.code}`}
                    value={alt.employmentMode}
                    onChange={(e) => {
                      const next = [...draft.alternatives];
                      next[idx] = {
                        ...alt,
                        employmentMode: e.target.value as EmploymentMode,
                      };
                      onChangeDraft({ ...draft, alternatives: next });
                    }}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="keep_job">Keep Status Quo</option>
                    <option value="quit_immediate">Full Commitment</option>
                    <option value="part_time_hybrid">Part-Time Hybrid</option>
                    <option value="save_then_transition">Save & Delay Transition</option>
                    <option value="lean_experiment">Lean Low-Capex MVP</option>
                    <option value="timeboxed_trial">Timeboxed Trial + Exit</option>
                  </select>
                  {draft.alternatives.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove ${alt.title}`}
                      onClick={() =>
                        onChangeDraft({
                          ...draft,
                          alternatives: draft.alternatives.filter((a) => a.id !== alt.id),
                        })
                      }
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {alt.description && (
                <p className="text-xs text-slate-600 pl-7">{alt.description}</p>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pl-0 sm:pl-7">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Initial Capex</label>
                  <input
                    type="number"
                    min={0}
                    value={alt.initialInvestment}
                    onChange={(e) => {
                      const next = [...draft.alternatives];
                      next[idx] = { ...alt, initialInvestment: Number(e.target.value) || 0 };
                      onChangeDraft({ ...draft, alternatives: next });
                    }}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Op Cost / mo</label>
                  <input
                    type="number"
                    min={0}
                    value={alt.monthlyOperatingCost}
                    onChange={(e) => {
                      const next = [...draft.alternatives];
                      next[idx] = {
                        ...alt,
                        monthlyOperatingCost: Number(e.target.value) || 0,
                      };
                      onChangeDraft({ ...draft, alternatives: next });
                    }}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Target Rev / mo</label>
                  <input
                    type="number"
                    min={0}
                    value={alt.targetMonthlyRevenue}
                    onChange={(e) => {
                      const next = [...draft.alternatives];
                      next[idx] = {
                        ...alt,
                        targetMonthlyRevenue: Number(e.target.value) || 0,
                      };
                      onChangeDraft({ ...draft, alternatives: next });
                    }}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Ramp (months)</label>
                  <input
                    type="number"
                    min={1}
                    value={alt.revenueRampMonths}
                    onChange={(e) => {
                      const next = [...draft.alternatives];
                      next[idx] = {
                        ...alt,
                        revenueRampMonths: Math.max(1, Number(e.target.value) || 1),
                      };
                      onChangeDraft({ ...draft, alternatives: next });
                    }}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Delay (months)</label>
                  <input
                    type="number"
                    min={0}
                    value={alt.transitionDelayMonths}
                    onChange={(e) => {
                      const next = [...draft.alternatives];
                      next[idx] = {
                        ...alt,
                        transitionDelayMonths: Math.max(0, Number(e.target.value) || 0),
                      };
                      onChangeDraft({ ...draft, alternatives: next });
                    }}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Salary Retained %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={Math.round(alt.partTimeSalaryRatio * 100)}
                    onChange={(e) => {
                      const next = [...draft.alternatives];
                      next[idx] = {
                        ...alt,
                        partTimeSalaryRatio: Math.min(
                          1,
                          Math.max(0, (Number(e.target.value) || 0) / 100)
                        ),
                      };
                      onChangeDraft({ ...draft, alternatives: next });
                    }}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {validationError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {validationError}
          </div>
        )}

        <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStepChange('clarify')}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-xl hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Questions
            </button>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600">
              <span>Monte Carlo Runs:</span>
              <select
                value={draft.iterations}
                onChange={(e) =>
                  onChangeDraft({ ...draft, iterations: Number(e.target.value) })
                }
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-slate-900"
              >
                <option value={1000}>1,000</option>
                <option value={2000}>2,000</option>
                <option value={5000}>5,000</option>
                <option value={10000}>10,000</option>
              </select>
            </label>
          </div>

          <button
            type="submit"
            disabled={simulating}
            className="px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-xl hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            {simulating ? 'Simulating Possibilities...' : 'Run Simulation & Unlock Explorer'}
          </button>
        </div>
      </section>
    </form>
  );
};
