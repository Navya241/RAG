import dotenv from "dotenv";
import path from "path";
dotenv.config({ path: path.resolve(process.cwd(), ".env"), override: true });

import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

const apiKey = process.env.GEMINI_API_KEY!;

async function run() {
  console.log("=== TESTING GEMINI CHAT ENDPOINT ===");
  console.log("GEMINI_API_KEY length:", apiKey ? apiKey.length : 0);
  
  try {
    const llm = new ChatGoogleGenerativeAI({
      model: "gemini-2.5-flash",
      apiKey,
      temperature: 0.7,
    });
    
    console.log("Sending query to gemini-2.5-flash...");
    const response = await llm.invoke("Say 'Hello world'");
    console.log("✅ Success! Gemini response:", response.content);
  } catch (error: any) {
    console.log("❌ Failed! Chat error:", error.message || error);
  }
}

run().catch(console.error);
