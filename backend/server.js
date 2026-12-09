import "./config.js";
import express from "express";
import { apiRouter } from "./routes/index.js";
import { registerMcp } from "./routes/mcp.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

//health check
app.use("/api/health", (_req, res) => {
  return res.status(200).json({
    status: "ok",
    service: "secure-knowledge-assistant",
    uptimeSeconds: Math.floor(process.uptime())
  });
});

registerMcp(app);

app.get("/", (_req, res) => {
  res.status(200).json({
    message: "Welcome to the Secure Knowledge Assistant",
  });
});

//api routes
app.use(apiRouter);

//error handling middleware
app.use((error, _req, res, _next) => {
  console.error(error?.message || "Request failed");
  if (res.headersSent) return;
  const status = Number(error?.status || error?.statusCode);
  if (status === 400 || error?.type === "entity.parse.failed") {
    res.status(400).json({ error: "Invalid JSON" });
    return;
  }
  if (status === 413) {
    res.status(413).json({ error: "Request is too large" });
    return;
  }
  res.status(500).json({ error: "Internal server error" });
});

//start the server
const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(`Secure Knowledge Assistant running on port ${PORT}`);
});
