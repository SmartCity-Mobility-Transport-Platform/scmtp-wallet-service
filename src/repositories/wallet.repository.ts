import { PoolClient } from 'pg';
import { query, withTransaction } from '../database/connection';
import { WalletAccount, WalletTransaction, TransactionType } from '../types';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';

export class WalletRepository {
  // Get wallet account by user ID
  async getAccount(userId: string): Promise<WalletAccount | null> {
    const result = await query<WalletAccount>(
      'SELECT * FROM wallet_accounts WHERE user_id = $1',
      [userId]
    );
    return result.rows[0] || null;
  }

  // Create a new wallet account
  async createAccount(userId: string, initialBalance: number = 0): Promise<WalletAccount> {
    const result = await query<WalletAccount>(
      `INSERT INTO wallet_accounts (user_id, current_balance) 
       VALUES ($1, $2) 
       RETURNING *`,
      [userId, initialBalance]
    );
    logger.info('Wallet account created', { userId });
    return result.rows[0];
  }

  // Get or create wallet account
  async getOrCreateAccount(userId: string): Promise<WalletAccount> {
    let account = await this.getAccount(userId);
    if (!account) {
      account = await this.createAccount(userId);
    }
    return account;
  }

  // Update account balance (internal use with transaction)
  private async updateBalanceWithClient(
    client: PoolClient,
    userId: string,
    newBalance: number
  ): Promise<WalletAccount> {
    const result = await client.query<WalletAccount>(
      `UPDATE wallet_accounts 
       SET current_balance = $1, updated_at = CURRENT_TIMESTAMP 
       WHERE user_id = $2 
       RETURNING *`,
      [newBalance, userId]
    );
    return result.rows[0];
  }

  // Create transaction record (internal use with transaction)
  private async createTransactionWithClient(
    client: PoolClient,
    userId: string,
    amount: number,
    type: TransactionType,
    balanceAfter: number,
    reference?: string,
    description?: string,
    idempotencyKey?: string
  ): Promise<WalletTransaction> {
    const id = uuidv4();
    const result = await client.query<WalletTransaction>(
      `INSERT INTO wallet_transactions 
       (id, user_id, amount, type, balance_after, reference, description, idempotency_key) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) 
       RETURNING *`,
      [id, userId, amount, type, balanceAfter, reference, description, idempotencyKey]
    );
    return result.rows[0];
  }

  // Check for existing transaction by idempotency key
  async getTransactionByIdempotencyKey(key: string): Promise<WalletTransaction | null> {
    const result = await query<WalletTransaction>(
      'SELECT * FROM wallet_transactions WHERE idempotency_key = $1',
      [key]
    );
    return result.rows[0] || null;
  }

  // Top up wallet (atomic operation)
  async topup(
    userId: string,
    amount: number,
    reference?: string,
    description?: string,
    idempotencyKey?: string
  ): Promise<{ account: WalletAccount; transaction: WalletTransaction }> {
    // Check idempotency
    if (idempotencyKey) {
      const existing = await this.getTransactionByIdempotencyKey(idempotencyKey);
      if (existing) {
        const account = await this.getAccount(userId);
        logger.info('Idempotent topup request, returning existing transaction', { 
          transactionId: existing.id 
        });
        return { account: account!, transaction: existing };
      }
    }

    return withTransaction(async (client) => {
      // Lock the account row for update
      const lockResult = await client.query<WalletAccount>(
        'SELECT * FROM wallet_accounts WHERE user_id = $1 FOR UPDATE',
        [userId]
      );

      let account = lockResult.rows[0];
      
      // Create account if doesn't exist
      if (!account) {
        const createResult = await client.query<WalletAccount>(
          `INSERT INTO wallet_accounts (user_id, current_balance) 
           VALUES ($1, 0) 
           RETURNING *`,
          [userId]
        );
        account = createResult.rows[0];
      }

      const currentBalance = parseFloat(account.current_balance.toString());
      const newBalance = currentBalance + amount;

      // Update balance
      account = await this.updateBalanceWithClient(client, userId, newBalance);

      // Create transaction record
      const transaction = await this.createTransactionWithClient(
        client,
        userId,
        amount,
        TransactionType.TOPUP,
        newBalance,
        reference,
        description || 'Wallet top-up',
        idempotencyKey
      );

      logger.info('Wallet topped up', { 
        userId, 
        amount, 
        newBalance,
        transactionId: transaction.id 
      });

      return { account, transaction };
    });
  }

  // Debit wallet (atomic operation)
  async debit(
    userId: string,
    amount: number,
    reference?: string,
    description?: string,
    idempotencyKey?: string
  ): Promise<{ account: WalletAccount; transaction: WalletTransaction }> {
    // Check idempotency
    if (idempotencyKey) {
      const existing = await this.getTransactionByIdempotencyKey(idempotencyKey);
      if (existing) {
        const account = await this.getAccount(userId);
        logger.info('Idempotent debit request, returning existing transaction', { 
          transactionId: existing.id 
        });
        return { account: account!, transaction: existing };
      }
    }

    return withTransaction(async (client) => {
      // Lock the account row for update
      const lockResult = await client.query<WalletAccount>(
        'SELECT * FROM wallet_accounts WHERE user_id = $1 FOR UPDATE',
        [userId]
      );

      const account = lockResult.rows[0];

      if (!account) {
        throw new Error('WALLET_NOT_FOUND');
      }

      const currentBalance = parseFloat(account.current_balance.toString());

      if (currentBalance < amount) {
        throw new Error('INSUFFICIENT_BALANCE');
      }

      const newBalance = currentBalance - amount;

      // Update balance
      const updatedAccount = await this.updateBalanceWithClient(client, userId, newBalance);

      // Create transaction record
      const transaction = await this.createTransactionWithClient(
        client,
        userId,
        amount,
        TransactionType.DEBIT,
        newBalance,
        reference,
        description || 'Wallet debit',
        idempotencyKey
      );

      logger.info('Wallet debited', { 
        userId, 
        amount, 
        newBalance,
        transactionId: transaction.id 
      });

      return { account: updatedAccount, transaction };
    });
  }

  // Refund to wallet (atomic operation)
  async refund(
    userId: string,
    amount: number,
    originalTransactionId: string,
    reference?: string,
    description?: string,
    idempotencyKey?: string
  ): Promise<{ account: WalletAccount; transaction: WalletTransaction }> {
    // Check idempotency
    if (idempotencyKey) {
      const existing = await this.getTransactionByIdempotencyKey(idempotencyKey);
      if (existing) {
        const account = await this.getAccount(userId);
        logger.info('Idempotent refund request, returning existing transaction', { 
          transactionId: existing.id 
        });
        return { account: account!, transaction: existing };
      }
    }

    return withTransaction(async (client) => {
      // Lock the account row for update
      const lockResult = await client.query<WalletAccount>(
        'SELECT * FROM wallet_accounts WHERE user_id = $1 FOR UPDATE',
        [userId]
      );

      const account = lockResult.rows[0];

      if (!account) {
        throw new Error('WALLET_NOT_FOUND');
      }

      const currentBalance = parseFloat(account.current_balance.toString());
      const newBalance = currentBalance + amount;

      // Update balance
      const updatedAccount = await this.updateBalanceWithClient(client, userId, newBalance);

      // Create transaction record
      const transaction = await this.createTransactionWithClient(
        client,
        userId,
        amount,
        TransactionType.REFUND,
        newBalance,
        reference || originalTransactionId,
        description || `Refund for transaction ${originalTransactionId}`,
        idempotencyKey
      );

      logger.info('Wallet refunded', { 
        userId, 
        amount, 
        newBalance,
        originalTransactionId,
        transactionId: transaction.id 
      });

      return { account: updatedAccount, transaction };
    });
  }

  // Get transaction by ID
  async getTransaction(transactionId: string): Promise<WalletTransaction | null> {
    const result = await query<WalletTransaction>(
      'SELECT * FROM wallet_transactions WHERE id = $1',
      [transactionId]
    );
    return result.rows[0] || null;
  }

  // Get transactions for a user with pagination
  async getTransactions(
    userId: string,
    page: number = 1,
    limit: number = 20,
    type?: TransactionType
  ): Promise<{ transactions: WalletTransaction[]; total: number }> {
    const offset = (page - 1) * limit;

    let countQuery = 'SELECT COUNT(*) FROM wallet_transactions WHERE user_id = $1';
    let selectQuery = `
      SELECT * FROM wallet_transactions 
      WHERE user_id = $1
    `;
    const params: unknown[] = [userId];

    if (type) {
      countQuery += ' AND type = $2';
      selectQuery += ' AND type = $2';
      params.push(type);
    }

    selectQuery += ` ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;

    const [countResult, transactionsResult] = await Promise.all([
      query<{ count: string }>(countQuery, params),
      query<WalletTransaction>(selectQuery, [...params, limit, offset]),
    ]);

    return {
      transactions: transactionsResult.rows,
      total: parseInt(countResult.rows[0].count, 10),
    };
  }
}

// Singleton instance
export const walletRepository = new WalletRepository();

