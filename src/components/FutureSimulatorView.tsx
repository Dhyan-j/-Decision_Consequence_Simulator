import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DecisionInput,
  FullSimulationResult,
  ScenarioName,
} from '../types/decision';
import { formatMoney, formatPct } from '../utils/format';

interface FutureSimulatorViewProps {
  input: DecisionInput;
  result: FullSimulationResult;
  selectedAltId: string;
  onSelectAltId: (id: string) => void;
}

export const FutureSimulatorView: React.FC<FutureSimulatorViewProps> = ({
  input,
  result,
  selectedAltId,
  onSelectAltId,
}) => {
  const [scenarioKey, setScenarioKey] = useState<string>('base');
  const [horizonView, setHorizonView] = useState<number>(result.horizonMonths);

  const bundle =
    result.alternatives.find((a) => a.alternative.id === selectedAltId) ||
    result.alternatives[0];

  const customList = bundle.customOutcomes || [];
  const activeCustom = customList.find((c) => c.scenarioId === scenarioKey) || null;
  const activeCoreKey: ScenarioName =
    scenarioKey === 'optimistic' || scenarioKey === 'pessimistic' ? scenarioKey : 'base';

  const activeOutcome = activeCustom
    ? activeCustom.outcome
    : bundle.scenarios[activeCoreKey];
  const activeScenarioLabel = activeCustom ? activeCustom.scenarioName : activeCoreKey;

  const effectiveHorizon = Math.min(horizonView, result.horizonMonths);

  const scenarioData = useMemo(() => {
    const opt = bundle.scenarios.optimistic.trajectory;
    const base = bundle.scenarios.base.trajectory;
    const pess = bundle.scenarios.pessimistic.trajectory;

    return base.slice(0, effectiveHorizon).map((pt, i) => ({
      month: `M${pt.month}`,
      monthNum: pt.month,
      Optimistic: opt[i]?.savingsBalance ?? 0,
      Base: pt.savingsBalance,
      Pessimistic: pess[i]?.savingsBalance ?? 0,
      Custom: activeCustom ? activeCustom.outcome.trajectory[i]?.savingsBalance ?? 0 : undefined,
      netCashFlow: activeOutcome.trajectory[i]?.netCashFlow ?? 0,
      businessRevenue: activeOutcome.trajectory[i]?.businessRevenue ?? 0,
      salaryIncome: activeOutcome.trajectory[i]?.salaryIncome ?? 0,
      totalOutflow:
        (activeOutcome.trajectory[i]?.operatingCost ?? 0) +
        (activeOutcome.trajectory[i]?.personalExpenses ?? 0) +
        (activeOutcome.trajectory[i]?.emiAndInsurance ?? 0),
    }));
  }, [bundle, activeCustom, activeOutcome, effectiveHorizon]);

  const fanChartData = useMemo(() => {
    return bundle.monteCarlo.fanChart.slice(0, effectiveHorizon).map((pt) => ({
      month: `M${pt.month}`,
      p10: pt.p10,
      p25: pt.p25,
      p50: pt.p50,
      p75: pt.p75,
      p90: pt.p90,
      bandOuter: [pt.p10, pt.p90],
      bandInner: [pt.p25, pt.p75],
    }));
  }, [bundle, effectiveHorizon]);

  const milestones = activeOutcome.trajectory
    .filter((pt) => pt.month <= effectiveHorizon && pt.milestone !== null)
    .map((pt) => ({ month: pt.month, text: pt.milestone! }));

  const horizonOptions = [3, 6, 12, 24, 36, 60].filter(
    (h) => h <= result.horizonMonths
  );
  if (!horizonOptions.includes(result.horizonMonths)) {
    horizonOptions.push(result.horizonMonths);
  }

  return (
    <div className="space-y-6">
      {/* Controls Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-slate-600">
            Alternative:
            <select
              value={bundle.alternative.id}
              onChange={(e) => onSelectAltId(e.target.value)}
              className="ml-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-900"
            >
              {result.alternatives.map((b) => (
                <option key={b.alternative.id} value={b.alternative.id}>
                  {b.alternative.code}. {b.alternative.title}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['optimistic', 'base', 'pessimistic'] as ScenarioName[]).map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setScenarioKey(sc)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                  scenarioKey === sc
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sc}
              </button>
            ))}
            {customList.map((cs) => (
              <button
                key={cs.scenarioId}
                type="button"
                onClick={() => setScenarioKey(cs.scenarioId)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  scenarioKey === cs.scenarioId
                    ? 'bg-white text-blue-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cs.scenarioName.split('(')[0].trim()}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">View Horizon:</span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {horizonOptions.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHorizonView(h)}
                className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  effectiveHorizon === h
                    ? 'bg-white text-slate-900 shadow-sm font-medium'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {h}m
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Scenario KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 truncate">
            Ending Savings ({activeScenarioLabel})
          </div>
          <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {formatMoney(
              activeOutcome.trajectory[effectiveHorizon - 1]?.savingsBalance ??
                activeOutcome.endingSavings,
              input.currency
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Monte Carlo Median (P50)</div>
          <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {formatMoney(bundle.monteCarlo.p50EndingSavings, input.currency)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">P10–P90 Uncertainty Band</div>
          <div className="mt-1.5 text-sm font-semibold font-mono tabular-nums text-slate-900">
            {formatMoney(bundle.monteCarlo.p10EndingSavings, input.currency, true)} to{' '}
            {formatMoney(bundle.monteCarlo.p90EndingSavings, input.currency, true)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Cash-Flow Shortfall Risk</div>
          <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-amber-700">
            {formatPct(bundle.monteCarlo.probCashFlowShortfall)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Savings Exhaustion Risk</div>
          <div
            className={`mt-1.5 text-xl font-semibold font-mono tabular-nums ${
              bundle.monteCarlo.probExhaustSavings > 0.2
                ? 'text-red-700'
                : 'text-emerald-700'
            }`}
          >
            {formatPct(bundle.monteCarlo.probExhaustSavings)}
          </div>
        </div>
      </section>

      {/* Main Charts Row */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* 3-Scenario Savings & Runway Trajectory */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900">
            Multi-Scenario Savings Trajectory (Optimistic / Base / Pessimistic)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Liquid cash reserves over {effectiveHorizon} months under explicit scenario assumptions.
          </p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={scenarioData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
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
                <Area
                  type="monotone"
                  dataKey="Optimistic"
                  stroke="#16a34a"
                  fill="#dcfce7"
                  fillOpacity={0.35}
                  strokeWidth={2}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="Base"
                  stroke="#1d4ed8"
                  fill="#dbeafe"
                  fillOpacity={0.45}
                  strokeWidth={2.5}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="Pessimistic"
                  stroke="#dc2626"
                  fill="#fee2e2"
                  fillOpacity={0.35}
                  strokeWidth={2}
                  isAnimationActive={false}
                />
                {activeCustom && (
                  <Area
                    type="monotone"
                    dataKey="Custom"
                    name={activeCustom.scenarioName}
                    stroke="#ca8a04"
                    fill="#fef08a"
                    fillOpacity={0.25}
                    strokeWidth={2.5}
                    isAnimationActive={false}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Monthly Cash Flow Decomposition */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900">
            Monthly Income vs. Total Burn ({activeScenarioLabel})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Salary + Business Revenue stacked against Operating, Personal, and EMI outflows.
          </p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={scenarioData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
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
                <Bar dataKey="salaryIncome" name="Salary" stackId="inc" fill="#64748b" isAnimationActive={false} />
                <Bar
                  dataKey="businessRevenue"
                  name="Business Revenue"
                  stackId="inc"
                  fill="#1d4ed8"
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="totalOutflow"
                  name="Total Monthly Burn"
                  stroke="#dc2626"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Monte Carlo Section */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900">
            Monte Carlo Percentile Fan Chart (P10 / P50 / P90)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            {bundle.monteCarlo.assumptionNotice}
          </p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={fanChartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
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
                <Area
                  type="monotone"
                  dataKey="p90"
                  name="90th Percentile"
                  stroke="#16a34a"
                  fill="#bbf7d0"
                  fillOpacity={0.25}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="p50"
                  name="Median (P50)"
                  stroke="#1d4ed8"
                  fill="#bfdbfe"
                  fillOpacity={0.35}
                  strokeWidth={2.5}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="p10"
                  name="10th Percentile"
                  stroke="#dc2626"
                  fill="#fecaca"
                  fillOpacity={0.25}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900">
            Ending Savings Probability Distribution ({bundle.monteCarlo.iterations.toLocaleString()} Runs)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            10% Downside CVaR (Expected Shortfall Tail Mean):{' '}
            <span className="font-mono font-semibold text-slate-900">
              {formatMoney(bundle.monteCarlo.cvar10EndingSavings, input.currency)}
            </span>
          </p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={bundle.monteCarlo.histogram}
                margin={{ top: 8, right: 12, left: 4, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="rangeLabel" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  width={42}
                />
                <Tooltip
                  formatter={(v) => `${Number(v ?? 0)}% of runs`}
                  contentStyle={{ borderRadius: '8px', fontSize: '12px' }}
                />
                <Bar
                  dataKey="frequencyPct"
                  name="Share of Simulated Runs"
                  fill="#1d4ed8"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Milestones & Ledger */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Simulated Milestones & Monthly Projection Ledger ({activeScenarioLabel})
          </h3>
          <span className="text-xs text-slate-500">
            Break-even month:{' '}
            <strong className="font-mono text-slate-900">
              {activeOutcome.breakEvenMonth ? `Month ${activeOutcome.breakEvenMonth}` : 'Not reached'}
            </strong>
          </span>
        </div>

        {milestones.length > 0 && (
          <div className="flex flex-wrap gap-4 text-xs text-slate-700 pb-3 border-b border-slate-100">
            {milestones.map((m) => (
              <div key={`${m.month}-${m.text}`}>
                <span className="font-mono font-semibold text-blue-700">M{m.month}:</span>{' '}
                {m.text}
              </div>
            ))}
          </div>
        )}

        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-white border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 pr-3">Month</th>
                <th className="py-2 px-2 text-right">Salary</th>
                <th className="py-2 px-2 text-right">Biz Rev</th>
                <th className="py-2 px-2 text-right">Op Cost</th>
                <th className="py-2 px-2 text-right">Personal + EMI</th>
                <th className="py-2 px-2 text-right">Net Cash Flow</th>
                <th className="py-2 px-2 text-right">Savings Balance</th>
                <th className="py-2 pl-2 text-right">Runway</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {activeOutcome.trajectory.slice(0, effectiveHorizon).map((pt) => (
                <tr key={pt.month} className="hover:bg-slate-50">
                  <td className="py-2 pr-3 font-semibold text-slate-800">M{pt.month}</td>
                  <td className="py-2 px-2 text-right">
                    {formatMoney(pt.salaryIncome, input.currency)}
                  </td>
                  <td className="py-2 px-2 text-right">
                    {formatMoney(pt.businessRevenue, input.currency)}
                  </td>
                  <td className="py-2 px-2 text-right">
                    {formatMoney(pt.operatingCost + pt.capexOutflow, input.currency)}
                  </td>
                  <td className="py-2 px-2 text-right">
                    {formatMoney(pt.personalExpenses + pt.emiAndInsurance, input.currency)}
                  </td>
                  <td
                    className={`py-2 px-2 text-right font-semibold ${
                      pt.netCashFlow >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(pt.netCashFlow, input.currency)}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900">
                    {formatMoney(pt.savingsBalance, input.currency)}
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-600">
                    {pt.runwayMonths >= 99 ? '∞' : `${pt.runwayMonths}m`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
