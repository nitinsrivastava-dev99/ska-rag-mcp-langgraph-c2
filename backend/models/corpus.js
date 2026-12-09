/**
 * Split policy Markdown into sections and store them in SQLite.
 * The answer key is never stored. A file is stored only when its status is current.
 * Embeddings are not created here.
 */

import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const BACKEND_DIR = path.resolve(import.meta.dirname, "..");
export const PROJECT_ROOT = path.resolve(BACKEND_DIR, "..");
export const SAMPLE_DIR = path.join(PROJECT_ROOT, "sample");
export const DATABASE_PATH = path.join(PROJECT_ROOT, "data", "knowledge.db");
export const ANSWER_KEY_NAME = "test_questions_all.md";

const REQUIRED_FIELDS = ["title", "doc_id", "team", "date", "version", "status"];
const SLUG_RE = /[^a-z0-9]+/g;

export function slugify(heading) {
  const slug = heading.trim().toLowerCase().replace(SLUG_RE, "-").replace(/^-|-$/g, "");
  return slug || "section";
}

export function parseFrontMatter(text) {
  if (!text.startsWith("---")) {
    throw new Error("missing front matter");
  }
  const end = text.indexOf("\n---", 3);
  if (end === -1) {
    throw new Error("front matter is not closed");
  }
  const meta = {};
  for (const line of text.slice(3, end).split(/\r?\n/)) {
    if (!line.trim() || !line.includes(":")) continue;
    const splitAt = line.indexOf(":");
    meta[line.slice(0, splitAt).trim()] = line.slice(splitAt + 1).trim();
  }
  const missing = REQUIRED_FIELDS.filter((key) => !(key in meta));
  if (missing.length > 0) {
    throw new Error(`front matter missing ${missing.join(", ")}`);
  }
  return { meta, body: text.slice(end + 4).replace(/^\r?\n/, "") };
}

function versionKey(version) {
  const parts = version.match(/\d+/g);
  return parts ? parts.map(Number) : [0];
}

function versionIsNewer(left, right) {
  const a = versionKey(left);
  const b = versionKey(right);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const av = a[index] ?? 0;
    const bv = b[index] ?? 0;
    if (av !== bv) return av > bv;
  }
  return false;
}

export function splitSections(body) {
  const lines = body.split(/\r?\n/);
  const useSubsections = lines.some((line) => line.startsWith("### "));
  let chapter = null;
  const chunks = [];
  let current = null;
  let preamble = [];
  const seen = new Map();

  function start(heading) {
    current = [];
    chunks.push([useSubsections ? chapter : null, heading, current]);
  }

  for (const line of lines) {
    if (line.startsWith("# ") && !line.startsWith("## ")) continue;
    if (line.startsWith("## ") && !line.startsWith("### ")) {
      chapter = line.slice(3).trim();
      if (useSubsections) {
        current = null;
        preamble = [];
      } else {
        start(chapter);
      }
      continue;
    }
    if (useSubsections && line.startsWith("### ")) {
      start(line.slice(4).trim());
      const leftover = preamble.join("\n").trim();
      if (leftover && current) current.push(leftover);
      preamble = [];
      continue;
    }
    if (current) current.push(line);
    else if (useSubsections) preamble.push(line);
  }

  if (useSubsections && chapter && preamble.join("\n").trim()) {
    chunks.push([null, chapter, preamble]);
  }

  return chunks.map(([chapterTitle, heading, content], ordinal) => {
    const base = slugify(heading);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return {
      sectionId: count === 1 ? base : `${base}-${count}`,
      heading,
      chapter: chapterTitle,
      body: content.join("\n").trim(),
      ordinal,
    };
  });
}

export function loadDocuments(sampleDir) {
  if (!statSync(sampleDir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`sample folder not found: ${sampleDir}`);
  }
  const report = { documents: [], skipped: [] };
  const current = [];

  for (const name of readdirSync(sampleDir).filter((file) => file.endsWith(".md")).sort()) {
    if (name === ANSWER_KEY_NAME) {
      report.skipped.push([name, "answer key"]);
      continue;
    }
    const { meta, body } = parseFrontMatter(readFileSync(path.join(sampleDir, name), "utf8"));
    if (meta.status.toLowerCase() !== "current") {
      report.skipped.push([name, `status is ${meta.status}`]);
      continue;
    }
    current.push({
      docId: meta.doc_id,
      title: meta.title,
      team: meta.team,
      docDate: meta.date,
      version: meta.version,
      sourceFile: name,
      sections: splitSections(body),
    });
  }

  const best = new Map();
  for (const document of current) {
    const previous = best.get(document.docId);
    if (!previous || versionIsNewer(document.version, previous.version)) {
      if (previous) {
        report.skipped.push([previous.sourceFile, `older version of ${document.docId}`]);
      }
      best.set(document.docId, document);
    } else {
      report.skipped.push([document.sourceFile, `older version of ${document.docId}`]);
    }
  }

  report.documents = [...best.values()].sort((a, b) => a.docId.localeCompare(b.docId));
  return report;
}

export function sectionCount(report) {
  return report.documents.reduce((total, document) => total + document.sections.length, 0);
}

export function writeDatabase(report, databasePath) {
  mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  try {
    db.exec("PRAGMA foreign_keys = ON");
    db.exec("BEGIN");
    db.exec("DROP TABLE IF EXISTS section_embeddings");
    db.exec("DROP TABLE IF EXISTS sections");
    db.exec("DROP TABLE IF EXISTS documents");
    db.exec(`
      CREATE TABLE documents (
        doc_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        team TEXT NOT NULL,
        doc_date TEXT NOT NULL,
        version TEXT NOT NULL,
        source_file TEXT NOT NULL
      )
    `);
    db.exec(`
      CREATE TABLE sections (
        doc_id TEXT NOT NULL,
        section_id TEXT NOT NULL,
        heading TEXT NOT NULL,
        chapter TEXT,
        body TEXT NOT NULL,
        ordinal INTEGER NOT NULL,
        PRIMARY KEY (doc_id, section_id),
        FOREIGN KEY (doc_id) REFERENCES documents(doc_id)
      )
    `);
    const insertDocument = db.prepare(`
      INSERT INTO documents (doc_id, title, team, doc_date, version, source_file)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertSection = db.prepare(`
      INSERT INTO sections (doc_id, section_id, heading, chapter, body, ordinal)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const document of report.documents) {
      insertDocument.run(
        document.docId,
        document.title,
        document.team,
        document.docDate,
        document.version,
        document.sourceFile,
      );
      for (const section of document.sections) {
        insertSection.run(
          document.docId,
          section.sectionId,
          section.heading,
          section.chapter,
          section.body,
          section.ordinal,
        );
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // The transaction may not be open.
    }
    throw error;
  } finally {
    db.close();
  }
}

const UPLOAD_DIR = path.join(PROJECT_ROOT, "data", "uploads");

function mergeUploaded(report, uploaded) {
  const byId = new Map(report.documents.map((document) => [document.docId, document]));
  for (const document of uploaded.documents) {
    const previous = byId.get(document.docId);
    if (!previous || versionIsNewer(document.version, previous.version)) {
      if (previous) {
        report.skipped.push([previous.sourceFile, `older version of ${document.docId}`]);
      }
      byId.set(document.docId, document);
    } else {
      report.skipped.push([document.sourceFile, `older version of ${document.docId}`]);
    }
  }
  report.documents = [...byId.values()].sort((a, b) => a.docId.localeCompare(b.docId));
  report.skipped.push(...uploaded.skipped);
  return report;
}

export function rebuildIndex(sampleDir = SAMPLE_DIR, databasePath = DATABASE_PATH) {
  const report = loadDocuments(sampleDir);
  if (statSync(UPLOAD_DIR, { throwIfNoEntry: false })?.isDirectory()) {
    mergeUploaded(report, loadDocuments(UPLOAD_DIR));
  }
  writeDatabase(report, databasePath);
  return report;
}

export function formatReport(report) {
  const lines = [
    `Indexed ${report.documents.length} documents, ${sectionCount(report)} sections.`,
    "",
    "Documents:",
  ];
  for (const document of report.documents) {
    lines.push(
      `  ${document.docId}  v${document.version}  ${document.team}  ${document.sections.length} sections  (${document.sourceFile})`,
    );
  }
  lines.push("", "Skipped:");
  if (report.skipped.length === 0) lines.push("  none");
  for (const [name, reason] of report.skipped) lines.push(`  ${name}  ${reason}`);
  return lines.join("\n");
}
