import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  GitFork,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AIExplanationPayload,
  DecisionInput,
  FullSimulationResult,
} from '../types/decision';
import { estimateDecisionImportance } from '../engine/importance';
import { formatMoney, formatPct } from '../utils/format';

interface OverviewDashboardProps {
  input: DecisionInput;
  result: FullSimulationResult;
  explanation: AIExplanationPayload | null;
  explaining: boolean;
  explainError: string | null;
  onGenerateExplanation: () => void;
  onNavigate: (tab: string) => void;
  onSelectAlternative: (altId: string) => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  input,
  result,
  explanation,
  explaining,
  explainError,
  onGenerateExplanation,
  onNavigate,
  onSelectAlternative,
}) => {
  const unresolvedMissing = input.missingInfo.filter(
    (m) => m.status !== 'user_provided'
  );
  const essentialMissing = unresolvedMissing.filter((m) => m.tier === 'essential');

  const bestEvBundle =
    result.alternatives.find((a) => a.alternative.id === result.highestExpectedValueId) ||
    result.alternatives[0];
  const minimaxBundle =
    result.alternatives.find((a) => a.alternative.id === result.minimaxRegretWinnerId) ||
    result.alternatives[0];
  const mostReversible = [...result.alternatives].sort(
    (a, b) => b.riskRegret.reversibilityScore - a.riskRegret.reversibilityScore
  )[0];
  const importance = estimateDecisionImportance(
    input,
    result.alternatives.map((bundle) => bundle.consequenceGraph)
  );

  const chartData = result.alternatives.map((b) => ({
    name: `Path ${b.alternative.code}`,
    fullTitle: `${b.alternative.code}. ${b.alternative.title}`,
    Optimistic: b.scenarios.optimistic.endingSavings,
    Base: b.scenarios.base.endingSavings,
    Pessimistic: b.scenarios.pessimistic.endingSavings,
  }));

  return (
    <div className="space-y-8">
      {/* Decision Context Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{input.locationContext}</span>
              <span aria-hidden="true">·</span>
              <span>{input.currency}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{input.timeHorizonMonths}-month horizon</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{input.riskTolerance} risk tolerance</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Seed {result.seed} ({result.iterations.toLocaleString()} runs)
              </span>
            </div>
            <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
              {input.title}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">{input.rawPrompt}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('flowchart')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
            >
              <GitFork className="w-3.5 h-3.5" aria-hidden="true" />
              Possibilities Flowchart
            </button>
            <button
              type="button"
              onClick={() => onNavigate('new')}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
            >
              Edit Inputs & Missing Data
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Missing Information / Illustrative Assumption Disclosure */}
        {unresolvedMissing.length > 0 && (
          <div className="mt-5 pt-5 border-t border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="text-xs text-slate-700 leading-relaxed">
                <span className="font-semibold text-amber-800">
                  Illustrative Assumptions Active ({unresolvedMissing.length} missing fields,{' '}
                  {essentialMissing.length} essential):
                </span>{' '}
                Only explicitly confirmed inputs are treated as facts. All missing figures (e.g.,{' '}
                {essentialMissing
                  .slice(0, 3)
                  .map((m) => m.label)
                  .join(', ')}
                ) use clearly labeled hypothetical values—not real-world forecasts.
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('new')}
              className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-4 whitespace-nowrap shrink-0 self-start md:self-center"
            >
              Provide Real Figures
            </button>
          </div>
        )}
      </section>

      {/* Decision KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Highest Monte Carlo Mean
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatMoney(bestEvBundle?.monteCarlo.meanEndingSavings ?? 0, input.currency)}
          </div>
          <div className="mt-1.5 text-xs text-slate-600 truncate">
            {bestEvBundle?.alternative.code}. {bestEvBundle?.alternative.title}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Lowest Max Regret (Minimax)
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatMoney(minimaxBundle?.riskRegret.maxRegret ?? 0, input.currency)}
          </div>
          <div className="mt-1.5 text-xs text-slate-600 truncate">
            {minimaxBundle?.alternative.code}. {minimaxBundle?.alternative.title}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Highest Reversibility Score
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {mostReversible?.riskRegret.reversibilityScore ?? 0}/100
          </div>
          <div className="mt-1.5 text-xs text-slate-600 truncate">
            {mostReversible?.alternative.code}. {mostReversible?.alternative.title}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Information Value (EVPI)
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatMoney(result.infoValue.evpiAmount, input.currency)}
          </div>
          <div className="mt-1.5 text-xs text-slate-600 truncate">
            Top driver: {result.sensitivity.variables[0]?.label || 'Revenue'}
          </div>
        </div>

        <div
          className="bg-white border border-slate-200 rounded-xl p-5"
          title="Equal-weighted estimate from nonfinancial consequence-domain breadth, longest lock-in relative to the analysis horizon, and horizon length relative to 60 months. Informational only."
        >
          <div className="text-xs font-medium text-slate-500">Importance Indicator</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {importance.score}/100
          </div>
          <div className="mt-1.5 text-xs text-slate-600">
            {importance.affectedDomains}/5 domains · lock-in {importance.irreversibilityPct}% · duration{' '}
            {importance.durationPct}%
          </div>
          <div className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Transparent heuristic; does not affect calculations or rankings.
          </div>
        </div>
      </section>

      {bestEvBundle && (
        <section className="flex flex-col gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                Highest expected-value option
              </div>
              <h3 className="mt-1 text-base font-semibold text-slate-900">
                {bestEvBundle.alternative.code}. {bestEvBundle.alternative.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-700">
                This option has the highest Monte Carlo mean ending savings. It is a financial-model
                recommendation, not a substitute for your personal priorities.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onSelectAlternative(bestEvBundle.alternative.id);
              onNavigate('simulator');
            }}
            className="shrink-0 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100"
          >
            Inspect recommended option
          </button>
        </section>
      )}

      {/* Scenario Comparison Chart & Alternative Matrix */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Ending Savings Across 3 Scenarios
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {result.horizonMonths}-month cumulative liquid position under Optimistic, Base, and Pessimistic assumptions
              </p>
            </div>
          </div>
          <div className="flex-1 min-h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#475569' }}
                  interval={0}
                  height={34}
                />
                <YAxis
                  tickFormatter={(v) => formatMoney(Number(v), input.currency, true)}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  width={68}
                />
                <Tooltip
                  labelFormatter={(_label, payload) =>
                    (payload?.[0]?.payload as { fullTitle?: string } | undefined)?.fullTitle ||
                    String(_label ?? '')
                  }
                  formatter={(value) => formatMoney(Number(value ?? 0), input.currency)}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Optimistic" fill="#16a34a" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Base" fill="#1d4ed8" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Pessimistic" fill="#dc2626" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 overflow-hidden">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Alternative Simulation Comparison
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Select any row to inspect monthly cash flows, Monte Carlo fan chart, and causal consequences
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('simulator')}
              className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0"
            >
              Open Full Simulator →
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-3">Alternative</th>
                  <th className="py-2.5 px-2 text-right">Base End</th>
                  <th className="py-2.5 px-2 text-right">MC P10–P90</th>
                  <th className="py-2.5 px-2 text-right">Exhaust Risk</th>
                  <th className="py-2.5 px-2 text-right">Reversibility</th>
                  <th className="py-2.5 pl-2 text-right">Max Regret</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {result.alternatives.map((b) => {
                  const exhaustHigh = b.monteCarlo.probExhaustSavings > 0.25;
                  return (
                    <tr
                      key={b.alternative.id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-3 pr-3 font-medium text-slate-900">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectAlternative(b.alternative.id);
                            onNavigate('simulator');
                          }}
                          className="text-left hover:text-blue-700 focus-visible:outline-none focus-visible:underline"
                        >
                          {b.alternative.code}. {b.alternative.title}
                        </button>
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatMoney(b.scenarios.base.endingSavings, input.currency)}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatMoney(b.monteCarlo.p10EndingSavings, input.currency, true)} –{' '}
                        {formatMoney(b.monteCarlo.p90EndingSavings, input.currency, true)}
                      </td>
                      <td
                        className={`py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap ${
                          exhaustHigh ? 'text-red-700 font-semibold' : 'text-slate-700'
                        }`}
                      >
                        {formatPct(b.monteCarlo.probExhaustSavings)}
                        {exhaustHigh ? ' (High)' : ''}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {b.riskRegret.reversibilityScore}/100
                      </td>
                      <td className="py-3 pl-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatMoney(b.riskRegret.maxRegret, input.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* AI Grounded Explanation Engine (Module 13) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              AI Analytical Synthesis (Grounded in Engine Outputs)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Explains computed trade-offs, uncertainty ranges, and validation priorities without recommending a single choice or inventing numbers.
            </p>
          </div>
          <button
            type="button"
            disabled={explaining}
            onClick={onGenerateExplanation}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${explaining ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {explaining
              ? 'Synthesizing Engine Results...'
              : explanation
                ? 'Refresh AI Synthesis'
                : 'Generate AI Synthesis'}
          </button>
        </div>

        {explainError && (
          <div className="mt-4 p-4 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-semibold">AI Synthesis Error:</span> {explainError}
            </div>
          </div>
        )}

        {!explanation && !explaining && !explainError && (
          <div className="mt-4 py-6 text-center text-sm text-slate-600">
            Click <span className="font-medium text-slate-900">Generate AI Synthesis</span> to have the AI explain these exact Monte Carlo, Sobol sensitivity, and Minimax Regret outputs in plain language.
          </div>
        )}

        {explanation && (
          <div className="mt-5 space-y-5">
            <div className="text-sm text-slate-800 leading-relaxed">
              {explanation.executiveSummary}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-xs font-semibold text-slate-900 mb-1.5">
                  Uncertainty & Assumption Guidance
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {explanation.uncertaintyGuidance}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-xs font-semibold text-slate-900 mb-1.5">
                  Highest-Value Validation Priorities
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {explanation.validationPriorities}
                </p>
              </div>
            </div>

            {explanation.alternativeComparisons?.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {explanation.alternativeComparisons.map((item) => (
                  <div
                    key={item.alternativeId || item.title}
                    className="p-4 rounded-lg border border-slate-200 bg-white space-y-2"
                  >
                    <div className="text-xs font-semibold text-slate-900">
                      {item.title}
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {item.keyTakeaway}
                    </p>
                    <p className="text-xs text-amber-800 leading-relaxed">
                      <span className="font-medium">Hidden risk:</span> {item.hiddenRisks}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="text-xs text-slate-500 flex items-center gap-2 pt-2 border-t border-slate-100">
              <CheckCircle2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>{explanation.disclaimer}</span>
            </div>
          </div>
        )}
      </section>

      {/* Quick Navigation Strip to Deep Modules */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('consequences')}
          className="text-left p-5 bg-white border border-slate-200 rounded-xl hover:border-blue-300 transition-colors"
        >
          <div className="text-sm font-semibold text-slate-900">
            Causal Consequence Map
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Inspect direct, indirect, and second-order causal chains and failure triggers.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('branches')}
          className="text-left p-5 bg-white border border-slate-200 rounded-xl hover:border-blue-300 transition-colors"
        >
          <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-blue-700" aria-hidden="true" />
            Dynamic Future Branching
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Jump to Month 12 under a struggling scenario and branch into pivot, restructure, or exit paths.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('risk')}
          className="text-left p-5 bg-white border border-slate-200 rounded-xl hover:border-blue-300 transition-colors"
        >
          <div className="text-sm font-semibold text-slate-900">
            Sobol Sensitivity & EVPI
          </div>
          <p className="mt-1 text-xs text-slate-600">
            See which variables drive outcome variance and which missing data is worth validating first.
          </p>
        </button>
      </section>
    </div>
  );
};
