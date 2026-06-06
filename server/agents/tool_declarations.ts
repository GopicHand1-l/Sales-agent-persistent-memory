import { FunctionDeclaration, Type } from "@google/genai";

export const searchCatalogDeclaration: FunctionDeclaration = {
  name: "search_catalog",
  description: "Search the B2B SaaS pricing and features catalog for plans, pricing points, support SLA, Single Sign-On (SSO), webhooks, and FAQs.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: "Keywords or search phrases (e.g. 'Enterprise plan', 'SSO pricing', 'support', 'API limits')."
      }
    },
    required: ["query"]
  }
};

export const getUserMemoryDeclaration: FunctionDeclaration = {
  name: "get_user_memory",
  description: "Retrieve any saved facts, customer constraints, preferences, requirements, team sizes, and priorities about this specific customer profile.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      user_id: {
        type: Type.STRING,
        description: "The unique identifier of the user (must match the query's target client)."
      }
    },
    required: ["user_id"]
  }
};

export const flagForHumanDeclaration: FunctionDeclaration = {
  name: "flag_for_human",
  description: "Escalates the discussion to a live human sales manager because the client requested a human, is frustrated, or asks questions outside catalog coverage.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      user_id: {
        type: Type.STRING,
        description: "The unique customer identifier."
      },
      reason: {
        type: Type.STRING,
        description: "The detailed explanation/motivation for passing the conversation to a human rep."
      }
    },
    required: ["user_id", "reason"]
  }
};
