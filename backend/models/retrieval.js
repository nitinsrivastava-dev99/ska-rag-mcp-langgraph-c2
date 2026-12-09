/**
 * Team-filtered search. Embeddings and reranking run in this process.
 * The team is an argument from the caller. It is never read out of the question.
 */

import "../config.js";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  AutoModelForSequenceClassification,
  AutoTokenizer,
  env,
  pipeline,
} from "@huggingface/transformers";
import { DATABASE_PATH } from "./corpus.js";

const BACKEND_DIR = path.resolve(import.meta.dirname, "..");
env.cacheDir = path.join(BACKEND_DIR, ".cache");

const EMBED_MODEL = "Xenova/bge-small-en-v1.5";
const RERANK_MODEL = "Xenova/ms-marco-MiniLM-L-6-v2";
const QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";
const TEAMS = new Set(["hr", "finance", "general"]);
const CANDIDATE_COUNT = 20;
const EMBED_BATCH = 8;

let extractorPromise;
let rerankerPromise;

function getExtractor() {
  extractorPromise ??= pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
  return extractorPromise;
}

function getReranker() {
  rerankerPromise ??= Promise.all([
    AutoTokenizer.from_pretrained(RERANK_MODEL),
    AutoModelForSequenceClassification.from_pretrained(RERANK_MODEL, { dtype: "q8" }),
  ]).then(([tokenizer, model]) => ({ tokenizer, model }));
  return rerankerPromise;
}

function passageText(section) {
  return [section.chapter, section.heading, section.body].filter(Boolean).join("\n");
}

function vectorsFrom(tensor) {
  const count = tensor.dims.length === 1 ? 1 : tensor.dims[0];
  const dim = tensor.dims.length === 1 ? tensor.dims[0] : tensor.dims[1];
  const vectors = [];
  for (let index = 0; index < count; index += 1) {
    vectors.push(Array.from(tensor.data.slice(index * dim, (index + 1) * dim)));
  }
  return vectors;
}

function dot(left, right) {
  let sum = 0;
  for (let index = 0; index < left.length; index += 1) sum += left[index] * right[index];
  return sum;
}

function sectionKey(section) {
  return `${section.doc_id}\0${section.section_id}`;
}

async function rerank(question, passages) {
  if (passages.length === 0) return [];
  const { tokenizer, model } = await getReranker();
  const inputs = await tokenizer(passages.map(() => question), {
    text_pair: passages,
    padding: true,
    truncation: true,
  });
  const output = await model(inputs);
  const labels = output.logits.dims[1] ?? 1;
  const scores = [];
  for (let index = 0; index < output.logits.dims[0]; index += 1) {
    const value = labels === 1
      ? output.logits.data[index]
      : output.logits.data[index * labels + 1];
    scores.push(value);
  }
  return scores;
}

export async function searchKnowledge({ team, question, limit = 5 } = {}) {
  const cleanTeam = String(team ?? "").trim().toLowerCase();
  const cleanQuestion = String(question ?? "").trim();
  if (!TEAMS.has(cleanTeam)) {
    throw new Error("team must be hr, finance, or general");
  }
  if (!cleanQuestion) return [];

  const db = new DatabaseSync(DATABASE_PATH);
  try {
    const ready = db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sections'",
    ).get();
    if (!ready) throw new Error("Section index is missing. Run ingest first.");

    db.exec(`
      CREATE TABLE IF NOT EXISTS section_embeddings (
        doc_id TEXT NOT NULL,
        section_id TEXT NOT NULL,
        vector TEXT NOT NULL,
        PRIMARY KEY (doc_id, section_id)
      )
    `);

    const sections = db.prepare(`
      SELECT s.doc_id, s.section_id, s.heading, s.chapter, s.body
      FROM sections s
      JOIN documents d ON d.doc_id = s.doc_id
      WHERE d.team = 'all' OR d.team = ?
      ORDER BY s.doc_id, s.ordinal
    `).all(cleanTeam);

    const saved = new Map();
    const stored = db.prepare(`
      SELECT e.doc_id, e.section_id, e.vector
      FROM section_embeddings e
      JOIN documents d ON d.doc_id = e.doc_id
      WHERE d.team = 'all' OR d.team = ?
    `).all(cleanTeam);
    for (const row of stored) saved.set(sectionKey(row), JSON.parse(row.vector));

    const missing = sections.filter((section) => !saved.has(sectionKey(section)));
    if (missing.length > 0) {
      const extractor = await getExtractor();
      const insert = db.prepare(
        "INSERT INTO section_embeddings (doc_id, section_id, vector) VALUES (?, ?, ?)",
      );
      for (let start = 0; start < missing.length; start += EMBED_BATCH) {
        const batch = missing.slice(start, start + EMBED_BATCH);
        console.error(`Embedding sections ${start + batch.length}/${missing.length}`);
        const tensor = await extractor(batch.map(passageText), { pooling: "mean", normalize: true });
        const vectors = vectorsFrom(tensor);
        db.exec("BEGIN");
        try {
          batch.forEach((section, index) => {
            saved.set(sectionKey(section), vectors[index]);
            insert.run(section.doc_id, section.section_id, JSON.stringify(vectors[index]));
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
    }

    const extractor = await getExtractor();
    const queryVector = vectorsFrom(
      await extractor(QUERY_PREFIX + cleanQuestion, { pooling: "mean", normalize: true }),
    )[0];
    const ranked = sections
      .map((section) => ({
        ...section,
        similarity: dot(queryVector, saved.get(sectionKey(section))),
      }))
      .sort((left, right) => right.similarity - left.similarity)
      .slice(0, CANDIDATE_COUNT);

    console.error(`Reranking ${ranked.length} sections`);
    const scores = await rerank(cleanQuestion, ranked.map(passageText));
    return ranked
      .map((section, index) => ({
        doc_id: section.doc_id,
        section_id: section.section_id,
        chapter: section.chapter,
        heading: section.heading,
        body: section.body,
        score: scores[index],
      }))
      .sort((left, right) => right.score - left.score)
      .slice(0, limit);
  } finally {
    db.close();
  }
}
