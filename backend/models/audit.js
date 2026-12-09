/**
 * One row per call. The API key and restricted section text are never written.
 */

import { DatabaseSync } from "node:sqlite";
import { DATABASE_PATH } from "./corpus.js";

const TEAMS = new Set(["hr", "finance", "general", "unauthorized"]);
const OUTCOMES = new Set(["answered", "not_found", "unauthorized", "error"]);

export function recordCall({ team, tool, query, outcome }) {
  const db = new DatabaseSync(DATABASE_PATH);
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        time TEXT NOT NULL,
        team TEXT NOT NULL,
        tool TEXT NOT NULL,
        query TEXT NOT NULL,
        outcome TEXT NOT NULL
      )
    `);
    db.prepare(`
      INSERT INTO audit_log (time, team, tool, query, outcome)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      new Date().toISOString(),
      TEAMS.has(team) ? team : "unauthorized",
      String(tool ?? "").slice(0, 80),
      String(query ?? "").slice(0, 500),
      OUTCOMES.has(outcome) ? outcome : "error",
    );
  } catch {
    console.error("Audit log failed");
  } finally {
    db.close();
  }
}
