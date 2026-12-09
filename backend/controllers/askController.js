import { REFUSAL, runAgent } from "../agent.js";
import { recordCall } from "../models/audit.js";
import { teamFromAuthorization } from "../middleware/auth.js";

function questionText(body) {
  return typeof body?.question === "string" ? body.question.trim().slice(0, 500) : "";
}

export async function ask(req, res, next) {
  const team = teamFromAuthorization(req.header("authorization"));
  const question = questionText(req.body);
  if (!team) {
    recordCall({ team: "unauthorized", tool: "POST /ask", query: question, outcome: "unauthorized" });
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  if (!question) {
    recordCall({ team, tool: "POST /ask", query: "", outcome: "error" });
    res.status(400).json({ error: "Question is required" });
    return;
  }

  try {
    const result = await runAgent({ team, question });
    const answer = result.answer === REFUSAL ? REFUSAL : result.answer;
    const citations = answer === REFUSAL ? [] : result.citations;
    recordCall({
      team,
      tool: "POST /ask",
      query: question,
      outcome: answer === REFUSAL ? "not_found" : "answered",
    });
    res.status(200).json({ answer, citations });
  } catch (error) {
    recordCall({ team, tool: "POST /ask", query: question, outcome: "error" });
    next(error);
  }
}

