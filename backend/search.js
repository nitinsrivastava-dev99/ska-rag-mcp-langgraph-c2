import "./config.js";
import { searchKnowledge } from "./models/retrieval.js";

const [team, ...words] = process.argv.slice(2);
const question = words.join(" ").trim();

if (!team || !question) {
  console.error("Usage: node --experimental-sqlite backend/search.js <hr|finance|general> \"question\"");
  process.exit(1);
}

const hits = await searchKnowledge({ team, question });
if (hits.length === 0) {
  console.log("No sections.");
} else {
  for (const hit of hits) {
    const where = hit.chapter ? `${hit.chapter}, ${hit.heading}` : hit.heading;
    console.log(`${hit.score.toFixed(3)}  ${hit.doc_id}  ${hit.section_id}`);
    console.log(`  ${where}`);
    console.log(`  ${hit.body.slice(0, 240).replace(/\s+/g, " ")}`);
    console.log("");
  }
}
