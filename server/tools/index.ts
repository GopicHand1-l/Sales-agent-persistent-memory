import fs from "fs";
import path from "path";
import { memoryService } from "../memory";
import { run } from "../db/database";
import crypto from "crypto";
import { ProductCatalog, SaaSPlan, SaaSFAQ } from "../models/schemas";

import catalogDataRaw from "../services/catalog.json";
const catalogData = catalogDataRaw as ProductCatalog;

/**
 * Concrete implementation of catalog keyword search.
 * Searches plans (name, description, features, billing) and FAQ.
 */
export async function searchCatalogImpl(query: string): Promise<any> {
  const cleanQuery = query.toLowerCase().trim();
  if (!cleanQuery) {
    return catalogData;
  }

  const terms = cleanQuery.split(/\s+/);
  const matchedPlans: (SaaSPlan & { score: number })[] = [];

  for (const plan of catalogData.plans) {
    let score = 0;
    const textToSearch = [
      plan.name,
      plan.description,
      plan.billing,
      plan.price,
      ...plan.features
    ].join(" ").toLowerCase();

    // Score based on term matches
    for (const term of terms) {
      if (textToSearch.includes(term)) {
        score += 1;
        // Exact matches in name get a boost
        if (plan.name.toLowerCase().includes(term)) {
          score += 2;
        }
      }
    }

    if (score > 0) {
      matchedPlans.push({ ...plan, score });
    }
  }

  const matchedFAQs: (SaaSFAQ & { score: number })[] = [];
  for (const faq of catalogData.faq) {
    let score = 0;
    const textToSearch = (faq.question + " " + faq.answer).toLowerCase();

    for (const term of terms) {
      if (textToSearch.includes(term)) {
        score += 1;
        if (faq.question.toLowerCase().includes(term)) {
          score += 2.5;
        }
      }
    }

    if (score > 0) {
      matchedFAQs.push({ ...faq, score });
    }
  }

  // Sort by scores descending
  matchedPlans.sort((a, b) => b.score - a.score);
  matchedFAQs.sort((a, b) => b.score - a.score);

  // Return formatted results
  return {
    matched_plans: matchedPlans.map(({ score, ...plan }) => plan),
    matched_faqs: matchedFAQs.map(({ score, ...faq }) => faq),
    search_query_used: query
  };
}

/**
 * Concrete implementation of gathering structured user key-facts memories from the DB.
 */
export async function getUserMemoryImpl(userId: string): Promise<Record<string, string>> {
  return await memoryService.getUserMemory(userId);
}

/**
 * Concrete implementation of flagging a user session for human takeover.
 */
export async function flagForHumanImpl(userId: string, reason: string, userMessage: string = "", response: string = ""): Promise<any> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await run(
    "INSERT INTO flags (id, user_id, reason, message_content, agent_response, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [id, userId, reason, userMessage, response, now]
  );
  return {
    escalation_status: "flagged",
    user_id: userId,
    escalation_id: id,
    reason: reason,
    timestamp: now
  };
}
