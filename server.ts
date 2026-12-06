import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { runFullSimulation } from './src/engine/index';
import {
  applyWhatIfToInput,
  simulateBranchFromState,
  simulateScenario,
} from './src/engine/simulator';
import {
  CustomScenarioSpec,
  DecisionInput,
  FullSimulationResult,
  FutureBranchCheckpoint,
  WhatIfOverrides,
} from './src/types/decision';
import {
  deleteDecision,
  deleteFutureBranch,
  getDb,
  getDecisionBundle,
  getSimulationVersion,
  listDecisions,
  saveDecision,
  saveFutureBranch,
  saveSimulationVersion,
  saveWhatIfExperiment,
} from './server/db';
import {
  analyzeCustomScenarioWithGemini,
  answerEverydayPromptWithGemini,
  classifyPromptWithGemini,
  explainSimulationWithGemini,
  parseDecisionWithGemini,
} from './server/gemini';
import {
  analyzeCustomScenarioLocally,
  answerEverydayPromptLocally,
  classifyPromptLocally,
  explainSimulationLocally,
  parseDecisionLocally,
} from './server/localParser';

function describeGeminiFallbackReason(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const status =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : undefined;
  if (/leaked/i.test(msg)) {
    return 'Gemini rejected the API key because it was reported as leaked. Revoke it and replace it with a new key; used a local fallback meanwhile.';
  }
  if (status === 429) {
    return 'Gemini rate limit or quota reached. Check the API project quota and try again shortly; used a local fallback meanwhile.';
  }
  if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    return 'Gemini rejected the API key or the key lacks permission. Check the key and its project access; used a local fallback meanwhile.';
  }
  if (status && status >= 500) {
    return 'Gemini is temporarily experiencing a service issue. Try again shortly; used a local fallback meanwhile.';
  }
  if (/timeout|timed out|deadline/i.test(msg)) {
    return 'Gemini took too long to respond. Try again; used a local fallback meanwhile.';
  }
  if (/not configured|API_KEY_INVALID|401|403|PERMISSION_DENIED/i.test(msg)) {
    return 'Gemini API key is missing or unauthorized. Configure a valid GEMINI_API_KEY in AI Studio Secrets; structured locally in the meantime.';
  }
  return `Gemini API temporarily unavailable; structured locally instead.`;
}

async function startServer() {
  // Initialize SQLite database & demo seed immediately
  getDb();

  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // List all saved decisions
  app.get('/api/decisions', (_req, res) => {
    try {
      res.json({ decisions: listDecisions() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Load full decision + latest simulation + versions + branches + what-ifs
  app.get('/api/decisions/:id', (req, res) => {
    try {
      const bundle = getDecisionBundle(req.params.id);
      if (!bundle) {
        res.status(404).json({ error: 'Decision not found' });
        return;
      }
      res.json(bundle);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Load a specific historical simulation version for reproducibility
  app.get('/api/versions/:versionId', (req, res) => {
    try {
      const version = getSimulationVersion(req.params.versionId);
      if (!version) {
        res.status(404).json({ error: 'Simulation version not found' });
        return;
      }
      res.json(version);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Save decision + run full simulation engine + store reproducible version
  app.post('/api/simulate', (req, res) => {
    try {
      const { input, sensitivityTargetAltId } = req.body as {
        input: DecisionInput;
        sensitivityTargetAltId?: string;
      };

      if (!input || !input.id || !Array.isArray(input.alternatives) || input.alternatives.length === 0) {
        res.status(400).json({ error: 'Valid DecisionInput with at least 1 alternative is required.' });
        return;
      }

      // Validate numerical inputs (non-negative financial fields, valid horizon/iterations)
      const sanitized: DecisionInput = {
        ...input,
        timeHorizonMonths: Math.max(3, Math.min(120, Math.round(Number(input.timeHorizonMonths) || 36))),
        seed: Math.max(1, Math.round(Number(input.seed) || 2026)),
        iterations: Math.max(200, Math.min(10000, Math.round(Number(input.iterations) || 2000))),
        finance: {
          ...input.finance,
          currentMonthlySalary: Math.max(0, Number(input.finance.currentMonthlySalary) || 0),
          monthlyPersonalExpenses: Math.max(0, Number(input.finance.monthlyPersonalExpenses) || 0),
          monthlyEmiDebt: Math.max(0, Number(input.finance.monthlyEmiDebt) || 0),
          existingSavings: Math.max(0, Number(input.finance.existingSavings) || 0),
          emergencyFund: Math.max(0, Number(input.finance.emergencyFund) || 0),
        },
      };

      saveDecision(sanitized);
      const result = runFullSimulation(sanitized, sensitivityTargetAltId);
      saveSimulationVersion(sanitized, result);

      res.json({ input: sanitized, result });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Delete a decision
  app.delete('/api/decisions/:id', (req, res) => {
    try {
      deleteDecision(req.params.id);
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // What-If Experimentation Lab endpoint
  app.post('/api/what-if', (req, res) => {
    try {
      const { input, overrides, saveExperiment } = req.body as {
        input: DecisionInput;
        overrides: WhatIfOverrides;
        saveExperiment?: boolean;
      };

      if (!input || !overrides) {
        res.status(400).json({ error: 'input and overrides are required.' });
        return;
      }

      const modifiedInput = applyWhatIfToInput(input, overrides);
      const baselineResult = runFullSimulation(input);
      const modifiedResult = runFullSimulation(modifiedInput);

      const comparisons = baselineResult.alternatives.map((baseBundle) => {
        const modBundle = modifiedResult.alternatives.find(
          (m) => m.alternative.id === baseBundle.alternative.id
        )!;
        return {
          alternativeId: baseBundle.alternative.id,
          title: `${baseBundle.alternative.code}. ${baseBundle.alternative.title}`,
          baselineBaseSavings: baseBundle.scenarios.base.endingSavings,
          modifiedBaseSavings: modBundle.scenarios.base.endingSavings,
          deltaBaseSavings:
            modBundle.scenarios.base.endingSavings -
            baseBundle.scenarios.base.endingSavings,
          baselineP50: baseBundle.monteCarlo.p50EndingSavings,
          modifiedP50: modBundle.monteCarlo.p50EndingSavings,
          baselineProbExhaust: baseBundle.monteCarlo.probExhaustSavings,
          modifiedProbExhaust: modBundle.monteCarlo.probExhaustSavings,
          baselineTrajectory: baseBundle.scenarios.base.trajectory,
          modifiedTrajectory: modBundle.scenarios.base.trajectory,
        };
      });

      if (saveExperiment) {
        saveWhatIfExperiment(
          overrides.id || `wif-${Date.now().toString(36)}`,
          input.id,
          overrides.name || 'Custom Stress Test',
          overrides,
          { comparisons: comparisons.map((c) => ({ title: c.title, delta: c.deltaBaseSavings })) }
        );
      }

      res.json({ comparisons, modifiedResult });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Dynamic Future Branching endpoint (Module 8)
  app.post('/api/branches', (req, res) => {
    try {
      const { input, parentAlternativeId, branchAtMonth, scenarioBasis } = req.body as {
        input: DecisionInput;
        parentAlternativeId: string;
        branchAtMonth: number;
        scenarioBasis?: 'optimistic' | 'base' | 'pessimistic';
      };

      const parentAlt = input.alternatives.find((a) => a.id === parentAlternativeId);
      if (!parentAlt) {
        res.status(404).json({ error: 'Parent alternative not found.' });
        return;
      }

      const basis = scenarioBasis || 'pessimistic';
      const parentOutcome = simulateScenario(input, parentAlt, basis);
      const clampedMonth = Math.max(
        3,
        Math.min(input.timeHorizonMonths - 3, Math.round(branchAtMonth))
      );
      const pointAtBranch =
        parentOutcome.trajectory.find((p) => p.month === clampedMonth) ||
        parentOutcome.trajectory[parentOutcome.trajectory.length - 1];

      const actionSpecs: {
        id: string;
        actionLabel: string;
        actionType: 'continue_operating' | 'restructure_cut_costs' | 'exit_return_to_job';
        description: string;
      }[] = [
        {
          id: 'br-continue',
          actionLabel: 'Continue Operating Current Plan',
          actionType: 'continue_operating',
          description:
            'Maintain current cost structure and double down on customer acquisition from this state.',
        },
        {
          id: 'br-restructure',
          actionLabel: 'Restructure & Cut Costs 35%',
          actionType: 'restructure_cut_costs',
          description:
            'Reduce monthly operating overhead by 35% and supplement with part-time income.',
        },
        {
          id: 'br-exit',
          actionLabel: 'Close Venture & Return to Salaried Job',
          actionType: 'exit_return_to_job',
          description:
            'Halt business burn immediately and transition back to employment with estimated re-entry salary.',
        },
      ];

      const checkpoint: FutureBranchCheckpoint = {
        id: `branch-${Date.now().toString(36)}`,
        decisionId: input.id,
        parentAlternativeId,
        branchAtMonth: clampedMonth,
        stateLabel: `${parentAlt.code}. ${parentAlt.title} @ Month ${clampedMonth} (${basis} state)`,
        initialState: {
          savingsBalance: pointAtBranch.savingsBalance,
          activeBusinessRevenue: pointAtBranch.businessRevenue,
          month: clampedMonth,
          cumulativeIncomeSoFar: pointAtBranch.cumulativeIncome,
        },
        branches: actionSpecs.map((spec) => ({
          ...spec,
          scenarios: {
            optimistic: simulateBranchFromState(
              input,
              parentAlt,
              clampedMonth,
              pointAtBranch.savingsBalance,
              pointAtBranch.businessRevenue,
              spec.actionType,
              'optimistic'
            ),
            base: simulateBranchFromState(
              input,
              parentAlt,
              clampedMonth,
              pointAtBranch.savingsBalance,
              pointAtBranch.businessRevenue,
              spec.actionType,
              'base'
            ),
            pessimistic: simulateBranchFromState(
              input,
              parentAlt,
              clampedMonth,
              pointAtBranch.savingsBalance,
              pointAtBranch.businessRevenue,
              spec.actionType,
              'pessimistic'
            ),
          },
        })),
      };

      saveFutureBranch(checkpoint);
      res.json({ branch: checkpoint });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/branches/:id', (req, res) => {
    try {
      deleteFutureBranch(req.params.id);
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // 5-Stage Custom Scenario Execution Pipeline (Serious, Stress, Playful, or Wildcard)
  app.post('/api/scenarios/execute', async (req, res) => {
    try {
      const { input, mode, scenarioPrompt, manualSpec } = req.body as {
        input: DecisionInput;
        mode: 'ai' | 'manual';
        scenarioPrompt?: string;
        manualSpec?: Partial<CustomScenarioSpec>;
      };

      if (!input || !input.id) {
        res.status(400).json({ error: 'Valid DecisionInput is required.' });
        return;
      }

      let spec: CustomScenarioSpec;
      let aiNotice: string | undefined;
      if (mode === 'ai') {
        if (!scenarioPrompt || scenarioPrompt.trim().length < 4) {
          res.status(400).json({ error: 'Please describe the scenario you want to simulate.' });
          return;
        }
        try {
          spec = await analyzeCustomScenarioWithGemini(scenarioPrompt.trim(), input);
        } catch (geminiErr) {
          aiNotice = describeGeminiFallbackReason(geminiErr);
          console.warn('Scenario parser fallback:', aiNotice);
          spec = analyzeCustomScenarioLocally(scenarioPrompt.trim(), input);
        }
      } else {
        if (!manualSpec || !manualSpec.name?.trim()) {
          res.status(400).json({ error: 'Scenario name is required.' });
          return;
        }
        const shockAmount = Math.round(Number(manualSpec.shockAmount) || 0);
        const shockMonth =
          manualSpec.shockMonth !== null && manualSpec.shockMonth !== undefined
            ? Math.max(1, Math.min(input.timeHorizonMonths, Math.round(Number(manualSpec.shockMonth))))
            : null;
        spec = {
          id: `cs-${Date.now().toString(36)}`,
          name: manualSpec.name.trim(),
          description:
            manualSpec.description?.trim() ||
            `Custom ${manualSpec.tone || 'serious'} scenario configured manually.`,
          tone: manualSpec.tone || 'serious',
          revenueFactor: Math.min(3.5, Math.max(0.1, Number(manualSpec.revenueFactor) || 1.0)),
          operatingCostFactor: Math.min(
            3.0,
            Math.max(0.3, Number(manualSpec.operatingCostFactor) || 1.0)
          ),
          rampDelayDeltaMonths: Math.round(
            Math.min(18, Math.max(-10, Number(manualSpec.rampDelayDeltaMonths) || 0))
          ),
          salaryFactor: Math.min(2.0, Math.max(0.2, Number(manualSpec.salaryFactor) || 1.0)),
          personalExpensesFactor: Math.min(
            2.5,
            Math.max(0.5, Number(manualSpec.personalExpensesFactor) || 1.0)
          ),
          shockMonth: shockAmount !== 0 ? shockMonth ?? 6 : null,
          shockAmount,
          wellbeingImpactNote:
            manualSpec.wellbeingImpactNote?.trim() ||
            'Custom scenario lifestyle & workload shift.',
          directRipple:
            manualSpec.directRipple?.trim() ||
            `Revenue ×${Number(manualSpec.revenueFactor || 1).toFixed(2)}, Cost ×${Number(manualSpec.operatingCostFactor || 1).toFixed(2)}${shockAmount ? `, Month-${shockMonth ?? 6} shock ${shockAmount}` : ''}.`,
          secondOrderRipple:
            manualSpec.secondOrderRipple?.trim() ||
            'Compounds cash reserves, runway stability, and pivot flexibility.',
          sourceClassification: 'user_estimate',
          createdAt: new Date().toISOString(),
        };
      }

      const updatedInput: DecisionInput = {
        ...input,
        customScenarios: [...(input.customScenarios || []), spec],
        evidenceRegister: [
          ...input.evidenceRegister,
          {
            id: `ev-${spec.id}`,
            variableKey: spec.id,
            label: `Scenario: ${spec.name}`,
            value: `Rev ×${spec.revenueFactor}, Cost ×${spec.operatingCostFactor}`,
            unit: spec.tone,
            sourceClassification: spec.sourceClassification,
            uncertaintyRange:
              spec.shockMonth && spec.shockAmount
                ? `Month ${spec.shockMonth}: ${spec.shockAmount >= 0 ? '+' : ''}${spec.shockAmount} ${input.currency}`
                : 'Continuous horizon shift',
            timestamp: spec.createdAt,
            notes: spec.description,
          },
        ],
      };

      saveDecision(updatedInput);
      const result = runFullSimulation(updatedInput);
      saveSimulationVersion(updatedInput, result);

      res.json({ scenario: spec, input: updatedInput, result, aiNotice });
    } catch (err) {
      res.status(400).json({
        error:
          (err as Error).message ||
          'Failed to analyze and execute custom scenario.',
      });
    }
  });

  app.delete('/api/scenarios/:decisionId/:scenarioId', (req, res) => {
    try {
      const bundle = getDecisionBundle(req.params.decisionId);
      if (!bundle) {
        res.status(404).json({ error: 'Decision not found.' });
        return;
      }
      const updatedInput: DecisionInput = {
        ...bundle.input,
        customScenarios: (bundle.input.customScenarios || []).filter(
          (s) => s.id !== req.params.scenarioId
        ),
      };
      saveDecision(updatedInput);
      const result = runFullSimulation(updatedInput);
      saveSimulationVersion(updatedInput, result);
      res.json({ input: updatedInput, result });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // AI Endpoints (Module 1, 2, 3, 13)
  app.post('/api/ai/classify', async (req, res) => {
    try {
      const { prompt } = req.body as { prompt: string };
      if (!prompt || prompt.trim().length < 8) {
        res.status(400).json({ error: 'Please enter at least 8 characters.' });
        return;
      }
      try {
        const classification = await classifyPromptWithGemini(prompt.trim());
        res.json({ classification, engine: 'gemini' });
      } catch (geminiErr) {
        const aiNotice = describeGeminiFallbackReason(geminiErr);
        const classification = classifyPromptLocally(prompt.trim());
        res.json({ classification, engine: 'local_fallback', aiNotice });
      }
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || 'Unable to classify prompt.' });
    }
  });

  app.post('/api/ai/everyday', async (req, res) => {
    try {
      const { prompt, clarifications, isFollowUp } = req.body as {
        prompt: string;
        clarifications?: string[];
        isFollowUp?: boolean;
      };
      if (!prompt || prompt.trim().length < 2) {
        res.status(400).json({ error: 'Please enter a question.' });
        return;
      }
      const additionalContext = Array.isArray(clarifications)
        ? clarifications
            .filter((answer): answer is string => typeof answer === 'string' && answer.trim().length > 0)
            .map((answer, index) => `${index + 1}. ${answer.trim()}`)
            .join('\n')
        : '';
      try {
        const result = await answerEverydayPromptWithGemini(
          prompt.trim(),
          additionalContext,
          isFollowUp === true
        );
        res.json({ result, engine: 'gemini' });
      } catch (geminiErr) {
        const status =
          geminiErr && typeof geminiErr === 'object' && 'status' in geminiErr
            ? Number((geminiErr as { status?: unknown }).status)
            : undefined;
        console.warn('Everyday Gemini request failed; returning local fallback.', {
          status: Number.isFinite(status) ? status : undefined,
          name: geminiErr instanceof Error ? geminiErr.name : 'UnknownError',
        });
        const aiNotice = describeGeminiFallbackReason(geminiErr);
        const result = answerEverydayPromptLocally(prompt.trim(), additionalContext);
        res.json({ result, engine: 'local_fallback', aiNotice });
      }
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || 'Unable to answer prompt.' });
    }
  });

  app.post('/api/ai/parse-decision', async (req, res) => {
    try {
      const { prompt } = req.body as { prompt: string };
      if (!prompt || prompt.trim().length < 8) {
        res.status(400).json({ error: 'Please describe your decision in at least 8 characters.' });
        return;
      }
      try {
        const parsed = await parseDecisionWithGemini(prompt.trim());
        res.json({ parsed, engine: 'gemini' });
      } catch (geminiErr) {
        const aiNotice = describeGeminiFallbackReason(geminiErr);
        console.warn('Decision parser fallback:', aiNotice);
        const parsed = parseDecisionLocally(prompt.trim());
        res.json({ parsed, engine: 'local_fallback', aiNotice });
      }
    } catch (err) {
      res.status(400).json({
        error: (err as Error).message || 'Invalid decision prompt.',
      });
    }
  });

  app.post('/api/ai/explain-simulation', async (req, res) => {
    try {
      const { input, result } = req.body as {
        input: DecisionInput;
        result: FullSimulationResult;
      };
      if (!input || !result) {
        res.status(400).json({ error: 'input and result are required.' });
        return;
      }
      try {
        const explanation = await explainSimulationWithGemini(input, result);
        res.json({ explanation, engine: 'gemini' });
      } catch (geminiErr) {
        const aiNotice = describeGeminiFallbackReason(geminiErr);
        console.warn('Explanation fallback:', aiNotice);
        const explanation = explainSimulationLocally(input, result);
        res.json({ explanation, engine: 'local_fallback', aiNotice });
      }
    } catch (err) {
      res.status(400).json({
        error: (err as Error).message || 'Unable to generate explanation.',
      });
    }
  });

  // Vite middleware in dev / static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`AI Decision Consequence Simulator running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
