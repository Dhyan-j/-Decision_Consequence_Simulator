import React, { useState } from 'react';
import { Download, History, Trash2 } from 'lucide-react';
import {
  AIExplanationPayload,
  DecisionInput,
  FullSimulationResult,
  FutureBranchCheckpoint,
  SourceClassification,
} from '../types/decision';
import { exportSimulationPdf, formatSourceLabel } from '../utils/format';

export interface DecisionListSummary {
  id: string;
  title: string;
  currency: string;
  locationContext: string;
  timeHorizonMonths: number;
  alternativesCount: number;
  missingEssentialCount: number;
  updatedAt: string;
}

interface EvidenceAndDecisionsViewProps {
  mode: 'evidence' | 'decisions' | 'reports';
  input: DecisionInput;
  result: FullSimulationResult;
  explanation: AIExplanationPayload | null;
  branches: FutureBranchCheckpoint[];
  decisionsList: DecisionListSummary[];
  versions: { versionId: string; seed: number; iterations: number; createdAt: string }[];
  onLoadDecision: (id: string) => Promise<void>;
  onDeleteDecision: (id: string) => Promise<void>;
  onLoadVersion: (versionId: string) => Promise<void>;
}

export const EvidenceAndDecisionsView: React.FC<EvidenceAndDecisionsViewProps> = ({
  mode,
  input,
  result,
  explanation,
  branches,
  decisionsList,
  versions,
  onLoadDecision,
  onDeleteDecision,
  onLoadVersion,
}) => {
  const [sourceFilter, setSourceFilter] = useState<'all' | SourceClassification>('all');

  if (mode === 'evidence') {
    const filteredEvidence = input.evidenceRegister.filter(
      (e) => sourceFilter === 'all' || e.sourceClassification === sourceFilter
    );

    return (
      <div className="space-y-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Evidence & Assumption Register
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Strict provenance tracking separating confirmed user facts from illustrative assumptions and calculated outputs.
              </p>
            </div>
            <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                ['all', 'user_fact', 'user_estimate', 'illustrative_assumption', 'ai_hypothesis'] as const
              ).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setSourceFilter(f)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    sourceFilter === f
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f === 'all' ? 'All Sources' : formatSourceLabel(f)}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-3">Variable</th>
                  <th className="py-2.5 px-2">Value</th>
                  <th className="py-2.5 px-2">Classification</th>
                  <th className="py-2.5 px-2">Uncertainty Range</th>
                  <th className="py-2.5 pl-2">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEvidence.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3 font-medium text-slate-900">{item.label}</td>
                    <td className="py-3 px-2 font-mono tabular-nums text-slate-900">
                      {typeof item.value === 'number'
                        ? item.value.toLocaleString()
                        : item.value}{' '}
                      <span className="text-slate-500">{item.unit}</span>
                    </td>
                    <td className="py-3 px-2">
                      <span
                        className={`font-medium ${
                          item.sourceClassification === 'user_fact'
                            ? 'text-emerald-700'
                            : item.sourceClassification === 'illustrative_assumption'
                              ? 'text-amber-700'
                              : 'text-blue-700'
                        }`}
                      >
                        {formatSourceLabel(item.sourceClassification)}
                      </span>
                    </td>
                    <td className="py-3 px-2 font-mono text-slate-600">
                      {item.uncertaintyRange || 'Point input'}
                    </td>
                    <td className="py-3 pl-2 text-slate-600">{item.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  if (mode === 'decisions') {
    return (
      <div className="space-y-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Saved Decisions ({decisionsList.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Switch between saved decision workspaces stored in SQLite or remove custom cases.
            </p>
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {decisionsList.map((d) => {
              const isActive = d.id === input.id;
              return (
                <div
                  key={d.id}
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isActive ? 'bg-blue-50/40' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-slate-900">
                      {d.title}{' '}
                      {isActive && (
                        <span className="text-xs font-medium text-blue-700 ml-1">
                          (Active Workspace)
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap gap-2">
                      <span>{d.locationContext}</span>
                      <span aria-hidden="true">·</span>
                      <span>{d.currency}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{d.timeHorizonMonths}m</span>
                      <span aria-hidden="true">·</span>
                      <span>{d.alternativesCount} alternatives</span>
                      <span aria-hidden="true">·</span>
                      <span>Updated {new Date(d.updatedAt).toLocaleString()}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => onLoadDecision(d.id)}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                      >
                        Open Decision
                      </button>
                    )}
                    {decisionsList.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Delete ${d.title}`}
                        onClick={() => onDeleteDecision(d.id)}
                        className="p-2 text-slate-400 hover:text-red-600 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Version Reproducibility History */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-600" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-900">
              Reproducible Simulation Versions (Active Decision)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Version ID</th>
                  <th className="py-2 px-2">Seed</th>
                  <th className="py-2 px-2">Monte Carlo Runs</th>
                  <th className="py-2 px-2">Timestamp</th>
                  <th className="py-2 pl-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {versions.map((v) => (
                  <tr key={v.versionId} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-mono text-slate-900">{v.versionId}</td>
                    <td className="py-2.5 px-2 font-mono">{v.seed}</td>
                    <td className="py-2.5 px-2 font-mono">{v.iterations.toLocaleString()}</td>
                    <td className="py-2.5 px-2 text-slate-600">
                      {new Date(v.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => onLoadVersion(v.versionId)}
                        className="text-blue-700 hover:underline font-medium"
                      >
                        {v.versionId === result.versionId ? 'Loaded' : 'Restore Snapshot'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // Reports & Architecture Documentation Mode
  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-lg font-semibold text-slate-900">
            Comprehensive Simulation Report Export (PDF)
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Exports your original decision, confirmed vs. missing inputs, alternative parameters, 3-scenario projections, Monte Carlo percentile statistics, Sobol sensitivity drivers, EVPI rankings, dynamic branches, and model limitations.
          </p>
        </div>
        <button
          type="button"
          onClick={() => exportSimulationPdf(input, result, explanation, branches)}
          className="px-5 py-2.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Download Full PDF Report
        </button>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-slate-900">
          Modular Simulation Engine Architecture & Methodology
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700">
          <div className="p-4 border border-slate-200 rounded-lg space-y-1.5">
            <div className="font-semibold text-slate-900">
              1. Stochastic & Monte Carlo Core
            </div>
            <p>
              Reproducible Mulberry32 PRNG (`seed={result.seed}`) sampling PERT-Beta and Normal distributions across {result.iterations.toLocaleString()} iterations for revenue, operating burn, acquisition delay, and expense shocks.
            </p>
          </div>
          <div className="p-4 border border-slate-200 rounded-lg space-y-1.5">
            <div className="font-semibold text-slate-900">
              2. Discrete-Time Cash Flow & Branching Engine
            </div>
            <p>
              Monthly ledger tracking salary continuity, logistic customer acquisition ramps, transition delays, time-boxed exit rules, and Month-k future branch restarts.
            </p>
          </div>
          <div className="p-4 border border-slate-200 rounded-lg space-y-1.5">
            <div className="font-semibold text-slate-900">
              3. Saltelli/Sobol Sensitivity & EVPI
            </div>
            <p>
              Variance-based First-Order (S1) and Total-Order (ST) sensitivity decomposition paired with Expected Value of Perfect Information (EVPI) over shared uncertainty draws.
            </p>
          </div>
          <div className="p-4 border border-slate-200 rounded-lg space-y-1.5">
            <div className="font-semibold text-slate-900">
              4. Causal Dependency DAG & AI Grounding
            </div>
            <p>
              Explicitly separates calculated accounting mechanics from causal hypotheses. Gemini 4 Hydrogen parses natural language and explains computed results without fabricating forecasts.
            </p>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200">
          <div className="text-xs font-semibold text-slate-900 mb-2">
            Explicit Model Limitations
          </div>
          <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600">
            {result.modelLimitations.map((lim, i) => (
              <li key={i}>{lim}</li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
};
