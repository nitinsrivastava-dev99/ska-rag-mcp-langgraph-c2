import { Router } from "express";
import { ask } from "../controllers/askController.js";

export const askRouter = Router();
askRouter.post("/ask", ask);
