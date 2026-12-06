import React, { useMemo } from 'react';
import {
  Background,
  Controls,
  Edge,
  MarkerType,
  Node,
  ReactFlow,
} from '@xyflow/react';
import { CheckCircle2 } from 'lucide-react';
import { EverydayWorkflowResult } from '../types/everyday';

interface EverydayScenarioResultsProps {
  prompt: string;
  result: EverydayWorkflowResult;
}

export const EverydayScenarioResults: React.FC<EverydayScenarioResultsProps> = ({
  prompt,
  result,
}) => {
  const paths = result.paths.slice(0, 3);
  const recommendedPath =
    paths.find((path) => path.id === result.recommendedPathId) || paths[0];
  const recommendedPathNumber = recommendedPath
    ? paths.findIndex((path) => path.id === recommendedPath.id) + 1
    : 0;
  const { nodes, edges } = useMemo(() => {
    const scenarioLabel = prompt.length > 92 ? `${prompt.slice(0, 89)}...` : prompt;
    const flowNodes: Node[] = [
      {
        id: 'scenario',
        position: { x: 30, y: 180 },
        data: {
          label: (
            <div className="space-y-1">
              <div className="text-[10px] uppercase tracking-wide text-blue-700 font-semibold">
                Your Scenario
              </div>
              <div className="text-xs font-semibold text-slate-900 whitespace-normal">
                {scenarioLabel}
              </div>
            </div>
          ),
        },
        style: {
          width: 250,
          border: '1px solid #93c5fd',
          borderRadius: 10,
          padding: 12,
          background: '#eff6ff',
        },
      },
    ];
    const flowEdges: Edge[] = [];

    paths.forEach((path, index) => {
      const pathId = `path-${index}`;
      const outcomeId = `outcome-${index}`;
      const y = 30 + index * 190;

      flowNodes.push(
        {
          id: pathId,
          position: { x: 370, y },
          data: {
            label: (
              <div className="space-y-1">
                <div className="text-[10px] uppercase tracking-wide text-violet-700 font-semibold">
                  Path {index + 1}
                </div>
                <div className="text-xs font-semibold text-slate-900">{path.title}</div>
                <div className="text-[11px] text-slate-600 whitespace-normal">
                  {path.summary}
                </div>
              </div>
            ),
          },
          style: {
            width: 250,
            border: '1px solid #c4b5fd',
            borderRadius: 10,
            padding: 12,
            background: '#f5f3ff',
          },
        },
        {
          id: outcomeId,
          position: { x: 710, y },
          data: {
            label: (
              <div className="space-y-1">
                <div className="text-[10px] uppercase tracking-wide text-emerald-700 font-semibold">
                  Consider
                </div>
                <div className="text-xs text-slate-800 whitespace-normal">
                  {path.tradeoffs}
                </div>
              </div>
            ),
          },
          style: {
            width: 240,
            border: '1px solid #86efac',
            borderRadius: 10,
            padding: 12,
            background: '#f0fdf4',
          },
        }
      );
      flowEdges.push(
        {
          id: `scenario-${pathId}`,
          source: 'scenario',
          target: pathId,
          markerEnd: { type: MarkerType.ArrowClosed, color: '#64748b' },
          style: { stroke: '#64748b', strokeWidth: 1.5 },
        },
        {
          id: `${pathId}-${outcomeId}`,
          source: pathId,
          target: outcomeId,
          markerEnd: { type: MarkerType.ArrowClosed, color: '#64748b' },
          style: { stroke: '#64748b', strokeWidth: 1.5 },
        }
      );
    });

    return { nodes: flowNodes, edges: flowEdges };
  }, [paths, prompt]);

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Answer</h3>
        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
          {result.answer}
        </p>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Three paths for this scenario</h3>
        <div className="grid gap-3 lg:grid-cols-3">
          {paths.map((path, index) => (
            <article
              key={path.id}
              className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
            >
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-violet-700">
                  Path {index + 1}
                </div>
                <h4 className="mt-1 text-sm font-semibold text-slate-900">{path.title}</h4>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{path.summary}</p>
              </div>
              <ol className="list-decimal pl-4 space-y-1 text-xs text-slate-700">
                {path.steps.map((step, stepIndex) => (
                  <li key={`${path.id}-step-${stepIndex}`}>{step}</li>
                ))}
              </ol>
              <p className="border-t border-slate-100 pt-2 text-xs text-slate-600">
                <span className="font-semibold text-slate-700">Trade-off: </span>
                {path.tradeoffs}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">Scenario flowchart</h3>
          <p className="mt-1 text-xs text-slate-500">
            This map is generated from your prompt and its three suggested paths.
          </p>
        </div>
        <div style={{ height: 480 }} data-testid="everyday-scenario-flowchart">
          <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.18 }}>
            <Background color="#e2e8f0" gap={18} />
            <Controls />
          </ReactFlow>
        </div>
      </section>

      {recommendedPath && (
        <section
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:p-6"
          data-testid="everyday-recommendation"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                Best fit from these options · Path {recommendedPathNumber}
              </div>
              <h3 className="text-base font-semibold text-slate-900">{recommendedPath.title}</h3>
              <p className="text-sm leading-relaxed text-slate-700">
                {result.recommendationReason}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
