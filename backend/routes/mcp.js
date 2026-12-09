import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { teamFromAuthorization } from "../middleware/auth.js";
import { recordCall } from "../models/audit.js";
import { createKnowledgeServer } from "../mcp/server.js";

function unauthorized(res) {
  res.status(401).json({ error: "Unauthorized" });
}

export function registerMcp(app) {
  app.post("/mcp", async (req, res) => {
    const team = teamFromAuthorization(req.header("authorization"));
    if (!team) {
      recordCall({ team: "unauthorized", tool: "mcp", query: "", outcome: "unauthorized" });
      unauthorized(res);
      return;
    }

    const server = createKnowledgeServer(team);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      res.on("close", () => {
        transport.close();
        server.close();
      });
    } catch (error) {
      console.error(error?.message || "MCP request failed");
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error" });
      }
    }
  });
}
