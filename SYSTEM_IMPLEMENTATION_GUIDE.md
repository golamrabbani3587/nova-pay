# 📘 NovaPay: System Implementation Guide

This document provides a technical blueprint for the NovaPay platform, covering the backend configuration, API details, and frontend interface.

---
video-description-link: https://drive.google.com/file/d/1tskll1u3o5KMguE9aYRYCAxqGTiS4Z90/view?usp=sharing 

---
## ⚙️ Backend Implementation

### 1. Description
NovaPay is a containerized, microservices-based financial processing engine designed to handle high-concurrency transactions with strict record integrity. It employs a **double-entry ledger with an immutable audit chain**, enforces **exactly-once processing** via multi-scenario idempotency guards, and locks **FX rates with 60-second TTLs**. The system is built for scalability and fault isolation, with every service owning its own dedicated database and providing a specialized capability in the transaction lifecycle.

### 2. Configuration (Step-by-Step)
To configure the system for a fresh environment:

1.  **Environment Setup:** Create a root `.env` from the provided example to store the `JWT_SECRET` and `ENCRYPTION_MASTER_KEY`.
2.  **Infrastructure Initialization:** Ensure Docker and Docker Compose are installed and running.
3.  **Service Networking:** All services are connected via a shared `novapay_network` in Docker, allowing direct communication using service names as hostnames (e.g., `http://ledger-service:4001`).
4.  **Database Provisioning:** Docker automatically boots 6 separate MongoDB containers. Each service connects via a unique `MONGODB_URI` defined in the `docker-compose.yml`.
5.  **Nginx Discovery:** The gateway configuration in `infra/nginx/nginx.conf` must map external paths (e.g., `/transfers`) to internal container ports (e.g., `transaction-service:4000`).

### 3. API Reference

#### 3.1 Authentication
- **Endpoint:** `POST /accounts/auth/register`
- **Payload:** `{ "username": "alice", "password": "123" }`
- **Response:** `{ "message": "User registered successfully", "userId": "alice" }`

#### 3.2 Account Creation (Idempotent)
- **Endpoint:** `POST /accounts`
- **Header:** `Idempotency-Key: <unique-uuid>`
- **Payload:** `{ "userId": "alice", "currency": "USD", "initialBalance": 5000 }`
- **Response:** `{ "userId": "alice", "currency": "USD", "balance": 5000, "status": "ACTIVE" }`

#### 3.3 International Transfer (Rate-Locked)
- **Endpoint:** `POST /transfers/international`
- **Payload:** `{ "senderId": "alice", "receiverId": "bob-eu", "quoteId": "q-123" }`
- **Response:** `{ "status": "COMPLETED", "transactionId": "tx-992", "rate": 0.9107, "receiverAmount": 1821.4 }`

#### 3.4 Ledger Hash Chain Verification
- **Endpoint:** `GET /ledger/audit/verify`
- **Response:** `{ "valid": true, "message": "Ledger hash chain intact.", "entriesChecked": 420 }`

### 4. Testing
The project includes a comprehensive test suite using **Jest** and **Supertest**:

- **Shared Utils Test:** Verifies the SHA-256 idempotency hashing and AES-256 envelope encryption.
- **Service Tests:** Each service folder contains internal unit tests for its core business logic (e.g., ledger invariant checks).
- **Execution:**
  ```bash
  cd backend/services/<service-name>
  npm install
  npm test
  ```

### 5. How to Run
Run the full production-ready stack in detached mode:
```bash
cd backend/infra
docker-compose build
docker-compose up -d
```

### 6. Additional Details
- **Idempotency Window:** Guarded requests are stored with a 24-hour TTL in MongoDB.
- **Observability Links:**
  - **Grafana Dashboards:** `http://localhost:3001`
  - **Jaeger Traces:** `http://localhost:16686`
- **System Health:** Use the Admin service at `GET /admin/health` for an aggregated view of all dependencies.

---

## 🎨 Frontend View

### 1. Dashboard & Navigation
The UI provides a unified operations console for both users and administrators:
- **Left Sidebar:** Instant access to Accounts, Transfers, FX, Ledger, and Payroll.
- **Activity Badges:** Indicators showing real-time connectivity to the Nginx Gateway.

### 2. Transaction Management
- **Local & International Flows:** Dynamic forms that auto-generate idempotency keys and handle FX quote consumption.
- **Rate Locking Interface:** A dedicated "FX Exchange" page with countdown timers (60s TTL) for currency quotes.

### 3. Management Consoles
- **Payroll Monitor:** A real-time view of bulk processing progress, displaying completion percentage and per-employee status.
- **Admin Panel:** A high-level system view for compliance officers to run ledger audits and verify FX provider reachability.

### 4. Design & Technology
- **UI Stack:** React 18, Vite, Lucide Icons, and Vanilla CSS.
- **UX Strategy:** Premium dark-mode design with subtle glassmorphism to reduce eye strain for operators monitorning transactions long-term.
