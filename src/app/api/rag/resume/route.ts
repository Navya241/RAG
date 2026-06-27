import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../auth/[...nextauth]/route";
import { prisma } from "@/lib/db";
import { ragGraph } from "@/lib/langgraph";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = (session.user as any).id;

    const { sessionId, step, query, kValue, similarityThreshold } = await req.json();

    if (!sessionId) {
      return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
    }

    const dbSession = await prisma.ragSession.findFirst({
      where: { id: sessionId, userId },
    });

    if (!dbSession) {
      return NextResponse.json({ error: "Session not found." }, { status: 404 });
    }

    let updatedChunks = dbSession.chunks ? JSON.parse(dbSession.chunks) : [];
    let updatedContext = dbSession.context ? JSON.parse(dbSession.context) : [];
    let updatedOutput = dbSession.output || "";
    let updatedQuery = query !== undefined ? query : (dbSession.query || "");

    // Reset specific parts of state to force supervisor routing
    if (step === "retrieval") {
      updatedContext = [];
      updatedOutput = "";
    } else if (step === "generation") {
      updatedOutput = "";
    }

    // Save updates to DB first
    const preparedSession = await prisma.ragSession.update({
      where: { id: dbSession.id },
      data: {
        query: updatedQuery,
        context: JSON.stringify(updatedContext),
        output: updatedOutput,
        kValue: kValue !== undefined ? kValue : dbSession.kValue,
        similarityThreshold: similarityThreshold !== undefined ? similarityThreshold : dbSession.similarityThreshold,
      },
    });

    // Run LangGraph
    const resultState = await ragGraph.invoke({
      sessionId: preparedSession.id,
      documentTitle: preparedSession.documentTitle || "",
      documentText: preparedSession.documentText || "",
      chunks: updatedChunks,
      embeddingsCount: preparedSession.embeddingsCount,
      query: preparedSession.query || "",
      context: updatedContext,
      output: updatedOutput,
      currentStep: preparedSession.currentStep,
      status: preparedSession.status,
      chunkSize: preparedSession.chunkSize,
      chunkOverlap: preparedSession.chunkOverlap,
      kValue: preparedSession.kValue,
      similarityThreshold: preparedSession.similarityThreshold,
    });

    // Save final resulting states back to DB
    const finalSession = await prisma.ragSession.update({
      where: { id: dbSession.id },
      data: {
        chunks: JSON.stringify(resultState.chunks || []),
        embeddingsCount: resultState.embeddingsCount || 0,
        query: resultState.query || "",
        context: JSON.stringify(resultState.context || []),
        output: resultState.output || "",
        currentStep: resultState.currentStep || "idle",
        status: resultState.status || "paused",
      },
    });

    return NextResponse.json({
      sessionId: finalSession.id,
      documentTitle: finalSession.documentTitle,
      documentText: finalSession.documentText,
      chunks: resultState.chunks || [],
      embeddingsCount: finalSession.embeddingsCount,
      query: finalSession.query,
      context: resultState.context || [],
      output: finalSession.output,
      currentStep: finalSession.currentStep,
      status: finalSession.status,
      chunkSize: finalSession.chunkSize,
      chunkOverlap: finalSession.chunkOverlap,
      kValue: finalSession.kValue,
      similarityThreshold: finalSession.similarityThreshold,
    });
  } catch (error: any) {
    console.error("Resume pipeline API error:", error);
    return NextResponse.json({ error: error.message || "Failed to resume pipeline." }, { status: 500 });
  }
}
