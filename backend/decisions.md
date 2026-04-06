# Architectural Decisions

## 1. Microservices Architecture
The system is divided into focused microservices to ensure scalability and maintainability.
- **Account Service**: Manages user balances and account creation.
- **Transaction Service**: Core logic for domestic and international transfers.
- **Ledger Service**: Immutable record of all financial movements (Double-entry).
- **FX Service**: Real-time (simulated) exchange rate management and quote locking.
- **Payroll Service**: Asynchronous processing of bulk employee payouts using BullMQ.
- **Admin Service**: Centralized monitoring and metrics collection.

## 2. Double-Entry Ledgering
All transfers are recorded as balanced DEBIT/CREDIT entries to ensure financial consistency and auditing capabilities.

## 3. Idempotency
An idempotency middleware is used across all critical endpoints to prevent duplicate processing of the same request, especially important in financial transactions.

## 4. Dockerized Infrastructure
Each service and the necessary infrastructure (MongoDB, Redis, Nginx) are fully containerized for consistent development and deployment environments.
