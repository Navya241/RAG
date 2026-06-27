// @ts-nocheck
import dotenv from "dotenv";
import path from "path";
dotenv.config({ path: path.resolve(process.cwd(), ".env"), override: true });

import { ragGraph } from "../src/lib/langgraph";

async function runTest() {
  console.log("=== STARTING BACKEND RAG PIPELINE TEST ===");
  console.log("GEMINI_API_KEY length:", process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY.length : "undefined");
  console.log("PINECONE_API_KEY length:", process.env.PINECONE_API_KEY ? process.env.PINECONE_API_KEY.length : "undefined");
  console.log("PINECONE_INDEX_NAME:", process.env.PINECONE_INDEX_NAME || "undefined");

  const sessionId = "test-verification-session-100";
  const initialState = {
    sessionId,
    documentTitle: "Quantum Physics Lesson",
    documentText: "Quantum mechanics is a fundamental theory in physics that describes the physical properties of nature at the scale of atoms and subatomic particles. It is the foundation of all quantum physics including quantum chemistry, quantum field theory, quantum technology, and quantum information science.",
    chunks: [],
    embeddingsCount: 0,
    query: "",
    context: [],
    output: "",
    currentStep: "idle",
    status: "paused",
    chunkSize: 500,
    chunkOverlap: 50,
    kValue: 3,
    similarityThreshold: 0.0,
  };

  // Step 1: Ingestion
  console.log("\n--- RUNNING NODE: Ingestion Agent ---");
  const ingestionResult = await ragGraph.invoke(initialState);
  console.log("Ingestion finished!");
  console.log("Chunks generated count:", ingestionResult.chunks.length);
  console.log("First chunk preview:", ingestionResult.chunks[0]);
  console.log("Embeddings generated count:", ingestionResult.embeddingsCount);

  // Step 2: Retrieval
  console.log("\n--- RUNNING NODE: Retrieval Agent ---");
  const queryText = "What is quantum mechanics the foundation of?";
  const retrievalResult = await ragGraph.invoke({
    ...ingestionResult,
    query: queryText,
  });
  console.log("Retrieval finished!");
  console.log("Query asked:", queryText);
  console.log("Context retrieved items count:", retrievalResult.context.length);
  if (retrievalResult.context.length > 0) {
    console.log("Top matched text:", retrievalResult.context[0].text);
    console.log("Cosine similarity score:", retrievalResult.context[0].score);
  }

  // Step 3: Generation
  console.log("\n--- RUNNING NODE: Generation Agent ---");
  const generationResult = await ragGraph.invoke(retrievalResult);
  console.log("Generation finished!");
  console.log("Gemini 2.5 Flash Response:\n");
  console.log(generationResult.output);
  console.log("\n==========================================");
}

runTest().catch((error) => {
  console.error("Test failed with error:", error);
});
