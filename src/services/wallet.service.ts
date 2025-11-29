import { walletRepository } from '../repositories/wallet.repository';
import { kafkaProducer } from '../kafka/producer';
import {
  TopupRequest,
  DebitRequest,
  RefundRequest,
  BalanceResponse,
  TransactionResponse,
  PaginatedTransactionsResponse,
  ServiceResult,
  TransactionType,
  WalletEventType,
} from '../types';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';

export class WalletService {
  // Get wallet balance
  async getBalance(userId: string): Promise<ServiceResult<BalanceResponse>> {
    try {
      const account = await walletRepository.getOrCreateAccount(userId);
      
      return {
        success: true,
        data: {
          userId: account.user_id,
          balance: parseFloat(account.current_balance.toString()),
          currency: 'USD',
          updatedAt: account.updated_at,
        },
      };
    } catch (error) {
      const errorMessage = (error as Error).message;
      const errorStack = (error as Error).stack;
      logger.error('Failed to get balance', { 
        userId, 
        error: errorMessage,
        stack: errorStack 
      });
      return {
        success: false,
        error: {
          code: 'BALANCE_FETCH_FAILED',
          message: `Failed to retrieve wallet balance: ${errorMessage}`,
        },
      };
    }
  }

  // Top up wallet
  async topup(request: TopupRequest, idempotencyKey?: string): Promise<ServiceResult<TransactionResponse>> {
    try {
      // Validate amount
      if (request.amount <= 0) {
        return {
          success: false,
          error: {
            code: 'INVALID_AMOUNT',
            message: 'Top-up amount must be greater than zero',
          },
        };
      }

      const { account, transaction } = await walletRepository.topup(
        request.userId,
        request.amount,
        request.reference,
        request.description,
        idempotencyKey || uuidv4()
      );

      // Publish event to Kafka
      try {
        await kafkaProducer.publishTopupCompleted(
          request.userId,
          request.amount,
          transaction.id,
          parseFloat(account.current_balance.toString()),
          request.reference
        );
      } catch (kafkaError) {
        // Log but don't fail the operation if Kafka is unavailable
        logger.warn('Failed to publish topup event to Kafka', { 
          error: (kafkaError as Error).message 
        });
      }

      return {
        success: true,
        data: this.mapTransaction(transaction),
      };
    } catch (error) {
      logger.error('Topup failed', { 
        userId: request.userId, 
        amount: request.amount, 
        error: (error as Error).message 
      });
      return {
        success: false,
        error: {
          code: 'TOPUP_FAILED',
          message: 'Failed to process top-up',
        },
      };
    }
  }

  // Debit wallet
  async debit(request: DebitRequest, idempotencyKey?: string): Promise<ServiceResult<TransactionResponse>> {
    try {
      // Validate amount
      if (request.amount <= 0) {
        return {
          success: false,
          error: {
            code: 'INVALID_AMOUNT',
            message: 'Debit amount must be greater than zero',
          },
        };
      }

      const { account, transaction } = await walletRepository.debit(
        request.userId,
        request.amount,
        request.reference,
        request.description,
        idempotencyKey || uuidv4()
      );

      // Publish event to Kafka
      try {
        await kafkaProducer.publishWalletDebited(
          request.userId,
          request.amount,
          transaction.id,
          parseFloat(account.current_balance.toString()),
          request.reference
        );
      } catch (kafkaError) {
        logger.warn('Failed to publish debit event to Kafka', { 
          error: (kafkaError as Error).message 
        });
      }

      return {
        success: true,
        data: this.mapTransaction(transaction),
      };
    } catch (error) {
      const errorMessage = (error as Error).message;
      
      // Handle specific errors
      if (errorMessage === 'WALLET_NOT_FOUND') {
        // Try to publish failure event
        try {
          await kafkaProducer.publishDebitFailed(
            request.userId,
            request.amount,
            request.reference,
            { reason: 'WALLET_NOT_FOUND' }
          );
        } catch {
          // Ignore Kafka errors
        }

        return {
          success: false,
          error: {
            code: 'WALLET_NOT_FOUND',
            message: 'Wallet not found for the specified user',
          },
        };
      }

      if (errorMessage === 'INSUFFICIENT_BALANCE') {
        // Try to publish failure event
        try {
          await kafkaProducer.publishDebitFailed(
            request.userId,
            request.amount,
            request.reference,
            { reason: 'INSUFFICIENT_BALANCE' }
          );
        } catch {
          // Ignore Kafka errors
        }

        return {
          success: false,
          error: {
            code: 'INSUFFICIENT_BALANCE',
            message: 'Insufficient wallet balance for this transaction',
          },
        };
      }

      logger.error('Debit failed', { 
        userId: request.userId, 
        amount: request.amount, 
        error: errorMessage 
      });
      return {
        success: false,
        error: {
          code: 'DEBIT_FAILED',
          message: 'Failed to process debit',
        },
      };
    }
  }

  // Refund to wallet (used for compensation in Saga)
  async refund(request: RefundRequest, idempotencyKey?: string): Promise<ServiceResult<TransactionResponse>> {
    try {
      // Validate amount
      if (request.amount <= 0) {
        return {
          success: false,
          error: {
            code: 'INVALID_AMOUNT',
            message: 'Refund amount must be greater than zero',
          },
        };
      }

      const { account, transaction } = await walletRepository.refund(
        request.userId,
        request.amount,
        request.originalTransactionId,
        request.reference,
        request.description,
        idempotencyKey || uuidv4()
      );

      // Publish event to Kafka
      try {
        await kafkaProducer.publishWalletRefunded(
          request.userId,
          request.amount,
          transaction.id,
          parseFloat(account.current_balance.toString()),
          request.reference
        );
      } catch (kafkaError) {
        logger.warn('Failed to publish refund event to Kafka', { 
          error: (kafkaError as Error).message 
        });
      }

      return {
        success: true,
        data: this.mapTransaction(transaction),
      };
    } catch (error) {
      const errorMessage = (error as Error).message;

      if (errorMessage === 'WALLET_NOT_FOUND') {
        return {
          success: false,
          error: {
            code: 'WALLET_NOT_FOUND',
            message: 'Wallet not found for the specified user',
          },
        };
      }

      logger.error('Refund failed', { 
        userId: request.userId, 
        amount: request.amount, 
        error: errorMessage 
      });
      return {
        success: false,
        error: {
          code: 'REFUND_FAILED',
          message: 'Failed to process refund',
        },
      };
    }
  }

  // Get transaction history
  async getTransactions(
    userId: string,
    page: number = 1,
    limit: number = 20,
    type?: TransactionType
  ): Promise<ServiceResult<PaginatedTransactionsResponse>> {
    try {
      // Validate pagination
      if (page < 1) page = 1;
      if (limit < 1 || limit > 100) limit = 20;

      const { transactions, total } = await walletRepository.getTransactions(
        userId,
        page,
        limit,
        type
      );

      return {
        success: true,
        data: {
          transactions: transactions.map(this.mapTransaction),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
          },
        },
      };
    } catch (error) {
      logger.error('Failed to get transactions', { 
        userId, 
        error: (error as Error).message 
      });
      return {
        success: false,
        error: {
          code: 'TRANSACTIONS_FETCH_FAILED',
          message: 'Failed to retrieve transaction history',
        },
      };
    }
  }

  // Get single transaction
  async getTransaction(transactionId: string): Promise<ServiceResult<TransactionResponse>> {
    try {
      const transaction = await walletRepository.getTransaction(transactionId);

      if (!transaction) {
        return {
          success: false,
          error: {
            code: 'TRANSACTION_NOT_FOUND',
            message: 'Transaction not found',
          },
        };
      }

      return {
        success: true,
        data: this.mapTransaction(transaction),
      };
    } catch (error) {
      logger.error('Failed to get transaction', { 
        transactionId, 
        error: (error as Error).message 
      });
      return {
        success: false,
        error: {
          code: 'TRANSACTION_FETCH_FAILED',
          message: 'Failed to retrieve transaction',
        },
      };
    }
  }

  // Create wallet account (for new users)
  async createWallet(userId: string): Promise<ServiceResult<BalanceResponse>> {
    try {
      const account = await walletRepository.createAccount(userId);

      // Publish wallet created event
      try {
        await kafkaProducer.publishWalletEvent({
          eventType: WalletEventType.WALLET_CREATED,
          userId,
          amount: 0,
          transactionId: '',
          balance: 0,
        });
      } catch (kafkaError) {
        logger.warn('Failed to publish wallet created event', { 
          error: (kafkaError as Error).message 
        });
      }

      return {
        success: true,
        data: {
          userId: account.user_id,
          balance: parseFloat(account.current_balance.toString()),
          currency: 'USD',
          updatedAt: account.updated_at,
        },
      };
    } catch (error) {
      const errorMessage = (error as Error).message;

      // Check for duplicate key error
      if (errorMessage.includes('duplicate key') || errorMessage.includes('already exists')) {
        return {
          success: false,
          error: {
            code: 'WALLET_EXISTS',
            message: 'Wallet already exists for this user',
          },
        };
      }

      logger.error('Failed to create wallet', { userId, error: errorMessage });
      return {
        success: false,
        error: {
          code: 'WALLET_CREATION_FAILED',
          message: 'Failed to create wallet',
        },
      };
    }
  }

  // Helper to map database model to response
  private mapTransaction(transaction: any): TransactionResponse {
    return {
      id: transaction.id,
      userId: transaction.user_id,
      amount: parseFloat(transaction.amount.toString()),
      type: transaction.type as TransactionType,
      reference: transaction.reference,
      description: transaction.description,
      createdAt: transaction.created_at,
    };
  }
}

// Singleton instance
export const walletService = new WalletService();

