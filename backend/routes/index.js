import { Router } from "express";
import { askRouter } from "./ask.js";
import { documentsRouter } from "./documents.js";
import { sourcesRouter } from "./sources.js";

export const apiRouter = Router();
apiRouter.use(askRouter);
apiRouter.use(sourcesRouter);
apiRouter.use(documentsRouter);
