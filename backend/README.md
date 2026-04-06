# NovaPay Backend — Mission Critical Transaction Engine

NovaPay is a high-performance financial microservices backend designed to handle high-concurrency transaction workflows with absolute record integrity. 

This system was architected to solve the "Karim's Crisis" scenario, where a lack of idempotency and atomic locking in a legacy system led to $274,000 in losses due to duplicate disbursements and unbalanced ledgers.

---
video-description-link: https://drive.google.com/file/d/1tskll1u3o5KMguE9aYRYCAxqGTiS4Z90/view?usp=sharing 
--
## 🏗️ System Architecture

The backend consists of 6 core microservices communicating via an **NGINX API Gateway**. Each service owns its own data and provides a specific financial or operational capability.

Detailed architecture diagrams and service maps are available in:
👉 **[root/ARCHITECTURE.md](../ARCHITECTURE.md)**

### Core Services
| Service | Responsibility |
|---|---|
| **Transaction** | Orchestrates local and international money movements. |
| **Account**     | Manages user balances and multi-currency wallets. |
| **Ledger**      | Immutable double-entry bookkeeping with hash-chain audit. |
| **FX**          | Provides 60s locked quotes with single-use enforcement. |
| **Payroll**     | Handles bulk disbursements via BullMQ (concurrency=1 per employer). |
| **Admin**       | Centralized operations, health checks, and compliance panel. |

---

## 🛡️ Reliability & Integrity Invariants

### 1. Robust Idempotency (The 5 Scenarios)
Every mutating API request requires an `Idempotency-Key`. The system is tested against these 5 critical failure modes:

- **Scenario A (Duplicate Sequential):** Returns cached response; prevents double-billing.
- **Scenario B (Concurrent Race):** MongoDB unique index forces only one "winner" on high-frequency retries.
- **Scenario C (Crash Recovery):** A background worker recovers PENDING transactions if a service crashes mid-saga.
- **Scenario D (Window Expiry):** Rejects keys older than 24 hours to prevent stale replay attacks.
- **Scenario E (Payload Mismatch):** SHA-256 hash validation ensures the request body hasn't changed since the first attempt.

### 2. Double-Entry Ledger & Audit Chain
Every transaction records a minimum of two offsetting entries (Debit/Credit).
- **Invariant:** `Σ(Debit) = Σ(Credit)` per currency is enforced before any write.
- **Tamper Detection:** Every entry contains a `hash` of itself + the `previousHash`. The `GET /ledger/audit/verify` endpoint recomputes the entire chain to detect rogue database edits.

### 3. FX Rate Locking
- Quotes have a strict **60-second TTL**.
- Use-once enforcement: Quotes are atomically marked as `USED` during transfer.
- **Provider Resilience:** If the external FX provider is down, the system returns `503 Service Unavailable` instead of applying a stale/cached rate.

### 4. Sequential Payroll Processing
- Uses **BullMQ + Redis** with per-employer queues.
- **Concurrency = 1 per employer** prevents database lock contention on the source account.
- **Resumability:** If a worker crashes, it resumes from the last successfully processed employee (checkpoint pattern).

---

## 🔐 Security & Observability

### Envelope Encryption
Sensitive PII in the Account service is protected by **two-key hierarchy envelope encryption**:
- Data is encrypted with a unique **Data Encryption Key (DEK)** per record.
- DEKs are encrypted with a Master **Key Encryption Key (KEK)** stored in the environment.

### Full-Stack Observability
- **Distributed Tracing:** OpenTelemetry auto-instrumentation reporting to **Jaeger**.
- **Metrics:** Custom Prometheus counters (`novapay_ledger_invariant_violations_total`, etc.) scraped every 15s.
- **Dashboards:** Pre-configured **Grafana** dashboards for operations monitoring.

---

## 🚀 Deployment & CI/CD

### Docker Compose
Run the entire stack (services + infra) from the root or `/infra`:
```bash
cd infra/
docker-compose up --build
```

### GitHub Actions
The pipeline enforces:
1. **Path-based Builds:** Only services with modified code are rebuilt.
2. **Version Bump Enforcement:** Merges are blocked if `package.json` version is not incremented.
3. **Semantic Tagging:** Docker images are tagged with the specific version from `package.json`.
