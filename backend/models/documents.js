import { DatabaseSync } from "node:sqlite";
import { DATABASE_PATH } from "./corpus.js";

const NOT_FOUND = { result: "not_found" };

function openDatabase() {
  const db = new DatabaseSync(DATABASE_PATH);
  const ready = db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'documents'",
  ).get();
  if (!ready) {
    db.close();
    throw new Error("Section index is missing. Run ingest first.");
  }
  return db;
}

export function listSources(team) {
  const db = openDatabase();
  try {
    return db.prepare(`
      SELECT doc_id, title, team, version, doc_date
      FROM documents
      WHERE team = 'all' OR team = ?
      ORDER BY doc_id
    `).all(team);
  } finally {
    db.close();
  }
}

export function readSection(team, docId, sectionId) {
  const db = openDatabase();
  try {
    const row = db.prepare(`
      SELECT s.doc_id, s.section_id, s.heading, s.chapter, s.body, d.team
      FROM sections s
      JOIN documents d ON d.doc_id = s.doc_id
      WHERE s.doc_id = ? AND s.section_id = ?
    `).get(docId, sectionId);
    const visible = row && (row.team === "all" || row.team === team);
    if (!visible) return NOT_FOUND;
    return {
      result: "found",
      doc_id: row.doc_id,
      section_id: row.section_id,
      chapter: row.chapter,
      heading: row.heading,
      body: row.body,
    };
  } finally {
    db.close();
  }
}
