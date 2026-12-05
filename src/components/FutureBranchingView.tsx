import React, { useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Edge,
  MarkerType,
  Node,
  ReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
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
import { GitBranch, Trash2 } from 'lucide-react';
import {
  DecisionInput,
  FullSimulationResult,
  FutureBranchCheckpoint,
  ScenarioName,
} from '../types/decision';
import { formatMoney } from '../utils/format';

interface FutureBranchingViewProps {
  input: DecisionInput;
  result: FullSimulationResult;
  branches: FutureBranchCheckpoint[];
  onCreateBranch: (
    parentAltId: string,
    branchAtMonth: number,
    scenarioBasis: ScenarioName
  ) => Promise<void>;
  onDeleteBranch: (branchId: string) => Promise<void>;
}

export const FutureBranchingView: React.FC<FutureBranchingViewProps> = ({
  input,
  result,
  branches,
  onCreateBranch,
  onDeleteBranch,
}) => {
  const defaultAlt =
    result.alternatives.find((a) => a.alternative.employmentMode !== 'keep_job')
      ?.alternative.id || result.alternatives[0]?.alternative.id || '';

  const [parentAltId, setParentAltId] = useState(defaultAlt);
  const [branchMonth, setBranchMonth] = useState(
    Math.min(12, Math.max(6, Math.floor(result.horizonMonths / 3)))
  );
  const [scenarioBasis, setScenarioBasis] = useState<ScenarioName>('pessimistic');
  const [creating, setCreating] = useState(false);

  const activeBranch = branches[0] || null;

  const { treeNodes, treeEdges } = useMemo(() => {
    if (!activeBranch) return { treeNodes: [] as Node[], treeEdges: [] as Edge[] };

    const rootNode: Node = {
      id: 'root',
      position: { x: 40, y: 155 },
      data: {
        label: (
          <div className="text-left space-y-1">
            <div className="text-[10px] font-medium text-slate-500 uppercase">
              Checkpoint Month {activeBranch.branchAtMonth}
            </div>
            <div className="text-xs font-semibold text-slate-900">
              {activeBranch.stateLabel}
            </div>
            <div className="text-[11px] font-mono text-slate-700">
              Savings: {formatMoney(activeBranch.initialState.savingsBalance, input.currency)}
            </div>
          </div>
        ),
      },
      style: {
        width: 260,
        backgroundColor: '#f8fafc',
        border: '1px solid #94a3b8',
        borderRadius: '10px',
        padding: '10px 12px',
      },
    };

    const childNodes: Node[] = activeBranch.branches.map((br, idx) => ({
      id: br.id,
      position: { x: 410, y: 30 + idx * 135 },
      data: {
        label: (
          <div className="text-left space-y-1">
            <div className="text-xs font-semibold text-slate-900">{br.actionLabel}</div>
            <div className="text-[11px] text-slate-600">{br.description}</div>
            <div className="text-[11px] font-mono text-blue-700 font-medium">
              Base End: {formatMoney(br.scenarios.base.endingSavings, input.currency)} · Pess:{' '}
              {formatMoney(br.scenarios.pessimistic.endingSavings, input.currency)}
            </div>
          </div>
        ),
      },
      style: {
        width: 310,
        backgroundColor:
          br.actionType === 'exit_return_to_job'
            ? '#f0fdf4'
            : br.actionType === 'restructure_cut_costs'
              ? '#eff6ff'
              : '#fffbeb',
        border: '1px solid #cbd5e1',
        borderRadius: '10px',
        padding: '10px 12px',
      },
    }));

    const edges: Edge[] = activeBranch.branches.map((br) => ({
      id: `root->${br.id}`,
      source: 'root',
      target: br.id,
      animated: true,
      style: { stroke: '#1d4ed8', strokeWidth: 2 },
      markerEnd: { type: MarkerType.ArrowClosed, color: '#1d4ed8' },
    }));

    return { treeNodes: [rootNode, ...childNodes], treeEdges: edges };
  }, [activeBranch, input.currency]);

  const branchChartData = useMemo(() => {
    if (!activeBranch) return [];
    const parentBundle = result.alternatives.find(
      (a) => a.alternative.id === activeBranch.parentAlternativeId
    );
    const parentTraj =
      parentBundle?.scenarios.pessimistic.trajectory.filter(
        (p) => p.month <= activeBranch.branchAtMonth
      ) || [];

    const prePoints = parentTraj.map((pt) => ({
      month: `M${pt.month}`,
      Continue: pt.savingsBalance,
      Restructure: pt.savingsBalance,
      ExitToJob: pt.savingsBalance,
    }));

    const continueTraj = activeBranch.branches[0]?.scenarios.base.trajectory || [];
    const restructureTraj = activeBranch.branches[1]?.scenarios.base.trajectory || [];
    const exitTraj = activeBranch.branches[2]?.scenarios.base.trajectory || [];

    const postPoints = continueTraj.map((pt, idx) => ({
      month: `M${pt.month}`,
      Continue: pt.savingsBalance,
      Restructure: restructureTraj[idx]?.savingsBalance ?? 0,
      ExitToJob: exitTraj[idx]?.savingsBalance ?? 0,
    }));

    return [...prePoints, ...postPoints];
  }, [activeBranch, result]);

  const handleCreate = async () => {
    setCreating(true);
    try {
      await onCreateBranch(parentAltId, branchMonth, scenarioBasis);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Checkpoint Generator Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Dynamic Future Branching & Decision Tree
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Step into any future simulated checkpoint (for example, Month 12 under struggling conditions) and branch into new recovery or pivot decisions while preserving the original baseline.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <label htmlFor="br-alt" className="block text-xs font-medium text-slate-700 mb-1">
              Parent Alternative
            </label>
            <select
              id="br-alt"
              value={parentAltId}
              onChange={(e) => setParentAltId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {result.alternatives.map((b) => (
                <option key={b.alternative.id} value={b.alternative.id}>
                  {b.alternative.code}. {b.alternative.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="br-month" className="block text-xs font-medium text-slate-700 mb-1">
              Decision Checkpoint Month
            </label>
            <select
              id="br-month"
              value={branchMonth}
              onChange={(e) => setBranchMonth(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
            >
              {[6, 9, 12, 18, 24]
                .filter((m) => m < result.horizonMonths - 2)
                .map((m) => (
                  <option key={m} value={m}>
                    Month {m}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label htmlFor="br-sc" className="block text-xs font-medium text-slate-700 mb-1">
              Simulated Future State at Checkpoint
            </label>
            <select
              id="br-sc"
              value={scenarioBasis}
              onChange={(e) => setScenarioBasis(e.target.value as ScenarioName)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="pessimistic">Struggling (Pessimistic State)</option>
              <option value="base">Central (Base State)</option>
              <option value="optimistic">Favorable (Optimistic State)</option>
            </select>
          </div>

          <button
            type="button"
            disabled={creating}
            onClick={handleCreate}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap inline-flex items-center justify-center gap-2"
          >
            <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
            {creating ? 'Branching...' : 'Simulate Future Branch'}
          </button>
        </div>
      </section>

      {!activeBranch ? (
        <section className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <div className="text-sm font-semibold text-slate-900">
            No Future Branch Checkpoints Created Yet
          </div>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            Select a parent alternative and checkpoint month above (for example, Month 12 struggling business state) and click Simulate Future Branch to compare continuing, restructuring, or exiting.
          </p>
        </section>
      ) : (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-900">
                Interactive Branch Decision Tree — {activeBranch.stateLabel}
              </div>
              <button
                type="button"
                aria-label="Delete active branch"
                onClick={() => onDeleteBranch(activeBranch.id)}
                className="text-xs text-slate-500 hover:text-red-600 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Remove
              </button>
            </div>
            <div style={{ height: 430 }} data-testid="branch-tree-canvas">
              <ReactFlow nodes={treeNodes} edges={treeEdges} fitView>
                <Background color="#e2e8f0" gap={18} />
                <Controls />
              </ReactFlow>
            </div>
          </div>

          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Post-Checkpoint Recovery Trajectories (Base Continuation)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Savings path before and after branching at Month {activeBranch.branchAtMonth}.
              </p>
            </div>

            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={branchChartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis
                    tickFormatter={(v) => formatMoney(Number(v), input.currency, true)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    width={64}
                  />
                  <Tooltip
                    formatter={(v) => formatMoney(Number(v ?? 0), input.currency)}
                    contentStyle={{ borderRadius: '8px', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line
                    type="monotone"
                    dataKey="Continue"
                    name="Continue Operating"
                    stroke="#d97706"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="Restructure"
                    name="Restructure (-35% Cost)"
                    stroke="#1d4ed8"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="ExitToJob"
                    name="Close & Return to Job"
                    stroke="#16a34a"
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
