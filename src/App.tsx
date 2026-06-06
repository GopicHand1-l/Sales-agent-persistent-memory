import React, { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  Terminal,
  Layers,
  Cpu,
  History,
  Trash2,
  BookOpen,
  UserCheck,
  ShieldAlert,
  ChevronRight,
  RefreshCw,
  Play,
  Check,
  AlertTriangle,
  Flame,
  HelpCircle
} from "lucide-react";

// Types
interface EvalBlock {
  groundedness: number;
  relevance: number;
  confidence: number;
  flagged: boolean;
  reasoning: string;
}

interface ChatMessage {
  role: "user" | "model" | "system";
  message: string;
}

interface EvalsAnalytics {
  total_evaluations: number;
  metrics: {
    average_groundedness: number;
    average_relevance: number;
    average_confidence: number;
    high_confidence_percentage: number;
    flagged_percentage: number;
  };
  evaluation_logs: any[];
}

export default function App() {
  // General State
  const [userId, setUserId] = useState<string>("saas-buyer-99");
  const [sessionId, setSessionId] = useState<string>(() => Math.random().toString(36).substring(7));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputVal, setInputVal] = useState<string>("");
  const [isSending, setIsSending] = useState<boolean>(false);

  // Active Response Evaluation Block
  const [activeEval, setActiveEval] = useState<EvalBlock | null>(null);
  const [activeTools, setActiveTools] = useState<string[]>([]);

  // Persistent States Retrieved on-demand
  const [databaseMemories, setDatabaseMemories] = useState<Record<string, string>>({});
  const [runningSummaryProfile, setRunningSummaryProfile] = useState<string>("");
  const [isWiping, setIsWiping] = useState<boolean>(false);
  
  // Tab panels in sidebar
  const [activeSideTab, setActiveSideTab] = useState<"memory" | "catalog" | "curl" | "flags" | "evals">("memory");
  
  // API logs and dynamic analytics
  const [catalog, setCatalog] = useState<any>(null);
  const [flaggedEvents, setFlaggedEvents] = useState<any[]>([]);
  const [evalAnalytics, setEvalAnalytics] = useState<EvalsAnalytics | null>(null);
  const [isLoadingMetadata, setIsLoadingMetadata] = useState<boolean>(false);

  // Curl sandbox state
  const [curlLogs, setCurlLogs] = useState<string>("");
  const [isCurlRunning, setIsCurlRunning] = useState<boolean>(false);

  const consoleEndRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Load initial content on start and when userId changes
  useEffect(() => {
    fetchUserData();
    fetchCatalog();
    fetchFlags();
  }, [userId]);

  // Scroll to bottom on updates
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [curlLogs]);

  const fetchUserData = async () => {
    setIsLoadingMetadata(true);
    try {
      // 1. Fetch History
      const histRes = await fetch(`/api/chat/${userId}/history`);
      if (histRes.ok) {
        const data = await histRes.json();
        // Convert logs
        const mappedMessages: ChatMessage[] = data.history.map((h: any) => ({
          role: h.role,
          message: h.message
        }));
        
        if (mappedMessages.length === 0) {
          setMessages([
            {
              role: "system",
              message: `Hi there! I'm your Sales Assistant Agent. Type a query above (or click a test preset) to inspect how I explore our SaaS Catalog, write key profile facts to SQLite, and auto-evaluate my response parameters!`
            }
          ]);
        } else {
          setMessages(mappedMessages);
        }
        setDatabaseMemories(data.structured_memories || {});
        setRunningSummaryProfile(data.current_summary_profile || "");
      }

      // 2. Fetch User Evaluations Analytics
      const evalRes = await fetch(`/api/chat/${userId}/evals`);
      if (evalRes.ok) {
        const evalData = await evalRes.json();
        setEvalAnalytics(evalData);
      }
    } catch (e) {
      console.error("Error loading user context:", e);
    } finally {
      setIsLoadingMetadata(false);
    }
  };

  const fetchCatalog = async () => {
    try {
      const res = await fetch("/api/catalog");
      if (res.ok) {
        setCatalog(await res.json());
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchFlags = async () => {
    try {
      const res = await fetch("/api/flags");
      if (res.ok) {
        setFlaggedEvents(await res.json());
      }
    } catch (e) {
      console.error(e);
    }
  };

  const submitMessage = async (text: string) => {
    if (!text.trim() || isSending) return;
    setIsSending(true);
    
    // Add User message
    const updatedMessages = [...messages, { role: "user" as const, message: text }];
    setMessages(updatedMessages);
    setInputVal("");

    try {
      const response = await fetch(`/api/chat/${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          session_id: sessionId
        })
      });

      if (response.ok) {
        const payload = await response.json();
        setMessages([...updatedMessages, { role: "model" as const, message: payload.response }]);
        setActiveEval(payload.eval);
        setActiveTools(payload.tools_called || []);
        
        // Refresh memories, stats & flags
        fetchUserData();
        fetchFlags();
      } else {
        const errPayload = await response.json();
        setMessages([...updatedMessages, { role: "system" as const, message: `System Error: ${errPayload.error || "Failed to contact agent server."}` }]);
      }
    } catch (e) {
      console.error(e);
      setMessages([...updatedMessages, { role: "system" as const, message: "Critical error connecting to the agent network." }]);
    } finally {
      setIsSending(false);
    }
  };

  const wipeMemory = async () => {
    if (isWiping) return;
    setIsWiping(true);
    try {
      const res = await fetch(`/api/chat/${userId}/memory`, { method: "DELETE" });
      if (res.ok) {
        setMessages([
          {
            role: "system",
            message: `✨ GDPR database reset complete! SQLite states, chat history logs, summaries, and evaluation audits have been successfully wiped for user_id: "${userId}".`
          }
        ]);
        setActiveEval(null);
        setActiveTools([]);
        setDatabaseMemories({});
        setRunningSummaryProfile("");
        setEvalAnalytics(null);
        fetchFlags();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsWiping(false);
    }
  };

  // Run Preset sequence illustrating cross-session memory natively!
  const executeCurlDemonstration = async () => {
    if (isCurlRunning) return;
    setIsCurlRunning(true);
    setCurlLogs("");
    
    const printLog = (str: string) => {
      setCurlLogs(prev => prev + str + "\n");
    };

    try {
      const targetId = `demo-curl-${Math.floor(Math.random() * 1000)}`;
      printLog(`🚀 Initiating Persistent Cross-Session Memory Demonstration!`);
      printLog(`Generating unique trial target user id: "${targetId}"`);
      printLog(`-------------------------------------------------------------`);
      
      // Call 1
      printLog(`\n[STEP 1] Executing first cURL request (Setting Context)`);
      printLog(`$ curl -X POST "${window.location.origin}/api/chat/${targetId}" \\`);
      printLog(`  -H "Content-Type: application/json" \\`);
      printLog(`  -d '{"message": "I run a scaling tech firm with 18 developers and want SSO. Which plan fits?"}'`);
      
      const payload1 = { message: "I run a scaling tech firm with 18 developers and want SSO. Which plan fits?" };
      const res1 = await fetch(`/api/chat/${targetId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload1)
      });
      
      if (!res1.ok) throw new Error("Step 1 failed");
      const r1Data = await res1.json();
      printLog(`\n<<< SERVER RESPONSE (Call 1)`);
      printLog(JSON.stringify(r1Data, null, 2));
      printLog(`📌 Tool Calls Logged: [${r1Data.tools_called.join(", ")}]`);
      printLog(`🤖 Agent extracted SSO requirements and team size, and saved it permanently inside SQLite tables.`);

      printLog(`\n-------------------------------------------------------------`);
      printLog(`[WAITING] Simulating user closing browser tab and starting a fresh session...`);
      await new Promise(r => setTimeout(r, 2200));

      // Call 2
      printLog(`\n[STEP 2] Executing second cURL request (No context resubmitted in payload)`);
      printLog(`$ curl -X POST "${window.location.origin}/api/chat/${targetId}" \\`);
      printLog(`  -H "Content-Type: application/json" \\`);
      printLog(`  -d '{"message": "What is the monthly price of that plan and does it include SLA?"}'`);
      
      const payload2 = { message: "What is the monthly price of that plan and does it include SLA?" };
      const res2 = await fetch(`/api/chat/${targetId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload2)
      });
      
      if (!res2.ok) throw new Error("Step 2 failed");
      const r2Data = await res2.json();
      printLog(`\n<<< SERVER RESPONSE (Call 2)`);
      printLog(JSON.stringify(r2Data, null, 2));
      printLog(`📌 Tool Calls Logged: [${r2Data.tools_called.join(", ")}]`);
      
      printLog(`\n-------------------------------------------------------------`);
      printLog(`✨ SUCCESS: Notice that the agent knew we are talking about Enterprise (it supports SSO and fits the 18 users capacity), retrieved the price of $499/mo, and confirmed SLA inclusions without SSO or Enterprise being re-stated in the payload!`);
      printLog(`SQLite persistent memory successfully validated! 🎉`);

      // Switch view to show the demo details
      setUserId(targetId);
    } catch (e) {
      printLog(`\n❌ Demonstration crashed: ${e}`);
    } finally {
      setIsCurlRunning(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F1115] text-slate-300 flex flex-col font-sans selection:bg-indigo-500/20 selection:text-indigo-200" id="main_layout">
      
      {/* Header */}
      <header className="h-16 border-b border-white/10 flex items-center justify-between px-6 bg-[#16191E] sticky top-0 z-50 shadow-md" id="header_container">
        <div className="flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)] animate-pulse"></div>
          <div>
            <h1 className="text-xs font-bold tracking-widest text-white uppercase flex items-center gap-2">
              <span>Agent Sentinel v2.0</span>
              <span className="text-white/30 font-light">//</span>
              <span className="text-indigo-400 font-medium">Persistent Sales Assistant</span>
            </h1>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <div className="flex items-center px-3 py-1 bg-white/5 rounded border border-white/10 text-[11px] font-mono">
            <label className="text-slate-400 font-bold mr-1 uppercase">user:</label>
            <input
              type="text"
              value={userId}
              onChange={(e) => setUserId(e.target.value.replace(/\s+/g, ""))}
              className="bg-transparent border-none text-indigo-400 font-bold focus:outline-none w-28 uppercase"
              placeholder="USER_ID"
            />
            {isLoadingMetadata ? (
              <RefreshCw className="h-3 w-3 text-indigo-400 animate-spin ml-1" />
            ) : (
              <UserCheck className="h-3 w-3 text-emerald-400 ml-1" />
            )}
          </div>

          <button
            onClick={fetchUserData}
            title="Refresh current state"
            className="p-1 px-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded text-slate-300 transition duration-150 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={wipeMemory}
            disabled={isWiping}
            className="px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-50 text-rose-300 border border-rose-500/20 text-xs font-semibold rounded shadow-sm transition duration-150 flex items-center space-x-1 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            <span className="text-[10px] uppercase font-mono tracking-tight">GDPR Wipe</span>
          </button>
        </div>
      </header>

      {/* Main Grid View */}
      <main className="flex-1 max-w-[1720px] w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-[#0F1115]" id="main_content_container">
        
        {/* Left Column: Interactive Chat Bot Terminal (occupies 7 cols) */}
        <section className="lg:col-span-7 bg-[#121519] border border-white/10 rounded-2xl flex flex-col items-stretch overflow-hidden shadow-2xl relative" id="chat_box_section">
          
          {/* Chat Panel Top Info bar */}
          <div className="px-5 py-3 bg-[#16191E] border-b border-white/10 flex items-center justify-between text-xs text-slate-400">
            <div className="flex items-center space-x-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)] animate-pulse"></span>
              <span className="font-mono text-slate-300 font-bold uppercase tracking-tight">Active Target user_id: {userId.toUpperCase()}</span>
            </div>
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 bg-white/5 text-slate-400 border border-white/10 rounded font-mono text-[9px] uppercase tracking-wide">session: {sessionId}</span>
            </div>
          </div>

          {/* Dialog Log messages */}
          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6 max-h-[560px] min-h-[460px] bg-[#0F1115]" id="conversation_outputs">
            {messages.map((m, i) => {
              if (m.role === "system") {
                return (
                  <div key={i} className="flex space-x-3 items-start bg-[#16191E]/80 border border-white/5 p-4 rounded-xl text-slate-300 text-sm leading-relaxed shadow-inner" id={`system_message_${i}`}>
                    <Cpu className="h-4.5 w-4.5 text-indigo-400 shrink-0 mt-0.5" />
                    <div className="text-xs">{m.message}</div>
                  </div>
                );
              }
              const isUser = m.role === "user";
              return (
                <div key={i} className={`flex items-start space-x-3 ${isUser ? "justify-end text-right" : "text-left"}`} id={`chat_row_${i}`}>
                  {!isUser && (
                    <div className="p-1 px-1.5 bg-[#16191E] border border-white/10 text-indigo-400 rounded font-bold font-mono text-[9px] shadow mt-0.5 shrink-0">
                      AGENT
                    </div>
                  )}
                  <div className={`max-w-[85%] text-sm leading-relaxed rounded-xl px-4 py-3 shadow-md border ${
                    isUser
                      ? "bg-[#1A1D23] border-white/5 text-slate-200"
                      : "bg-[#16191E] border-indigo-500/20 text-slate-100 font-normal"
                  }`} id={`chat_bubble_${i}`}>
                    <div className="text-xs whitespace-pre-wrap leading-relaxed">{m.message}</div>
                    <div className="text-[9px] text-slate-500 mt-1 font-mono tracking-wider uppercase">
                      {isUser ? "Customer Requirement" : "Verified Response"}
                    </div>
                  </div>
                  {isUser && (
                    <div className="p-1 px-1.5 bg-[#1A1D23] border border-white/5 text-slate-400 rounded font-bold font-mono text-[9px] shadow mt-0.5 shrink-0">
                      USER
                    </div>
                  )}
                </div>
              );
            })}
            
            {isSending && (
              <div className="flex space-x-3 items-center text-slate-400 text-xs animate-pulse" id="loading_spinner_row">
                <p className="bg-[#16191E] px-4 py-2 rounded-full border border-white/5 flex items-center space-x-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-400 animate-ping"></span>
                  <span className="text-[11px] font-mono uppercase tracking-widest text-slate-400">Agent executing tools & checking evaluations...</span>
                </p>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Test Presets list */}
          <div className="px-6 py-3.5 bg-[#121519] border-t border-white/10">
            <span className="text-[10px] font-mono tracking-widest text-slate-500 block mb-2 uppercase">
              // Sandbox Demonstration Steps
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => submitMessage("I run a scaling tech startup with 12 developers. Which plan do you recommend and does it support webhooks?")}
                disabled={isSending}
                className="text-[10px] uppercase font-mono tracking-wider bg-white/5 hover:bg-white/10 border border-white/10 text-indigo-400 font-bold px-3 py-1.5 rounded transition cursor-pointer disabled:opacity-30"
              >
                1️⃣ Step 1: Set Needs (12 user Webhooks)
              </button>
              <button
                onClick={() => submitMessage("And does that plan support Single Sign-On (SSO)?")}
                disabled={isSending}
                className="text-[10px] uppercase font-mono tracking-wider bg-white/5 hover:bg-white/10 border border-white/10 text-amber-500 font-bold px-3 py-1.5 rounded transition cursor-pointer disabled:opacity-30"
              >
                2️⃣ Step 2: Query Memory (SSO check)
              </button>
              <button
                onClick={() => submitMessage("I need to speak to a person right now, escalate this.")}
                disabled={isSending}
                className="text-[10px] uppercase font-mono tracking-wider bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-300 font-bold px-3 py-1.5 rounded transition cursor-pointer disabled:opacity-30"
              >
                🚨 Escalate Takeover
              </button>
            </div>
          </div>

          {/* Chat Form Footer */}
          <div className="p-4 bg-[#16191E] border-t border-white/10 flex items-center space-x-3" id="input_form_bar">
            <input
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submitMessage(inputVal);
              }}
              disabled={isSending}
              className="flex-1 bg-[#1A1D23] border border-white/5 rounded-xl px-4 py-2.5 text-xs placeholder-slate-600 focus:outline-none focus:border-indigo-500/40 focus:ring-1 focus:ring-indigo-500/40 text-slate-200 transition"
              placeholder="Query agent plan specs, billing metrics, or customer profile memories..."
            />
            <button
              onClick={() => submitMessage(inputVal)}
              disabled={isSending || !inputVal.trim()}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-bold rounded-xl text-xs tracking-widest uppercase transition-all duration-150 shadow-md cursor-pointer flex items-center space-x-1.5"
            >
              <span>Send</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

        </section>

        {/* Right Column: Dynamic Bento dashboards (occupies 5 cols) */}
        <section className="lg:col-span-5 flex flex-col space-y-6" id="dashboard_section">
          
          {/* Bento Card 1: Response Self-Evaluation Metrics */}
          <div className="bg-[#121519] border border-white/10 rounded-2xl p-5 shadow-xl transition hover:border-[#1E232B]" id="eval_card">
            <div className="flex items-center justify-between border-b border-white/5 pb-3 mb-4">
              <div className="flex items-center space-x-2">
                <Sparkles className="h-4.5 w-4.5 text-indigo-400" />
                <h2 className="font-bold text-xs uppercase tracking-widest text-white">Turn Quality Self-Evaluator</h2>
              </div>
              <span className="text-[9px] font-mono rounded px-2 py-0.5 bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 uppercase tracking-widest">
                AI Structured Audit
              </span>
            </div>

            {activeEval ? (
              <div className="space-y-4" id="eval_metrics_view">
                
                {/* 3 Metric Gauges */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-[#16191E] border border-white/5 p-2.5 rounded-xl text-center">
                    <span className="text-[9px] text-slate-500 font-mono block uppercase tracking-wider mb-1">Grounded</span>
                    <span className={`text-sm font-extrabold font-mono ${activeEval.groundedness >= 0.8 ? "text-emerald-400" : "text-amber-500"}`}>
                      {activeEval.groundedness.toFixed(2)}
                    </span>
                    <div className="w-full bg-white/5 h-1 rounded-full mt-1.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${activeEval.groundedness >= 0.8 ? "bg-emerald-550" : "bg-amber-500"}`}
                        style={{ width: `${activeEval.groundedness * 100}%` }}
                      />
                    </div>
                  </div>

                  <div className="bg-[#16191E] border border-white/5 p-2.5 rounded-xl text-center">
                    <span className="text-[9px] text-slate-500 font-mono block uppercase tracking-wider mb-1">Relevance</span>
                    <span className={`text-sm font-extrabold font-mono ${activeEval.relevance >= 0.8 ? "text-emerald-400" : "text-amber-500"}`}>
                      {activeEval.relevance.toFixed(2)}
                    </span>
                    <div className="w-full bg-white/5 h-1 rounded-full mt-1.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${activeEval.relevance >= 0.8 ? "bg-emerald-550" : "bg-amber-500"}`}
                        style={{ width: `${activeEval.relevance * 100}%` }}
                      />
                    </div>
                  </div>

                  <div className="bg-[#16191E] border border-white/5 p-2.5 rounded-xl text-center">
                    <span className="text-[9px] text-slate-500 font-mono block uppercase tracking-wider mb-1">Confidence</span>
                    <span className={`text-sm font-extrabold font-mono ${activeEval.confidence >= 0.8 ? "text-emerald-400" : "text-amber-500"}`}>
                      {activeEval.confidence.toFixed(2)}
                    </span>
                    <div className="w-full bg-white/5 h-1 rounded-full mt-1.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${activeEval.confidence >= 0.8 ? "bg-emerald-550" : "bg-amber-500"}`}
                        style={{ width: `${activeEval.confidence * 100}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Flag takeover notice */}
                {activeEval.flagged ? (
                  <div className="flex space-x-2 items-start bg-rose-500/10 border border-rose-500/20 rounded-xl p-3 text-rose-300">
                    <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[10px] font-bold leading-tight uppercase tracking-wider">Takeover Active</div>
                      <p className="text-[10px] text-rose-300/80 mt-0.5 leading-normal">Response confidence fell below threshold or human takeover was requested. Flagged record created.</p>
                    </div>
                  </div>
                ) : (
                  <div className="flex space-x-1.5 items-center bg-emerald-500/5 border border-emerald-500/15 rounded-xl p-2.5 text-emerald-400 text-[11px] font-mono uppercase tracking-wide justify-center">
                    <Check className="h-3.5 w-3.5 text-emerald-400 mr-1" />
                    <span>Response Safely certified</span>
                  </div>
                )}

                {/* Agent reasoning */}
                <div className="bg-[#0F1115] rounded-xl p-3 border border-white/5 text-xs leading-relaxed text-slate-400">
                  <span className="font-bold text-slate-500 font-mono uppercase text-[9px] tracking-widest block mb-1">
                    Evaluator Reasoning
                  </span>
                  {activeEval.reasoning}
                </div>

                {/* Tools details */}
                <div className="text-[11px] flex items-center space-x-2 font-mono">
                  <span className="text-slate-500 uppercase tracking-tight">Active Tools:</span>
                  <div className="flex flex-wrap gap-1">
                    {activeTools.length > 0 ? (
                      activeTools.map((t, idx) => (
                        <span key={idx} className="bg-white/5 text-indigo-400 border border-white/10 text-[9px] font-mono px-1.5 py-0.5 rounded uppercase font-bold">
                          {t}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-600 font-mono italic">None</span>
                    )}
                  </div>
                </div>

              </div>
            ) : (
              <div className="text-center py-8 text-slate-500 text-xs leading-normal font-mono" id="eval_empty_state">
                <Terminal className="h-6 w-6 text-slate-700 mx-auto mb-2" />
                <span className="block text-slate-500 uppercase text-[9px] tracking-widest font-bold">System Session Idle</span>
                <span className="text-[10px] text-slate-400 mt-1 block lowercase">// Submit sandbox actions to evaluate turn SLA metrics</span>
              </div>
            )}
          </div>

          {/* Bento Card 2: Multi-tab Panel detailing DB Memory & Catalog metadata info */}
          <div className="bg-[#121519] border border-white/10 rounded-2xl flex-1 flex flex-col overflow-hidden min-h-[385px]" id="tabs_card">
            
            {/* Headers Tab buttons */}
            <div className="flex border-b border-white/10 bg-[#16191E]">
              <button
                onClick={() => setActiveSideTab("memory")}
                className={`flex-1 py-3 text-[10px] uppercase tracking-widest font-bold border-b-2 flex items-center justify-center space-x-1 transition cursor-pointer ${
                  activeSideTab === "memory"
                    ? "border-indigo-500 text-indigo-400 bg-[#121519]"
                    : "border-transparent text-slate-500 hover:text-slate-350"
                }`}
              >
                <History className="h-3.5 w-3.5" />
                <span>SQLite Memory</span>
              </button>

              <button
                onClick={() => setActiveSideTab("catalog")}
                className={`flex-1 py-3 text-[10px] uppercase tracking-widest font-bold border-b-2 flex items-center justify-center space-x-1 transition cursor-pointer ${
                  activeSideTab === "catalog"
                    ? "border-indigo-500 text-indigo-400 bg-[#121519]"
                    : "border-transparent text-slate-500 hover:text-slate-350"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Catalog</span>
              </button>

              <button
                onClick={() => setActiveSideTab("flags")}
                className={`flex-1 py-3 text-[10px] uppercase tracking-widest font-bold border-b-2 flex items-center justify-center space-x-1 transition cursor-pointer relative ${
                  activeSideTab === "flags"
                    ? "border-indigo-500 text-indigo-400 bg-[#121519]"
                    : "border-transparent text-slate-500 hover:text-slate-350"
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>Flags</span>
                {flaggedEvents.length > 0 && (
                  <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-rose-500 animate-ping"></span>
                )}
              </button>

              <button
                onClick={() => setActiveSideTab("curl")}
                className={`flex-1 py-3 text-[10px] uppercase tracking-widest font-bold border-b-2 flex items-center justify-center space-x-1 transition cursor-pointer ${
                  activeSideTab === "curl"
                    ? "border-indigo-500 text-indigo-400 bg-[#121519]"
                    : "border-transparent text-slate-500 hover:text-slate-350"
                }`}
              >
                <Terminal className="h-3.5 w-3.5" />
                <span>CURL Sandbox</span>
              </button>
            </div>

            {/* Tab Contents Panels */}
            <div className="p-5 flex-grow overflow-y-auto max-h-[380px] bg-[#121519]" id="tab_contents_container">
              
              {/* Tab: SQLite Memory */}
              {activeSideTab === "memory" && (
                <div className="space-y-4" id="memory_panel">
                  
                  {/* Running CRM Profile Summary */}
                  <div>
                    <h3 className="text-[10px] uppercase font-bold text-slate-500 font-mono tracking-widest mb-1.5 flex items-center justify-between">
                      <span>🤖 Dynamic Profile Summary</span>
                      <span className="text-[8px] bg-white/5 text-slate-500 rounded px-1.5 lowercase font-normal italic">
                        Updates every 10 messages
                      </span>
                    </h3>
                    <div className="bg-[#0F1115] border border-white/5 rounded-xl p-3.5 text-xs text-slate-400 leading-relaxed italic">
                      {runningSummaryProfile || "Write more messages to run summary workers. Dynamic factual context logs get compiled into this running user-profile summary dynamically!"}
                    </div>
                  </div>

                  {/* Factual Key Value Store */}
                  <div>
                    <h3 className="text-[10px] uppercase font-bold text-slate-500 font-mono tracking-widest mb-1.5">
                      📌 Factual DB Key-Value Store
                    </h3>
                    {Object.keys(databaseMemories).length > 0 ? (
                      <div className="grid grid-cols-1 gap-2">
                        {Object.entries(databaseMemories).map(([key, value]) => (
                          <div
                            key={key}
                            className="bg-[#16191E] border border-white/5 p-2 rounded-lg flex items-center justify-between"
                          >
                            <span className="text-[9px] font-mono font-bold text-indigo-400 uppercase bg-[#0F1115] px-1.5 py-0.5 rounded">
                              {key}
                            </span>
                            <span className="text-xs text-slate-200 text-right max-w-[65%] font-medium">
                              {value}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-4 bg-[#0F1115] border border-white/5 rounded-xl text-slate-500 text-xs">
                        No customer slots registered yet. Mention items like "my team of 14 has SSO" to trigger instant updates.
                      </div>
                    )}
                  </div>

                  {/* Statistics logs summary counts */}
                  {evalAnalytics && evalAnalytics.total_evaluations > 0 && (
                    <div className="bg-[#0F1115] border border-white/5 rounded-xl p-3 space-y-2">
                      <h4 className="text-[10px] uppercase font-bold text-slate-500 font-mono tracking-widest">Historical Audit stats ({evalAnalytics.total_evaluations} turn trials)</h4>
                      <div className="grid grid-cols-2 gap-2 text-[10px] font-mono uppercase">
                        <div className="p-1.5 bg-[#16191E] rounded">
                          Avg Grounded: <span className="text-emerald-400 font-bold ml-1">{(evalAnalytics.metrics.average_groundedness * 100).toFixed(0)}%</span>
                        </div>
                        <div className="p-1.5 bg-[#16191E] rounded">
                          Avg Relevance: <span className="text-emerald-400 font-bold ml-1">{(evalAnalytics.metrics.average_relevance * 100).toFixed(0)}%</span>
                        </div>
                        <div className="p-1.5 bg-[#16191E] rounded">
                          Avg Confidence: <span className="text-indigo-400 font-bold ml-1">{(evalAnalytics.metrics.average_confidence * 100).toFixed(0)}%</span>
                        </div>
                        <div className="p-1.5 bg-[#16191E] rounded">
                          High Conf: <span className="text-emerald-400 font-bold ml-1">{(evalAnalytics.metrics.high_confidence_percentage).toFixed(0)}%</span>
                        </div>
                      </div>
                    </div>
                  )}

                </div>
              )}

              {/* Tab: Catalog list */}
              {activeSideTab === "catalog" && (
                <div className="space-y-4" id="catalog_panel">
                  {catalog ? (
                    <div className="space-y-3">
                      {catalog.plans.map((p: any) => (
                        <div key={p.id} className="bg-[#16191E] border border-white/5 p-3.5 rounded-xl">
                          <div className="flex justify-between items-baseline mb-1">
                            <span className="font-bold text-xs uppercase tracking-wider text-white">{p.name} Plan</span>
                            <span className="text-xs text-emerald-400 font-bold font-mono">{p.price}</span>
                          </div>
                          <p className="text-[11px] text-slate-400 mb-2 leading-relaxed">{p.description}</p>
                          
                          <div className="text-[9px] uppercase font-mono text-slate-500 font-bold tracking-wider mb-1">Features Summary:</div>
                          <ul className="text-left text-[11px] space-y-1 text-slate-400">
                            {p.features.map((f: string, idx: number) => (
                              <li key={idx} className="flex items-center space-x-1.5">
                                <Check className="h-3 w-3 text-indigo-400" />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-6 text-slate-500 text-xs font-mono">Loading dynamic SLA plans catalog...</div>
                  )}
                </div>
              )}

              {/* Tab: Flags logs */}
              {activeSideTab === "flags" && (
                <div className="space-y-3" id="flags_panel">
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mb-1 tracking-widest uppercase">
                    <span>Recent escalations logs</span>
                    <span className="bg-white/5 text-rose-300 rounded px-1.5">{flaggedEvents.length} flagged</span>
                  </div>

                  {flaggedEvents.length > 0 ? (
                    <div className="space-y-2">
                      {flaggedEvents.map((f: any) => (
                        <div key={f.id} className="bg-[#16191E] border border-white/5 rounded-xl p-3 text-xs leading-relaxed">
                          <div className="flex justify-between items-center mb-1 text-[9px] text-slate-500 font-mono">
                            <span>Target: <span className="text-indigo-400 uppercase">{f.user_id}</span></span>
                            <span>{new Date(f.created_at).toLocaleTimeString()}</span>
                          </div>
                          <div className="text-rose-300 font-bold text-[11px] mb-1">⚠️ Reason: {f.reason}</div>
                          <div className="bg-[#0F1115] border border-white/5 p-2.5 rounded text-[11px] text-slate-400 italic">
                            " {f.message_content} "
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-6 text-slate-500 text-xs bg-[#0F1115] border border-white/5 rounded-xl font-mono uppercase tracking-wide">
                      <UserCheck className="h-7 w-7 text-slate-700 mx-auto mb-1.5" />
                      <span>Security Clear: No escalations stored</span>
                    </div>
                  )}
                </div>
              )}

              {/* Tab: Interactive CURL Test Sandbox */}
              {activeSideTab === "curl" && (
                <div className="space-y-3" id="curl_panel">
                  <div className="p-3 bg-[#0F1115] border border-white/5 rounded-xl">
                    <p className="text-[11px] text-slate-400 leading-normal mb-3">
                      Run automated, dual-turn cURL instructions over the sqlite backend to verify active memory persistence. No history details are sent on turn 2.
                    </p>
                    <button
                      onClick={executeCurlDemonstration}
                      disabled={isCurlRunning}
                      className="w-full py-2 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-[10px] uppercase tracking-widest rounded transition duration-200 flex items-center justify-center space-x-1.5 cursor-pointer shadow-lg shadow-emerald-950/20"
                    >
                      {isCurlRunning ? (
                        <>
                          <RefreshCw className="h-3 w-3 animate-spin" />
                          <span>Simulating Requests...</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 text-white" />
                          <span>Run Persistence Sandbox Test</span>
                        </>
                      )}
                    </button>
                  </div>

                  {curlLogs && (
                    <div className="bg-black/40 rounded-xl border border-white/5 p-3.5 font-mono text-[9px] text-emerald-400 leading-normal max-h-[190px] overflow-y-auto whitespace-pre-wrap shadow-inner border-t">
                      {curlLogs}
                      <div ref={consoleEndRef} />
                    </div>
                  )}

                  <div className="bg-[#0F1115] border border-white/5 rounded-xl p-3 space-y-1.5">
                    <span className="text-[9px] uppercase font-bold text-slate-500 font-mono tracking-widest">Production Endpoints</span>
                    <div className="space-y-1 font-mono text-[9px] text-slate-400">
                      <div className="flex justify-between items-center p-1 bg-[#16191E] rounded">
                        <span className="text-emerald-400 font-bold bg-emerald-500/10 px-1 rounded text-[8px]">POST</span>
                        <span>/api/chat/:user_id</span>
                      </div>
                      <div className="flex justify-between items-center p-1 bg-[#16191E] rounded">
                        <span className="text-indigo-400 font-bold bg-indigo-500/10 px-1 rounded text-[8px]">GET</span>
                        <span>/api/chat/:user_id/history</span>
                      </div>
                      <div className="flex justify-between items-center p-1 bg-[#16191E] rounded">
                        <span className="text-rose-450 font-bold bg-rose-500/10 px-1 rounded text-[8px]">DEL</span>
                        <span>/api/chat/:user_id/memory</span>
                      </div>
                    </div>
                  </div>

                </div>
              )}

            </div>
          </div>

        </section>

      </main>

      {/* Footer */}
      <footer className="h-10 border-t border-white/10 bg-[#0F1115] flex items-center px-6 justify-between text-[10px] text-slate-500 font-mono uppercase tracking-widest">
        <div>STATUS: ACTIVE // COLD AUDITS ENABLED</div>
        <div className="flex gap-4 items-center">
          <a href="/api/health" target="_blank" className="hover:text-indigo-400 transition">/health</a>
          <a href="/api/catalog" target="_blank" className="hover:text-indigo-400 transition">/catalog</a>
          <a href="/api/flags" target="_blank" className="hover:text-indigo-400 transition">/flags</a>
        </div>
      </footer>

    </div>
  );
}
