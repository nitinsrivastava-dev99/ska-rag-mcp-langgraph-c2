# Retrieval

Built. `backend/models/retrieval.js` searches the section index. `backend/search.js` is the command that runs it. Ingest still only stores section text. Search does not re-parse the markdown files.

Update this file when retrieval code, the embedding model, or the reranker changes.

## Steps

1. Take the team from the caller. The search command passes `hr`, `finance`, or `general`. HTTP routes take it from the API key. The question text is not read for a team. See [design.md](design.md).
2. Load current sections the team may see: `documents.team = 'all' OR documents.team = ?`.
3. Embed the question with `Xenova/bge-small-en-v1.5` on the local CPU. That file is the ONNX export of `BAAI/bge-small-en-v1.5`.
4. Rank the allowed sections by embedding similarity.
5. Rerank the top candidates with `Xenova/ms-marco-MiniLM-L-6-v2`. That file is the ONNX export of `cross-encoder/ms-marco-MiniLM-L-6-v2`. Use the raw relevance logit.
6. Return the best passages with `doc_id`, `section_id`, `chapter`, `heading`, and `body`.

The team filter happens before ranking. A forbidden section is never embedded into the result list and never sent to the reranker or the chat model.

## What ingest does not do

`backend/ingest.js` does not download models and does not write vectors. It drops `section_embeddings` when the index is rebuilt, then loads `sample/` and any files in `data/uploads/`. Search creates vectors for the sections that the team may see and stores them in that table, so the next search only embeds the question. A document added from the chat deletes vectors for that document only. Model files cache in `backend/.cache`.

Both models load through `@huggingface/transformers` 4.3.2. ONNX Runtime comes with it. The embedding pool is the top 20 sections. Reranking orders those 20 and the command prints the top 5.

Questions are prefixed with `Represent this sentence for searching relevant passages: ` before embedding. Passages are not prefixed.

## Chunks the search uses

| Corpus | Split | Citation |
| --- | --- | --- |
| Short policies | one chunk per `##` | heading slug, for example `band-structure` |
| Employee Handbook | one chunk per `###`, parent `##` kept on the row | chapter plus subsection, for example `5. Remote and Hybrid Working, 5.3` |

Leave Policy v1 is not in the database. Search cannot return the superseded 20-day figure.

## Result used by the agent

Each hit:

| Field | Use |
| --- | --- |
| `doc_id` | Citation and `get_document_section` |
| `section_id` | Citation |
| `chapter` | Handbook citation prefix. Null on short policies. |
| `heading` | Citation label |
| `body` | Text the model may quote |
| `score` | Reranker score, for grading in [langgraph.md](langgraph.md) |

## Evaluation

Built. The full report is [evaluation.md](evaluation.md). Score a running API with `node data/evaluate.mjs`. `data/test_questions_all.md` is not indexed and is not sent to the model.

Retrieval accuracy is whether the expected section is in the top 5 after the team filter, the local embedding, and the reranker. On 9 Dec 2026 that was 35/35 for answerable questions. The 9 refusal questions kept restricted documents out of those 5. Answer accuracy on `POST /ask` was 30/35, and 9/9 refusals were exactly `I don't know.` The five misses cited the expected section and left out a second fact.
