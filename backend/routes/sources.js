import { Router } from "express";
import { listVisibleSources } from "../controllers/sourcesController.js";

export const sourcesRouter = Router();
sourcesRouter.get("/sources", listVisibleSources);
