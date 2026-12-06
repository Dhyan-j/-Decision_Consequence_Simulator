export interface EverydayPath {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  tradeoffs: string;
}

export interface EverydayWorkflowResult {
  status: 'clarify' | 'complete';
  clarificationQuestions: string[];
  answer: string;
  paths: EverydayPath[];
  recommendedPathId: string;
  recommendationReason: string;
}
