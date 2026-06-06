export interface EvalBlock {
  groundedness: number; // score between 0 and 1
  relevance: number;    // score between 0 and 1
  confidence: number;   // score between 0 and 1
  flagged: boolean;     // whether the response should be flagged for human review
  reasoning: string;    // explanation of the self-evaluation scores
}

export interface ChatResponse {
  response: string;
  eval: EvalBlock;
  tools_called: string[];
  session_id: string;
}

export interface ChatRequest {
  message: string;
  session_id?: string;
}

export interface ConversationMessage {
  id: string;
  user_id: string;
  session_id: string;
  role: 'user' | 'model';
  message: string;
  created_at: string;
}

export interface MemoryRecord {
  id: string;
  user_id: string;
  key: string;
  value: string;
  created_at: string;
}

export interface EvalRecord {
  id: string;
  user_id: string;
  session_id: string;
  message: string;
  response: string;
  groundedness: number;
  relevance: number;
  confidence: number;
  flagged: boolean;
  reason: string;
  created_at: string;
}

export interface FlaggedLog {
  id: string;
  user_id: string;
  reason: string;
  message_content: string;
  agent_response: string;
  created_at: string;
}

export interface SaaSPlan {
  id: string;
  name: string;
  price: string;
  billing: string;
  description: string;
  features: string[];
}

export interface SaaSFAQ {
  question: string;
  answer: string;
}

export interface ProductCatalog {
  plans: SaaSPlan[];
  faq: SaaSFAQ[];
}
