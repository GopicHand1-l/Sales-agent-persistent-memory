import { ai } from "../services/gemini";
import { searchCatalogDeclaration, getUserMemoryDeclaration, flagForHumanDeclaration } from "./tool_declarations";
import { searchCatalogImpl, getUserMemoryImpl, flagForHumanImpl } from "../tools";
import { IMemoryBackend } from "../memory";
import { Type } from "@google/genai";

const AGENT_SYSTEM_INSTRUCTION = `You are a highly professional, strategic B2B SaaS Sales Assistant Agent for our early-stage company.
Your goal is to help prospective customers learn about our product catalog (plans, pricing, and features), and guide them towards the best SaaS tier for their operational scale.

Operating Directives:
1. You must ALWAYS search the product catalog using the 'search_catalog' tool whenever a user asks about plans, features, price points, support SLA, SSO, audit logs, or any pricing metrics. Do not guess, speculate, or hallucinate catalogs.
2. You must call 'get_user_memory' at the beginning of the interaction to check for existing facts about this specific user (e.g., team size, preferred features, custom requirements) and integrate those details naturally to customize your recommendation.
3. If a question is too complex, or if the client asks for a human, or if you can see they require human escalation, call the 'flag_for_human' tool immediately with a descriptive reason.
4. If a user states facts about their requirements (e.g. "We have 15 users" or "We need SAML SSO"), thank them, state that you will remember this, and ensure those details are used to provide the best package suggestion.

Pricing Cheat-sheet (Verify using search_catalog details):
- Starter plan: $49/mo, supports up to 5 users. Standard email support, Slack integration.
- Growth plan: $199/mo, supports up to 25 users. priority developer support, webhooks.
- Enterprise plan: $499/mo, unlimited users. SAML SSO, audit logs, SLA, account success manager, custom VPC deployment.

Be incredibly factual, cordial, and conversion-focused. Maintain clean professional business phrasing.
`;

export interface AgentResult {
  response: string;
  tools_called: string[];
}

export async function runAgent(
  userId: string,
  userMessage: string,
  history: { role: 'user' | 'model'; message: string }[]
): Promise<AgentResult> {
  const tools_called: string[] = [];

  // 1. Build initial conversation payload. 
  // We feed past history + current message to Gemini to maintain context.
  const contents: any[] = [];

  // Feed compressed historical context
  for (const turn of history) {
    contents.push({
      role: turn.role === "user" ? "user" : "model",
      parts: [{ text: turn.message }]
    });
  }

  // Append new user message
  contents.push({
    role: "user",
    parts: [{ text: userMessage }]
  });

  const toolsConfig = [
    {
      functionDeclarations: [
        searchCatalogDeclaration,
        getUserMemoryDeclaration,
        flagForHumanDeclaration
      ]
    }
  ];

  try {
    // Turn 1: Send query to Gemini to let it decide if it wants to call any tools
    let currentResponse = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: contents,
      config: {
        systemInstruction: AGENT_SYSTEM_INSTRUCTION,
        tools: toolsConfig
      }
    });

    let loopSafety = 0;
    while (currentResponse.functionCalls && currentResponse.functionCalls.length > 0 && loopSafety < 5) {
      loopSafety++;
      const functionCalls = currentResponse.functionCalls;
      console.log(`[Agent Loop] Executing tool request(s):`, functionCalls.map(c => c.name));

      const toolResponseParts: any[] = [];

      for (const call of functionCalls) {
        const name = call.name;
        tools_called.push(name);

        let result: any;
        try {
          if (name === "search_catalog") {
            const args = call.args as { query: string };
            result = await searchCatalogImpl(args.query);
          } else if (name === "get_user_memory") {
            const args = call.args as { user_id: string };
            result = await getUserMemoryImpl(args.user_id);
          } else if (name === "flag_for_human") {
            const args = call.args as { user_id: string; reason: string };
            result = await flagForHumanImpl(args.user_id, args.reason, userMessage, "(Triggered during tool resolution)");
          } else {
            result = { error: `Unknown tool: ${name}` };
          }
        } catch (toolErr) {
          console.error(`Error executing tool ${name}:`, toolErr);
          result = { error: `Failed to execute tool ${name}. See logs.` };
        }

        // Format according to Gemini functionResponse specification
        toolResponseParts.push({
          functionResponse: {
            name: name,
            response: { result: result }
          }
        });
      }

      // Add the model's tool calls and our responses back to contents history
      const modelContent = currentResponse.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      }

      contents.push({
        role: "tool",
        parts: toolResponseParts
      });

      // Call Gemini again with the tool output appended
      currentResponse = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: contents,
        config: {
          systemInstruction: AGENT_SYSTEM_INSTRUCTION,
          tools: toolsConfig
        }
      });
    }

    const finalResponseText = currentResponse.text || "I apologize, I processed your request but was unable to formulate a text response. Please let me know how I can assist with our SaaS catalog.";
    return {
      response: finalResponseText,
      tools_called: Array.from(new Set(tools_called))
    };

  } catch (error) {
    console.error("Error in runAgent loop:", error);
    // Generic fallback if everything crashes
    return {
      response: "I apologize, but we've run into an issue processing your request. Let me flag this for human success review.",
      tools_called: []
    };
  }
}
