// Wallet Transaction Types
export enum TransactionType {
  TOPUP = 'TOPUP',
  DEBIT = 'DEBIT',
  REFUND = 'REFUND',
}

// Wallet Account Interface
export interface WalletAccount {
  user_id: string;
  current_balance: number;
  created_at: Date;
  updated_at: Date;
}

// Wallet Transaction Interface
export interface WalletTransaction {
  id: string;
  user_id: string;
  amount: number;
  type: TransactionType;
  reference: string | null;
  description: string | null;
  created_at: Date;
}

// API Request/Response Types
export interface TopupRequest {
  userId: string;
  amount: number;
  reference?: string;
  description?: string;
}

export interface DebitRequest {
  userId: string;
  amount: number;
  reference?: string;
  description?: string;
}

export interface RefundRequest {
  userId: string;
  amount: number;
  originalTransactionId: string;
  reference?: string;
  description?: string;
}

export interface BalanceResponse {
  userId: string;
  balance: number;
  currency: string;
  updatedAt: Date;
}

export interface TransactionResponse {
  id: string;
  userId: string;
  amount: number;
  type: TransactionType;
  reference: string | null;
  description: string | null;
  createdAt: Date;
}

export interface PaginatedTransactionsResponse {
  transactions: TransactionResponse[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// Kafka Event Types
export enum WalletEventType {
  WALLET_CREATED = 'WALLET_CREATED',
  WALLET_TOPUP_COMPLETED = 'WALLET_TOPUP_COMPLETED',
  WALLET_DEBITED = 'WALLET_DEBITED',
  WALLET_REFUNDED = 'WALLET_REFUNDED',
  WALLET_DEBIT_FAILED = 'WALLET_DEBIT_FAILED',
}

export interface WalletEvent {
  eventId: string;
  eventType: WalletEventType;
  userId: string;
  amount: number;
  transactionId: string;
  reference?: string;
  balance: number;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}

// Error Types
export interface ApiError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

// Service Result Type
export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: ApiError;
}

