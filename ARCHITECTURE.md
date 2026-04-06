# NovaPay — System Architecture

## Architecture Diagram

```mermaid
graph TB
    subgraph CLIENT["Client Layer"]
        FE["React Frontend\n(Vite · localhost:5173)"]
    end

    subgraph GATEWAY["API Gateway (NGINX · :80)"]
        GW["NGINX Reverse Proxy\n/transfers → transaction-service\n/accounts  → account-service\n/ledger    → ledger-service\n/fx        → fx-service\n/payroll   → payroll-service\n/admin     → admin-service\n/metrics   → admin-service"]
    end

    subgraph SERVICES["Microservices (no shared DBs)"]
        TS["Transaction Service\n:4000\n• Local & international transfers\n• PENDING → COMPLETED saga\n• Recovery worker (60s interval)"]
        AS["Account Service\n:4002\n• User wallets & balances\n• Multi-currency support\n• Envelope-encrypted PII"]
        LS["Ledger Service\n:4001\n• Double-entry bookkeeping\n• SHA-256 hash chain\n• Invariant enforcement"]
        FX["FX Service\n:4003\n• 60s TTL locked quotes\n• Single-use enforcement\n• Provider failure → 503"]
        PS["Payroll Service\n:4004\n• BullMQ per-employer queue\n• concurrency=1 per employer\n• Checkpoint resumability"]
        ADM["Admin Service\n:4005\n• Service health checks\n• Ledger audit proxy\n• FX provider status\n• Prometheus metrics"]
    end

    subgraph DATA["Data Layer (isolated per service)"]
        DB_TS["MongoDB\nnovapay_transaction"]
        DB_AS["MongoDB\nnovapay_accounts"]
        DB_LS["MongoDB\nnovapay_ledger"]
        DB_FX["MongoDB\nnovapay_fx"]
        DB_PS["MongoDB\nnovapay_payroll"]
        DB_IDEM["MongoDB\nIdempotency Store\n(shared schema, per-service)"]
    end

    subgraph QUEUE["Queue (Redis)"]
        REDIS["Redis :6379\nBullMQ per-employer queues\npayroll-{employerId}"]
    end

    subgraph OBS["Observability Stack"]
        PROM["Prometheus :9090\nScrapes /metrics on all services"]
        GRAF["Grafana :3001\nDashboards + Alerts"]
        JAG["Jaeger :16686\nOpenTelemetry distributed tracing"]
    end

    FE -->|HTTP| GW
    GW --> TS & AS & LS & FX & PS & ADM

    TS -->|check balance| AS
    TS -->|write entries| LS
    TS -->|update balance| AS
    TS -->|consume quote| FX
    PS -->|dispatch payouts| TS

    TS --- DB_TS
    AS --- DB_AS
    LS --- DB_LS
    FX --- DB_FX
    PS --- DB_PS
    TS & AS & LS & FX & PS & ADM --- DB_IDEM

    PS -->|enqueue jobs| REDIS
    REDIS -->|consume jobs| PS

    ADM -->|health ping| TS & AS & LS & FX & PS
    ADM -->|audit| LS

    TS & AS & LS & FX & PS & ADM -->|OTLP traces| JAG
    TS & AS & LS & FX & PS & ADM -->|/metrics| PROM
    PROM -->|data source| GRAF
```

## Service Responsibilities

| Service | Port | Responsibility |
|---|---|---|
| **Transaction Service** | 4000 | Initiates, validates, completes all money movements. Runs recovery worker for Scenario C. |
| **Account Service** | 4002 | Manages user wallets, enforces non-negative balances via MongoDB transactions. Encrypts PII. |
| **Ledger Service** | 4001 | Double-entry bookkeeping. Enforces debit=credit invariant per currency. SHA-256 audit chain. |
| **FX Service** | 4003 | Issues 60s TTL locked quotes. Atomically consumes single-use quotes. Returns 503 if provider down. |
| **Payroll Service** | 4004 | Per-employer BullMQ queue (concurrency=1). Checkpoint-based resumability on crash. |
| **Admin Service** | 4005 | Internal ops panel: service health, ledger audit, FX provider status, Prometheus metrics. |

## Communication Patterns

- **External → Services**: All traffic via NGINX (no service is directly exposed)
- **Service → Service**: Synchronous REST (Axios) with JWT forwarding for auth
- **Payroll → Queue**: BullMQ over Redis (async, per-employer queues)
- **All Services → Jaeger**: OpenTelemetry OTLP HTTP traces (auto-instrumented)
- **All Services → Prometheus**: `/metrics` scraped every 15s

## Key Invariants

1. **Ledger balance**: `Σ(DEBIT) = Σ(CREDIT)` per currency, per transaction — enforced before DB write
2. **Idempotency**: MongoDB unique index on `key` field — only one writer wins on race
3. **FX rate lock**: Quote consumed atomically (`status=OPEN AND expiresAt>now`) — single-use guaranteed
4. **Recovery**: PENDING transactions older than 5 min are auto-completed or reversed by background worker
5. **Audit chain**: `entry.hash = SHA256(prevHash + txId + accountId + amount + type + currency)` — unbreakable
