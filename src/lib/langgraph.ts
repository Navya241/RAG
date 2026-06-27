import { StateGraph, Annotation } from "@langchain/langgraph";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { embedTexts, embedQuery, generateResponse } from "./gemini";
import { upsertChunks, querySimilarity, clearNamespace } from "./pinecone";

export interface SearchResult {
  text: string;
  score: number;
}

export const RagStateAnnotation = Annotation.Root({
  sessionId: Annotation<string>,
  documentTitle: Annotation<string>,
  documentText: Annotation<string>,
  chunks: Annotation<string[]>,
  embeddingsCount: Annotation<number>,
  query: Annotation<string>,
  context: Annotation<SearchResult[]>,
  output: Annotation<string>,
  currentStep: Annotation<string>,
  status: Annotation<string>,
  chunkSize: Annotation<number>,
  chunkOverlap: Annotation<number>,
  kValue: Annotation<number>,
  similarityThreshold: Annotation<number>,
});

// Ingestion Agent Node: Process uploaded document
const ingestionAgent = async (state: typeof RagStateAnnotation.State) => {
  const { sessionId, documentText, chunkSize, chunkOverlap } = state;
  if (!documentText) {
    return {
      currentStep: "ingestion",
      status: "paused",
    };
  }

  // Clear existing Pinecone namespace vectors first
  await clearNamespace(sessionId);

  // 1. Text Chunking
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: chunkSize || 500,
    chunkOverlap: chunkOverlap || 50,
  });
  const chunks = await splitter.splitText(documentText);

  if (chunks.length === 0) {
    throw new Error("No text chunks could be generated from the document.");
  }

  // 2. Compute Embeddings using Gemini 2.5 Flash
  const embeddings = await embedTexts(chunks);

  // 3. Upsert to Pinecone Vector DB
  await upsertChunks(sessionId, chunks, embeddings);

  return {
    chunks,
    embeddingsCount: embeddings.length,
    currentStep: "ingestion",
    status: "paused",
  };
};

// Retrieval Agent Node: Search Pinecone
const retrievalAgent = async (state: typeof RagStateAnnotation.State) => {
  const { sessionId, query, kValue, similarityThreshold } = state;
  if (!query) {
    return {
      currentStep: "retrieval",
      status: "paused",
    };
  }

  // 1. Embed query
  const queryVector = await embedQuery(query);

  // 2. Perform similarity search in Pinecone
  const rawResults = await querySimilarity(sessionId, queryVector, kValue || 3);
  
  // 3. Apply similarity threshold filtering
  const context = rawResults.filter((r) => r.score >= (similarityThreshold ?? 0.0));

  return {
    context,
    currentStep: "retrieval",
    status: "paused",
  };
};

// Generation Agent Node: Synthesize answer
const generationAgent = async (state: typeof RagStateAnnotation.State) => {
  const { query, context } = state;
  if (!query || !context || context.length === 0) {
    return {
      output: "No relevant context found to answer the query.",
      currentStep: "generation",
      status: "complete",
    };
  }

  // 1. Compile prompt template
  const contextString = context
    .map((c, i) => `[Source Chunk ${i + 1}] (Similarity Score: ${c.score.toFixed(4)}):\n${c.text}`)
    .join("\n\n");

  const prompt = `You are a helpful educational AI assistant. Answer the user's question strictly based on the retrieved context below. If the answer cannot be found in the context, clearly explain that the information is not present in the provided context source.

Retrieved Context:
${contextString}

Question:
${query}

Provide a clear, detailed, and educational response:`;

  // 2. LLM Call using Gemini 2.5 Flash
  const output = await generateResponse(prompt);

  return {
    output,
    currentStep: "generation",
    status: "complete",
  };
};

// Dummy supervisor state forwarder
const supervisorAgent = (state: typeof RagStateAnnotation.State) => {
  return state;
};

// Deterministic Routing Logic
const routeNextNode = (state: typeof RagStateAnnotation.State) => {
  const { documentText, chunks, query, context, output } = state;

  // 1. Document needs ingestion
  if (documentText && (!chunks || chunks.length === 0)) {
    return "ingestion";
  }

  // 2. Query needs retrieval
  if (query && (!context || context.length === 0)) {
    return "retrieval";
  }

  // 3. Context retrieved, needs generation
  if (query && context && context.length > 0 && !output) {
    return "generation";
  }

  // Default to exit
  return "__end__";
};

// Assemble LangGraph
const workflow = new StateGraph(RagStateAnnotation)
  .addNode("supervisor", supervisorAgent)
  .addNode("ingestion", ingestionAgent)
  .addNode("retrieval", retrievalAgent)
  .addNode("generation", generationAgent);

workflow.addEdge("__start__", "supervisor");

workflow.addConditionalEdges("supervisor", routeNextNode, {
  ingestion: "ingestion",
  retrieval: "retrieval",
  generation: "generation",
  __end__: "__end__",
});

// Workers return to END immediately for Interactive Inspection Mode
workflow.addEdge("ingestion", "__end__");
workflow.addEdge("retrieval", "__end__");
workflow.addEdge("generation", "__end__");

export const ragGraph = workflow.compile();
