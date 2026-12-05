import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createDemoIndiaBusinessDecision } from '../src/engine/demoData';
import { runFullSimulation } from '../src/engine/index';
import {
  DecisionInput,
  FullSimulationResult,
  FutureBranchCheckpoint,
  WhatIfOverrides,
} from '../src/types/decision';

const dbPath = path.resolve(
  process.cwd(),
  process.env.SQLITE_DB_PATH || './data/decisions.sqlite'
);

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (db) return db;
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      input_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS simulation_versions (
      version_id TEXT PRIMARY KEY,
      decision_id TEXT NOT NULL,
      seed INTEGER NOT NULL,
      iterations INTEGER NOT NULL,
      input_json TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS future_branches (
      id TEXT PRIMARY KEY,
      decision_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS what_if_experiments (
      id TEXT PRIMARY KEY,
      decision_id TEXT NOT NULL,
      name TEXT NOT NULL,
      overrides_json TEXT NOT NULL,
      delta_summary_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  seedDemoIfEmpty(db);
  return db;
}

function seedDemoIfEmpty(database: DatabaseSync): void {
  const row = database.prepare('SELECT COUNT(*) as cnt FROM decisions').get() as {
    cnt: number;
  };
  if (row && row.cnt > 0) return;

  const demo = createDemoIndiaBusinessDecision();
  const result = runFullSimulation(demo);
  const now = new Date().toISOString();

  database
    .prepare(
      'INSERT INTO decisions (id, title, input_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(demo.id, demo.title, JSON.stringify(demo), now, now);

  database
    .prepare(
      'INSERT INTO simulation_versions (version_id, decision_id, seed, iterations, input_json, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      result.versionId,
      demo.id,
      result.seed,
      result.iterations,
      JSON.stringify(demo),
      JSON.stringify(result),
      now
    );
}

export interface DecisionListItem {
  id: string;
  title: string;
  currency: string;
  locationContext: string;
  timeHorizonMonths: number;
  alternativesCount: number;
  missingEssentialCount: number;
  updatedAt: string;
}

export function listDecisions(): DecisionListItem[] {
  const database = getDb();
  const rows = database
    .prepare('SELECT id, title, input_json, updated_at FROM decisions ORDER BY updated_at DESC')
    .all() as { id: string; title: string; input_json: string; updated_at: string }[];

  return rows.map((r) => {
    const inp = JSON.parse(r.input_json) as DecisionInput;
    return {
      id: r.id,
      title: r.title,
      currency: inp.currency,
      locationContext: inp.locationContext,
      timeHorizonMonths: inp.timeHorizonMonths,
      alternativesCount: inp.alternatives.length,
      missingEssentialCount: inp.missingInfo.filter(
        (m) => m.tier === 'essential' && m.status !== 'user_provided'
      ).length,
      updatedAt: r.updated_at,
    };
  });
}

export function getDecisionBundle(id: string): {
  input: DecisionInput;
  latestResult: FullSimulationResult;
  versions: { versionId: string; seed: number; iterations: number; createdAt: string }[];
  branches: FutureBranchCheckpoint[];
  whatIfs: {
    id: string;
    name: string;
    overrides: WhatIfOverrides;
    deltaSummary: Record<string, unknown>;
    createdAt: string;
  }[];
} | null {
  const database = getDb();
  const row = database
    .prepare('SELECT input_json FROM decisions WHERE id = ?')
    .get(id) as { input_json: string } | undefined;

  if (!row) return null;
  const input = JSON.parse(row.input_json) as DecisionInput;
  if (input.id === 'demo-india-business-vs-job' && !input.customScenarios) {
    input.customScenarios = createDemoIndiaBusinessDecision().customScenarios;
    saveDecision(input);
    const refreshed = runFullSimulation(input);
    saveSimulationVersion(input, refreshed);
  }

  const verRows = database
    .prepare(
      'SELECT version_id, seed, iterations, result_json, created_at FROM simulation_versions WHERE decision_id = ? ORDER BY created_at DESC LIMIT 20'
    )
    .all(id) as {
    version_id: string;
    seed: number;
    iterations: number;
    result_json: string;
    created_at: string;
  }[];

  let latestResult: FullSimulationResult;
  if (verRows.length > 0) {
    latestResult = JSON.parse(verRows[0].result_json) as FullSimulationResult;
  } else {
    latestResult = runFullSimulation(input);
    saveSimulationVersion(input, latestResult);
  }

  const branchRows = database
    .prepare(
      'SELECT payload_json FROM future_branches WHERE decision_id = ? ORDER BY created_at DESC'
    )
    .all(id) as { payload_json: string }[];

  const whatIfRows = database
    .prepare(
      'SELECT id, name, overrides_json, delta_summary_json, created_at FROM what_if_experiments WHERE decision_id = ? ORDER BY created_at DESC'
    )
    .all(id) as {
    id: string;
    name: string;
    overrides_json: string;
    delta_summary_json: string;
    created_at: string;
  }[];

  return {
    input,
    latestResult,
    versions: verRows.map((v) => ({
      versionId: v.version_id,
      seed: v.seed,
      iterations: v.iterations,
      createdAt: v.created_at,
    })),
    branches: branchRows.map((b) => JSON.parse(b.payload_json) as FutureBranchCheckpoint),
    whatIfs: whatIfRows.map((w) => ({
      id: w.id,
      name: w.name,
      overrides: JSON.parse(w.overrides_json) as WhatIfOverrides,
      deltaSummary: JSON.parse(w.delta_summary_json) as Record<string, unknown>,
      createdAt: w.created_at,
    })),
  };
}

export function saveDecision(input: DecisionInput): void {
  const database = getDb();
  const now = new Date().toISOString();
  const existing = database
    .prepare('SELECT id FROM decisions WHERE id = ?')
    .get(input.id);

  if (existing) {
    database
      .prepare(
        'UPDATE decisions SET title = ?, input_json = ?, updated_at = ? WHERE id = ?'
      )
      .run(input.title, JSON.stringify({ ...input, updatedAt: now }), now, input.id);
  } else {
    database
      .prepare(
        'INSERT INTO decisions (id, title, input_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(input.id, input.title, JSON.stringify({ ...input, updatedAt: now }), now, now);
  }
}

export function saveSimulationVersion(
  input: DecisionInput,
  result: FullSimulationResult
): void {
  const database = getDb();
  const now = new Date().toISOString();
  database
    .prepare(
      'INSERT OR REPLACE INTO simulation_versions (version_id, decision_id, seed, iterations, input_json, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      result.versionId,
      input.id,
      result.seed,
      result.iterations,
      JSON.stringify(input),
      JSON.stringify(result),
      now
    );
}

export function getSimulationVersion(
  versionId: string
): { input: DecisionInput; result: FullSimulationResult } | null {
  const database = getDb();
  const row = database
    .prepare('SELECT input_json, result_json FROM simulation_versions WHERE version_id = ?')
    .get(versionId) as { input_json: string; result_json: string } | undefined;
  if (!row) return null;
  return {
    input: JSON.parse(row.input_json) as DecisionInput,
    result: JSON.parse(row.result_json) as FullSimulationResult,
  };
}

export function saveFutureBranch(branch: FutureBranchCheckpoint): void {
  const database = getDb();
  const now = new Date().toISOString();
  database
    .prepare(
      'INSERT OR REPLACE INTO future_branches (id, decision_id, payload_json, created_at) VALUES (?, ?, ?, ?)'
    )
    .run(branch.id, branch.decisionId, JSON.stringify(branch), now);
}

export function deleteFutureBranch(branchId: string): void {
  const database = getDb();
  database.prepare('DELETE FROM future_branches WHERE id = ?').run(branchId);
}

export function saveWhatIfExperiment(
  id: string,
  decisionId: string,
  name: string,
  overrides: WhatIfOverrides,
  deltaSummary: Record<string, unknown>
): void {
  const database = getDb();
  const now = new Date().toISOString();
  database
    .prepare(
      'INSERT OR REPLACE INTO what_if_experiments (id, decision_id, name, overrides_json, delta_summary_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(
      id,
      decisionId,
      name,
      JSON.stringify(overrides),
      JSON.stringify(deltaSummary),
      now
    );
}

export function deleteDecision(id: string): void {
  const database = getDb();
  database.prepare('DELETE FROM simulation_versions WHERE decision_id = ?').run(id);
  database.prepare('DELETE FROM future_branches WHERE decision_id = ?').run(id);
  database.prepare('DELETE FROM what_if_experiments WHERE decision_id = ?').run(id);
  database.prepare('DELETE FROM decisions WHERE id = ?').run(id);
}
