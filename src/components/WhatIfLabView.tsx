import React, { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RotateCcw, Save } from 'lucide-react';
import {
  DecisionInput,
  FullSimulationResult,
  WhatIfOverrides,
} from '../types/decision';
import { formatMoney, formatPct } from '../utils/format';

interface WhatIfLabViewProps {
  input: DecisionInput;
  baselineResult: FullSimulationResult;
  onRefreshSaved?: () => void;
}

interface ComparisonItem {
  alternativeId: string;
  title: string;
  baselineBaseSavings: number;
  modifiedBaseSavings: number;
  deltaBaseSavings: number;
  baselineP50: number;
  modifiedP50: number;
  baselineProbExhaust: number;
  modifiedProbExhaust: number;
  baselineTrajectory: { month: number; savingsBalance: number }[];
  modifiedTrajectory: { month: number; savingsBalance: number }[];
}

const DEFAULT_OVERRIDES: WhatIfOverrides = {
  id: 'custom-what-if',
  name: 'Custom Assumption Stress Test',
  revenueMultiplier: 1.0,
  operatingCostMultiplier: 1.0,
  acquisitionDelayDeltaMonths: 0,
  initialInvestmentMultiplier: 1.0,
  salaryMultiplier: 1.0,
  partTimeOverride: false,
  majorCustomerBonusMonthly: 0,
  personalExpensesMultiplier: 1.0,
};

const PRESETS: { label: string; patch: Partial<WhatIfOverrides> }[] = [
  { label: 'Revenue −20%', patch: { name: 'Revenue 20% Lower', revenueMultiplier: 0.8 } },
  { label: 'Op Cost +30%', patch: { name: 'Operating Costs +30%', operatingCostMultiplier: 1.3 } },
  {
    label: 'Acq Delay +6m',
    patch: { name: 'Customer Acquisition +6m Delay', acquisitionDelayDeltaMonths: 6 },
  },
  {
    label: 'Capex 2×',
    patch: { name: 'Initial Investment Doubles', initialInvestmentMultiplier: 2.0 },
  },
  { label: 'Salary +15%', patch: { name: 'Salary Increase +15%', salaryMultiplier: 1.15 } },
  { label: 'Force Part-Time', patch: { name: 'Start Business Part-Time', partTimeOverride: true } },
  {
    label: 'Win Anchor Client',
    patch: { name: 'Win Major Customer (+25k/mo)', majorCustomerBonusMonthly: 25000 },
  },
];

export const WhatIfLabView: React.FC<WhatIfLabViewProps> = ({
  input,
  baselineResult,
  onRefreshSaved,
}) => {
  const [overrides, setOverrides] = useState<WhatIfOverrides>(DEFAULT_OVERRIDES);
  const [selectedAltId, setSelectedAltId] = useState<string>(
    baselineResult.alternatives.find((a) => a.alternative.employmentMode !== 'keep_job')
      ?.alternative.id || baselineResult.alternatives[0]?.alternative.id || ''
  );
  const [comparisons, setComparisons] = useState<ComparisonItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const runWhatIf = async (nextOverrides: WhatIfOverrides, saveExperiment = false) => {
    setLoading(true);
    setSaveFeedback(null);
    try {
      const res = await fetch('/api/what-if', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input, overrides: nextOverrides, saveExperiment }),
      });
      const data = await res.json();
      if (res.ok) {
        setComparisons(data.comparisons || []);
        if (saveExperiment) {
          setSaveFeedback(`Saved "${nextOverrides.name}" to decision history.`);
          onRefreshSaved?.();
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runWhatIf(overrides, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input.id, baselineResult.versionId]);

  const activeComparison =
    comparisons.find((c) => c.alternativeId === selectedAltId) || comparisons[0];

  const chartSeries = activeComparison
    ? activeComparison.baselineTrajectory.map((pt, idx) => ({
        month: `M${pt.month}`,
        Baseline: pt.savingsBalance,
        Modified: activeComparison.modifiedTrajectory[idx]?.savingsBalance ?? 0,
      }))
    : [];

  const updateAndRun = (patch: Partial<WhatIfOverrides>) => {
    const next = { ...overrides, ...patch };
    setOverrides(next);
    runWhatIf(next, false);
  };

  return (
    <div className="space-y-6">
      {/* Preset Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              What-If Experimentation Lab
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Perturb revenue, costs, customer acquisition timing, or employment mode and compare directly against the baseline simulation.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => updateAndRun(DEFAULT_OVERRIDES)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Baseline
            </button>
            <button
              type="button"
              onClick={() => runWhatIf(overrides, true)}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              Save Experiment
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => updateAndRun({ ...DEFAULT_OVERRIDES, ...p.patch })}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              {p.label}
            </button>
          ))}
        </div>

        {saveFeedback && (
          <div className="text-xs text-emerald-700 font-medium">{saveFeedback}</div>
        )}
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Interactive Sliders */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <label htmlFor="wif-name" className="block text-xs font-medium text-slate-700 mb-1">
              Experiment Label
            </label>
            <input
              id="wif-name"
              type="text"
              value={overrides.name}
              onChange={(e) => setOverrides({ ...overrides, name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="sl-rev" className="font-medium text-slate-700">
                Business Revenue Multiplier
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(overrides.revenueMultiplier * 100)}%
              </span>
            </div>
            <input
              id="sl-rev"
              type="range"
              min={40}
              max={160}
              step={5}
              value={Math.round(overrides.revenueMultiplier * 100)}
              onChange={(e) =>
                updateAndRun({ revenueMultiplier: Number(e.target.value) / 100 })
              }
              className="w-full accent-blue-700"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="sl-cost" className="font-medium text-slate-700">
                Operating Cost Multiplier
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(overrides.operatingCostMultiplier * 100)}%
              </span>
            </div>
            <input
              id="sl-cost"
              type="range"
              min={60}
              max={180}
              step={5}
              value={Math.round(overrides.operatingCostMultiplier * 100)}
              onChange={(e) =>
                updateAndRun({ operatingCostMultiplier: Number(e.target.value) / 100 })
              }
              className="w-full accent-blue-700"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="sl-delay" className="font-medium text-slate-700">
                Customer Acquisition Delay Shift
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {overrides.acquisitionDelayDeltaMonths >= 0 ? '+' : ''}
                {overrides.acquisitionDelayDeltaMonths} months
              </span>
            </div>
            <input
              id="sl-delay"
              type="range"
              min={-4}
              max={12}
              step={1}
              value={overrides.acquisitionDelayDeltaMonths}
              onChange={(e) =>
                updateAndRun({ acquisitionDelayDeltaMonths: Number(e.target.value) })
              }
              className="w-full accent-blue-700"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="sl-capex" className="font-medium text-slate-700">
                Initial Investment Multiplier
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {overrides.initialInvestmentMultiplier.toFixed(1)}×
              </span>
            </div>
            <input
              id="sl-capex"
              type="range"
              min={50}
              max={250}
              step={10}
              value={Math.round(overrides.initialInvestmentMultiplier * 100)}
              onChange={(e) =>
                updateAndRun({
                  initialInvestmentMultiplier: Number(e.target.value) / 100,
                })
              }
              className="w-full accent-blue-700"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="sl-sal" className="font-medium text-slate-700">
                Salary Level Multiplier
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(overrides.salaryMultiplier * 100)}%
              </span>
            </div>
            <input
              id="sl-sal"
              type="range"
              min={80}
              max={150}
              step={5}
              value={Math.round(overrides.salaryMultiplier * 100)}
              onChange={(e) =>
                updateAndRun({ salaryMultiplier: Number(e.target.value) / 100 })
              }
              className="w-full accent-blue-700"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 pt-1">
            <input
              type="checkbox"
              checked={overrides.partTimeOverride}
              onChange={(e) => updateAndRun({ partTimeOverride: e.target.checked })}
              className="rounded border-slate-300"
            />
            <span>Force Part-Time Salary Retention (75%+) on Business Paths</span>
          </label>
        </div>

        {/* Comparison Chart & Delta Table */}
        <div className="xl:col-span-8 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Baseline vs. Modified Trajectory
                </h3>
                <p className="text-xs text-slate-500">
                  {loading ? 'Recalculating scenarios & Monte Carlo...' : overrides.name}
                </p>
              </div>
              <select
                aria-label="Alternative for What-If chart"
                value={selectedAltId}
                onChange={(e) => setSelectedAltId(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
              >
                {baselineResult.alternatives.map((a) => (
                  <option key={a.alternative.id} value={a.alternative.id}>
                    {a.alternative.code}. {a.alternative.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSeries} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    tickFormatter={(v) => formatMoney(Number(v), input.currency, true)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    width={68}
                  />
                  <Tooltip
                    formatter={(v) => formatMoney(Number(v ?? 0), input.currency)}
                    contentStyle={{ borderRadius: '8px', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="Baseline"
                    stroke="#64748b"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="Modified"
                    stroke="#1d4ed8"
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 overflow-x-auto">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Impact Delta Across All Alternatives
            </h3>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Alternative</th>
                  <th className="py-2 px-2 text-right">Baseline End</th>
                  <th className="py-2 px-2 text-right">Modified End</th>
                  <th className="py-2 px-2 text-right">Net Delta</th>
                  <th className="py-2 pl-2 text-right">Exhaust Risk Δ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparisons.map((c) => {
                  const riskDelta = c.modifiedProbExhaust - c.baselineProbExhaust;
                  return (
                    <tr key={c.alternativeId} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{c.title}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        {formatMoney(c.baselineBaseSavings, input.currency)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        {formatMoney(c.modifiedBaseSavings, input.currency)}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums font-semibold ${
                          c.deltaBaseSavings >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {c.deltaBaseSavings >= 0 ? '+' : ''}
                        {formatMoney(c.deltaBaseSavings, input.currency)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-700">
                        {formatPct(c.baselineProbExhaust)} → {formatPct(c.modifiedProbExhaust)}{' '}
                        ({riskDelta >= 0 ? '+' : ''}
                        {(riskDelta * 100).toFixed(1)}pp)
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
