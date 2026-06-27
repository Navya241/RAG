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

    const {
      sessionId,
      documentTitle,
      documentText,
      query,
      chunkSize,
      chunkOverlap,
      kValue,
      similarityThreshold,
      reset,
    } = await req.json();

    // If reset is specified, clear the session from the DB
    if (reset && sessionId) {
      await prisma.ragSession.deleteMany({
        where: { id: sessionId, userId },
      });
      return NextResponse.json({ message: "Session deleted successfully." });
    }

    let dbSession = sessionId
      ? await prisma.ragSession.findFirst({ where: { id: sessionId, userId } })
      : null;

    if (!dbSession) {
      // Create a new session
      dbSession = await prisma.ragSession.create({
        data: {
          userId,
          documentTitle: documentTitle || "Untitled Document",
          documentText: documentText || "",
          currentStep: "idle",
          status: "paused",
          chunkSize: chunkSize || 500,
          chunkOverlap: chunkOverlap || 50,
          kValue: kValue || 3,
          similarityThreshold: similarityThreshold || 0.0,
        },
      });
    } else {
      // Update session configuration
      dbSession = await prisma.ragSession.update({
        where: { id: dbSession.id },
        data: {
          documentTitle: documentTitle !== undefined ? documentTitle : dbSession.documentTitle,
          documentText: documentText !== undefined ? documentText : dbSession.documentText,
          chunkSize: chunkSize !== undefined ? chunkSize : dbSession.chunkSize,
          chunkOverlap: chunkOverlap !== undefined ? chunkOverlap : dbSession.chunkOverlap,
          kValue: kValue !== undefined ? kValue : dbSession.kValue,
          similarityThreshold: similarityThreshold !== undefined ? similarityThreshold : dbSession.similarityThreshold,
        },
      });
    }

    const currentChunks = dbSession.chunks ? JSON.parse(dbSession.chunks) : [];
    const currentContext = dbSession.context ? JSON.parse(dbSession.context) : [];

    // Format graph input schema
    const graphInput = {
      sessionId: dbSession.id,
      documentTitle: dbSession.documentTitle || "",
      documentText: dbSession.documentText || "",
      chunks: currentChunks,
      embeddingsCount: dbSession.embeddingsCount,
      query: query !== undefined ? query : (dbSession.query || ""),
      context: currentContext,
      output: dbSession.output || "",
      currentStep: dbSession.currentStep,
      status: dbSession.status,
      chunkSize: dbSession.chunkSize,
      chunkOverlap: dbSession.chunkOverlap,
      kValue: dbSession.kValue,
      similarityThreshold: dbSession.similarityThreshold,
    };

    // Execute LangGraph
    const resultState = await ragGraph.invoke(graphInput);

    // Save updated states to DB
    const updatedDbSession = await prisma.ragSession.update({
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
      sessionId: updatedDbSession.id,
      documentTitle: updatedDbSession.documentTitle,
      documentText: updatedDbSession.documentText,
      chunks: resultState.chunks || [],
      embeddingsCount: updatedDbSession.embeddingsCount,
      query: updatedDbSession.query,
      context: resultState.context || [],
      output: updatedDbSession.output,
      currentStep: updatedDbSession.currentStep,
      status: updatedDbSession.status,
      chunkSize: updatedDbSession.chunkSize,
      chunkOverlap: updatedDbSession.chunkOverlap,
      kValue: updatedDbSession.kValue,
      similarityThreshold: updatedDbSession.similarityThreshold,
    });
  } catch (error: any) {
    console.error("Pipeline run error:", error);
    return NextResponse.json({ error: error.message || "Failed to execute pipeline." }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = (session.user as any).id;

    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get("sessionId");

    if (sessionId) {
      const dbSession = await prisma.ragSession.findFirst({
        where: { id: sessionId, userId },
      });

      if (!dbSession) {
        return NextResponse.json({ error: "Session not found." }, { status: 404 });
      }

      return NextResponse.json({
        sessionId: dbSession.id,
        documentTitle: dbSession.documentTitle,
        documentText: dbSession.documentText,
        chunks: dbSession.chunks ? JSON.parse(dbSession.chunks) : [],
        embeddingsCount: dbSession.embeddingsCount,
        query: dbSession.query || "",
        context: dbSession.context ? JSON.parse(dbSession.context) : [],
        output: dbSession.output || "",
        currentStep: dbSession.currentStep,
        status: dbSession.status,
        chunkSize: dbSession.chunkSize,
        chunkOverlap: dbSession.chunkOverlap,
        kValue: dbSession.kValue,
        similarityThreshold: dbSession.similarityThreshold,
      });
    }

    // List all sessions for the user
    const sessions = await prisma.ragSession.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        documentTitle: true,
        currentStep: true,
        status: true,
        updatedAt: true,
      },
    });

    return NextResponse.json(sessions);
  } catch (error: any) {
    console.error("GET sessions error:", error);
    return NextResponse.json({ error: "Failed to retrieve sessions." }, { status: 500 });
  }
}
