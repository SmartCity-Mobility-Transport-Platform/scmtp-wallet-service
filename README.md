# SCMTP Wallet Service

A RESTful microservice for managing user wallets and transaction ledgers in the Smart City Mass Transit Platform (SCMTP).

## Features

- **Wallet Management**: Create wallets, check balances, top-up, debit, and refund operations
- **Ledger-style Transactions**: Immutable transaction records with full audit trail
- **Idempotency Support**: Prevent duplicate transactions with idempotency keys
- **Kafka Integration**: Event publishing for wallet events (debits, credits, refunds)
- **PostgreSQL**: Persistent storage with ACID compliance
- **Saga Support**: Compensation endpoints for distributed transaction rollbacks

## Tech Stack

- **Runtime**: Node.js 20+ with TypeScript
- **Framework**: Express.js
- **Database**: PostgreSQL 15
- **Message Broker**: Apache Kafka
- **Containerization**: Docker & Kubernetes

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/wallet/balance/:userId` | Get wallet balance |
| POST | `/wallet/topup` | Add funds to wallet |
| POST | `/wallet/debit` | Deduct funds from wallet |
| POST | `/wallet/refund` | Credit funds back (Saga compensation) |
| POST | `/wallet/credit` | Alias for refund |
| GET | `/wallet/transactions/:userId` | Get transaction history |
| GET | `/wallet/transactions/detail/:transactionId` | Get single transaction |
| POST | `/wallet/create` | Create new wallet |
| GET | `/health` | Basic health check |
| GET | `/health/ready` | Kubernetes readiness probe |
| GET | `/health/live` | Kubernetes liveness probe |

## Quick Start

### Prerequisites

- Node.js 20+
- Docker & Docker Compose
- PostgreSQL 15 (or use Docker)
- Kafka (or use Docker)

### Local Development

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd scmtp-wallet-service
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   
   Create a `.env` file in the project root:
   ```env
   NODE_ENV=development
   PORT=3004
   
   # Database
   DB_HOST=localhost
   DB_PORT=5432
   DB_NAME=wallet_service_db
   DB_USER=postgres
   DB_PASSWORD=postgres
   
   # Kafka
   KAFKA_BROKERS=localhost:9092
   KAFKA_CLIENT_ID=wallet-service
   
   # Logging
   LOG_LEVEL=debug
   ```

4. **Start dependencies with Docker Compose**
   ```bash
   docker-compose up -d postgres kafka zookeeper
   ```

5. **Run database migrations**
   ```bash
   npm run migrate
   ```

6. **Start the development server**
   ```bash
   npm run dev
   ```

   The service will be available at `http://localhost:3004`

### Using Docker Compose (Full Stack)

```bash
# Start all services
docker-compose up -d

# View logs
docker-compose logs -f wallet-service

# Stop all services
docker-compose down
```

## API Usage Examples

### Create Wallet
```bash
curl -X POST http://localhost:3004/wallet/create \
  -H "Content-Type: application/json" \
  -d '{"userId": "user-123"}'
```

### Top Up Wallet
```bash
curl -X POST http://localhost:3004/wallet/topup \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: unique-key-123" \
  -d '{
    "userId": "user-123",
    "amount": 100.00,
    "reference": "payment-ref-001",
    "description": "Credit card top-up"
  }'
```

### Debit Wallet
```bash
curl -X POST http://localhost:3004/wallet/debit \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: unique-key-456" \
  -d '{
    "userId": "user-123",
    "amount": 25.50,
    "reference": "ticket-booking-001",
    "description": "Bus ticket payment"
  }'
```

### Check Balance
```bash
curl http://localhost:3004/wallet/balance/user-123
```

### Get Transactions
```bash
curl "http://localhost:3004/wallet/transactions/user-123?page=1&limit=10&type=DEBIT"
```

### Refund (Saga Compensation)
```bash
curl -X POST http://localhost:3004/wallet/refund \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "user-123",
    "amount": 25.50,
    "originalTransactionId": "tx-123",
    "reference": "saga-compensation-001",
    "description": "Payment refund"
  }'
```

## Kafka Events

The service publishes the following events to the `wallet-events` topic:

| Event Type | Description |
|------------|-------------|
| `WALLET_CREATED` | New wallet created |
| `WALLET_TOPUP_COMPLETED` | Wallet topped up |
| `WALLET_DEBITED` | Funds deducted |
| `WALLET_REFUNDED` | Funds credited back |
| `WALLET_DEBIT_FAILED` | Debit operation failed |

### Event Payload Example
```json
{
  "eventId": "uuid",
  "eventType": "WALLET_DEBITED",
  "userId": "user-123",
  "amount": 25.50,
  "transactionId": "tx-uuid",
  "balance": 74.50,
  "reference": "booking-123",
  "timestamp": "2024-01-15T10:30:00.000Z"
}
```

## Database Schema

### wallet_accounts
| Column | Type | Description |
|--------|------|-------------|
| user_id | VARCHAR(255) | Primary key, user identifier |
| current_balance | DECIMAL(15,2) | Current wallet balance |
| currency | VARCHAR(3) | Currency code (default: USD) |
| is_active | BOOLEAN | Account status |
| created_at | TIMESTAMP | Creation timestamp |
| updated_at | TIMESTAMP | Last update timestamp |

### wallet_transactions
| Column | Type | Description |
|--------|------|-------------|
| id | VARCHAR(255) | Transaction ID |
| user_id | VARCHAR(255) | Foreign key to wallet_accounts |
| amount | DECIMAL(15,2) | Transaction amount |
| type | VARCHAR(20) | TOPUP, DEBIT, or REFUND |
| reference | VARCHAR(255) | External reference |
| description | TEXT | Transaction description |
| balance_after | DECIMAL(15,2) | Balance after transaction |
| idempotency_key | VARCHAR(255) | Unique key for idempotency |
| created_at | TIMESTAMP | Transaction timestamp |

## Kubernetes Deployment

### Deploy to Minikube

1. **Start Minikube**
   ```bash
   minikube start
   ```

2. **Build and load Docker image**
   ```bash
   eval $(minikube docker-env)
   docker build -t scmtp/wallet-service:latest .
   ```

3. **Apply Kubernetes manifests**
   ```bash
   kubectl apply -f k8s/namespace.yaml
   kubectl apply -f k8s/configmap.yaml
   kubectl apply -f k8s/secret.yaml
   kubectl apply -f k8s/service.yaml
   kubectl apply -f k8s/deployment.yaml
   kubectl apply -f k8s/ingress.yaml
   kubectl apply -f k8s/hpa.yaml
   ```

4. **Check deployment status**
   ```bash
   kubectl get pods -n scmtp
   kubectl get svc -n scmtp
   ```

5. **Access the service**
   ```bash
   minikube service wallet-service -n scmtp
   ```

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Compile TypeScript to JavaScript |
| `npm start` | Start production server |
| `npm run migrate` | Run database migrations |
| `npm run migrate:down` | Rollback all migrations |
| `npm run seed` | Seed database with test data |
| `npm test` | Run tests with coverage |
| `npm run lint` | Run ESLint |

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `NODE_ENV` | Environment (development/production) | development |
| `PORT` | Server port | 3004 |
| `DB_HOST` | PostgreSQL host | localhost |
| `DB_PORT` | PostgreSQL port | 5432 |
| `DB_NAME` | Database name | wallet_service_db |
| `DB_USER` | Database user | postgres |
| `DB_PASSWORD` | Database password | postgres |
| `KAFKA_BROKERS` | Kafka broker addresses | localhost:9092 |
| `KAFKA_CLIENT_ID` | Kafka client identifier | wallet-service |
| `LOG_LEVEL` | Logging level | info |

## Integration with Payment Service (Saga)

The wallet service participates in the payment Saga orchestrated by `scmtp-payment-service`:

1. **Debit**: Payment service calls `POST /wallet/debit` to reserve funds
2. **Compensation**: If downstream steps fail, payment service calls `POST /wallet/refund` to credit funds back

All operations support idempotency keys to ensure exactly-once semantics.

## Contributing

1. Create a feature branch
2. Make your changes
3. Run tests: `npm test`
4. Submit a pull request

## License

MIT

