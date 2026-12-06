import {
  ConsequenceDomain,
  ConsequenceGraphData,
  DecisionInput,
} from '../types/decision';

const NONFINANCIAL_DOMAINS: ConsequenceDomain[] = [
  'career',
  'personal_lifestyle',
  'social_family',
  'operational',
  'long_term_opportunity',
];

export interface DecisionImportanceEstimate {
  score: number;
  affectedDomains: number;
  irreversibilityPct: number;
  durationPct: number;
}

export function estimateDecisionImportance(
  input: Pick<DecisionInput, 'alternatives' | 'timeHorizonMonths'>,
  graphs: Pick<ConsequenceGraphData, 'nodes'>[]
): DecisionImportanceEstimate {
  const nonfinancialDomains = new Set(NONFINANCIAL_DOMAINS);
  const affectedDomains = new Set(
    graphs.flatMap((graph) =>
      graph.nodes
        .map((node) => node.domain)
        .filter((domain) => nonfinancialDomains.has(domain))
    )
  );
  const horizonMonths = Math.max(0, input.timeHorizonMonths);
  const longestLockInMonths = Math.max(
    0,
    ...input.alternatives.map((alternative) => alternative.reversibilityLockInMonths)
  );
  const irreversibilityPct = Math.round(
    Math.min(1, longestLockInMonths / Math.max(1, horizonMonths)) * 100
  );
  const durationPct = Math.round((Math.min(60, horizonMonths) / 60) * 100);
  const domainBreadthPct = (affectedDomains.size / NONFINANCIAL_DOMAINS.length) * 100;

  return {
    score: Math.round((domainBreadthPct + irreversibilityPct + durationPct) / 3),
    affectedDomains: affectedDomains.size,
    irreversibilityPct,
    durationPct,
  };
}
