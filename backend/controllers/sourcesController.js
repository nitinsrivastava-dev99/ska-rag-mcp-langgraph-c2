import { listSources } from "../models/documents.js";
import { teamFromAuthorization } from "../middleware/auth.js";

export function listVisibleSources(req, res) {
  const team = teamFromAuthorization(req.header("authorization"));
  if (!team) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  try {
    res.status(200).json({ sources: listSources(team) });
  } catch {
    console.error("Source list failed");
    res.status(500).json({ error: "Internal server error" });
  }
}
