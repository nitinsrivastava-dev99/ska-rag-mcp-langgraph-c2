import { Router } from "express";
import { createDocument } from "../controllers/documentsController.js";

export const documentsRouter = Router();
documentsRouter.post("/documents", createDocument);
