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
  ConsequenceDomain,
  ConsequenceNode,
  FullSimulationResult,
} from '../types/decision';
import { formatSourceLabel } from '../utils/format';

interface ConsequenceMapViewProps {
  result: FullSimulationResult;
  selectedAltId: string;
  onSelectAltId: (id: string) => void;
}

const DOMAIN_LABELS: Record<ConsequenceDomain, string> = {
  financial: 'Financial',
  career: 'Career',
  personal_lifestyle: 'Personal & Lifestyle',
  social_family: 'Social & Family',
  operational: 'Operational',
  long_term_opportunity: 'Long-Term Opportunity',
  failure_condition: 'Failure Condition',
};

export const ConsequenceMapView: React.FC<ConsequenceMapViewProps> = ({
  result,
  selectedAltId,
  onSelectAltId,
}) => {
  const [domainFilter, setDomainFilter] = useState<'all' | ConsequenceDomain>('all');
  const [selectedNode, setSelectedNode] = useState<ConsequenceNode | null>(null);

  const bundle =
    result.alternatives.find((a) => a.alternative.id === selectedAltId) ||
    result.alternatives[0];

  const graph = bundle.consequenceGraph;

  const { nodes, edges } = useMemo(() => {
    const visibleNodes = graph.nodes.filter(
      (n) => domainFilter === 'all' || n.domain === domainFilter
    );
    const visibleIds = new Set(visibleNodes.map((n) => n.id));

    const orderColumns: Record<string, ConsequenceNode[]> = {
      direct: [],
      indirect: [],
      second_order: [],
    };
    for (const n of visibleNodes) {
      orderColumns[n.order].push(n);
    }

    const colX: Record<string, number> = {
      direct: 30,
      indirect: 410,
      second_order: 790,
    };

    const rfNodes: Node[] = [];
    (['direct', 'indirect', 'second_order'] as const).forEach((order) => {
      orderColumns[order].forEach((n, idx) => {
        const bg =
          n.polarity === 'positive'
            ? '#f0fdf4'
            : n.polarity === 'negative'
              ? '#fef2f2'
              : '#f8fafc';
        const border =
          n.polarity === 'positive'
            ? '#86efac'
            : n.polarity === 'negative'
              ? '#fca5a5'
              : '#cbd5e1';

        rfNodes.push({
          id: n.id,
          position: { x: colX[order], y: 40 + idx * 170 },
          data: {
            label: (
              <div className="text-left space-y-1">
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">
                  {n.order.replace('_', '-')} · {DOMAIN_LABELS[n.domain]}
                </div>
                <div className="text-xs font-semibold text-slate-900 leading-snug">
                  {n.title}
                </div>
                <div className="text-[11px] text-slate-600 leading-snug">
                  {n.potentialImpact}
                </div>
              </div>
            ),
          },
          style: {
            width: 260,
            backgroundColor: bg,
            border: `1px solid ${border}`,
            borderRadius: '10px',
            padding: '10px 12px',
            cursor: 'pointer',
          },
        });
      });
    });

    const rfEdges: Edge[] = graph.edges
      .filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target))
      .map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.mechanism,
        labelStyle: { fontSize: 10, fill: '#475569' },
        labelBgStyle: { fill: '#ffffff', fillOpacity: 0.9 },
        animated: e.strength === 'strong',
        style: {
          stroke: e.strength === 'strong' ? '#1d4ed8' : '#64748b',
          strokeWidth: e.strength === 'strong' ? 2 : 1.5,
          strokeDasharray: e.strength === 'conditional' ? '5 4' : undefined,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: e.strength === 'strong' ? '#1d4ed8' : '#64748b',
        },
      }));

    return { nodes: rfNodes, edges: rfEdges };
  }, [graph, domainFilter]);

  const activeInspect = selectedNode && graph.nodes.find((n) => n.id === selectedNode.id)
    ? selectedNode
    : graph.nodes[0] || null;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-slate-600">
            Alternative:
            <select
              value={bundle.alternative.id}
              onChange={(e) => {
                onSelectAltId(e.target.value);
                setSelectedNode(null);
              }}
              className="ml-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-900"
            >
              {result.alternatives.map((b) => (
                <option key={b.alternative.id} value={b.alternative.id}>
                  {b.alternative.code}. {b.alternative.title}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'financial', 'career', 'operational', 'failure_condition'] as const).map(
            (dom) => (
              <button
                key={dom}
                type="button"
                onClick={() => setDomainFilter(dom)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  domainFilter === dom
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {dom === 'all' ? 'All Domains' : DOMAIN_LABELS[dom]}
              </button>
            )
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div
          className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden"
          style={{ height: 540 }}
          data-testid="consequence-graph-canvas"
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            fitView
            onNodeClick={(_evt, node) => {
              const found = graph.nodes.find((n) => n.id === node.id);
              if (found) setSelectedNode(found);
            }}
          >
            <Background color="#e2e8f0" gap={18} />
            <Controls />
          </ReactFlow>
        </div>

        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          {activeInspect ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="text-xs text-slate-500">
                  {activeInspect.order.replace('_', '-').toUpperCase()} ·{' '}
                  {DOMAIN_LABELS[activeInspect.domain]}
                </div>
                <h3 className="text-base font-semibold text-slate-900">
                  {activeInspect.title}
                </h3>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed">
                {activeInspect.explanation}
              </p>

              <dl className="divide-y divide-slate-100 text-xs">
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-500">Trigger Condition</dt>
                  <dd className="text-slate-900 text-right font-medium">
                    {activeInspect.triggerCondition}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-500">Potential Impact</dt>
                  <dd className="text-slate-900 text-right font-mono">
                    {activeInspect.potentialImpact}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-500">Confidence Level</dt>
                  <dd className="text-slate-900 text-right capitalize">
                    {activeInspect.confidence}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-500">Evidence Status</dt>
                  <dd className="text-slate-900 text-right">
                    {formatSourceLabel(activeInspect.evidenceStatus)}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-3">
                  <dt className="text-slate-500">Causal Nature</dt>
                  <dd className="text-blue-700 text-right font-medium">
                    {activeInspect.causalType === 'calculated_mechanic'
                      ? 'Calculated Accounting Mechanic'
                      : activeInspect.causalType === 'causal_hypothesis'
                        ? 'Causal Hypothesis'
                        : 'Correlated Assumption'}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="text-xs text-slate-500">
              Click any consequence node in the causal map to inspect its triggers and evidence status.
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 text-xs text-slate-500 leading-relaxed">
            <span className="font-semibold text-slate-700">Causal Model Limitation:</span>{' '}
            {graph.limitationsNote}
          </div>
        </div>
      </section>
    </div>
  );
};
