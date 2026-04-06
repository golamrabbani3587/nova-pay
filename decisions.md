# Architectural Decisions & Idempotency Handling

## Problem 1: Idempotent Disbursement Scenarios

We use an Idempotency Key (sent via headers) combined with persistent storage (Redis or MongoDB with a unique index) to guarantee exactly-once processing.

*   **Scenario A: Same key arrives twice. Second is discarded. No second debit.**
    *   **Handling:** The first request locks the key in our database (or creates a master transaction record). When the second request arrives with the same `Idempotency-Key`, it hits a unique constraint violation or lock. Our middleware intercepts this, sees the transaction is already "COMPLETED" or "PROCESSING", and returns the exact same cached response (or HTTP 409 Conflict) without initiating a second debit.
*   **Scenario B: Three identical requests arrive within 100ms.**
    *   **Handling:** This is a race condition. We handle this using a centralized distributed lock (e.g., Redis `SETNX` or MongoDB unique index on the `idempotencyKey` field).
    *   **Database Level Mechanism:** When the 3 requests hit the database simultaneously to insert the idempotency record, only exactly **one** will succeed because of the ACID properties of the database unique constraint. The other two requests will fail with a "Duplicate Key Error" (e.g., MongoDB Error Code 11000). The service catches this error, waits for the winner to finish, and returns the cached result to the losing requests.
*   **Scenario C: Sender is debited. Server crashes before the recipient is credited.**
    *   **Handling:** This is solved via **Atomic Transactions / Saga Pattern**. All double-entry ledger writings and balance updates are wrapped in a single database session (using MongoDB's `runInTransaction` or Postgres transactions). If the server crashes mid-flight, the transaction lacks a `commit` command. Upon recovery (or simply at the database layer), the database engine automatically rolls back the uncommitted debit. State remains perfectly consistent. 
*   **Scenario D: Idempotency key expires after 24 hours. Client retries with the same key 30 hours later due to a bug.**
    *   **Handling:** The system rejects the request. We enforce strict lifecycle management on idempotency keys. If a request arrives with an old timestamp (or if our TTL index has cleared the key but the transaction ID is old), we return an HTTP 400 Bad Request indicating the idempotency window has closed. We do not attempt to re-process to avoid accidental re-execution.
*   **Scenario E: Client sends key-abc for $500, then key-abc for $800.**
    *   **Handling:** Payload mismatch detection. When we store the idempotency key, we also store a cryptographic hash of the original request body. If `key-abc` is presented again, we hash the new incoming payload. If the hash does not match the stored hash, we instantly abort and return `HTTP 400 Payload Mismatch`.

---

## Problem 2: Bulk Payroll & BullMQ Concurrency=1

For bulk payroll jobs (e.g., disbursing to 14,000 employees from one employer account), we utilize a BullMQ queue with **Concurrency set to 1 per employer**.

*   **Why this is better than locking:** When updating a single source account 14,000 times, a standard concurrent approach would require aggressive row-level locking (optimistic or pessimistic). Optimistic locking would result in thousands of failure retries (lost updates), exhausting database CPU. Pessimistic locking creates massive lock contention and connection pool exhaustion.
*   **Queueing Solution:** By forcing sequential processing (concurrency=1) for a specific employer's queue, we serialize the writes to that employer's balance. No two processes attempt to decrement the balance simultaneously. We eliminate DB lock contention, resulting in smooth, predictable throughput without deadlocks or query spikes.

---

## Problem 3: FX Rate Locking

*   **Strategy:** Users hit `POST /fx/quote` to lock a rate. The system returns a `quoteId` valid for exactly 60 seconds (TTL).
*   **Enforcement:** During the actual transfer (`POST /transfers/international`), the quote is checked. If `expiresAt < now()`, the request is rejected. 
*   **Single-use:** The quote document is atomically updated from `OPEN` to `USED` during execution using a conditional update `UPDATE fx_quotes SET status='USED' WHERE id=X AND status='OPEN'`. If it fails, the quote is already consumed.
*   **Failure Handling:** If the external FX provider goes down during the quote generation, we return an HTTP 503 error immediately. We do **not** use stale cached rates to protect the company from arbitrage loss.

---

## Data Security: Envelope Encryption

*   **Implementation:** Sensitive fields (like PII, account details) are encrypted at the field level using Envelope Encryption.
*   **Hierarchy:** We use a Data Encryption Key (DEK) to encrypt the specific database fields using AES-256-GCM. The DEK itself is then encrypted by a master Key Encryption Key (KEK) managed in a secure KMS (Key Management Service). 
*   If the database is compromised, the data is useless ciphertext because the KEK is isolated externally. Logs are strictly sanitized of raw text using tailored logging middleware.
