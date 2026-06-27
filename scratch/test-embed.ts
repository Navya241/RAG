// @ts-nocheck
import dotenv from "dotenv";
import path from "path";
dotenv.config({ path: path.resolve(process.cwd(), ".env"), override: true });

import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";

const apiKey = process.env.GEMINI_API_KEY!;

// Custom subclass to force outputDimensionality: 768 into the API payload
class CustomGoogleGenerativeAIEmbeddings extends GoogleGenerativeAIEmbeddings {
  // We override the internal method used to prepare the API request payload
  override _convertToContent(text: string) {
    const cleanedText = this.stripNewLines ? text.replace(/\n/g, " ") : text;
    return { 
      content: { role: "user", parts: [{ text: cleanedText }] }, 
      taskType: this.taskType, 
      title: this.title, 
      outputDimensionality: 768 // Force 768 dimensions for Pinecone index
    };
  }
}

async function run() {
  console.log("=== TESTING CUSTOM EMBEDDINGS CLASS ===");
  try {
    const embeddings = new CustomGoogleGenerativeAIEmbeddings({
      modelName: "gemini-embedding-001",
      apiKey,
    });
    
    console.log("Testing custom embedQuery...");
    const vector = await embeddings.embedQuery("test string");
    console.log(`✅ Success! Dimension: ${vector.length}, First 3 values: [${vector.slice(0, 3).join(", ")}]`);

    console.log("\nTesting custom embedDocuments...");
    const docVectors = await embeddings.embedDocuments(["another test string"]);
    console.log(`✅ Success! First doc dimension: ${docVectors[0].length}`);
  } catch (error: any) {
    console.error("❌ Failed! Error:", error.message || error);
  }
}

run().catch(console.error);
