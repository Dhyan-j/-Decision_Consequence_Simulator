import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Check,
  FileText,
  FolderKanban,
  GitFork,
  Network,
  Palette,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { ConsequenceMapView } from './components/ConsequenceMapView';
import { EverydayAssistantPage } from './components/EverydayAssistantPage';
import {
  DecisionListSummary,
  EvidenceAndDecisionsView,
} from './components/EvidenceAndDecisionsView';
import { FutureBranchingView } from './components/FutureBranchingView';
import { FutureSimulatorView } from './components/FutureSimulatorView';
import {
  createEmptyDecisionDraft,
  NewDecisionWizard,
  WizardStep,
} from './components/NewDecisionWizard';
import { OverviewDashboard } from './components/OverviewDashboard';
import { PossibilitiesFlowchartView } from './components/PossibilitiesFlowchartView';
import { RiskSensitivityView } from './components/RiskSensitivityView';
import { ThemeSettingsPage } from './components/ThemeSettingsPage';
import type { AppTheme } from './components/ThemeSettingsPage';
import { WhatIfLabView } from './components/WhatIfLabView';
import {
  AIExplanationPayload,
  DecisionInput,
  FullSimulationResult,
  FutureBranchCheckpoint,
  ScenarioName,
} from './types/decision';
import { exportSimulationPdf } from './utils/format';

type JourneyStage = WizardStep | 'explore';

type ExploreTab =
  | 'dashboard'
  | 'flowchart'
  | 'simulator'
  | 'consequences'
  | 'whatif-branch'
  | 'risk'
  | 'records';

const JOURNEY_STEPS: { id: JourneyStage; num: number; label: string }[] = [
  { id: 'intake', num: 1, label: 'Describe Scenario' },
  { id: 'clarify', num: 2, label: 'Clarify Missing Info' },
  { id: 'paths', num: 3, label: 'Review Paths' },
  { id: 'explore', num: 4, label: 'Simulate & Explore' },
];

const EXPLORE_TABS: {
  id: ExploreTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Summary', icon: BarChart3 },
  { id: 'flowchart', label: 'Possibilities Flowchart', icon: GitFork },
  { id: 'simulator', label: 'Timeline & Cash Flow', icon: Activity },
  { id: 'consequences', label: 'Consequence Map', icon: Network },
  { id: 'whatif-branch', label: 'What-If & Branching', icon: SlidersHorizontal },
  { id: 'risk', label: 'Risk & Sensitivity', icon: ShieldCheck },
  { id: 'records', label: 'Evidence & Export', icon: FileText },
];

export default function App() {
  // Always begin cleanly on Stage 1 (Scenario Intake) — never overwhelm upfront
  const [stage, setStage] = useState<JourneyStage>('intake');
  const [everydayPage, setEverydayPage] = useState(false);
  const [themePage, setThemePage] = useState(false);
  const [everydayPrompt, setEverydayPrompt] = useState('');
  const [everydayClassificationReason, setEverydayClassificationReason] = useState('');
  const [theme, setTheme] = useState<AppTheme>(() => {
    const savedTheme = window.localStorage.getItem('dcs-app-theme');
    return savedTheme === 'midnight' || savedTheme === 'sage' ? savedTheme : 'modern';
  });
  const [exploreTab, setExploreTab] = useState<ExploreTab>('dashboard');
  const [whatIfSubMode, setWhatIfSubMode] = useState<'what-if' | 'branches'>('what-if');
  const [recordsSubMode, setRecordsSubMode] = useState<'evidence' | 'decisions' | 'reports'>(
    'evidence'
  );
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);

  const [draft, setDraft] = useState<DecisionInput>(() => createEmptyDecisionDraft());
  const [decisionsList, setDecisionsList] = useState<DecisionListSummary[]>([]);
  const [input, setInput] = useState<DecisionInput | null>(null);
  const [result, setResult] = useState<FullSimulationResult | null>(null);
  const [versions, setVersions] = useState<
    { versionId: string; seed: number; iterations: number; createdAt: string }[]
  >([]);
  const [branches, setBranches] = useState<FutureBranchCheckpoint[]>([]);
  const [selectedAltId, setSelectedAltId] = useState<string>('');

  const [loadError, setLoadError] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);

  const [explanation, setExplanation] = useState<AIExplanationPayload | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);

  const refreshSavedList = useCallback(async () => {
    try {
      const listRes = await fetch('/api/decisions');
      const listData = await listRes.json();
      if (listRes.ok) {
        setDecisionsList((listData.decisions || []) as DecisionListSummary[]);
      }
    } catch {
      // Quietly ignore list fetch failure on initial mount; intake still works
    }
  }, []);

  useEffect(() => {
    refreshSavedList();
  }, [refreshSavedList]);

  useEffect(() => {
    window.localStorage.setItem('dcs-app-theme', theme);
  }, [theme]);

  const loadDecisionIntoExplore = useCallback(
    async (targetId: string, openTab: ExploreTab = 'dashboard') => {
      setLoadError(null);
      try {
        const bundleRes = await fetch(`/api/decisions/${encodeURIComponent(targetId)}`);
        const bundle = await bundleRes.json();
        if (!bundleRes.ok) throw new Error(bundle.error || 'Failed to load decision bundle');

        setInput(bundle.input);
        setDraft(structuredClone(bundle.input));
        setResult(bundle.latestResult);
        setVersions(bundle.versions || []);
        setBranches(bundle.branches || []);
        setSelectedAltId(
          bundle.latestResult?.alternatives?.[1]?.alternative.id ||
            bundle.latestResult?.alternatives?.[0]?.alternative.id ||
            ''
        );
        setExplanation(null);
        setExplainError(null);
        setShowSavedDrawer(false);
        setExploreTab(openTab);
        setStage('explore');
        await refreshSavedList();
      } catch (err) {
        setLoadError((err as Error).message);
      }
    },
    [refreshSavedList]
  );

  const handleRunSimulation = async (
    updatedInput: DecisionInput,
    sensitivityTargetAltId?: string
  ) => {
    setSimulating(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: updatedInput, sensitivityTargetAltId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Simulation failed');

      setInput(data.input);
      setDraft(structuredClone(data.input));
      setResult(data.result);
      setExplanation(null);
      setExplainError(null);
      setSelectedAltId(
        data.result?.alternatives?.[1]?.alternative.id ||
          data.result?.alternatives?.[0]?.alternative.id ||
          ''
      );
      await refreshSavedList();

      const bundleRes = await fetch(`/api/decisions/${encodeURIComponent(data.input.id)}`);
      if (bundleRes.ok) {
        const bundle = await bundleRes.json();
        setVersions(bundle.versions || []);
        setBranches(bundle.branches || []);
      }

      if (!sensitivityTargetAltId) {
        setExploreTab('dashboard');
        setStage('explore');
      }
    } catch (err) {
      setLoadError((err as Error).message);
    } finally {
      setSimulating(false);
    }
  };

  const handleGenerateExplanation = async () => {
    if (!input || !result) return;
    setExplaining(true);
    setExplainError(null);
    try {
      const res = await fetch('/api/ai/explain-simulation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input, result }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to synthesize explanation');
      setExplanation(data.explanation);
    } catch (err) {
      setExplainError((err as Error).message);
    } finally {
      setExplaining(false);
    }
  };

  const handleCreateBranch = async (
    parentAltId: string,
    branchAtMonth: number,
    scenarioBasis: ScenarioName
  ) => {
    if (!input) return;
    const res = await fetch('/api/branches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input,
        parentAlternativeId: parentAltId,
        branchAtMonth,
        scenarioBasis,
      }),
    });
    const data = await res.json();
    if (res.ok && data.branch) {
      setBranches((prev) => [data.branch, ...prev]);
    }
  };

  const handleDeleteBranch = async (branchId: string) => {
    await fetch(`/api/branches/${encodeURIComponent(branchId)}`, { method: 'DELETE' });
    setBranches((prev) => prev.filter((b) => b.id !== branchId));
  };

  const handleDeleteDecision = async (id: string) => {
    await fetch(`/api/decisions/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await refreshSavedList();
    if (input?.id === id) {
      setInput(null);
      setResult(null);
      setDraft(createEmptyDecisionDraft());
      setStage('intake');
    }
  };

  const handleLoadVersion = async (versionId: string) => {
    const res = await fetch(`/api/versions/${encodeURIComponent(versionId)}`);
    const data = await res.json();
    if (res.ok) {
      setInput(data.input);
      setResult(data.result);
    }
  };

  const handleStartFreshScenario = () => {
    setEverydayPage(false);
    setThemePage(false);
    setDraft(createEmptyDecisionDraft());
    setLoadError(null);
    setStage('intake');
  };

  const handleNavigateFromDashboard = (target: string) => {
    if (target === 'new') {
      if (input) setDraft(structuredClone(input));
      setStage('clarify');
      return;
    }
    if (target === 'branches') {
      setWhatIfSubMode('branches');
      setExploreTab('whatif-branch');
      return;
    }
    if (target === 'what-if') {
      setWhatIfSubMode('what-if');
      setExploreTab('whatif-branch');
      return;
    }
    if (target === 'evidence' || target === 'decisions' || target === 'reports') {
      setRecordsSubMode(target);
      setExploreTab('records');
      return;
    }
    if (
      target === 'flowchart' ||
      target === 'simulator' ||
      target === 'consequences' ||
      target === 'risk'
    ) {
      setExploreTab(target);
    }
  };

  const currentStageIndex = JOURNEY_STEPS.findIndex((s) => s.id === stage);

  const canJumpToStep = (targetStage: JourneyStage): boolean => {
    if (targetStage === 'intake') return true;
    if (targetStage === 'clarify') return draft.alternatives.length > 0 || Boolean(draft.title);
    if (targetStage === 'paths') return draft.alternatives.length > 0;
    if (targetStage === 'explore') return Boolean(input && result);
    return false;
  };

  return (
    <div className="app-theme-shell min-h-screen flex flex-col" data-app-theme={theme}>
      <div className="flex min-w-0 flex-1 flex-col">
      {/* Clean Top Journey Header */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 shrink">
            <button
              type="button"
              onClick={handleStartFreshScenario}
              className="text-left focus-visible:outline-none min-w-0"
            >
              <div className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
                Decision Consequence Simulator
              </div>
              {stage === 'explore' && input && (
                <div className="text-xs text-slate-500 truncate max-w-[220px] xl:max-w-xs">
                  {input.title}
                </div>
              )}
            </button>
          </div>

          {/* 4-Step Progressive Journey Indicator */}
          {!everydayPage && !themePage ? (
            <nav aria-label="Decision Workflow Steps" className="flex items-center gap-1 shrink-0">
              {JOURNEY_STEPS.map((stepObj, idx) => {
              const isCurrent = stepObj.id === stage;
              const isCompleted = idx < currentStageIndex;
              const unlocked = canJumpToStep(stepObj.id);
              return (
                <React.Fragment key={stepObj.id}>
                  <button
                    type="button"
                    disabled={!unlocked}
                    onClick={() => unlocked && setStage(stepObj.id)}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      isCurrent
                        ? 'bg-blue-50 text-blue-800 border border-blue-200'
                        : isCompleted
                          ? 'text-emerald-700 hover:bg-slate-100'
                          : unlocked
                            ? 'text-slate-600 hover:bg-slate-100'
                            : 'text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full text-[10px] font-mono inline-flex items-center justify-center shrink-0 ${
                        isCurrent
                          ? 'bg-blue-700 text-white'
                          : isCompleted
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {isCompleted ? <Check className="w-2.5 h-2.5" aria-hidden="true" /> : stepObj.num}
                    </span>
                    <span className="hidden lg:inline">{stepObj.label}</span>
                  </button>
                  {idx < JOURNEY_STEPS.length - 1 && (
                    <span className="text-slate-300 text-xs hidden sm:inline" aria-hidden="true">
                      /
                    </span>
                  )}
                </React.Fragment>
              );
              })}
            </nav>
          ) : (
            <div className="hidden sm:block text-xs font-semibold text-indigo-700">
              {everydayPage ? 'Everyday assistant' : 'Theme settings'}
            </div>
          )}

          {/* Minimal Right Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {decisionsList.length > 0 && (
              <button
                type="button"
                onClick={() => setShowSavedDrawer(true)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap inline-flex items-center gap-1.5"
              >
                <FolderKanban className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Saved ({decisionsList.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setThemePage((current) => !current)}
              aria-label={themePage ? 'Close theme settings' : 'Open theme settings'}
              title="Themes"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <Palette className="h-4 w-4" aria-hidden="true" />
            </button>
            {!themePage && stage === 'explore' && input && result && (
              <>
                <button
                  type="button"
                  onClick={() => exportSimulationPdf(input, result, explanation, branches)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Export PDF
                </button>
                <button
                  type="button"
                  onClick={handleStartFreshScenario}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  New Scenario
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {themePage ? (
          <ThemeSettingsPage
            theme={theme}
            onChangeTheme={setTheme}
            onBack={() => setThemePage(false)}
          />
        ) : (
          <>
        {loadError && (
          <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
            {loadError}
          </div>
        )}

        {/* STAGES 1–3: Progressive Guided Builder (Only active step renders!) */}
        {!everydayPage && stage !== 'explore' && (
          <NewDecisionWizard
            step={stage}
            onStepChange={(next) => setStage(next)}
            draft={draft}
            onChangeDraft={setDraft}
            onRunSimulation={(updated) => handleRunSimulation(updated)}
            simulating={simulating}
            onEverydayPrompt={(prompt, reason) => {
              setEverydayPrompt(prompt);
              setEverydayClassificationReason(reason);
              setEverydayPage(true);
            }}
          />
        )}

        {everydayPage && (
          <EverydayAssistantPage
            initialPrompt={everydayPrompt}
            classificationReason={everydayClassificationReason}
            onBack={() => setEverydayPage(false)}
          />
        )}

        {/* STAGE 4: Focused Results & Flowchart Explorer (Only unlocked after simulation!) */}
        {stage === 'explore' && input && result && (
          <div className="space-y-6">
            {/* Clean Single-Row Focused Module Switcher */}
            <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex items-center justify-between gap-2 overflow-x-auto">
              <div className="flex items-center gap-1 shrink-0">
                {EXPLORE_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = exploreTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setExploreTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-blue-50 text-blue-800'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  setDraft(structuredClone(input));
                  setStage('clarify');
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Edit Answers
              </button>
            </div>

            {/* Active Stage 4 View — strictly 1 module rendered at a time */}
            {exploreTab === 'dashboard' && (
              <OverviewDashboard
                input={input}
                result={result}
                explanation={explanation}
                explaining={explaining}
                explainError={explainError}
                onGenerateExplanation={handleGenerateExplanation}
                onNavigate={handleNavigateFromDashboard}
                onSelectAlternative={setSelectedAltId}
              />
            )}

            {exploreTab === 'flowchart' && (
              <PossibilitiesFlowchartView
                input={input}
                result={result}
                onScenarioExecuted={(updatedInput, updatedResult) => {
                  setInput(updatedInput);
                  setDraft(structuredClone(updatedInput));
                  setResult(updatedResult);
                  setExplanation(null);
                }}
              />
            )}

            {exploreTab === 'simulator' && (
              <FutureSimulatorView
                input={input}
                result={result}
                selectedAltId={selectedAltId}
                onSelectAltId={setSelectedAltId}
              />
            )}

            {exploreTab === 'consequences' && (
              <ConsequenceMapView
                result={result}
                selectedAltId={selectedAltId}
                onSelectAltId={setSelectedAltId}
              />
            )}

            {exploreTab === 'whatif-branch' && (
              <div className="space-y-5">
                <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setWhatIfSubMode('what-if')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      whatIfSubMode === 'what-if'
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    What-If Parameter Lab
                  </button>
                  <button
                    type="button"
                    onClick={() => setWhatIfSubMode('branches')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      whatIfSubMode === 'branches'
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Dynamic Future Branching
                  </button>
                </div>

                {whatIfSubMode === 'what-if' ? (
                  <WhatIfLabView
                    input={input}
                    baselineResult={result}
                    onRefreshSaved={refreshSavedList}
                  />
                ) : (
                  <FutureBranchingView
                    input={input}
                    result={result}
                    branches={branches}
                    onCreateBranch={handleCreateBranch}
                    onDeleteBranch={handleDeleteBranch}
                  />
                )}
              </div>
            )}

            {exploreTab === 'risk' && (
              <RiskSensitivityView
                input={input}
                result={result}
                onChangeSensitivityTarget={(altId) => handleRunSimulation(input, altId)}
              />
            )}

            {exploreTab === 'records' && (
              <div className="space-y-5">
                <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setRecordsSubMode('evidence')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      recordsSubMode === 'evidence'
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Evidence Register
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecordsSubMode('reports')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      recordsSubMode === 'reports'
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Reports & Version History
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecordsSubMode('decisions')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      recordsSubMode === 'decisions'
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Saved Decisions ({decisionsList.length})
                  </button>
                </div>

                <EvidenceAndDecisionsView
                  mode={recordsSubMode}
                  input={input}
                  result={result}
                  explanation={explanation}
                  branches={branches}
                  decisionsList={decisionsList}
                  versions={versions}
                  onLoadDecision={(id) => loadDecisionIntoExplore(id)}
                  onDeleteDecision={handleDeleteDecision}
                  onLoadVersion={handleLoadVersion}
                />
              </div>
            )}
          </div>
        )}
          </>
        )}
      </main>
      </div>

      {/* Subtle Saved Decisions Drawer (Only rendered when user explicitly clicks Saved Decisions) */}
      {showSavedDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setShowSavedDrawer(false)}
          />
          <div className="relative w-full max-w-md bg-white h-full border-l border-slate-200 flex flex-col z-10 shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Saved Decision Simulations</h2>
                <p className="text-xs text-slate-500">
                  Resume a previous analysis or inspect its flowchart.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close saved decisions"
                onClick={() => setShowSavedDrawer(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {decisionsList.map((dec) => (
                <div
                  key={dec.id}
                  className="p-4 border border-slate-200 rounded-xl space-y-2.5 bg-slate-50/50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{dec.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {dec.locationContext} · {dec.timeHorizonMonths}m · {dec.alternativesCount}{' '}
                        paths
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${dec.title}`}
                      onClick={() => handleDeleteDecision(dec.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => loadDecisionIntoExplore(dec.id, 'dashboard')}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                    >
                      Open Results
                    </button>
                    <button
                      type="button"
                      onClick={() => loadDecisionIntoExplore(dec.id, 'flowchart')}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                    >
                      Open Flowchart
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
