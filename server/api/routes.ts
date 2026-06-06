import { Router, Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { memoryService } from "../memory";
import { runAgent } from "../agents/agent";
import { evaluateResponse } from "../services/eval.service";
import { processBackgroundMemoryAndSummarization } from "../services/memory_worker";
import { all } from "../db/database";
import { ProductCatalog, FlaggedLog } from "../models/schemas";

const router = Router();

import catalogDataRaw from "../services/catalog.json";
const catalogData = catalogDataRaw as ProductCatalog;

// --- Helper wrapper to catch errors in Express handlers ---
const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) => {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
};

/**
 * GET /health
 * Service health check
 */
router.get("/health", (req, res) => {
  res.json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

/**
 * GET /catalog
 * Returns the product pricing SaaS catalog
 */
router.get("/catalog", (req, res) => {
  res.json(catalogData);
});

/**
 * DELETE /chat/{user_id}/memory
 * GDPR reset. Wipes all history, memory, summaries, and audit logs.
 */
router.delete("/chat/:user_id/memory", asyncHandler(async (req, res) => {
  const { user_id } = req.params;
  
  if (!user_id) {
    return res.status(400).json({ error: "Parameter user_id is required" });
  }

  await memoryService.wipeUserMemory(user_id);
  
  res.json({
    status: "success",
    message: `GDPR reset successful for user_id: ${user_id}. All persistent memories, chats, summaries, and logs have been wiped.`
  });
}));

/**
 * GET /chat/{user_id}/history
 * Full conversation history along with any available model profile summary
 */
router.get("/chat/:user_id/history", asyncHandler(async (req, res) => {
  const { user_id } = req.params;

  if (!user_id) {
    return res.status(400).json({ error: "Parameter user_id is required" });
  }

  const historyLogs = await memoryService.getConversationHistory(user_id);
  const userSummaryProfile = await memoryService.getSummary(user_id);
  const rawFacts = await memoryService.getUserMemory(user_id);

  res.json({
    user_id,
    current_summary_profile: userSummaryProfile || "No summary profile generated yet. Let's converse more to compress older context.",
    structured_memories: rawFacts,
    history_length: historyLogs.length,
    history: historyLogs.map(item => ({
      role: item.role,
      message: item.message,
      session_id: item.session_id,
      created_at: item.created_at
    }))
  });
}));

/**
 * GET /chat/{user_id}/evals
 * Aggregated analytics over past eval scores for a specific user.
 * Bonus Requirement: Shows average metrics and what % were high confidence (> 0.80)
 */
router.get("/chat/:user_id/evals", asyncHandler(async (req, res) => {
  const { user_id } = req.params;

  if (!user_id) {
    return res.status(400).json({ error: "Parameter user_id is required" });
  }

  const rows = await all<any>(
    "SELECT id, groundedness, relevance, confidence, flagged, reason, created_at FROM evals WHERE user_id = ? ORDER BY created_at DESC",
    [user_id]
  );

  if (rows.length === 0) {
    return res.json({
      user_id,
      total_evaluations: 0,
      metrics: {
        average_groundedness: 0,
        average_relevance: 0,
        average_confidence: 0,
        high_confidence_percentage: 0,
        flagged_percentage: 0
      },
      evaluation_logs: []
    });
  }

  let totalGroundedness = 0;
  let totalRelevance = 0;
  let totalConfidence = 0;
  let highConfidenceCount = 0;
  let flaggedCount = 0;

  for (const row of rows) {
    totalGroundedness += row.groundedness;
    totalRelevance += row.relevance;
    totalConfidence += row.confidence;
    if (row.confidence >= 0.8) highConfidenceCount++;
    if (row.flagged === 1) flaggedCount++;
  }

  const len = rows.length;
  res.json({
    user_id,
    total_evaluations: len,
    metrics: {
      average_groundedness: Number((totalGroundedness / len).toFixed(3)),
      average_relevance: Number((totalRelevance / len).toFixed(3)),
      average_confidence: Number((totalConfidence / len).toFixed(3)),
      high_confidence_percentage: Number(((highConfidenceCount / len) * 100).toFixed(1)),
      flagged_percentage: Number(((flaggedCount / len) * 100).toFixed(1))
    },
    evaluation_logs: rows
  });
}));

/**
 * GET /flags
 * Returns all escalated sessions flagged for human takeover review.
 * Bonus Requirement: flagged: true logs.
 */
router.get("/flags", asyncHandler(async (req, res) => {
  const rows = await all<FlaggedLog>(
    "SELECT * FROM flags ORDER BY created_at DESC"
  );
  res.json(rows);
}));

/**
 * POST /chat/{user_id}
 * Sends a message, triggers active tool use, performs evaluation, and returns payload.
 */
router.post("/chat/:user_id", asyncHandler(async (req, res) => {
  const { user_id } = req.params;
  const { message, session_id } = req.body;

  if (!user_id) {
    return res.status(400).json({ error: "Parameter user_id is required" });
  }
  if (!message || message.trim().length === 0) {
    return res.status(400).json({ error: "Request body parameter 'message' is required" });
  }

  // Persist session ID across turns, or create a unique session ID
  const activeSessionId = session_id || crypto.randomUUID();

  // 1. Get history and summaries to inject into the agent's context 
  const historyRaw = await memoryService.getConversationHistory(user_id);
  const summaryProfile = await memoryService.getSummary(user_id);
  const keyFacts = await memoryService.getUserMemory(user_id);

  // Form structured dialogue logs for Gemini
  const formattedHistory: { role: "user" | "model"; message: string }[] = [];
  
  if (summaryProfile) {
    // Inject summary about customer profile as initial model context
    formattedHistory.push({
      role: "user",
      message: `[System Notification: The following is a running CRM profile summary of this user's preferences: "${summaryProfile}"]`
    });
    formattedHistory.push({
      role: "model",
      message: `Understood. I will combine those historical CRM profile facts to answer future inquiries accurately.`
    });
  }

  // Map history logs
  for (const log of historyRaw) {
    formattedHistory.push({
      role: log.role,
      message: log.message
    });
  }

  // 2. Invoke the agent loop which manages tools & catalogs
  const agentOutput = await runAgent(user_id, message, formattedHistory);

  // 3. Compile context details to pass to Evaluation (so it assesses truthfulness and hallucination risk)
  const contextReference = `
[Product plans catalog facts]:
${JSON.stringify(catalogData.plans, null, 2)}
[FAQ details]:
${JSON.stringify(catalogData.faq, null, 2)}
[Stored user profile key-value facts]:
${JSON.stringify(keyFacts, null, 2)}
`;

  // 4. Run Self-Evaluation engine
  const evalMetrics = await evaluateResponse(
    user_id,
    activeSessionId,
    message,
    contextReference,
    agentOutput.response
  );

  // 5. Persist the current turn's dialogues in SQLite history database
  await memoryService.saveChatMessage(user_id, activeSessionId, "user", message);
  await memoryService.saveChatMessage(user_id, activeSessionId, "model", agentOutput.response);

  // 6. Trigger background CRM profiling processor (captures details & re-compresses summaries if needed)
  await processBackgroundMemoryAndSummarization(user_id, message, agentOutput.response);

  // 7. If the evaluation service raised 'flagged: true', log it inside flags table if not already added by a tool
  if (evalMetrics.flagged) {
    const checkFlagExists = await all<any>("SELECT id FROM flags WHERE user_id = ? AND message_content = ?", [user_id, message]);
    if (checkFlagExists.length === 0) {
      console.log(`[Escalation Monitor] Evaluation flagged this response as questionable. Writing human takeover record.`);
      const flagId = crypto.randomUUID();
      const now = new Date().toISOString();
      await all<any>(
        "INSERT INTO flags (id, user_id, reason, message_content, agent_response, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        [
          flagId,
          user_id,
          `Auto-flagged during response self-evaluation. Score details: Groundedness: ${evalMetrics.groundedness}, Relevance: ${evalMetrics.relevance}, Confidence: ${evalMetrics.confidence}. Reason: ${evalMetrics.reasoning}`,
          message,
          agentOutput.response,
          now
        ]
      ).catch(e => console.error("Error inserting auto-flag:", e));
    }
  }

  // 8. Output Response conforming strictly to instructions
  res.json({
    response: agentOutput.response,
    eval: evalMetrics,
    tools_called: agentOutput.tools_called,
    session_id: activeSessionId
  });
}));

export default router;
