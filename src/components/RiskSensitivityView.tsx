import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DecisionInput, FullSimulationResult } from '../types/decision';
import { formatMoney } from '../utils/format';

interface RiskSensitivityViewProps {
  input: DecisionInput;
  result: FullSimulationResult;
  onChangeSensitivityTarget: (altId: string) => void;
}

export const RiskSensitivityView: React.FC<RiskSensitivityViewProps> = ({
  input,
  result,
  onChangeSensitivityTarget,
}) => {
  const [selectedRiskAltId, setSelectedRiskAltId] = useState<string>(
    result.alternatives[1]?.alternative.id || result.alternatives[0]?.alternative.id || ''
  );

  const tornadoData = result.sensitivity.variables.map((v) => ({
    name: v.label,
    swing: v.swingMagnitude,
    sobolST: Number((v.sobolTotalOrder * 100).toFixed(1)),
  }));

  const activeRisk =
    result.alternatives.find((a) => a.alternative.id === selectedRiskAltId)?.riskRegret ||
    result.alternatives[0]?.riskRegret;

  return (
    <div className="space-y-8">
      {/* Module 10: Sobol Sensitivity & Tornado */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Sensitivity Analysis (Saltelli/Sobol Indices & OAT Tornado)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {result.sensitivity.methodologyNote}
            </p>
          </div>
          <label className="text-xs font-medium text-slate-700 shrink-0">
            Target Alternative:
            <select
              value={result.sensitivity.targetAlternativeId}
              onChange={(e) => onChangeSensitivityTarget(e.target.value)}
              className="ml-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              {result.alternatives.map((b) => (
                <option key={b.alternative.id} value={b.alternative.id}>
                  {b.alternative.code}. {b.alternative.title}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">
          <div className="xl:col-span-6 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={tornadoData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => formatMoney(Number(v), input.currency, true)}
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={175}
                  tick={{ fontSize: 11, fill: '#0f172a' }}
                />
                <Tooltip
                  formatter={(v) => formatMoney(Number(v ?? 0), input.currency)}
                  contentStyle={{ borderRadius: '8px', fontSize: '12px' }}
                />
                <Bar
                  dataKey="swing"
                  name="Ending Savings Swing Range"
                  fill="#1d4ed8"
                  radius={[0, 4, 4, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="xl:col-span-6 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-2">Rank</th>
                  <th className="py-2 px-2">Variable</th>
                  <th className="py-2 px-2 text-right">Sobol S1</th>
                  <th className="py-2 px-2 text-right">Sobol ST</th>
                  <th className="py-2 pl-2 text-right">OAT Swing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.sensitivity.variables.map((v) => (
                  <tr key={v.variableKey} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-2 font-mono text-slate-500">#{v.rank}</td>
                    <td className="py-2.5 px-2 font-medium text-slate-900">{v.label}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                      {v.sobolFirstOrder.toFixed(3)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-blue-700">
                      {v.sobolTotalOrder.toFixed(3)}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums">
                      {formatMoney(v.swingMagnitude, input.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Module 11: Information Value Analyzer (EVPI) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Information Value Analyzer (EVPI & Validation Priority)
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-4xl">
              {result.infoValue.evpiRationale}
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-xs text-slate-500">Total EVPI Ceiling</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-blue-700">
              {formatMoney(result.infoValue.evpiAmount, input.currency)}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Priority</th>
                <th className="py-2 px-2">Uncertain Variable</th>
                <th className="py-2 px-2 text-right">Partial EVPI</th>
                <th className="py-2 px-2 text-right">Variance Share</th>
                <th className="py-2 pl-3">Recommended Pre-Commitment Validation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.infoValue.variableRankings.map((item) => (
                <tr key={item.variableKey} className="hover:bg-slate-50">
                  <td className="py-3 pr-3 font-semibold uppercase">
                    <span
                      className={
                        item.priority === 'high'
                          ? 'text-red-700'
                          : item.priority === 'medium'
                            ? 'text-amber-700'
                            : 'text-slate-600'
                      }
                    >
                      {item.priority}
                    </span>
                  </td>
                  <td className="py-3 px-2 font-medium text-slate-900">{item.label}</td>
                  <td className="py-3 px-2 text-right font-mono tabular-nums">
                    {formatMoney(item.evppiAmount, input.currency)}
                  </td>
                  <td className="py-3 px-2 text-right font-mono tabular-nums">
                    {item.uncertaintyReductionSharePct}%
                  </td>
                  <td className="py-3 pl-3 text-slate-700">
                    {item.actionableValidationStep}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Module 9: Risk, Reversibility & Minimax Regret Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Risk, Reversibility & Scenario Regret Matrix
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Every risk and reversibility metric is calculated transparently from explicit formulas—never arbitrary AI scores.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Alternative</th>
                <th className="py-2 px-2 text-right">Fin. Risk</th>
                <th className="py-2 px-2 text-right">Career Risk</th>
                <th className="py-2 px-2 text-right">Op. Risk</th>
                <th className="py-2 px-2 text-right">Reversibility</th>
                <th className="py-2 px-2 text-right">Sunk Capex</th>
                <th className="py-2 px-2 text-right">Regret (Base)</th>
                <th className="py-2 pl-2 text-right">Max Regret</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.alternatives.map((b) => {
                const r = b.riskRegret;
                const isSelected = b.alternative.id === activeRisk?.alternativeId;
                return (
                  <tr
                    key={b.alternative.id}
                    className={`hover:bg-slate-50 ${isSelected ? 'bg-blue-50/50' : ''}`}
                  >
                    <td className="py-3 pr-3 font-medium text-slate-900">
                      <button
                        type="button"
                        onClick={() => setSelectedRiskAltId(b.alternative.id)}
                        className="text-left hover:text-blue-700"
                      >
                        {r.alternativeTitle}
                      </button>
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {r.financialRiskScore}/100
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {r.careerRiskScore}/100
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {r.operationalRiskScore}/100
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold text-blue-700">
                      {r.reversibilityScore}/100
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {formatMoney(r.irreversibleCommitmentAmount, input.currency)}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {formatMoney(r.regretByScenario.base, input.currency)}
                    </td>
                    <td className="py-3 pl-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatMoney(r.maxRegret, input.currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {activeRisk && (
          <div className="pt-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="space-y-2">
              <div className="font-semibold text-slate-900">
                Formula Transparency — {activeRisk.alternativeTitle}
              </div>
              <p className="text-slate-600">
                <span className="font-medium text-slate-800">Financial Risk:</span>{' '}
                <span className="font-mono">{activeRisk.formulaExplanations.financialRisk}</span>
              </p>
              <p className="text-slate-600">
                <span className="font-medium text-slate-800">Reversibility:</span>{' '}
                <span className="font-mono">{activeRisk.formulaExplanations.reversibility}</span>
              </p>
              <p className="text-slate-600">
                <span className="font-medium text-slate-800">Regret Formula:</span>{' '}
                {activeRisk.formulaExplanations.regret}
              </p>
            </div>
            <div className="space-y-2">
              <div className="font-semibold text-slate-900">
                Recovery & Downside Mitigation Options
              </div>
              <ul className="list-disc pl-4 space-y-1 text-slate-700">
                {activeRisk.recoveryOptions.map((opt, idx) => (
                  <li key={idx}>{opt}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
