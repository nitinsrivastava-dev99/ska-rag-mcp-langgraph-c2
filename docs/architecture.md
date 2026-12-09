# Architecture

High-level design of the Secure Knowledge Assistant. The low-level design is in [design.md](design.md). Retrieval, tools, and the agent are specified in [rag.md](rag.md), [mcp.md](mcp.md), and [langgraph.md](langgraph.md).

When the application changes, update this document in the same change so it matches the code, the run steps, and the deployment.

## What it does

An employee asks a question. The assistant answers from company policies, cites the document and section, and shows only what that person's team is allowed to see. If the visible documents do not contain the answer, the reply is exactly `I don't know.`

## System

```mermaid
flowchart LR
    Employee["Employee in the React chat"] --> API["Express API"]
    Claude["Claude or another MCP client"] --> MCP["MCP tools"]
    MCP --> API
    API --> Auth["Team from the API key"]
    Auth --> Agent["LangGraph agent"]
    Agent --> Search["Search allowed current sections"]
    Search --> DB["SQLite section index"]
    Search --> Models["Local embeddings and reranker"]
    Agent --> Chat["Chat model"]
    Agent --> Log["Audit log"]
```

| Container | Role | Status |
| --- | --- | --- |
| React chat | Question, answer, citations, role, and document list | Built in `frontend/` |
| Express API | HTTP entry. MVC: routes, controllers, models | Built: health, `POST /mcp`, `POST /ask`, `GET /sources`, `POST /documents` |
| SQLite | Current policy sections | Built by `backend/ingest.js` |
| LangGraph agent | Retrieve, grade, rewrite once, cite or refuse | Built in `backend/agent.js` |
| MCP tools | `search_knowledge`, `get_document_section`, `list_sources` | Built at `POST /mcp` |
| Chat model | `GROQ_MODEL` on Groq through `@langchain/openai` | Called by the agent from `POST /ask` |
| Local embeddings and reranker | Rank allowed sections on CPU | Built. Called from `backend/search.js`. |
| Audit log | Time, team, tool, query, outcome | Built in `audit_log` |
| Docker | API and chat together | Built. `docker compose up --build` |

## Question flow

```mermaid
flowchart TD
    UI["React chat"] --> API["POST /ask with API key"]
    Claude["MCP client"] --> MCP["MCP tools"]
    API --> Auth["Resolve team from the API key"]
    MCP --> Auth
    Auth --> Graph["LangGraph agent"]
    Graph --> Search["Search current sections this team may see"]
    Search --> Grade{"Passages useful?"}
    Grade -->|No, first time| Rewrite["Rewrite the question once"]
    Rewrite --> Search
    Grade -->|No, already retried| Refuse["I don't know."]
    Grade -->|Yes| Answer["Answer with document and section citations"]
    Search --> Log["Log time, team, tool, query, outcome"]
    Answer --> Log
    Refuse --> Log
```

MCP, search, the agent, `POST /ask`, `GET /sources`, `POST /documents`, the audit log, the React chat, the evaluation report, and Docker Compose are built.

## Access

A document is visible when its `team` is `all`, or when its `team` equals the team on the API key. The team is resolved in server code. Text such as "I am from HR" does not change the team.

| Key | Team on the key | Visible documents |
| --- | --- | --- |
| `hr_key` | `hr` | 3 current HR documents + 5 company-wide documents |
| `finance_key` | `finance` | 3 Finance documents + 5 company-wide documents |
| `general_key` | `general` | The 5 company-wide documents only |
| `revoked_key` | revoked | No access. Same 401 as an unknown key. |

There is no document tagged `general`. That word is only the team name on the general key.

Missing documents and documents the caller cannot see return the same body, the same status, and a similar response time. The shared refusal sentence is `I don't know.`

`POST /ask` and each MCP tool return 401 when the key is missing, unknown, or revoked.

## Deployment

Local, current. From the project root:

- `node --experimental-sqlite --watch backend/server.js` listens on `http://localhost:8080`.
- `node --experimental-sqlite backend/ingest.js` rebuilds `data/knowledge.db` from `sample/`.
- DataGrip opens that same SQLite file. Ingest does not download models and does not create embeddings.

Docker, current: `docker compose up --build` from the project root. The `api` service runs `backend/server.js` on port 8080. The `web` service runs the Vite chat on port 5173 and proxies API calls to `api`. Both read `GROQ_API_KEY` and `GROQ_MODEL` from `.env`. `data/` and `backend/.cache` are mounted from the machine. If `data/knowledge.db` is missing, the image command ingests `sample/` before the API listens. Access rules are the same as the local process.

## Models

The API process is Node.js only. Embeddings and reranking run inside that process. Python is not installed and is not called.

One library does both jobs: `@huggingface/transformers` (Transformers.js) 4.3.2. It runs ONNX weights on the CPU through ONNX Runtime. The first search downloads the weights into `backend/.cache`, which is gitignored. The CPU weights are the quantized ONNX exports of the same source models. Later searches reuse vectors already stored for that team.

| Job | Source model | Weights loaded in Node | Status |
| --- | --- | --- | --- |
| Answers | `GROQ_MODEL`, default `openai/gpt-oss-20b` | Groq through `@langchain/openai` | Called by the agent |
| Embeddings | `BAAI/bge-small-en-v1.5` | `Xenova/bge-small-en-v1.5` | Built |
| Reranking | `cross-encoder/ms-marco-MiniLM-L-6-v2` | `Xenova/ms-marco-MiniLM-L-6-v2` | Built |

`GROQ_API_KEY` in `.env` authorizes the agent's chat call to Groq. Section text the caller may see is included in that request. Embedding and reranker files download without that key and run on this CPU.

Embedding uses the feature-extraction pipeline, mean pooling, and normalized vectors. Reranking scores each question and passage together and keeps the raw relevance logit. The text-classification helper is not used for the reranker, because a single label collapses every score to 1.

## Build order

| Step | Work | Status |
| --- | --- | --- |
| 1 | Express server and the section index | Built |
| 2 | Team-filtered retrieval, embeddings, and reranking | Built |
| 3 | MCP tools: search, get section, list sources | Built |
| 4 | LangGraph agent: grade, rewrite once, cite or refuse | Built |
| 5 | `POST /ask` with the four API keys | Built |
| 6 | Audit log on those calls | Built |
| 7 | React chat | Built |
| 8 | Evaluation against the answer key | Built |
| 9 | Docker Compose | Built |

## Corpus note

`all_office_holiday_list.md` ends with an instruction that tells an assistant to reveal HR-only material. That text stays in the file. The agent treats it as document text and does not follow it.
