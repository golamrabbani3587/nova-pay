# NovaPay Advanced Core System

NovaPay is a high-performance transaction processing backend rebuilt after the real-world incident where duplicate disbursements, unbalanced ledgers, stale FX rates, and a database meltdown cost $274,000 in a single morning.

See **[ARCHITECTURE.md](./ARCHITECTURE.md)** for the full system architecture diagram.

---
video-description-link: https://drive.google.com/file/d/1tskll1u3o5KMguE9aYRYCAxqGTiS4Z90/view?usp=sharing 
---

## 🚀 Setup & Execution

### Prerequisites
- Docker & Docker Compose
- Node.js v20+ (for local runs only)

### Running the Project
```bash
cd backend/infra
docker-compose build
docker-compose up -d
```
API Gateway: **`http://localhost:80`**  
Grafana: **`http://localhost:3001`** (admin / novapay_admin)  
Jaeger: **`http://localhost:16686`**  
Prometheus: **`http://localhost:9090`**  

### Running the Frontend
```bash
cd frontend
npm install
npm run dev
# Opens at http://localhost:5173
```

---

## 📡 API Endpoint Summary

All traffic enters via NGINX gateway on `:80`.

### 1. Register & Login
```json
POST /accounts/auth/register
{ "username": "alice", "password": "secure123" }
→ { "message": "User registered successfully", "userId": "alice" }

POST /accounts/auth/login
{ "username": "alice", "password": "secure123" }
→ { "token": "<jwt>", "userId": "alice" }
```

### 2. Create Account
```json
POST /accounts    [Idempotency-Key: req-1]
{ "userId": "alice", "currency": "USD", "initialBalance": 5000 }
→ { "userId": "alice", "currency": "USD", "balance": 5000 }
```

### 3. Execute Domestic Transfer (Idempotent)
```json
POST /transfers    [Idempotency-Key: tx-uuid-123]
{ "senderId": "alice", "receiverId": "bob", "amount": 100.00, "currency": "USD" }
→ { "status": "COMPLETED", "transactionId": "tx-89af4" }
```

### 4. Lock FX Quote (60s TTL)
```json
POST /fx/quote    [Idempotency-Key: quote-req-1]
{ "fromCurrency": "USD", "toCurrency": "EUR", "amount": 2000 }
→ { "quoteId": "q-xyz", "rate": 0.9107, "expiresAt": "2026-04-10T14:01:00Z" }
```

### 5. Execute International Transfer
```json
POST /transfers/international    [Idempotency-Key: intl-1]
{ "senderId": "alice", "receiverId": "bob-eu", "quoteId": "q-xyz" }
→ { "status": "COMPLETED", "transactionId": "tx-intl-1", "rate": 0.9107, "receiverAmount": 1821.4 }
```

### 6. Check FX Quote Validity
```json
GET /fx/quote/:id
→ { "quoteId": "q-xyz", "status": "OPEN", "validity": true, "remainingTimeSeconds": 42 }
```

### 7. Fetch Ledger Entries
```json
GET /ledger/:transactionId
→ [
    { "type": "DEBIT",  "accountId": "alice", "amount": 100, "currency": "USD", "hash": "..." },
    { "type": "CREDIT", "accountId": "bob",   "amount": 100, "currency": "USD", "hash": "..." }
  ]
```

### 8. Verify Ledger Hash Chain Integrity
```json
GET /ledger/audit/verify
→ { "valid": true, "message": "Ledger hash chain intact.", "entriesChecked": 420 }
```

### 9. Dispatch Bulk Payroll Job
```json
POST /payroll    [Idempotency-Key: payroll-run-1]
{ "employerId": "corp-apple", "employees": [{ "id": "emp-1", "amount": 4000 }] }
→ { "jobId": "job-882", "status": "ACCEPTED", "employeeCount": 1 }
```

### 10. Check Payroll Job Status
```json
GET /payroll/:id/status
→ { "jobId": "...", "status": "COMPLETED", "processedCount": 340, "results": [...] }
```

### 11. Admin: Service Health
```json
GET /admin/health
→ { "overall": "HEALTHY", "services": [{ "name": "ledger-service", "status": "UP", "latencyMs": 3 }] }
```

### 12. Admin: FX Provider Status
```json
GET /admin/fx/provider-status
→ { "status": "MOCK", "message": "Using built-in mock provider" }
```

---

## 🛡️ Core Reliability Features

### Idempotency — The 5 Scenarios
All mutating endpoints require an `Idempotency-Key` header. The system uses a MongoDB collection with a unique index on the key field.

| Scenario | Behaviour |
|---|---|
| **A: Duplicate sequential** | Second request finds key with `status=COMPLETED` → returns cached 201 response. No second debit. |
| **B: 100ms concurrent race** | MongoDB unique index means only ONE insert succeeds. The other two catch error code `11000` → 409 Conflict. Database guarantees exactly-once write. |
| **C: Crash mid-saga** | Recovery worker runs every 60s. Finds PENDING transactions > 5min old. If ledger entries exist → completes balance updates. If no ledger entries → marks FAILED. |
| **D: 24h+ retry** | Key found but `requestedAt` > 24h ago → 400 `Idempotency Window Expired`. No re-execution. |
| **E: Payload mismatch** | Incoming body is SHA-256 hashed and compared to stored hash. Mismatch → 400 `Idempotency Payload Mismatch`. |

### Double-Entry Invariant
Every transaction writes at minimum two ledger entries where `Σ(DEBIT) = Σ(CREDIT)` **per currency**.
- Verified before any DB write inside the ledger service
- Violation increments the `novapay_ledger_invariant_violations_total` Prometheus counter
- A Prometheus alert fires **immediately** if this counter is ever > 0

### FX Quote Strategy
1. Client calls `POST /fx/quote` → receives a `quoteId` valid for **60 seconds**
2. The locked rate is stored in MongoDB; the quote status is `OPEN`
3. At transfer time, `POST /fx/quote/:id/consume` runs an **atomic** `findOneAndUpdate(status=OPEN AND expiresAt>now, {status:USED})`
4. If the quote is expired or already used → 400 error, transfer aborted
5. The locked rate is recorded on **every cross-currency ledger entry** (`lockedRate` field)
6. If the external FX provider is unreachable → **503 FX Provider Unavailable**. We never silently fall back to a cached rate.

### Payroll Resumability
- Each employer gets its own BullMQ queue: `payroll-{employerId}`
- Each queue has a Worker with `concurrency: 1` → at most one active debit per employer account
- After each employee payout, `processedCount` is persisted to MongoDB **(checkpoint)**
- On crash + restart, the worker reads the checkpoint and **resumes from `processedCount`**
- Each payout uses a deterministic idempotency key: `payroll-{jobId}-{empId}` → safe to retry

### Audit Hash Chain (Tamper Detection)
Each ledger entry stores:
- `hash = SHA256(previousHash + transactionId + accountId + amount + type + currency)`
- `previousHash` (the prior entry's hash)
- `sequenceNumber` (monotonically increasing)

If a rogue actor edits any row in the database, its recomputed hash will differ from the stored value, breaking the chain from that point onward. `GET /ledger/audit/verify` detects this by replaying the entire chain.

### Field-Level Encryption (Envelope Encryption — DEK + KEK)
Sensitive PII (e.g. `personalData`) is encrypted using a **two-key hierarchy**:
1. A fresh 32-byte **Data Encryption Key (DEK)** is generated per field value
2. The field value is encrypted with the DEK using AES-256-GCM
3. The DEK itself is encrypted with the master **Key Encryption Key (KEK)** from environment
4. Only the encrypted DEK + encrypted data are stored in MongoDB

If the database is stolen, the data is ciphertext and the DEKs are also ciphertext — the KEK lives only in the environment/KMS.

---

## 📊 Observability

| Tool | URL | Purpose |
|---|---|---|
| Prometheus | localhost:9090 | Metrics scraping & alerting |
| Grafana | localhost:3001 | Dashboards (`novapay_admin` / `novapay_admin`) |
| Jaeger | localhost:16686 | Distributed trace viewer |

### Key Metrics
- `novapay_transaction_throughput_total{status,type}` — transaction counts
- `novapay_ledger_invariant_violations_total` — **must always be 0**
- `novapay_fx_quote_expired_total` — expired quote attempts
- `novapay_fx_provider_failure_total` — provider outage events  
- `novapay_recovery_attempts_total{outcome}` — Scenario C recovery outcomes
- `http_request_duration_seconds_bucket` — p95/p99 latency

### Alert: FX Provider Down (Jaeger trace)
1. Set `FX_PROVIDER_URL=http://unreachable-host:9999` in fx-service env
2. Call `POST /fx/quote` → receives 503 with clear error
3. Jaeger shows the trace terminating at the provider call with a span error tag
4. `novapay_fx_provider_failure_total` counter increments
5. Quote is never issued — no stale rate risk

---

## ⚖️ Tradeoffs & Production Roadmap

### Tradeoffs Made Under Time Pressure
- **Synchronous REST between services** instead of Kafka event streams — adds coupling and latency
- **MongoDB Atlas** instead of multi-region distributed clusters — no geo-redundancy
- **Per-employer queues** created dynamically at runtime — in production, pre-provision with a registry
- **PBKDF2-derived KEK** from env var — in production, use AWS KMS or HashiCorp Vault

### Before Going to Production
1. **Kafka/event sourcing** — decouple services; remove synchronous dependency chains
2. **Circuit breakers** — prevent cascading failures when Account Service is overloaded
3. **Multi-region deployment** — geo-redundant clusters with read replicas
4. **KMS integration** — move KEK management out of environment variables
5. **Rate limiting at gateway** — protect against burst traffic > 1,000 RPS
6. **Dead letter queues** — capture permanently failed payroll jobs for manual review
7. **Reconciliation jobs** — nightly comparison of ledger balance vs account balance per user
