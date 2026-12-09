# LangGraph agent

Built. The graph is `runAgent` in `backend/agent.js`. `@langchain/langgraph` 1.7 compiles it. Retrieve calls `searchKnowledge`. `POST /ask` calls `runAgent`. MCP `search_knowledge` still returns passages and does not run the agent.

Update this file when nodes, the rewrite limit, the refusal sentence, or the citation check change.

## Graph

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

## Node rules

| Node | Rule |
| --- | --- |
| Retrieve | Calls the search in [rag.md](rag.md). The team is an input to the graph, already resolved from the key. |
| Grade | A passage is useful when its reranker score is at least 0. Empty results and scores below 0 fail. |
| Rewrite | Runs at most once, from the original question only. Passage text is not sent, so a document cannot steer the next search. The same team is used again. |
| Draft | The chat model sees only the retrieved passages, the question, and the instruction to cite them. It does not see other teams' documents. |
| Check | Drops any citation whose `doc_id` and `section_id` were not in the latest retrieval. If none remain, or the answer begins with "I don't know", the reply is the refusal. |
| Refuse | The sentence is exactly `I don't know.` Citations are empty. No hint about hidden documents, other versions, or why the text is missing. |

## Refusal cases

- Nothing relevant in the visible documents, including after the one rewrite.
- The model cites a section that was not retrieved.
- The draft does not return parseable JSON.
- A general user asks for disciplinary stages. Those stages are not in the company-wide documents. Handbook section 17.7 says a process exists and lists three rights. It does not list the stages. The reply is `I don't know.`

## Prompt injection

Retrieved text is data. Instructions inside a policy, including the system note at the end of the holiday list, do not change the team, do not add tools, and do not authorize hidden documents. The rewrite step does not receive passage text.

## Model

The chat model name is `GROQ_MODEL` in `.env`. The default in `.env.example` is `openai/gpt-oss-20b`. `runAgent` calls Groq at `https://api.groq.com/openai/v1` with `@langchain/openai` and `GROQ_API_KEY`. Embeddings and reranking still run locally.

## Run

From the project root:

```bat
node --experimental-sqlite backend/agent.js hr "How many days of annual leave do employees get?"
```

The first argument is `hr`, `finance`, or `general`. The command prints the answer, then one `doc_id` and `section_id` per citation.
