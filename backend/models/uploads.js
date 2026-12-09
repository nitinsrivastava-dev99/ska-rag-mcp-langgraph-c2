/**
 * Save one uploaded policy into data/uploads and the section index.
 * The audience tag is the document team. The caller's role is not the tag.
 * Document text is not logged.
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  DATABASE_PATH,
  PROJECT_ROOT,
  parseFrontMatter,
  slugify,
  splitSections,
} from "./corpus.js";

const UPLOAD_DIR = path.join(PROJECT_ROOT, "data", "uploads");
const MAX_CHARS = 200_000;
const TAGS = new Map([
  ["general", "all"],
  ["all", "all"],
  ["hr", "hr"],
  ["finance", "finance"],
]);

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function unquote(value) {
  const text = String(value ?? "").trim();
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    return text.slice(1, -1).trim();
  }
  return text;
}

function titleFromFilename(filename) {
  const base = filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  if (!base) return "Uploaded document";
  if (base === base.toLowerCase()) {
    return base.replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
  return base;
}

function markdownFor(meta, body) {
  return [
    "---",
    `title: ${meta.title.replace(/\r?\n/g, " ")}`,
    `doc_id: ${meta.doc_id}`,
    `team: ${meta.team}`,
    `date: ${meta.date}`,
    `version: ${meta.version}`,
    "status: current",
    "---",
    "",
    body.trim(),
    "",
  ].join("\n");
}

function readExisting(db, docId) {
  return db.prepare("SELECT team, version FROM documents WHERE doc_id = ?").get(docId);
}

function nextVersion(current) {
  const match = String(current ?? "").match(/\d+/);
  return String((match ? Number(match[0]) : 0) + 1);
}

function upsertDocument(db, meta, sections, sourceFile) {
  const existing = readExisting(db, meta.doc_id);
  if (existing) meta.version = nextVersion(existing.version);

  const embeddings = db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'section_embeddings'",
  ).get();

  db.exec("BEGIN");
  try {
    if (embeddings) {
      db.prepare("DELETE FROM section_embeddings WHERE doc_id = ?").run(meta.doc_id);
    }
    db.prepare("DELETE FROM sections WHERE doc_id = ?").run(meta.doc_id);
    db.prepare("DELETE FROM documents WHERE doc_id = ?").run(meta.doc_id);
    db.prepare(`
      INSERT INTO documents (doc_id, title, team, doc_date, version, source_file)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(meta.doc_id, meta.title, meta.team, meta.date, meta.version, sourceFile);
    const insertSection = db.prepare(`
      INSERT INTO sections (doc_id, section_id, heading, chapter, body, ordinal)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    sections.forEach((section, ordinal) => {
      insertSection.run(
        meta.doc_id,
        section.sectionId,
        section.heading,
        section.chapter,
        section.body,
        ordinal,
      );
    });
    db.exec("COMMIT");
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // The transaction may not be open.
    }
    throw error;
  }
}

export function saveUploadedDocument({ filename, text, tag }) {
  const team = TAGS.get(String(tag ?? "").trim().toLowerCase());
  if (!team) throw fail(400, "Choose a tag: General, HR, or Finance.");

  const raw = String(text ?? "").replace(/^\uFEFF/, "");
  if (!raw.trim()) throw fail(400, "The file is empty.");
  if (raw.includes("\u0000") || raw.length > MAX_CHARS) {
    throw fail(400, "Upload a Markdown or text file under 200 KB.");
  }

  const safeName = path.basename(String(filename || "document.md")).replace(/[^\w.\- ]+/g, "") || "document.md";
  if (safeName.toLowerCase() === "test_questions_all.md") {
    throw fail(400, "That file cannot be added.");
  }

  let title = titleFromFilename(safeName);
  let body = raw.trim();
  if (body.startsWith("---")) {
    let parsed;
    try {
      parsed = parseFrontMatter(body);
    } catch {
      throw fail(400, "The front matter could not be read. Check that it starts and ends with ---.");
    }
    title = unquote(parsed.meta.title) || title;
    body = parsed.body.trim();
  }

  const docId = `upload-${slugify(safeName.replace(/\.[^.]+$/, ""))}`;
  if (!/^#{2,3}\s+/m.test(body)) {
    body = `## ${title}\n\n${body}`;
  }
  const sections = splitSections(body).filter((section) => section.body);
  if (sections.length === 0) throw fail(400, "The document has no readable text.");

  const meta = {
    title: title.replace(/\r?\n/g, " ").slice(0, 200),
    doc_id: docId,
    team,
    date: new Date().toISOString().slice(0, 10),
    version: "1",
  };

  if (!existsSync(DATABASE_PATH)) {
    throw fail(400, "The section index is missing. Run ingest first.");
  }
  const db = new DatabaseSync(DATABASE_PATH);
  try {
    db.exec("PRAGMA foreign_keys = ON");
    const ready = db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'documents'",
    ).get();
    if (!ready) throw fail(400, "The section index is missing. Run ingest first.");

    const sourceFile = `${docId}.md`;
    upsertDocument(db, meta, sections, sourceFile);
    mkdirSync(UPLOAD_DIR, { recursive: true });
    writeFileSync(path.join(UPLOAD_DIR, sourceFile), markdownFor(meta, body), "utf8");
    return {
      doc_id: meta.doc_id,
      title: meta.title,
      team: meta.team,
      version: meta.version,
      doc_date: meta.date,
    };
  } finally {
    db.close();
  }
}
