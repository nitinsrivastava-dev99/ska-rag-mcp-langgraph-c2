# Low-level design

How the application is structured, stored, and run. The high-level picture is in [architecture.md](architecture.md). Retrieval, MCP, and the agent have their own designs: [rag.md](rag.md), [mcp.md](mcp.md), [langgraph.md](langgraph.md).

Update this file when modules, the schema, routes, access rules, or run commands change.

## Layout

```
sample/                              Policy files. Committed. The answer key is not in this folder.
backend/server.js                    Creates Express, mounts routes, listens on port 8080.
backend/config.js                    Loads the project `.env`.
backend/routes/mcp.js                POST /mcp.
backend/mcp/server.js                The three MCP tools.
backend/middleware/auth.js           API key to team.
backend/routes/index.js              Mounts ask, sources, and documents.
backend/routes/sources.js            GET /sources.
backend/routes/documents.js          POST /documents.
backend/models/corpus.js             Reads policies and writes the section index.
backend/models/uploads.js            Adds one tagged document.
backend/models/retrieval.js          Team-filtered search.
backend/ingest.js                    Rebuilds data/knowledge.db from sample/ and data/uploads/.
backend/search.js                    Runs a search for one team.
backend/agent.js                     LangGraph agent. Cite or refuse.
data/                                Gitignored. Holds knowledge.db, uploads, test_questions_all.md, and evaluate.mjs.
docs/                                Architecture and design. Kept in sync with the code.
```

Express follows MVC. `server.js` stays at the backend root. Routes, controllers, and models stay in those folders. There is no `app.js`. `GET /api/health` is registered in `server.js`.

The React app lives in `frontend/`. The chat is a two-pane layout: documents for the selected role on the left, the conversation on the right. Light mode uses a light wheat page and black text. Dark mode uses a dark blue page and light text. A header icon switches the theme, and the choice is kept in the browser. A sent question uses a light grey bubble in both themes. The document panel expands and collapses. The header role control is a dropdown for General, HR, or Finance. Add document opens in a modal. Styling is Tailwind CSS on plain HTML elements. Selectable controls, including the file field and dropdowns, use a pointer cursor.

## Modules that exist

| File | Responsibility |
| --- | --- |
| `backend/server.js` | Builds the Express app, mounts the routers, and listens on port 8080. |
| `backend/middleware/auth.js` | Maps `hr_key`, `finance_key`, and `general_key` to a team. |
| `backend/routes/mcp.js` | `POST /mcp`. |
| `backend/mcp/server.js` | Registers the three MCP tools. |
| `backend/models/documents.js` | Lists visible documents and reads one section. |
| `backend/config.js` | Loads `.env` from the project root. Does not log secrets. |
| `backend/routes/index.js` | Mounts ask, sources, and documents. |
| `backend/routes/ask.js` | `POST /ask`. |
| `backend/routes/sources.js` | `GET /sources`. |
| `backend/routes/documents.js` | `POST /documents`. |
| `backend/controllers/askController.js` | Validates the question and returns the agent answer. |
| `backend/controllers/sourcesController.js` | Lists documents the API key may see. |
| `backend/controllers/documentsController.js` | Validates an upload and stores it. |
| `backend/models/uploads.js` | Writes `data/uploads/` and updates the section index. |
| `backend/models/corpus.js` | Parses front matter, splits sections, and writes SQLite. |
| `backend/models/retrieval.js` | Team filter, embeddings, and reranking. |
| `backend/ingest.js` | Calls `rebuildIndex()` and prints the report. |
| `backend/search.js` | Runs a search for one team and prints the top sections. |
| `backend/agent.js` | LangGraph. See [langgraph.md](langgraph.md). |
| `backend/models/audit.js` | Writes `audit_log`. |
| `frontend/src/chat/chat-panel.jsx` | Chat shell, role, and requests. |
| `frontend/src/chat/sidebar.jsx` | Documents the role can see. |
| `frontend/src/chat/thread.jsx` | Messages and the composer. |
| `frontend/src/documents/add-document.jsx` | Upload modal and audience tag. |

Vite proxies `/ask`, `/sources`, and `/documents` to port 8080. The API key stays in the request header and is not shown.

## HTTP

| Method | Path | Status | Behavior |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Built | `200` and `status`, `service`, `uptimeSeconds`. |
| `POST` | `/mcp` | Built | MCP Streamable HTTP. Bearer API key. See [mcp.md](mcp.md). |
| `POST` | `/ask` | Built | `Authorization: Bearer` API key. Body `{ "question" }`. Answer with citations, or `I don't know.` |
| `GET` | `/sources` | Built | Bearer API key. `{ "sources": [{ "doc_id", "title", "team", "version", "doc_date" }] }` for documents that key may see. |
| `POST` | `/documents` | Built | Bearer API key. Body `{ "filename", "text", "tag" }`. `tag` is `general`, `hr`, or `finance`. General is stored as team `all`. |

Express uses JSON responses and explicit status codes. A missing or rejected key is `401` and `{ "error": "Unauthorized" }`. An empty question is `400`. Invalid JSON is `400` and `{ "error": "Invalid JSON" }`. A body over 1 MB is `413`. Any other failure is `500` and `{ "error": "Internal server error" }`. The log line is the error message only. Request input is checked in code before it reaches the agent.

`POST /ask` request, when built:

```json
{ "question": "How many days of annual leave?" }
```

The API key is the `Authorization: Bearer` header, the same header `POST /mcp` uses. It is not a field in the question.

Answer shape, when built:

```json
{
  "answer": "24 days.",
  "citations": [{ "doc_id": "hr-leave-policy", "section_id": "annual-leave" }]
}
```

Refusal shape, when the visible corpus has no answer:

```json
{ "answer": "I don't know.", "citations": [] }
```

Unknown, missing, and revoked keys: `401`, same body, no document text.

## Section index

`backend/ingest.js` reads `sample/*.md`, then `data/uploads/*.md`. A file named `test_questions_all.md` is skipped. That answer key lives in `data/`, which is gitignored, and it is not sent to the model. Each policy file has front matter: `title`, `doc_id`, `team`, `date`, `version`, `status`.

`POST /documents` writes one file under `data/uploads/` and inserts it into the open index. The `doc_id` always starts with `upload-`, so an upload cannot replace a sample policy. Uploading the same file name again replaces that upload and drops its old vectors. The tag on the form is the document team. The caller's role is not copied onto the document. A missing document and a document tagged for another team both stay out of `GET /sources`.

- A file is stored only when `status` is `current`, compared case-insensitively.
- If two current files share a `doc_id`, the higher numeric version is kept.
- Leave Policy v1 stays on disk and stays out of the index. Leave Policy v2 is the only leave policy stored. Annual leave in that file is 24 days.
- Embeddings are not written during ingest. Search creates them later. See [rag.md](rag.md).

Short policies split on `##`. The Employee Handbook splits on `###`, and each chunk keeps its parent `##` chapter so a citation can read `5. Remote and Hybrid Working, 5.3`. The H1 title is not a section. Duplicate slugs in one document become `slug-2`.

| Heading | Section id |
| --- | --- |
| `## Band Structure` | `band-structure` |
| `## Annual Leave` | `annual-leave` |
| `### 5.3 Working from Another Location` | `5-3-working-from-another-location` |

`list_sources` returns documents, not sections. On the sample corpus, before any upload, HR returns Leave Policy once, at version 2.0, plus Salary Bands, Disciplinary Process, and the five company-wide documents. Finance returns 8 documents. General returns the 5 company-wide documents. An uploaded document is included only for roles that may see its tag.

## SQLite

Node's built-in `node:sqlite` (`DatabaseSync`) opens the file. The process needs `--experimental-sqlite`. No database package is installed. Node prints an experimental warning. The file is ordinary SQLite, so DataGrip opens it.

Path: `data/knowledge.db`, resolved from the project root by `backend/models/corpus.js`.

```sql
CREATE TABLE documents (
  doc_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  team TEXT NOT NULL,
  doc_date TEXT NOT NULL,
  version TEXT NOT NULL,
  source_file TEXT NOT NULL
);

CREATE TABLE sections (
  doc_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  heading TEXT NOT NULL,
  chapter TEXT,
  body TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  PRIMARY KEY (doc_id, section_id),
  FOREIGN KEY (doc_id) REFERENCES documents(doc_id)
);

CREATE TABLE section_embeddings (
  doc_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  vector TEXT NOT NULL,
  PRIMARY KEY (doc_id, section_id)
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  time TEXT NOT NULL,
  team TEXT NOT NULL,
  tool TEXT NOT NULL,
  query TEXT NOT NULL,
  outcome TEXT NOT NULL
);
```

`audit_log` is created on the first logged call. Ingest does not drop it.

Ingest drops `section_embeddings`, `sections`, and `documents`, then recreates the document and section tables inside one transaction. Search creates `section_embeddings` on first use. Queries use placeholders. A search query always includes the team filter in SQL: `team = 'all' OR team = ?`. Until API keys exist, the search command supplies that team. The model never receives rows that failed that filter.

Current index, after ingest of the local sample: 11 documents and 237 sections. The handbook accounts for 196 of those sections.

## Access check

```
function canSee(document, team) {
  return document.team === "all" || document.team === team;
}
```

`get_document_section` looks up the row only after the team filter. A missing id and a forbidden id both end as `I don't know.` The handler does not say which of the two it was. The lookup work stays similar for both so timing does not reveal that a hidden document exists.

## Log record

Each `POST /ask` and MCP tool call writes one row. A missing, unknown, or revoked key is `team = unauthorized` and `outcome = unauthorized`. The question text is stored. The API key is not. Section text is not.

| Field | Example |
| --- | --- |
| time | ISO timestamp |
| team | `hr`, `finance`, `general`, or `unauthorized` |
| tool | route or tool name |
| query | the question or the section id |
| outcome | `answered`, `not_found`, `unauthorized`, `error` |

The log does not store the API key and does not store text from a document the caller cannot see.

## Configuration

`.env.example` lists `GROQ_API_KEY` and `GROQ_MODEL`. `backend/config.js` loads the real `.env` with `dotenv`. The agent calls Groq at `https://api.groq.com/openai/v1` through `@langchain/openai`. The model id is `openai/gpt-oss-20b`. Hugging Face Inference is not configured. Local embeddings still use `@huggingface/transformers`.

## Run

From the project root:

```bat
node --experimental-sqlite --watch backend/server.js
node --experimental-sqlite backend/ingest.js
```

The watch command restarts the process when a backend file changes. The server logs `Secure Knowledge Assistant running on port 8080`. Health is `http://localhost:8080/api/health`. MCP is `POST http://localhost:8080/mcp`.

Search one team's visible sections:

```bat
node --experimental-sqlite backend/search.js hr "How many days of annual leave do employees get?"
node --experimental-sqlite backend/agent.js hr "How many days of annual leave do employees get?"
```

The team is the first argument: `hr`, `finance`, or `general`. The first search for a team downloads the models and embeds that team's sections. Later searches reuse those vectors.

From `backend/`:

```bat
npm start
npm run ingest
npm run agent -- hr "How many days of annual leave do employees get?"
```

## Deployment

Local run is the commands above. Docker Compose is built.

```bat
docker compose up --build
```

| Service | Image | Port | Role |
| --- | --- | --- | --- |
| `api` | `Dockerfile` | 8080 | Express. The image command ingests `sample/` when `data/knowledge.db` is missing, then runs `backend/server.js`. |
| `web` | `Dockerfile.web` | 5173 | Vite chat. `API_PROXY` is `http://api:8080`. |

`.env` is passed with `env_file` and is not copied into the image. `./data` and `./backend/.cache` are volumes. The containers use the same API keys and the same team filter as the local API.

## Coding style

JavaScript ESM, `async`/`await` for I/O, early returns for invalid input, and descriptive names. Routes stay thin. Access checks and SQL stay in their own functions. The React chat, when added, uses function components and hooks.

This repo does not keep unit tests.

Local editor rules in `.cursor/rules/` repeat this style for the editor. That folder is gitignored. The committed source of truth for structure is this document and the other files in `docs/`.
