# SaaS Sales Assistant Agent — with Persistent Memory & Self-Evaluation

A production-grade, state-aware AI sales assistant agent that remembers user requirements and preferences across interactive sessions, executes real database tools over a SaaS product catalog, and performs self-evaluation scoring on every turn.

---

## 🚀 Live Demo & API Sandboxing

The application is deployed on Cloud Run with a fully interactive web testing playground to make exploration, cURL execution, and database state audits simple and fun.

- **Frontend Interface:** [AIS Dev Server Preview URL](https://ais-dev-77qle3ctcejxhibpksjqom-534002490912.asia-east1.run.app)
- **Service Endpoints Base:** `https://ais-dev-77qle3ctcejxhibpksjqom-534002490912.asia-east1.run.app/api`

---

## 🗺️ Architectural Message Flow

```
                      [ User Request ]
                             │
                             ▼
 ┌────────────────────────────────────────────────────────┐
 │                      API Layer                         │
 │     Express /POST /chat/:user_id                       │
 └───────────────────────────┬────────────────────────────┘
                             │ Retrieve Past Context (Summary & Memories)
                             ▼
 ┌────────────────────────────────────────────────────────┐
 │                      Agent Loop                        │
 │   Gemini Decides if Function Calling/Tools are Needed  │
 └─────────────┬───────────────────────────▲──────────────┘
               │                           │
               │ (Tool Requests)           │ (Tool outputs fed back)
               ▼                           │
 ┌─────────────────────────────────────────┴──────────────┐
 │                     Tool Service                       │
 │  ● search_catalog(query)                               │
 │  ● get_user_memory(user_id)                            │
 │  ● flag_for_human(user_id, reason)                     │
 └─────────────┬───────────────────────────▲──────────────┘
               │ SQL Queries               │ Memory facts / JSON search
               ▼                           │
 ┌─────────────────────────────────────────┴──────────────┐
 │                  Data Store (SQLite)                   │
 │   Memory Tables, Summaries, Flags, Evals, Chat Logs    │
 └────────────────────────────────────────────────────────┘
                             │
                             │ (Finalised response text)
                             ▼
 ┌────────────────────────────────────────────────────────┐
 │                   Self-Evaluation                      │
 │    Structured JSON Check: Relevance, Groundedness,    │
 │    Confidence & Escalation Status                      │
 └───────────────────────────┬────────────────────────────┘
                             │ Write Audit Logs to SQLite
                             ▼
 ┌────────────────────────────────────────────────────────┐
 │                   Post-Processors                      │
 │    ● extraction_worker (updates user_memories)         │
 │    ● summarizer_worker (re-compresses long history)    │
 └───────────────────────────┬────────────────────────────┘
                             │
                             ▼
                  [ Final Structured JSON ]
```

---

## 💾 Core Memory Design Decision

### Selected Strategy: Factual Slot Extraction + Context Summarization (Hybrid Memory)
We store user profiles in a robust **SQLite database** using two primary, complementary schemas:
1. **Factual Key-Value (Slot) Store:** Concrete preferences (`team_size`, `sso_required`, etc.) are dynamically extracted after every turn and updated directly inside SQLite records with `ON CONFLICT` merge operators.
2. **Context Summarization Thread:** When dialogue history exceeds 10 records, older context is compressed into a tight, natural language bulleted summary. In subsequent queries, this profile summary is loaded and prepended to the context window.

### Why not simply re-feed full raw message histories for all turns?
At scale, raw thread feeding is highly inefficient and expensive. It leads to:
- **Token Bleed:** Cost scales quadratically with user messages.
- **Context Loss/Degradation:** LLMs struggle to pay attention to critical instructions when buried in mountain-sized context windows.
- **Lost Cross-Session Persistence:** When users clear frontend logs or use multiple devices, stateless contexts fail.

### Enterprise-Scale Equivalencies
At massive production volumes, we would swap out the SQLite backend layer for the following components:
- **Redis Enterprise (with RedisVL):** For microsecond factual writes and distributed sessions caching.
- **Mem0 / LangChain GraphMemory:** To construct dynamic user memory graphs.
- **Cloud SQL (PostgreSQL with pgvector):** To combine SQL-relational billing tables with high-similarity semantic embeddings on plan catalogs.
*Because our `memory` layer is fully decoupled and follows a strict TypeScript Interface (`IMemoryBackend`), swapping to any of these enterprise elements is as easy as modifying a single import!*

---

## 🔍 Self-Evaluation Design

### Implementation Method
Every turn is audited in real-time. Immediately following response generation, a distinct, cold analytical prompt is fed to `gemini-3.5-flash` requesting evaluation metrics over a structured JSON template. The model receives:
1. The user's input.
2. The retrieved context references (exact pricing plans & user facts).
3. The proposed response text.

The evaluator outputs 3 metrics (scale 0.00 to 1.00) + an escalation decision:
- **Groundedness:** Verifies that no claims in the response deviate from catalog facts. Prevents LLM hallucinations.
- **Relevance:** Rates how directly the agent addressed the user's specific, explicit interest.
- **Confidence:** Tallies correctness certainty.
- **Flagged:** Set to `true` if any metric falls below `0.65`, or if explicit human support triggers occur.

### Current Limitations
1. **Self-Referential Bias:** Having the same model or family (Gemini) evaluate its own answers can occasionally create "optimistic coloring".
2. **LLM Evaluation Latency:** Adds a secondary sequential LLM trip, introducing roughly 250ms of response overhead.

### Production Replacement Candidates
- **Separate Evaluator Models:** Use an independent model (e.g. specialized Llama Guards, or Gemini Pro) to avoid model class bias.
- **OpenTelemetry / Braintrust / Phoenix:** For large-scale offline batch monitoring of guardrails and continuous evaluations pipelines.

---

## ⚡ Cross-Session Memory Verification with cURL

You can test this and prove persistent continuity using standard terminal commands. Notice that **no context is resubmitted in Step 2**, yet the SQLite backend automatically resolves plan parameters!

### Call 1: State Team Size and SSO Requirement (Sets memory slot)
```bash
curl -X POST "https://ais-dev-77qle3ctcejxhibpksjqom-534002490912.asia-east1.run.app/api/chat/curl-tester-john" \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Hey! I own a startup of 14 people and we must have Single Sign-On (SSO) support. Do you have any plans?"
  }'
```

### Call 2: Inquire Prices (Retrieves SQLite states without mentioning SSO or Enterprise)
```bash
curl -X POST "https://ais-dev-77qle3ctcejxhibpksjqom-534002490912.asia-east1.run.app/api/chat/curl-tester-john" \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Alright, outstanding. What is the price of that package and support tier?"
  }'
```

---

## ⚙️ Active REST Endpoints Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/chat/:user_id` | Send query + retrieve tool-assisted response with self-eval block |
| `GET` | `/api/chat/:user_id/history` | Chronological conversation logs + running SQLite summaries |
| `DELETE` | `/api/chat/:user_id/memory` | GDPR reset compliance. Wipes all database logs and profiles |
| `GET` | `/api/chat/:user_id/evals` | **[BONUS]** Compiles historic metrics and % of high-confidence scores |
| `GET` | `/api/catalog` | Get SaaS Plans pricing and support structures |
| `GET` | `/api/flags` | **[BONUS]** Query escalated sessions flagged for human takeovers |
| `GET` | `/api/health` | Service diagnostic uptime and responsiveness checks |
