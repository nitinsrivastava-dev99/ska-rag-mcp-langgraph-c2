import { teamFromAuthorization } from "../middleware/auth.js";
import { recordCall } from "../models/audit.js";
import { saveUploadedDocument } from "../models/uploads.js";

export function createDocument(req, res) {
  const team = teamFromAuthorization(req.header("authorization"));
  if (!team) {
    recordCall({ team: "unauthorized", tool: "POST /documents", query: "", outcome: "unauthorized" });
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  try {
    const saved = saveUploadedDocument({
      filename: req.body?.filename,
      text: req.body?.text,
      tag: req.body?.tag,
    });
    recordCall({ team, tool: "POST /documents", query: saved.doc_id, outcome: "answered" });
    res.status(201).json(saved);
  } catch (error) {
    const status = error.status ?? 500;
    if (status >= 500) {
      recordCall({ team, tool: "POST /documents", query: "", outcome: "error" });
      console.error("Upload failed");
      res.status(500).json({ error: "Internal server error" });
      return;
    }
    recordCall({ team, tool: "POST /documents", query: "", outcome: "error" });
    res.status(status).json({ error: error.message });
  }
}
