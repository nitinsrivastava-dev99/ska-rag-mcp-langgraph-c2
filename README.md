# Secure Knowledge Assistant

An internal assistant that answers employee questions from company policies. It cites the document and section, shows only what the caller's team is allowed to see, and answers "I don't know." when the visible documents do not contain the answer.

## Overview

An employee asks in the React chat, or an MCP client calls the same API. The server reads the team from the API key. The question text never changes that team. Search keeps current sections whose team is `all` or whose team matches the key, embeds the question locally, and reranks those passages on this machine. The LangGraph agent then cites the document and section, or refuses.

The chat lists the documents that role can see, collapses that list, and accepts a new Markdown or text file with an audience of General, HR, or Finance. General is stored as team `all`. The header switches a light wheat theme and a dark theme. The key stays in the request header and is not shown.

This file is the overview and the way to run the project. The in-depth design stays in `docs/`: architecture, modules and schema, retrieval, MCP, and the agent rules.

```mermaid
flowchart LR
    Employee["Employee in the React chat"] --> API["Express API"]
    Client["MCP client"] --> MCP["MCP tools"]
    MCP --> API
    API --> Auth["Team from the API key"]
    Auth --> Agent["LangGraph agent"]
    Agent --> Search["Search allowed current sections"]
    Search --> DB["SQLite section index"]
    Search --> Models["Local embeddings and reranker"]
    Agent --> Chat["Chat model"]
    Agent --> Log["Audit log"]
```

## Agent graph

`POST /ask` runs this graph in `backend/agent.js`. A passage is useful when its reranker score is at least 0. The rewrite runs at most once, and it does not see passage text. A citation that was not in the latest retrieval is dropped. If none remain, the reply is exactly `I don't know.` Node rules are in [docs/langgraph.md](docs/langgraph.md).

```mermaid
flowchart TD
    Start["Question and team"] --> Retrieve["Retrieve allowed sections"]
    Retrieve --> Grade{"Useful passages?"}
    Grade -->|No, and no rewrite yet| Rewrite["Rewrite the question once"]
    Rewrite --> Retrieve
    Grade -->|No, rewrite already used| Refuse["I don't know."]
    Grade -->|Yes| Draft["Ask the chat model for an answer with citations"]
    Draft --> Check{"Every citation was just retrieved?"}
    Check -->|No| Refuse
    Check -->|Yes| Done["Return the answer and citations"]
```

## Stack

| Piece | Choice | Status |
| --- | --- | --- |
| API | Node.js, Express, MVC | Built: health, `POST /mcp`, `POST /ask`, `GET /sources`, `POST /documents` |
| Section index | SQLite through Node's built-in driver | Built |
| Agent | LangGraph for JavaScript | Built in `backend/agent.js` |
| Answers | Groq `openai/gpt-oss-20b` through `@langchain/openai` | Called by the agent |
| Embeddings | `Xenova/bge-small-en-v1.5` in Node, ONNX export of `BAAI/bge-small-en-v1.5` | Built |
| Reranker | `Xenova/ms-marco-MiniLM-L-6-v2` in Node, ONNX export of the cross-encoder | Built |
| Tools | MCP: search, get section, list sources | Built at `POST /mcp` |
| UI | React, Vite, Tailwind CSS | Built. Light wheat page and dark theme, switched from the header. Proxies `/ask`, `/sources`, and `/documents` to port 8080. |
| Run together | Docker Compose | Built. `docker compose up --build` starts the API on port 8080 and the chat on port 5173. |

## Design

| Document | Contents |
| --- | --- |
| [docs/architecture.md](docs/architecture.md) | High-level design, request flow, deployment |
| [docs/design.md](docs/design.md) | Modules, HTTP, schema, access, run commands |
| [docs/rag.md](docs/rag.md) | Retrieval |
| [docs/mcp.md](docs/mcp.md) | MCP tools |
| [docs/langgraph.md](docs/langgraph.md) | Agent graph |
| [docs/evaluation.md](docs/evaluation.md) | Retrieval accuracy and answer accuracy |

These files stay aligned with the code. A behavior, layout, or deployment change updates the matching document in the same change. They hold the in-depth design. This README keeps the overview, the diagrams above, and the run steps.

## Layout

```
sample/                   Policy files. Committed.
backend/server.js         Express process. Port 8080.
backend/config.js         Loads the project `.env`.
backend/routes/mcp.js     POST /mcp.
backend/mcp/server.js     The three MCP tools.
backend/middleware/auth.js API key to team.
backend/routes/index.js   Mounts ask, sources, and documents.
backend/models/corpus.js  Section index.
backend/models/uploads.js Adds one tagged document to the index.
backend/models/retrieval.js  Team-filtered search.
backend/ingest.js         Rebuilds data/knowledge.db from sample/ and data/uploads/.
backend/search.js         Runs a search for one team.
backend/agent.js          LangGraph agent. Cite or refuse.
data/                    Gitignored. Database, uploads, and test_questions_all.md.
frontend/src/chat/        Chat layout, role control, and the document list.
frontend/src/documents/   Add-document form.
```

## Run

Start the API from the project root:

```bat
node --experimental-sqlite --watch backend/server.js
```

That starts Express on port 8080 and restarts when a backend file changes. The log line is `Secure Knowledge Assistant running on port 8080`. Open `http://localhost:8080/api/health`.

MCP is `POST http://localhost:8080/mcp` with `Authorization: Bearer hr_key` (or `finance_key`, `general_key`). `revoked_key` and a missing key return 401. Import `postman/mcp.postman_collection.json` to send those calls from Postman. The headers and example bodies are in [docs/mcp.md](docs/mcp.md).

Rebuild the section index after the policy files change:

```bat
node --experimental-sqlite backend/ingest.js
```

The index stores current policy sections only. It does not create embeddings. `data\test_questions_all.md` is the answer key. It is gitignored, it is never indexed, and it is not sent to the model. The database file stays `data\knowledge.db`. Node prints an experimental SQLite warning. The file format is ordinary SQLite.

Search the sections one team is allowed to see:

```bat
node --experimental-sqlite backend/search.js hr "How many days of annual leave do employees get?"
```

Use `hr`, `finance`, or `general` as the first argument. The first run downloads the embedding and reranker models into `backend\.cache` and stores vectors in the database. A later run reuses those vectors.

Ask through the API. The key is `Authorization: Bearer`. A missing, unknown, or revoked key returns 401.

```bat
curl -X POST http://localhost:8080/ask -H "Content-Type: application/json" -H "Authorization: Bearer hr_key" -d "{\"question\":\"How many days of annual leave do employees get?\"}"
```

Start the chat from `frontend/` after the API is running:

```bat
npm install
npm run dev
```

Open `http://localhost:5173`. The left side lists the documents that role can see, and that panel can be collapsed. The header has a theme icon and a dropdown for General, HR, or Finance. Add document uploads a Markdown or text file and tags it General, HR, or Finance. General is stored as team `all`, so every role can read it. The page sends the key as a header and does not display it. Vite proxies `/ask`, `/sources`, and `/documents` to port 8080.

Copy `.env.example` to `.env` and set `GROQ_API_KEY`. `.env` stays uncommitted. The server loads it through `backend/config.js`. Embeddings and reranking run on this machine and do not use that key. The agent sends the caller's visible passages to Groq using `GROQ_MODEL`.

Docker Compose runs both processes. From the project root, with `.env` and the `sample/` folder present:

```bat
docker compose up --build
```

The `api` service listens on `http://localhost:8080`. The `web` service listens on `http://localhost:5173` and proxies `/ask`, `/sources`, and `/documents` to `api`. The first start with an empty `data/knowledge.db` rebuilds the section index. `data/` and `backend/.cache` stay on the machine, so the database and the model files survive a restart. Deleting `data/knowledge.db` makes the next start ingest again.

Embeddings and reranking stay in this Node process through `@huggingface/transformers`. Python is not part of the runtime.

## Who can see what

A document is visible when its team is `all`, or when its team matches the team on the API key.

| Key | Sees |
| --- | --- |
| `hr_key` | HR documents and company-wide documents |
| `finance_key` | Finance documents and company-wide documents |
| `general_key` | Company-wide documents only |
| `revoked_key` | Nothing. Rejected with 401. |
