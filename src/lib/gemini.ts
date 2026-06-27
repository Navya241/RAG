import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(process.cwd(), ".env"), override: true });

import { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";

const getApiKey = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing from environment variables.");
  }
  return apiKey;
};

export const getGeminiLLM = (temperature = 0.2) => {
  return new ChatGoogleGenerativeAI({
    model: "gemini-2.5-flash",
    apiKey: getApiKey(),
    temperature,
  });
};

// @ts-ignore - Bypass library private method override check
class CustomGoogleGenerativeAIEmbeddings extends GoogleGenerativeAIEmbeddings {
  override _convertToContent(text: string) {
    const cleanedText = this.stripNewLines ? text.replace(/\n/g, " ") : text;
    return { 
      content: { role: "user", parts: [{ text: cleanedText }] }, 
      taskType: this.taskType, 
      title: this.title, 
      outputDimensionality: 768
    };
  }
}

export const getGeminiEmbeddings = () => {
  return new CustomGoogleGenerativeAIEmbeddings({
    modelName: "gemini-embedding-001",
    apiKey: getApiKey(),
  });
};

/**
 * Generates embeddings for a batch of strings.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  const embeddings = getGeminiEmbeddings();
  return embeddings.embedDocuments(texts);
}

/**
 * Generates an embedding for a single query.
 */
export async function embedQuery(query: string): Promise<number[]> {
  const embeddings = getGeminiEmbeddings();
  return embeddings.embedQuery(query);
}

/**
 * Helper to call Gemini 2.5 Flash and return text output.
 */
export async function generateResponse(prompt: string, temperature = 0.2): Promise<string> {
  const llm = getGeminiLLM(temperature);
  const response = await llm.invoke(prompt);
  return typeof response.content === "string" 
    ? response.content 
    : JSON.stringify(response.content);
}
