"use client";

import { useSession, signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";

interface SearchResult {
  text: string;
  score: number;
}

interface SessionDetail {
  sessionId: string;
  documentTitle: string;
  documentText: string;
  chunks: string[];
  embeddingsCount: number;
  query: string;
  context: SearchResult[];
  output: string;
  currentStep: string; // "idle" | "ingestion" | "retrieval" | "generation"
  status: string; // "paused" | "complete"
  chunkSize: number;
  chunkOverlap: number;
  kValue: number;
  similarityThreshold: number;
}

interface SessionListItem {
  id: string;
  documentTitle: string;
  currentStep: string;
  status: string;
  updatedAt: string;
}

export default function Dashboard() {
  const { data: session, status } = useSession();
  const router = useRouter();

  // Navigation and list states
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [currentSession, setCurrentSession] = useState<SessionDetail | null>(null);
  
  // Loading states
  const [loadingList, setLoadingList] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  
  // Form input states
  const [newTitle, setNewTitle] = useState("");
  const [newText, setNewText] = useState("");
  const [customQuery, setCustomQuery] = useState("");

  // Slide parameters
  const [chunkSize, setChunkSize] = useState(500);
  const [chunkOverlap, setChunkOverlap] = useState(50);
  const [kValue, setKValue] = useState(3);
  const [similarityThreshold, setSimilarityThreshold] = useState(0.0);

  // UI state variables
  const [showEmbeddingIndex, setShowEmbeddingIndex] = useState<number | null>(null);
  const [mockVectors, setMockVectors] = useState<Record<number, number[]>>({});

  // Redirect unauthorized
  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/");
    }
  }, [status, router]);

  // Load session list on start
  useEffect(() => {
    if (status === "authenticated") {
      fetchSessions();
    }
  }, [status]);

  // Update slider variables if session changes
  useEffect(() => {
    if (currentSession) {
      setChunkSize(currentSession.chunkSize);
      setChunkOverlap(currentSession.chunkOverlap);
      setKValue(currentSession.kValue);
      setSimilarityThreshold(currentSession.similarityThreshold);
      setCustomQuery(currentSession.query || "");
      setShowEmbeddingIndex(null);
    }
  }, [currentSession]);

  const fetchSessions = async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/rag/pipeline");
      if (res.ok) {
        const data = await res.json();
        setSessions(data);
      }
    } catch (err) {
      console.error("Failed to load sessions list", err);
    } finally {
      setLoadingList(false);
    }
  };

  const loadSession = async (id: string) => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/rag/pipeline?sessionId=${id}`);
      if (res.ok) {
        const data = await res.json();
        setCurrentSession(data);
      }
    } catch (err) {
      console.error("Failed to load session details", err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;

    setActionLoading(true);
    try {
      const res = await fetch("/api/rag/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentTitle: newTitle.trim() || "Course Notes Sandbox",
          documentText: newText.trim(),
          chunkSize,
          chunkOverlap,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setCurrentSession(data);
        fetchSessions();
        // Clear input form
        setNewTitle("");
        setNewText("");
      } else {
        const errData = await res.json();
        alert(errData.error || "Failed to initialize pipeline");
      }
    } catch (err) {
      console.error("Error creating session", err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleRunRetrieval = async () => {
    if (!currentSession || !customQuery.trim()) return;

    setActionLoading(true);
    try {
      const res = await fetch("/api/rag/resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: currentSession.sessionId,
          step: "retrieval",
          query: customQuery.trim(),
          kValue,
          similarityThreshold,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setCurrentSession(data);
        fetchSessions();
      } else {
        const errData = await res.json();
        alert(errData.error || "Retrieval error");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleRunGeneration = async () => {
    if (!currentSession || !currentSession.query || currentSession.context.length === 0) return;

    setActionLoading(true);
    try {
      const res = await fetch("/api/rag/resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: currentSession.sessionId,
          step: "generation",
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setCurrentSession(data);
        fetchSessions();
      } else {
        const errData = await res.json();
        alert(errData.error || "Generation error");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteSession = async (id: string) => {
    if (!confirm("Are you sure you want to delete this learning session?")) return;

    setActionLoading(true);
    try {
      const res = await fetch("/api/rag/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: id,
          reset: true,
        }),
      });

      if (res.ok) {
        if (currentSession?.sessionId === id) {
          setCurrentSession(null);
        }
        fetchSessions();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(false);
    }
  };

  // Generates dummy floating-point vectors dynamically for visual demonstration (educates students on dimensionality)
  const toggleVectorPreview = (idx: number) => {
    if (showEmbeddingIndex === idx) {
      setShowEmbeddingIndex(null);
    } else {
      if (!mockVectors[idx]) {
        // Create 20 sample floating point numbers (Gemini uses 768, but we show a small sample for readability)
        const sampleVector = Array.from({ length: 24 }, () => parseFloat((Math.random() * 2 - 1).toFixed(4)));
        setMockVectors((prev) => ({ ...prev, [idx]: sampleVector }));
      }
      setShowEmbeddingIndex(idx);
    }
  };

  if (status === "loading") {
    return null; // Layout handles this loading status
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", backgroundColor: "var(--bg-base)" }}>
      {/* Header */}
      <header className="app-header">
        <div className="logo-group">
          <div className="logo-icon" onClick={() => setCurrentSession(null)} style={{ cursor: "pointer" }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="2.5">
              <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
            </svg>
          </div>
          <span className="logo-text" onClick={() => setCurrentSession(null)} style={{ cursor: "pointer" }}>Learn RAG Sandbox</span>
          <span className="logo-tag">Student Dashboard</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "1.5rem" }}>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "0.9rem", fontWeight: 600 }}>{session?.user?.name || "Student"}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>{session?.user?.email}</div>
          </div>
          <button onClick={() => signOut()} className="btn btn-secondary" style={{ padding: "0.5rem 1rem", fontSize: "0.85rem" }}>
            Sign Out
          </button>
        </div>
      </header>

      {/* Main Panel Content */}
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "280px 1fr 300px", height: "calc(100vh - 73px)", overflow: "hidden" }}>
        
        {/* Sidebar: Navigation & Session Selector */}
        <aside style={{
          borderRight: "1px solid var(--border-color)",
          background: "rgba(10, 12, 23, 0.4)",
          padding: "1.5rem 1rem",
          display: "flex",
          flexDirection: "column",
          gap: "1.5rem",
          overflowY: "auto"
        }}>
          {/* Step Tracker Indicator */}
          <div>
            <h3 style={{ fontSize: "0.8rem", textTransform: "uppercase", color: "var(--text-dim)", letterSpacing: "0.05em", marginBottom: "0.8rem" }}>
              RAG Module Steps
            </h3>
            
            <div className={`step-item ${currentSession ? (currentSession.currentStep === "ingestion" ? "active" : "completed") : ""}`}>
              <div className="step-indicator">1</div>
              <div className="step-content">
                <span className="step-title">Ingestion Agent</span>
                <span className="step-desc">Chunk & Embed text</span>
              </div>
            </div>

            <div className={`step-item ${currentSession && currentSession.currentStep === "retrieval" ? "active" : currentSession && ["generation"].includes(currentSession.currentStep) ? "completed" : ""}`}>
              <div className="step-indicator">2</div>
              <div className="step-content">
                <span className="step-title">Retrieval Agent</span>
                <span className="step-desc">Vector DB search</span>
              </div>
            </div>

            <div className={`step-item ${currentSession && currentSession.currentStep === "generation" ? "active" : ""}`}>
              <div className="step-indicator">3</div>
              <div className="step-content">
                <span className="step-title">Generation Agent</span>
                <span className="step-desc">Gemini Synthesis</span>
              </div>
            </div>
          </div>

          <hr style={{ border: "none", borderTop: "1px solid var(--border-color)" }} />

          {/* Sandbox Sessions List */}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: "1rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ fontSize: "0.8rem", textTransform: "uppercase", color: "var(--text-dim)", letterSpacing: "0.05em" }}>
                Active Sandboxes
              </h3>
              <button onClick={() => setCurrentSession(null)} className="btn btn-secondary" style={{ padding: "0.25rem 0.5rem", fontSize: "0.75rem" }}>
                + New
              </button>
            </div>

            {loadingList ? (
              <p style={{ fontSize: "0.85rem", color: "var(--text-dim)", textAlign: "center" }}>Loading...</p>
            ) : sessions.length === 0 ? (
              <p style={{ fontSize: "0.85rem", color: "var(--text-dim)", textAlign: "center", fontStyle: "italic", padding: "1rem" }}>
                No active sandboxes. Create one!
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", overflowY: "auto", maxHeight: "220px" }}>
                {sessions.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => loadSession(item.id)}
                    style={{
                      padding: "0.75rem",
                      borderRadius: "var(--radius-sm)",
                      border: "1px solid",
                      borderColor: currentSession?.sessionId === item.id ? "var(--primary)" : "transparent",
                      background: currentSession?.sessionId === item.id ? "rgba(99, 102, 241, 0.08)" : "rgba(255, 255, 255, 0.02)",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      transition: "var(--transition-smooth)"
                    }}
                  >
                    <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, marginRight: "0.5rem" }}>
                      <div style={{ fontSize: "0.85rem", fontWeight: 600, color: currentSession?.sessionId === item.id ? "var(--text-highlight)" : "var(--text-muted)" }}>
                        {item.documentTitle}
                      </div>
                      <div style={{ fontSize: "0.7rem", color: "var(--text-dim)" }}>
                        Step: {item.currentStep}
                      </div>
                    </div>
                    
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDeleteSession(item.id); }}
                      style={{
                        background: "none",
                        border: "none",
                        color: "var(--error)",
                        cursor: "pointer",
                        fontSize: "0.9rem",
                        padding: "0.2rem"
                      }}
                      title="Delete Session"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Central Workspace area */}
        <main style={{ padding: "2rem", overflowY: "auto", display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          
          {actionLoading && (
            <div style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: "rgba(5, 7, 15, 0.65)",
              backdropFilter: "blur(4px)",
              zIndex: 50,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              flexDirection: "column",
              gap: "1rem"
            }}>
              <div style={{
                width: "40px",
                height: "40px",
                border: "4px solid rgba(255, 255, 255, 0.1)",
                borderTopColor: "var(--primary)",
                borderRadius: "50%",
                animation: "spin 1s linear infinite"
              }}></div>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.9rem", color: "var(--accent)" }}>
                Executing Agent Nodes...
              </span>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          )}

          {/* If no sandbox session is selected/active: render Setup Wizard */}
          {!currentSession ? (
            <div className="glass-card" style={{ maxWidth: "750px", margin: "2rem auto", width: "100%" }}>
              <h2 style={{ fontSize: "1.5rem", marginBottom: "0.5rem" }}>Create New RAG Sandbox</h2>
              <p style={{ fontSize: "0.9rem", color: "var(--text-muted)", marginBottom: "1.5rem" }}>
                Provide a educational text document or paste sample data. The system will guide you through chunking, embedding, indexing to Pinecone, querying, and LLM text generation.
              </p>

              <form onSubmit={handleStartSession} style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                  <label style={{ fontSize: "0.85rem", color: "var(--text-muted)", fontWeight: 500 }}>
                    Sandbox Session Name
                  </label>
                  <input
                    type="text"
                    className="custom-input"
                    placeholder="E.g., Quantum Mechanics Lesson"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    required
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                  <label style={{ fontSize: "0.85rem", color: "var(--text-muted)", fontWeight: 500 }}>
                    Document Corpus (Text)
                  </label>
                  <textarea
                    className="custom-input"
                    rows={8}
                    placeholder="Paste textbook passages, articles, or lecture notes here..."
                    value={newText}
                    onChange={(e) => setNewText(e.target.value)}
                    style={{ resize: "vertical", fontFamily: "inherit", lineHeight: "1.5" }}
                    required
                  ></textarea>
                </div>

                <button type="submit" className="btn btn-primary" style={{ alignSelf: "flex-start", marginTop: "0.5rem" }}>
                  Initialize Sandbox (Step 1: Ingest)
                </button>
              </form>
            </div>
          ) : (
            /* Active Sandbox Workspace */
            <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
              
              {/* Document Info Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <span style={{ fontSize: "0.8rem", color: "var(--primary)", fontFamily: "var(--font-mono)", fontWeight: 600 }}>
                    ACTIVE SANDBOX
                  </span>
                  <h2 style={{ fontSize: "1.8rem", marginTop: "0.25rem" }}>{currentSession.documentTitle}</h2>
                  <p style={{ fontSize: "0.85rem", color: "var(--text-dim)" }}>ID: {currentSession.sessionId}</p>
                </div>

                <div style={{ display: "flex", gap: "0.75rem" }}>
                  <button onClick={() => setCurrentSession(null)} className="btn btn-secondary" style={{ padding: "0.5rem 1rem", fontSize: "0.85rem" }}>
                    Change Document
                  </button>
                </div>
              </div>

              {/* STAGE 1: INGESTION VISUALIZER */}
              <section className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <span style={{
                      backgroundColor: "rgba(99, 102, 241, 0.15)",
                      color: "#a5b4fc",
                      borderRadius: "50%",
                      width: "28px",
                      height: "28px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: "var(--font-mono)",
                      fontSize: "0.85rem",
                      fontWeight: 600
                    }}>1</span>
                    <h3 style={{ fontSize: "1.2rem" }}>Ingestion Stage: Document Chunking & Vectorization</h3>
                  </div>
                  <span style={{
                    fontSize: "0.75rem",
                    padding: "0.25rem 0.6rem",
                    borderRadius: "20px",
                    background: "rgba(16, 185, 129, 0.12)",
                    color: "var(--success)",
                    border: "1px solid rgba(16, 185, 129, 0.2)",
                    fontFamily: "var(--font-mono)"
                  }}>
                    Successfully Indexed
                  </span>
                </div>

                <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                  The source text has been segmented into semantic passages using the <code style={{ color: "var(--accent)", fontFamily: "var(--font-mono)" }}>RecursiveCharacterTextSplitter</code> based on your configured Chunk Size ({currentSession.chunkSize} chars) and Overlap ({currentSession.chunkOverlap} chars). Each block is passed to Gemini 2.5 Flash API to generate a **768-dimension** numerical coordinate vector (embedding) stored in **Pinecone**.
                </p>

                {/* Grid of generated chunks */}
                <div>
                  <h4 style={{ fontSize: "0.85rem", color: "var(--text-dim)", textTransform: "uppercase", marginBottom: "0.75rem", fontFamily: "var(--font-mono)" }}>
                    Inspect Chunks & Generated Vectors ({currentSession.chunks.length} Chunks Total)
                  </h4>
                  
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", maxHeight: "350px", overflowY: "auto", paddingRight: "0.5rem" }}>
                    {currentSession.chunks.map((chunk, idx) => (
                      <div key={idx} className="chunk-card">
                        <div className="chunk-header">
                          <span className="chunk-badge">Chunk #{idx + 1}</span>
                          <button
                            onClick={() => toggleVectorPreview(idx)}
                            style={{
                              background: "none",
                              border: "none",
                              color: showEmbeddingIndex === idx ? "var(--accent)" : "var(--text-muted)",
                              fontSize: "0.75rem",
                              cursor: "pointer",
                              textDecoration: "underline",
                              fontFamily: "var(--font-mono)"
                            }}
                          >
                            {showEmbeddingIndex === idx ? "Hide Embeddings Array" : "Inspect Embedding Vector"}
                          </button>
                        </div>
                        <p style={{ fontSize: "0.85rem", color: "#e2e8f0", maxHeight: "100px", overflowY: "auto", lineClamp: 3 }}>
                          {chunk}
                        </p>
                        
                        {showEmbeddingIndex === idx && (
                          <div>
                            <div className="embeddings-preview">
                              {/* Show partial elements to visualize coordinate array */}
                              [{mockVectors[idx]?.slice(0, 8).join(", ")}, ... , {mockVectors[idx]?.slice(-8).join(", ")}]
                            </div>
                            <div style={{ fontSize: "0.7rem", color: "var(--text-dim)", marginTop: "0.25rem", fontFamily: "var(--font-mono)" }}>
                              Dimensionality: 768 dimensions (representing semantic location coordinate)
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              {/* STAGE 2: RETRIEVAL VISUALIZER */}
              <section className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <span style={{
                      backgroundColor: "rgba(6, 182, 212, 0.15)",
                      color: "var(--accent)",
                      borderRadius: "50%",
                      width: "28px",
                      height: "28px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: "var(--font-mono)",
                      fontSize: "0.85rem",
                      fontWeight: 600
                    }}>2</span>
                    <h3 style={{ fontSize: "1.2rem" }}>Retrieval Stage: Vector Similarity Matcher</h3>
                  </div>

                  <span style={{
                    fontSize: "0.75rem",
                    padding: "0.25rem 0.6rem",
                    borderRadius: "20px",
                    background: currentSession.currentStep === "ingestion" ? "rgba(245, 158, 11, 0.15)" : "rgba(16, 185, 129, 0.15)",
                    color: currentSession.currentStep === "ingestion" ? "var(--warning)" : "var(--success)",
                    border: "1px solid",
                    borderColor: currentSession.currentStep === "ingestion" ? "rgba(245, 158, 11, 0.2)" : "rgba(16, 185, 129, 0.2)",
                    fontFamily: "var(--font-mono)"
                  }}>
                    {currentSession.currentStep === "ingestion" ? "Pending Query" : "Query Evaluated"}
                  </span>
                </div>

                <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                  Enter a student question. The system will convert this query string to a vector using the Gemini embedding API, then calculate the cosine similarity against the document chunks stored in Pinecone to return the top **K** results.
                </p>

                {/* Query Input Box */}
                <div style={{ display: "flex", gap: "0.75rem" }}>
                  <input
                    type="text"
                    className="custom-input"
                    placeholder="Enter question about the document... E.g., What is the main thesis?"
                    value={customQuery}
                    onChange={(e) => setCustomQuery(e.target.value)}
                  />
                  <button onClick={handleRunRetrieval} className="btn btn-accent" style={{ whiteSpace: "nowrap" }}>
                    Run Vector Retrieval
                  </button>
                </div>

                {/* Show retrieved chunks */}
                {currentSession.context.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                    <h4 style={{ fontSize: "0.85rem", color: "var(--text-dim)", textTransform: "uppercase", fontFamily: "var(--font-mono)" }}>
                      Top Retrieved Chunks (Sorted by Cosine Similarity)
                    </h4>
                    
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                      {currentSession.context.map((match, idx) => (
                        <div key={idx} style={{
                          padding: "1rem",
                          border: "1px solid rgba(6, 182, 212, 0.2)",
                          background: "rgba(6, 182, 212, 0.03)",
                          borderRadius: "var(--radius-sm)"
                        }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "0.5rem" }}>
                            <span style={{ fontWeight: 600, color: "var(--accent)" }}>Source #{idx + 1}</span>
                            <span style={{ fontFamily: "var(--font-mono)" }}>Cosine Score: {match.score.toFixed(4)}</span>
                          </div>
                          
                          <p style={{ fontSize: "0.85rem", color: "var(--text-main)", fontStyle: "italic" }}>
                            &ldquo;{match.text}&rdquo;
                          </p>

                          <div className="similarity-bar-wrapper">
                            <div className="similarity-bar-outer">
                              <div className="similarity-bar-inner" style={{ width: `${Math.min(match.score * 100, 100)}%` }}></div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* STAGE 3: GENERATION VISUALIZER */}
              <section className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <span style={{
                      backgroundColor: "rgba(16, 185, 129, 0.15)",
                      color: "var(--success)",
                      borderRadius: "50%",
                      width: "28px",
                      height: "28px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: "var(--font-mono)",
                      fontSize: "0.85rem",
                      fontWeight: 600
                    }}>3</span>
                    <h3 style={{ fontSize: "1.2rem" }}>Generation Stage: Gemini LLM Synthesis</h3>
                  </div>

                  <span style={{
                    fontSize: "0.75rem",
                    padding: "0.25rem 0.6rem",
                    borderRadius: "20px",
                    background: currentSession.status === "complete" ? "rgba(16, 185, 129, 0.15)" : "rgba(245, 158, 11, 0.15)",
                    color: currentSession.status === "complete" ? "var(--success)" : "var(--warning)",
                    border: "1px solid",
                    borderColor: currentSession.status === "complete" ? "rgba(16, 185, 129, 0.2)" : "rgba(245, 158, 11, 0.2)",
                    fontFamily: "var(--font-mono)"
                  }}>
                    {currentSession.status === "complete" ? "Synthesis Complete" : "Pending Synthesis"}
                  </span>
                </div>

                <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                  Finally, the Generation Agent gathers the matching text sources and the query, compiling them into a final context prompt template to get a grounded answer from **Gemini 2.5 Flash**.
                </p>

                {currentSession.context.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                    <h4 style={{ fontSize: "0.85rem", color: "var(--text-dim)", textTransform: "uppercase", fontFamily: "var(--font-mono)" }}>
                      Compiled Context Prompt Template Sent to LLM
                    </h4>
                    
                    <div className="prompt-compiler-code">
{`You are a helpful educational AI assistant. Answer the user's question strictly based on the retrieved context below. If the answer cannot be found in the context, clearly explain that the information is not present in the provided context source.

Retrieved Context:
${currentSession.context.map((c, i) => `[Source Chunk ${i + 1}] (Similarity Score: ${c.score.toFixed(4)}):\n${c.text}`).join("\n\n")}

Question:
${currentSession.query}

Provide a clear, detailed, and educational response:`}
                    </div>

                    {!currentSession.output && (
                      <button onClick={handleRunGeneration} className="btn btn-primary" style={{ alignSelf: "flex-start", marginTop: "0.5rem" }}>
                        Execute Gemini Generation Node
                      </button>
                    )}
                  </div>
                )}

                {/* Final generated answer */}
                {currentSession.output && (
                  <div style={{
                    padding: "1.5rem",
                    borderRadius: "var(--radius-sm)",
                    background: "rgba(16, 185, 129, 0.03)",
                    border: "1px solid rgba(16, 185, 129, 0.2)",
                    marginTop: "0.5rem"
                  }}>
                    <h4 style={{ fontSize: "0.95rem", color: "var(--success)", fontWeight: 600, marginBottom: "0.75rem" }}>
                      Grounded Answer (Gemini 2.5 Flash Response):
                    </h4>
                    <p style={{ fontSize: "0.95rem", color: "var(--text-main)", whiteSpace: "pre-wrap", lineHeight: "1.6" }}>
                      {currentSession.output}
                    </p>
                  </div>
                )}
              </section>

            </div>
          )}
        </main>

        {/* Right Sidebar: Learning Parameter Customizer */}
        <aside style={{
          borderLeft: "1px solid var(--border-color)",
          background: "rgba(10, 12, 23, 0.4)",
          padding: "1.5rem 1rem",
          display: "flex",
          flexDirection: "column",
          gap: "1.5rem",
          overflowY: "auto"
        }}>
          <div>
            <h3 style={{ fontSize: "0.85rem", textTransform: "uppercase", color: "var(--text-highlight)", letterSpacing: "0.05em", marginBottom: "0.5rem" }}>
              Tweak Hyperparameters
            </h3>
            <p style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>
              Change the execution settings below to see how they impact vectors and matches.
            </p>
          </div>

          <hr style={{ border: "none", borderTop: "1px solid var(--border-color)" }} />

          {/* Slider 1: Chunk Size */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Chunk Size</span>
              <span style={{ fontSize: "0.85rem", fontFamily: "var(--font-mono)", color: "var(--accent)" }}>
                {chunkSize} chars
              </span>
            </div>
            <input
              type="range"
              min="100"
              max="1000"
              step="50"
              value={chunkSize}
              onChange={(e) => setChunkSize(parseInt(e.target.value))}
              className="custom-slider"
            />
            <p style={{ fontSize: "0.7rem", color: "var(--text-dim)", lineHeight: "1.3" }}>
              Controls the character size limits for text splitting. Smaller size isolates topics; larger size retains overall context.
            </p>
          </div>

          {/* Slider 2: Chunk Overlap */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Chunk Overlap</span>
              <span style={{ fontSize: "0.85rem", fontFamily: "var(--font-mono)", color: "var(--accent)" }}>
                {chunkOverlap} chars
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="200"
              step="10"
              value={chunkOverlap}
              onChange={(e) => setChunkOverlap(parseInt(e.target.value))}
              className="custom-slider"
            />
            <p style={{ fontSize: "0.7rem", color: "var(--text-dim)", lineHeight: "1.3" }}>
              Shared boundary words between consecutive chunks to prevent semantic context loss at boundaries.
            </p>
          </div>

          {/* Slider 3: Top-K Sources */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Top K Chunks</span>
              <span style={{ fontSize: "0.85rem", fontFamily: "var(--font-mono)", color: "var(--accent)" }}>
                {kValue} sources
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="8"
              step="1"
              value={kValue}
              onChange={(e) => setKValue(parseInt(e.target.value))}
              className="custom-slider"
            />
            <p style={{ fontSize: "0.7rem", color: "var(--text-dim)", lineHeight: "1.3" }}>
              The number of closest matching database vectors returned during vector database retrieval.
            </p>
          </div>

          {/* Slider 4: Similarity Threshold */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Min Similarity Score</span>
              <span style={{ fontSize: "0.85rem", fontFamily: "var(--font-mono)", color: "var(--accent)" }}>
                {similarityThreshold.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min="0.0"
              max="0.9"
              step="0.05"
              value={similarityThreshold}
              onChange={(e) => setSimilarityThreshold(parseFloat(e.target.value))}
              className="custom-slider"
            />
            <p style={{ fontSize: "0.7rem", color: "var(--text-dim)", lineHeight: "1.3" }}>
              Minimum similarity metric threshold (0.0 to 1.0) required to include a document chunk as relevant context source.
            </p>
          </div>

          {currentSession && (
            <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              <p style={{ fontSize: "0.7rem", color: "var(--text-dim)", textAlign: "center", fontStyle: "italic" }}>
                * Changing parameters requires running the respective step nodes again to take effect.
              </p>
            </div>
          )}
        </aside>

      </div>
    </div>
  );
}
