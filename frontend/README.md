# NovaPay Frontend — Operations Dashboard

The NovaPay Frontend is a React-powered management interface for the financial microservices platform. It provides real-time visibility into account balances, transaction history, FX quotes, and system health.

---

## 🏗️ Technical Stack

- **React v18 + Vite** for high-performance HMR.
- **Vanilla CSS** for unique, premium design with glassmorphism.
- **Lucide Icons** for a consistent and professional UI.
- **Axios** with global interceptors for JWT and idempotency management.
- **AuthContext** for secure token-based session management.

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/en/) v18+
- [npm](https://www.npmjs.com/) or [yarn](https://yarnpkg.com/)

### Installation
1. Navigate to the frontend directory:
   ```bash
   cd frontend/
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Open your browser to `http://localhost:5173`.

---

## 💠 Core Features

### 1. Unified Dashboard
A summary view of all microservices, their operational status, and global system statistics.

### 2. Multi-Currency Accounts
- Real-time balance checking.
- Searchable account lists.
- Integrated **JWT Authentication** flow.

### 3. Smart Transfers
- Support for **Local** and **International** payments.
- Automatic **Idempotency-Key** generation to prevent duplicate requests.
- Dropdown user ID selection for fewer input errors.

### 4. FX Exchange Management
- Request and view **Rate Locks** with 60-second TTL quotes.
- Interactive countdown timers for quote expiration.
- Single-use quote consumption for international transfers.

### 5. Double-Entry Ledger Explorer
- View full audit trails for every transaction.
- Self-reconciling view: compute account balance directly from ledger entries to verify DB consistency.

### 6. Bulk Payroll Console
- Dispatch jobs with hundreds of employee disbursements.
- Real-time monitoring of job progress via **BullMQ** job status polling.
- Resumable job tracking on the UI.

### 7. Operations & Compliance Panel (Admin)
- **Service Health Monitoring:** Real-time UP/DOWN status and latency metrics for all 6 microservices.
- **Ledger Integrity Audit:** Run the cryptographic hash-chain verification from the dashboard to detect data tampering.
- **FX Provider Health:** Check if the external rate provider is operational to demonstrate failover traces.

---

## 🎨 Professional Design Elements

The UI was crafted with a **premium dark-mode aesthetic** to instill trust and clarity:
- **Glassmorphism:** Elegant card layouts with subtle blurs and gradients.
- **Micro-Animations:** Fluid transitions and hover effects to guide the user.
- **Responsive Layout:** Optimized for both desktop monitoring and field operations.
- **Interactive Dashboards:** Real-time polling for status-heavy tasks (Payroll, FX).
