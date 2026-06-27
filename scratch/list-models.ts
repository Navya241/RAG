import dotenv from "dotenv";
import path from "path";
dotenv.config({ path: path.resolve(process.cwd(), ".env"), override: true });

import { GoogleGenerativeAI } from "@google/generative-ai";

const apiKey = process.env.GEMINI_API_KEY!;

async function run() {
  console.log("=== LISTING SUPPORTED MODELS ===");
  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    // We fetch using the native listModels endpoint
    // Note: Since langchain packages listModels might be wrapped, we can fetch directly from the Google Generative AI API
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
    if (!response.ok) {
      throw new Error(`HTTP Error: ${response.status} ${response.statusText}`);
    }
    
    const data = await response.json();
    console.log(`Found ${data.models ? data.models.length : 0} models total.`);
    
    const embeddingModels = (data.models || []).filter((m: any) => 
      m.supportedGenerationMethods.includes("embedContent") ||
      m.supportedGenerationMethods.includes("embedText")
    );
    
    console.log("\nAvailable Embedding Models:");
    embeddingModels.forEach((m: any) => {
      console.log(`- Name: ${m.name}`);
      console.log(`  Display Name: ${m.displayName}`);
      console.log(`  Supported Methods: ${m.supportedGenerationMethods.join(", ")}`);
    });
  } catch (error: any) {
    console.error("❌ Failed to list models:", error.message || error);
  }
}

run().catch(console.error);
