import React, { useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Edge,
  MarkerType,
  MiniMap,
  Node,
  ReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  GitFork,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CustomScenarioSpec,
  DecisionInput,
  FullSimulationResult,
  ScenarioName,
  ScenarioTone,
} from '../types/decision';
import { formatMoney, formatPct } from '../utils/format';

interface PossibilitiesFlowchartViewProps {
  input: DecisionInput;
  result: FullSimulationResult;
  onScenarioExecuted: (updatedInput: DecisionInput, updatedResult: FullSimulationResult) => void;
}

interface InspectedPath {
  alternativeId: string;
  alternativeTitle: string;
  scenarioKey: string;
  scenarioName: string;
  tone: string;
  endingSavings: number;
  netDelta: number;
  breakEvenMonth: number | null;
  monthExhausted: number | null;
  directRipple: string;
  secondOrderRipple: string;
  wellbeingNote: string;
  isCustom: boolean;
}

const SCENARIO_SPARKS: { label: string; prompt: string; tone: ScenarioTone }[] = [
  {
    label: 'Viral Meme Boom (Playful)',
    prompt:
      'A funny behind-the-scenes clip goes viral in Month 4, surging revenue 1.8x while raising fulfillment costs 35% and bringing a ₹40,000 bonus sponsorship.',
    tone: 'playful',
  },
  {
    label: 'Adopt Rescue Husky (Playful)',
    prompt:
      'I adopt an energetic rescue dog in Month 2, increasing personal living expenses 15% and costing ₹18,000 upfront in Month 2, while reducing daily stress.',
    tone: 'playful',
  },
  {
    label: 'Anchor Client Deal (Serious)',
    prompt:
      'An anchor corporate customer signs in Month 5, boosting revenue 1.45x and cutting customer acquisition ramp by 3 months.',
    tone: 'serious',
  },
  {
    label: 'Recession & Delay (Stress)',
    prompt:
      'Market slowdown cuts demand 30%, delays customer acquisition by 5 months, and creates a ₹50,000 unexpected cash crunch in Month 9.',
    tone: 'stress',
  },
];

const PIPELINE_STAGES = [
  '1. Intake & Tone',
  '2. Parameterize',
  '3. Simulate Paths',
  '4. Ripple Chains',
  '5. Update Flowchart',
];

export const PossibilitiesFlowchartView: React.FC<PossibilitiesFlowchartViewProps> = ({
  input,
  result,
  onScenarioExecuted,
}) => {
  const [expandedAltIds, setExpandedAltIds] = useState<string[]>(() =>
    result.alternatives.slice(0, 3).map((b) => b.alternative.id)
  );
  const [toneFilter, setToneFilter] = useState<'all' | 'core' | 'custom'>('all');
  const [spotlightId, setSpotlightId] = useState<string | null>(null);
  const [inspected, setInspected] = useState<InspectedPath | null>(null);

  // New Scenario Builder State
  const [builderMode, setBuilderMode] = useState<'ai' | 'manual'>('ai');
  const [scenarioPrompt, setScenarioPrompt] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualTone, setManualTone] = useState<ScenarioTone>('playful');
  const [manualRevFactor, setManualRevFactor] = useState(1.35);
  const [manualCostFactor, setManualCostFactor] = useState(1.1);
  const [manualRampDelta, setManualRampDelta] = useState(0);
  const [manualShockMonth, setManualShockMonth] = useState(6);
  const [manualShockAmount, setManualShockAmount] = useState(25000);
  const [manualRipple, setManualRipple] = useState('');

  const [executing, setExecuting] = useState(false);
  const [activeStageIdx, setActiveStageIdx] = useState<number>(-1);
  const [execError, setExecError] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  const customScenarios = input.customScenarios || [];

  const toggleExpandAlt = (altId: string) => {
    setExpandedAltIds((prev) =>
      prev.includes(altId) ? prev.filter((id) => id !== altId) : [...prev, altId]
    );
  };

  const expandAll = () => {
    setExpandedAltIds(result.alternatives.map((a) => a.alternative.id));
  };

  const collapseAll = () => {
    setExpandedAltIds(result.alternatives.slice(0, 1).map((a) => a.alternative.id));
  };

  const handleExecuteScenario = async (e: React.FormEvent) => {
    e.preventDefault();
    setExecError(null);
    setAiNotice(null);
    setExecuting(true);
    setActiveStageIdx(0);

    try {
      setActiveStageIdx(1);
      const body =
        builderMode === 'ai'
          ? { input, mode: 'ai', scenarioPrompt }
          : {
              input,
              mode: 'manual',
              manualSpec: {
                name: manualName,
                tone: manualTone,
                revenueFactor: manualRevFactor,
                operatingCostFactor: manualCostFactor,
                rampDelayDeltaMonths: manualRampDelta,
                shockMonth: manualShockAmount !== 0 ? manualShockMonth : null,
                shockAmount: manualShockAmount,
                directRipple: manualRipple || undefined,
              },
            };

      setActiveStageIdx(2);
      const res = await fetch('/api/scenarios/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to execute scenario.');
      }

      if (data.aiNotice) {
        setAiNotice(data.aiNotice);
      }
      setActiveStageIdx(3);
      onScenarioExecuted(data.input, data.result);
      setActiveStageIdx(4);
      setScenarioPrompt('');
      setManualName('');
      setManualRipple('');
      setToneFilter('all');
    } catch (err) {
      setExecError((err as Error).message);
      setActiveStageIdx(-1);
    } finally {
      setExecuting(false);
    }
  };

  const handleDeleteCustomScenario = async (scenarioId: string) => {
    const res = await fetch(
      `/api/scenarios/${encodeURIComponent(input.id)}/${encodeURIComponent(scenarioId)}`,
      { method: 'DELETE' }
    );
    const data = await res.json();
    if (res.ok) {
      onScenarioExecuted(data.input, data.result);
      if (inspected?.scenarioKey === scenarioId) {
        setInspected(null);
        setSpotlightId(null);
      }
    }
  };

  const { nodes, edges, pathLookup } = useMemo(() => {
    const rfNodes: Node[] = [];
    const rfEdges: Edge[] = [];
    const lookup = new Map<string, InspectedPath>();

    const totalPossibilities = result.alternatives.reduce((acc, b) => {
      const coreCount = toneFilter === 'custom' ? 0 : 3;
      const customCount = toneFilter === 'core' ? 0 : (b.customOutcomes?.length ?? 0);
      return acc + coreCount + customCount;
    }, 0);

    // Compute vertical layout dynamically so no branches overlap
    let currentY = 30;
    const altCenters: { altId: string; y: number }[] = [];

    result.alternatives.forEach((bundle) => {
      const alt = bundle.alternative;
      const isExpanded = expandedAltIds.includes(alt.id);

      const coreItems: {
        key: ScenarioName;
        label: string;
        tone: string;
        outcome: (typeof bundle.scenarios)['base'];
        directRipple: string;
        secondOrderRipple: string;
        wellbeingNote: string;
      }[] =
        toneFilter === 'custom'
          ? []
          : [
              {
                key: 'optimistic',
                label: 'Optimistic',
                tone: 'serious',
                outcome: bundle.scenarios.optimistic,
                directRipple: 'Revenue +28%, acquisition 2m faster, costs -10%.',
                secondOrderRipple: 'Faster cash break-even compounds long-term optionality.',
                wellbeingNote: 'Strong momentum and lower financial anxiety.',
              },
              {
                key: 'base',
                label: 'Base Central',
                tone: 'serious',
                outcome: bundle.scenarios.base,
                directRipple: 'Central assumptions with zero extreme shocks.',
                secondOrderRipple: `Ending runway position ${formatMoney(bundle.scenarios.base.endingSavings, input.currency)}.`,
                wellbeingNote: 'Steady execution pace under baseline expectations.',
              },
              {
                key: 'pessimistic',
                label: 'Pessimistic',
                tone: 'stress',
                outcome: bundle.scenarios.pessimistic,
                directRipple: 'Revenue -38%, operating cost +25%, acquisition delayed +4m.',
                secondOrderRipple:
                  bundle.scenarios.pessimistic.monthSavingsExhausted !== null
                    ? `Reserves exhaust at Month ${bundle.scenarios.pessimistic.monthSavingsExhausted}.`
                    : 'Buffer shrinks but avoids total exhaustion.',
                wellbeingNote: 'High cash-flow pressure and forced trade-offs.',
              },
            ];

      const customItems =
        toneFilter === 'core' ? [] : bundle.customOutcomes || [];

      const totalChildren = isExpanded ? coreItems.length + customItems.length : 0;
      const blockHeight = Math.max(125, totalChildren * 112);
      const altY = currentY + blockHeight / 2 - 48;
      altCenters.push({ altId: alt.id, y: altY });

      const isAltHighlighted =
        spotlightId === alt.id || spotlightId?.startsWith(`${alt.id}::`);

      rfNodes.push({
        id: alt.id,
        position: { x: 320, y: altY },
        data: {
          label: (
            <div className="text-left space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono font-semibold text-blue-700">
                  PATH {alt.code}
                </span>
                <span className="text-[10px] text-slate-500">
                  {isExpanded ? 'Expanded' : 'Collapsed'}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-900 leading-snug">
                {alt.title}
              </div>
              <div className="text-[11px] font-mono text-slate-600">
                Rev Score {bundle.riskRegret.reversibilityScore}/100 · Exhaust{' '}
                {formatPct(bundle.monteCarlo.probExhaustSavings)}
              </div>
            </div>
          ),
        },
        style: {
          width: 245,
          backgroundColor: isAltHighlighted ? '#eff6ff' : '#ffffff',
          border: isAltHighlighted ? '2px solid #1d4ed8' : '1px solid #cbd5e1',
          borderRadius: '10px',
          padding: '10px 12px',
          cursor: 'pointer',
        },
      });

      rfEdges.push({
        id: `root->${alt.id}`,
        source: 'decision-root',
        target: alt.id,
        animated: Boolean(isAltHighlighted),
        style: {
          stroke: isAltHighlighted ? '#1d4ed8' : '#94a3b8',
          strokeWidth: isAltHighlighted ? 2.5 : 1.5,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: isAltHighlighted ? '#1d4ed8' : '#94a3b8',
        },
      });

      if (isExpanded) {
        const combinedScenarios = [
          ...coreItems.map((c) => ({
            scenarioKey: c.key as string,
            name: c.label,
            tone: c.tone,
            outcome: c.outcome,
            directRipple: c.directRipple,
            secondOrderRipple: c.secondOrderRipple,
            wellbeingNote: c.wellbeingNote,
            isCustom: false,
          })),
          ...customItems.map((c) => ({
            scenarioKey: c.scenarioId,
            name: c.scenarioName,
            tone: c.tone,
            outcome: c.outcome,
            directRipple: c.directRipple,
            secondOrderRipple: c.secondOrderRipple,
            wellbeingNote: c.wellbeingImpactNote,
            isCustom: true,
          })),
        ];

        combinedScenarios.forEach((sc, idx) => {
          const scNodeId = `${alt.id}::${sc.scenarioKey}`;
          const outNodeId = `${scNodeId}::out`;
          const rowY = currentY + idx * 112;
          const isPathSelected = spotlightId === scNodeId || spotlightId === outNodeId;

          const toneColors: Record<string, { bg: string; border: string; stroke: string }> = {
            optimistic: { bg: '#f0fdf4', border: '#86efac', stroke: '#16a34a' },
            base: { bg: '#eff6ff', border: '#93c5fd', stroke: '#1d4ed8' },
            pessimistic: { bg: '#fef2f2', border: '#fca5a5', stroke: '#dc2626' },
            playful: { bg: '#fefce8', border: '#fde047', stroke: '#ca8a04' },
            wildcard: { bg: '#fefce8', border: '#fde047', stroke: '#ca8a04' },
            stress: { bg: '#fef2f2', border: '#fca5a5', stroke: '#dc2626' },
            serious: { bg: '#f0f9ff', border: '#7dd3fc', stroke: '#0284c7' },
          };
          const palette =
            toneColors[sc.isCustom ? sc.tone : sc.scenarioKey] || toneColors.base;

          const pathInfo: InspectedPath = {
            alternativeId: alt.id,
            alternativeTitle: `${alt.code}. ${alt.title}`,
            scenarioKey: sc.scenarioKey,
            scenarioName: sc.name,
            tone: sc.isCustom ? sc.tone : sc.scenarioKey,
            endingSavings: sc.outcome.endingSavings,
            netDelta: sc.outcome.endingNetWorthDelta,
            breakEvenMonth: sc.outcome.breakEvenMonth,
            monthExhausted: sc.outcome.monthSavingsExhausted,
            directRipple: sc.directRipple,
            secondOrderRipple: sc.secondOrderRipple,
            wellbeingNote: sc.wellbeingNote,
            isCustom: sc.isCustom,
          };
          lookup.set(scNodeId, pathInfo);
          lookup.set(outNodeId, pathInfo);

          rfNodes.push({
            id: scNodeId,
            position: { x: 645, y: rowY },
            data: {
              label: (
                <div className="text-left space-y-0.5">
                  <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    {sc.isCustom ? `Custom · ${sc.tone}` : 'Core Scenario'}
                  </div>
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {sc.name}
                  </div>
                  <div className="text-[11px] text-slate-600 line-clamp-1">
                    {sc.directRipple}
                  </div>
                </div>
              ),
            },
            style: {
              width: 245,
              backgroundColor: palette.bg,
              border: isPathSelected
                ? `2px solid ${palette.stroke}`
                : `1px solid ${palette.border}`,
              borderRadius: '10px',
              padding: '8px 11px',
              cursor: 'pointer',
            },
          });

          rfNodes.push({
            id: outNodeId,
            position: { x: 970, y: rowY },
            data: {
              label: (
                <div className="text-left space-y-0.5">
                  <div className="text-[10px] text-slate-500 uppercase">
                    Month {result.horizonMonths} Outcome
                  </div>
                  <div
                    className={`text-xs font-mono font-semibold tabular-nums ${
                      sc.outcome.endingSavings >= 0 ? 'text-slate-900' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(sc.outcome.endingSavings, input.currency)}
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">
                    {sc.outcome.monthSavingsExhausted
                      ? `Exhausts M${sc.outcome.monthSavingsExhausted}`
                      : sc.outcome.breakEvenMonth
                        ? `Break-even M${sc.outcome.breakEvenMonth}`
                        : sc.secondOrderRipple}
                  </div>
                </div>
              ),
            },
            style: {
              width: 230,
              backgroundColor: '#ffffff',
              border: isPathSelected
                ? `2px solid ${palette.stroke}`
                : '1px solid #cbd5e1',
              borderRadius: '10px',
              padding: '8px 11px',
              cursor: 'pointer',
            },
          });

          rfEdges.push({
            id: `${alt.id}->${scNodeId}`,
            source: alt.id,
            target: scNodeId,
            animated: isPathSelected,
            style: {
              stroke: isPathSelected ? palette.stroke : '#94a3b8',
              strokeWidth: isPathSelected ? 2.5 : 1.25,
            },
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: isPathSelected ? palette.stroke : '#94a3b8',
            },
          });

          rfEdges.push({
            id: `${scNodeId}->${outNodeId}`,
            source: scNodeId,
            target: outNodeId,
            animated: isPathSelected,
            style: {
              stroke: isPathSelected ? palette.stroke : '#cbd5e1',
              strokeWidth: isPathSelected ? 2.5 : 1.25,
            },
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: isPathSelected ? palette.stroke : '#94a3b8',
            },
          });
        });
      }

      currentY += blockHeight + 28;
    });

    const rootY =
      altCenters.length > 0
        ? (altCenters[0].y + altCenters[altCenters.length - 1].y) / 2
        : 120;

    rfNodes.unshift({
      id: 'decision-root',
      position: { x: 20, y: rootY },
      data: {
        label: (
          <div className="text-left space-y-1">
            <div className="text-[10px] font-medium uppercase tracking-wide text-blue-700">
              Decision Root
            </div>
            <div className="text-xs font-semibold text-slate-900 leading-snug">
              {input.title}
            </div>
            <div className="text-[11px] font-mono text-slate-600">
              {result.alternatives.length} paths · {totalPossibilities} branches
            </div>
          </div>
        ),
      },
      style: {
        width: 225,
        backgroundColor: '#f8fafc',
        border: '1.5px solid #0f172a',
        borderRadius: '10px',
        padding: '10px 12px',
      },
    });

    return { nodes: rfNodes, edges: rfEdges, pathLookup: lookup };
  }, [result, input.title, input.currency, expandedAltIds, toneFilter, spotlightId]);

  return (
    <div className="space-y-6">
      {/* 5-Stage Scenario Builder (Serious & Non-Serious / Playful) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Add & Execute Any New Scenario (Serious or Playful)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every new scenario runs through our 5-stage deterministic framework and immediately branches into the interactive Possibilities Flowchart below.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setBuilderMode('ai')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                builderMode === 'ai'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Natural-Language AI Parser
            </button>
            <button
              type="button"
              onClick={() => setBuilderMode('manual')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                builderMode === 'manual'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Manual Parameter Builder
            </button>
          </div>
        </div>

        {/* 5-Stage Execution Pipeline Indicator */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          {PIPELINE_STAGES.map((stage, idx) => {
            const active = activeStageIdx === idx;
            const completed = activeStageIdx > idx;
            return (
              <div
                key={stage}
                className={`px-3 py-2 rounded-lg border text-center font-medium transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : completed
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                {stage}
              </div>
            );
          })}
        </div>

        <form onSubmit={handleExecuteScenario} className="space-y-4">
          {builderMode === 'ai' ? (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  aria-label="Describe any serious or playful scenario"
                  type="text"
                  value={scenarioPrompt}
                  onChange={(e) => setScenarioPrompt(e.target.value)}
                  placeholder='e.g., "My side-project goes viral on social media in Month 4" or "Landlord doubles rent in Month 7"'
                  className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={executing}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  {executing ? 'Analyzing & Executing...' : 'Analyze & Execute Scenario'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500">Quick Sparks:</span>
                {SCENARIO_SPARKS.map((sp) => (
                  <button
                    key={sp.label}
                    type="button"
                    onClick={() => setScenarioPrompt(sp.prompt)}
                    className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="man-sc-name" className="block text-xs text-slate-600 mb-1">
                    Scenario Name
                  </label>
                  <input
                    id="man-sc-name"
                    type="text"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="e.g., Random Espresso Cart Pivot"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="man-sc-tone" className="block text-xs text-slate-600 mb-1">
                    Scenario Tone
                  </label>
                  <select
                    id="man-sc-tone"
                    value={manualTone}
                    onChange={(e) => setManualTone(e.target.value as ScenarioTone)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  >
                    <option value="serious">Serious Opportunity</option>
                    <option value="stress">Serious Stress Test</option>
                    <option value="playful">Playful / Non-Serious</option>
                    <option value="wildcard">Wildcard Surprise</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="man-sc-rev" className="block text-xs text-slate-600 mb-1">
                    Revenue Multiplier
                  </label>
                  <input
                    id="man-sc-rev"
                    type="number"
                    step="0.05"
                    min="0.1"
                    max="3.5"
                    value={manualRevFactor}
                    onChange={(e) => setManualRevFactor(Number(e.target.value) || 1)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="man-sc-cost" className="block text-xs text-slate-600 mb-1">
                    Operating Cost Multiplier
                  </label>
                  <input
                    id="man-sc-cost"
                    type="number"
                    step="0.05"
                    min="0.3"
                    max="3.0"
                    value={manualCostFactor}
                    onChange={(e) => setManualCostFactor(Number(e.target.value) || 1)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <div>
                  <label htmlFor="man-sc-ramp" className="block text-xs text-slate-600 mb-1">
                    Ramp Shift (Months)
                  </label>
                  <input
                    id="man-sc-ramp"
                    type="number"
                    min="-10"
                    max="18"
                    value={manualRampDelta}
                    onChange={(e) => setManualRampDelta(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="man-sc-sm" className="block text-xs text-slate-600 mb-1">
                    One-Time Event Month
                  </label>
                  <input
                    id="man-sc-sm"
                    type="number"
                    min="1"
                    max={input.timeHorizonMonths}
                    value={manualShockMonth}
                    onChange={(e) => setManualShockMonth(Number(e.target.value) || 6)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="man-sc-sa" className="block text-xs text-slate-600 mb-1">
                    Event Cash Impact ({input.currency})
                  </label>
                  <input
                    id="man-sc-sa"
                    type="number"
                    value={manualShockAmount}
                    onChange={(e) => setManualShockAmount(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  disabled={executing}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap inline-flex items-center justify-center gap-2"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {executing ? 'Executing...' : 'Execute Manual Scenario'}
                </button>
              </div>
              <div>
                <label htmlFor="man-sc-rip" className="block text-xs text-slate-600 mb-1">
                  Consequence Note (Optional)
                </label>
                <input
                  id="man-sc-rip"
                  type="text"
                  value={manualRipple}
                  onChange={(e) => setManualRipple(e.target.value)}
                  placeholder="Describe the immediate chain reaction of this scenario..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          )}

          {aiNotice && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {aiNotice}
            </div>
          )}

          {execError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {execError}
            </div>
          )}
        </form>

        {/* Active Custom Scenarios Strip */}
        {customScenarios.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="text-xs font-medium text-slate-700">
              Active Custom Scenarios ({customScenarios.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {customScenarios.map((cs: CustomScenarioSpec) => (
                <div
                  key={cs.id}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex items-start justify-between gap-3"
                >
                  <div className="space-y-0.5 text-xs">
                    <div className="font-semibold text-slate-900">
                      {cs.name}{' '}
                      <span className="font-normal text-slate-500 capitalize">
                        · {cs.tone}
                      </span>
                    </div>
                    <div className="text-slate-600">{cs.description}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      Rev ×{cs.revenueFactor} · Cost ×{cs.operatingCostFactor}
                      {cs.shockMonth && cs.shockAmount
                        ? ` · M${cs.shockMonth} ${cs.shockAmount >= 0 ? '+' : ''}${formatMoney(cs.shockAmount, input.currency)}`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove scenario ${cs.name}`}
                    onClick={() => handleDeleteCustomScenario(cs.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Flowchart Toolbar + Canvas + Path Inspector */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-700">
          <GitFork className="w-4 h-4 text-blue-700" aria-hidden="true" />
          <span className="font-semibold text-slate-900">All-Possibilities Flowchart</span>
          <span className="text-slate-500 hidden sm:inline">
            · Click an alternative to expand/collapse or click any scenario/outcome to trace its path
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'All Possibilities' },
                { id: 'core', label: 'Core 3' },
                { id: 'custom', label: 'Custom Scenarios' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setToneFilter(t.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  toneFilter === t.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={expandAll}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            Expand All
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            Focus 1 Path
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div
          className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden"
          style={{ height: 600 }}
          data-testid="possibilities-flowchart-canvas"
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            fitView
            onNodeClick={(_evt, node) => {
              if (result.alternatives.some((a) => a.alternative.id === node.id)) {
                toggleExpandAlt(node.id);
                setSpotlightId(node.id);
                return;
              }
              const path = pathLookup.get(node.id);
              if (path) {
                setSpotlightId(node.id);
                setInspected(path);
              }
            }}
          >
            <Background color="#e2e8f0" gap={18} />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </div>

        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          {inspected ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="text-xs text-blue-700 font-semibold uppercase tracking-wide">
                  {inspected.isCustom ? `Custom (${inspected.tone})` : inspected.tone} Possibility
                </div>
                <h3 className="text-base font-semibold text-slate-900">
                  {inspected.scenarioName}
                </h3>
                <div className="text-xs text-slate-500">{inspected.alternativeTitle}</div>
              </div>

              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <div>
                  <div className="text-[11px] text-slate-500">Ending Savings</div>
                  <div className="text-base font-mono font-semibold tabular-nums text-slate-900">
                    {formatMoney(inspected.endingSavings, input.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Net Worth Change</div>
                  <div
                    className={`text-base font-mono font-semibold tabular-nums ${
                      inspected.netDelta >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {inspected.netDelta >= 0 ? '+' : ''}
                    {formatMoney(inspected.netDelta, input.currency)}
                  </div>
                </div>
              </div>

              <dl className="divide-y divide-slate-100 text-xs">
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-500">Break-Even</dt>
                  <dd className="font-mono text-slate-900">
                    {inspected.breakEvenMonth ? `Month ${inspected.breakEvenMonth}` : 'Not reached'}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-500">Cash Exhaustion</dt>
                  <dd
                    className={`font-mono ${
                      inspected.monthExhausted ? 'text-red-700 font-semibold' : 'text-emerald-700'
                    }`}
                  >
                    {inspected.monthExhausted
                      ? `Exhausted @ Month ${inspected.monthExhausted}`
                      : 'Remains solvent'}
                  </dd>
                </div>
              </dl>

              <div className="space-y-3 pt-2 border-t border-slate-100 text-xs">
                <div>
                  <div className="font-semibold text-slate-900">Direct Consequence</div>
                  <p className="text-slate-600 mt-0.5">{inspected.directRipple}</p>
                </div>
                <div>
                  <div className="font-semibold text-slate-900">Second-Order Ripple</div>
                  <p className="text-slate-600 mt-0.5">{inspected.secondOrderRipple}</p>
                </div>
                <div>
                  <div className="font-semibold text-slate-900">Lifestyle & Mood Impact</div>
                  <p className="text-slate-600 mt-0.5">{inspected.wellbeingNote}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Play className="w-4 h-4 text-blue-700" aria-hidden="true" />
                Explore Every Possibility
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Click any <strong>Scenario</strong> or <strong>Outcome</strong> node in the flowchart to spotlight its full decision path, inspect direct and second-order ripples, and view ending savings.
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Click an <strong>Alternative</strong> card to expand or collapse its scenario branches, or use the builder above to test any new serious or playful scenario!
              </p>
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 text-xs text-slate-500">
            All custom scenarios run deterministically through the simulation engine with explicit assumptions—no fabricated forecasts.
          </div>
        </div>
      </section>
    </div>
  );
};
