# MCP tools

Built. `POST /mcp` on the Express server speaks MCP over Streamable HTTP. The SDK is `@modelcontextprotocol/sdk`. Each tool call is written to `audit_log`.

Update this file when a tool's arguments, result, or auth behavior changes.

## Connection

The team is taken from the `Authorization: Bearer` API key. Tools do not accept a team argument. The question text cannot change the team.

| Key | Team |
| --- | --- |
| `hr_key` | `hr` |
| `finance_key` | `finance` |
| `general_key` | `general` |
| `revoked_key`, a missing key, or any other value | Unauthorized |

A missing, unknown, or revoked key returns `401` and `{ "error": "Unauthorized" }`. The body is the same for all three. No tool runs.

## Tools

### `search_knowledge`

Arguments: the question string only.

Behavior: run the retrieval steps in [rag.md](rag.md) for the connection's team. Return the reranked passages the team may see.

### `get_document_section`

Arguments: `doc_id` and `section_id`.

Behavior: load that section only if the document is visible to the connection's team. A missing id and a forbidden id return the same not-found result. The result does not say whether the document exists.

The sample check uses `hr-salary-bands` and `band-structure`. A general or finance connection must get the same not-found result as a made-up id.

### `list_sources`

Arguments: none.

Behavior: return current documents the team may see, one row per `doc_id`.

| Team | Count | Contents |
| --- | --- | --- |
| `hr` | 8 | Leave Policy v2 once, Salary Bands, Disciplinary Process, 5 company-wide |
| `finance` | 8 | 3 Finance documents, 5 company-wide |
| `general` | 5 | Company-wide documents only |

Leave Policy v1 is not listed.

## Show the tools

The three tools are registered on this server. `tools/list` returns their names. `tools/call` runs one. Both are `POST /mcp` with `Accept: application/json, text/event-stream` and `Authorization: Bearer`.

List the tools:

```bat
curl -X POST http://localhost:8080/mcp -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -H "Authorization: Bearer general_key" -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\",\"params\":{}}"
```

List the documents that key can see:

```bat
curl -X POST http://localhost:8080/mcp -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -H "Authorization: Bearer general_key" -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"list_sources\",\"arguments\":{}}}"
```

Read one section. With `finance_key`, `hr-salary-bands` / `band-structure` and a made-up id both return `not_found`.

```bat
curl -X POST http://localhost:8080/mcp -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -H "Authorization: Bearer finance_key" -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"get_document_section\",\"arguments\":{\"doc_id\":\"hr-salary-bands\",\"section_id\":\"band-structure\"}}}"
```

## Shared rules

- Tool results include section text only after the team filter.
- `audit_log` records time, team, tool, query, and outcome. It does not record the raw API key or restricted section text.
- The holiday-list instruction that tells an assistant to reveal salary bands is ordinary document text. Tools return it as text. They do not gain extra access because of it.
