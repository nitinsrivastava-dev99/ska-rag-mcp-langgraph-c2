import path from "node:path";
import dotenv from "dotenv";

const projectRoot = path.resolve(import.meta.dirname, "..");
dotenv.config({ path: path.join(projectRoot, ".env"), quiet: true });
