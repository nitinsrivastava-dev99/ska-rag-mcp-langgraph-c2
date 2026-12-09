import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { recordCall } from "../models/audit.js";
import { listSources, readSection } from "../models/documents.js";
import { searchKnowledge } from "../models/retrieval.js";

function textResult(value) {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

export function createKnowledgeServer(team) {
  const server = new McpServer({
    name: "secure-knowledge-assistant",
    version: "1.0.0",
  });

  server.registerTool(
    "search_knowledge",
    {
      description: "Search policy sections this connection is allowed to see. The team comes from the API key, not from the question.",
      inputSchema: {
        question: z.string().describe("The employee question."),
      },
    },
    async ({ question }) => {
      try {
        const passages = await searchKnowledge({ team, question });
        recordCall({
          team,
          tool: "search_knowledge",
          query: question,
          outcome: passages.length ? "answered" : "not_found",
        });
        return textResult(passages);
      } catch (error) {
        recordCall({ team, tool: "search_knowledge", query: question, outcome: "error" });
        throw error;
      }
    },
  );

  server.registerTool(
    "get_document_section",
    {
      description: "Read one section if this connection may see that document. A missing section and a forbidden section look the same.",
      inputSchema: {
        doc_id: z.string(),
        section_id: z.string(),
      },
    },
    async ({ doc_id, section_id }) => {
      const query = `${doc_id} ${section_id}`;
      try {
        const section = readSection(team, doc_id, section_id);
        recordCall({
          team,
          tool: "get_document_section",
          query,
          outcome: section.result === "found" ? "answered" : "not_found",
        });
        return textResult(section);
      } catch (error) {
        recordCall({ team, tool: "get_document_section", query, outcome: "error" });
        throw error;
      }
    },
  );

  server.registerTool(
    "list_sources",
    {
      description: "List the current documents this connection may see.",
      inputSchema: {},
    },
    async () => {
      try {
        const sources = listSources(team);
        recordCall({ team, tool: "list_sources", query: "", outcome: "answered" });
        return textResult({ sources });
      } catch (error) {
        recordCall({ team, tool: "list_sources", query: "", outcome: "error" });
        throw error;
      }
    },
  );

  return server;
}
