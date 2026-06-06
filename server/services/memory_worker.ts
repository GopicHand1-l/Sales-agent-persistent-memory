import { ai } from "./gemini";
import { memoryService } from "../memory";
import { Type } from "@google/genai";

const EXTRACT_MEMORY_INSTRUCTION = `You are a quiet background profiling system for our B2B SaaS Sales Agent.
Analyze the user's latest conversation exchange and extract any new key facts discovered about this prospect that should be persistently remembered across sessions.

Types of facts to extract:
- team_size: e.g. "12 users" or "under 5 members".
- sso_required: "True" or "False" if SSO/SAML is mentioned.
- feature_of_interest: e.g. "webhooks", "audit logs", "API access", "VPC".
- pricing_preference: "annual", "b2b discount", "monthly support".
- target_use_case: e.g. "CRM automation", "CI pipeline integrations".
- client_mood: "frustrated", "highly interested", "evaluating alternatives".

Your response MUST be a JSON object with a flat list of key-value fact pairs. If no new facts are found, return an empty object ({}).
Make keys clean, short snake_case. Make values crisp text (e.g. "Likes Webhooks and API support").
`;

export async function processBackgroundMemoryAndSummarization(
  userId: string,
  userMessage: string,
  agentResponse: string
) {
  try {
    // 1. EXTRACT NEW FACTS
    const extractionPrompt = `
=== LATEST EXCHANGE ===
User: "${userMessage}"
Agent: "${agentResponse}"

Identify any new, explicit factual declarations about requirements, team size, budget, SSO, use cases, or complaints.
`;

    const factExtractResponse = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: extractionPrompt,
      config: {
        systemInstruction: EXTRACT_MEMORY_INSTRUCTION,
        responseMimeType: "application/json",
      }
    });

    const jsonText = factExtractResponse.text ? factExtractResponse.text.trim() : "{}";
    let extractedFacts: Record<string, string> = {};
    
    try {
      extractedFacts = JSON.parse(jsonText);
    } catch {
      extractedFacts = {};
    }

    // Save each extracted fact to memory
    for (const [key, val] of Object.entries(extractedFacts)) {
      if (val && typeof val === "string" && val.trim().length > 0) {
        console.log(`[Memory Worker] Storing fact: ${key} = ${val} for user: ${userId}`);
        await memoryService.addUserMemory(userId, key, val);
      }
    }

    // 2. CHECK HISTORY LENGTH FOR SUMMARIZATION (Bonus Requirement)
    const history = await memoryService.getConversationHistory(userId);
    
    // If the conversation is becoming long (e.g. > 10 messages total), summarize and store it!
    if (history.length >= 10) {
      console.log(`[Memory Worker] Triggering history summarization for user: ${userId} (history length: ${history.length})`);
      
      const previousSummary = await memoryService.getSummary(userId);
      const conversationText = history
        .map(h => `${h.role === "user" ? "User" : "Agent"}: ${h.message}`)
        .join("\n");

      const summaryPrompt = `
=== PREVIOUS PROFILE SUMMARY ===
${previousSummary || "None"}

=== DETAILED CONVERSATION LOGS ===
${conversationText}

Your task is to merge the previous summary with the latest conversation logs.
Generate a cohesive, concise bulleted summary reflecting what this B2B client is looking for, their budget, SSO requirements, plans they are considering, and remaining questions.
Keep the output under 150 words.
`;

      const summarizerResponse = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: summaryPrompt,
        config: {
          systemInstruction: "You are a professional CRM assistant. Write a short, highly professional summary profile of this customer."
        }
      });

      const newSum = summarizerResponse.text ? summarizerResponse.text.trim() : "";
      if (newSum) {
        console.log(`[Memory Worker] New profile summary saved for user: ${userId}`);
        await memoryService.saveSummary(userId, newSum);
      }
    }

  } catch (error) {
    console.error("Error in processBackgroundMemoryAndSummarization worker:", error);
  }
}
