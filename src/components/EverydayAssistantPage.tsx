import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw, Sparkles } from 'lucide-react';
import { EverydayScenarioResults } from './EverydayScenarioResults';
import { EverydayWorkflowResult } from '../types/everyday';

interface EverydayAssistantPageProps {
  initialPrompt: string;
  classificationReason: string;
  onBack: () => void;
}

export const EverydayAssistantPage: React.FC<EverydayAssistantPageProps> = ({
  initialPrompt,
  classificationReason,
  onBack,
}) => {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [result, setResult] = useState<EverydayWorkflowResult | null>(null);
  const [questions, setQuestions] = useState<string[]>([]);
  const [answers, setAnswers] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const requestWorkflow = useCallback(
    async (promptToUse: string, clarifications: string[] = [], isFollowUp = false) => {
      if (!promptToUse.trim()) {
        setError('Enter an everyday question or task first.');
        return;
      }
      setLoading(true);
      setError(null);
      setNotice(null);
      setResult(null);
      setQuestions([]);
      if (!isFollowUp) setAnswers([]);
      try {
        const response = await fetch('/api/ai/everyday', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: promptToUse.trim(),
            clarifications,
            isFollowUp,
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Could not build the everyday scenario plan.');
        }

        const workflow = data.result as EverydayWorkflowResult;
        if (workflow.status === 'clarify') {
          setQuestions(workflow.clarificationQuestions);
          setAnswers(workflow.clarificationQuestions.map(() => ''));
        } else {
          setResult(workflow);
        }
        if (data.aiNotice) setNotice(data.aiNotice);
      } catch (requestError) {
        setError((requestError as Error).message);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    setPrompt(initialPrompt);
    if (initialPrompt.trim()) {
      void requestWorkflow(initialPrompt);
    }
  }, [initialPrompt, requestWorkflow]);

  const handleFollowUp = () => {
    if (answers.some((answer) => !answer.trim())) {
      setError('Answer each question so the paths can reflect your situation.');
      return;
    }
    void requestWorkflow(prompt, answers, true);
  };

  const scenarioContext = [prompt.trim(), ...answers.filter((answer) => answer.trim())].join(' · ');

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <div className="absolute -right-10 -top-14 h-48 w-48 rounded-full bg-indigo-100/70 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Everyday assistant
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              Everyday questions, their next steps.
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              This is a separate workflow for casual questions and everyday tasks. It can ask for
              useful context, then give you three practical approaches and a scenario-specific map.
            </p>
            {classificationReason && (
              <p className="text-xs text-slate-500">{classificationReason}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to decision workflow
          </button>
        </div>

        <div className="relative mt-7 space-y-3">
          <label htmlFor="everyday-prompt" className="text-xs font-semibold text-slate-700">
            Your everyday question or task
          </label>
          <textarea
            id="everyday-prompt"
            rows={3}
            value={prompt}
            onChange={(event) => {
              setPrompt(event.target.value);
              setResult(null);
              setQuestions([]);
              setAnswers([]);
              setError(null);
              setNotice(null);
            }}
            placeholder="Ask a general question or describe what you want to get done..."
            className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm leading-relaxed text-slate-900 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Everyday prompts stay separate from financial decision simulations.
            </p>
            <button
              type="button"
              onClick={() => void requestWorkflow(prompt)}
              disabled={loading || !prompt.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Working on it...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Get an answer
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {loading && (
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-5 text-sm text-indigo-800">
          Gathering context and building your response...
        </div>
      )}

      {questions.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 sm:p-7 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">A little more context</h2>
            <p className="mt-1 text-xs text-slate-600">
              Answer what you can; these details will shape all three paths.
            </p>
          </div>
          {questions.map((question, index) => (
            <label key={`follow-up-${index}`} className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700">{question}</span>
              <textarea
                rows={2}
                value={answers[index] || ''}
                onChange={(event) =>
                  setAnswers((current) =>
                    current.map((answer, answerIndex) =>
                      answerIndex === index ? event.target.value : answer
                    )
                  )
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-400 focus:ring-4 focus:ring-amber-100"
              />
            </label>
          ))}
          <button
            type="button"
            onClick={handleFollowUp}
            disabled={loading}
            className="rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
          >
            Continue with these details
          </button>
        </section>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
          {notice}
        </div>
      )}

      {result && (
        <EverydayScenarioResults prompt={scenarioContext} result={result} />
      )}
    </div>
  );
};
