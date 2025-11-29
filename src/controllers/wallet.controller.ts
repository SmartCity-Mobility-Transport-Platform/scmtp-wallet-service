import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import { walletService } from '../services/wallet.service';
import { TransactionType } from '../types';
import { logger } from '../utils/logger';

export class WalletController {
  // GET /wallet/balance/:userId
  async getBalance(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.params;

      const result = await walletService.getBalance(userId);

      if (!result.success) {
        res.status(400).json({
          success: false,
          error: result.error,
        });
        return;
      }

      res.json({
        success: true,
        data: result.data,
      });
    } catch (error) {
      logger.error('Error in getBalance controller', { error: (error as Error).message });
      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred',
        },
      });
    }
  }

  // POST /wallet/topup
  async topup(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid request data',
            details: errors.array(),
          },
        });
        return;
      }

      const { userId, amount, reference, description } = req.body;
      const idempotencyKey = req.headers['idempotency-key'] as string | undefined;

      const result = await walletService.topup(
        { userId, amount, reference, description },
        idempotencyKey
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          error: result.error,
        });
        return;
      }

      res.status(201).json({
        success: true,
        data: result.data,
      });
    } catch (error) {
      logger.error('Error in topup controller', { error: (error as Error).message });
      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred',
        },
      });
    }
  }

  // POST /wallet/debit
  async debit(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid request data',
            details: errors.array(),
          },
        });
        return;
      }

      const { userId, amount, reference, description } = req.body;
      const idempotencyKey = req.headers['idempotency-key'] as string | undefined;

      const result = await walletService.debit(
        { userId, amount, reference, description },
        idempotencyKey
      );

      if (!result.success) {
        const statusCode = 
          result.error?.code === 'INSUFFICIENT_BALANCE' ? 402 :
          result.error?.code === 'WALLET_NOT_FOUND' ? 404 : 400;
        
        res.status(statusCode).json({
          success: false,
          error: result.error,
        });
        return;
      }

      res.status(201).json({
        success: true,
        data: result.data,
      });
    } catch (error) {
      logger.error('Error in debit controller', { error: (error as Error).message });
      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred',
        },
      });
    }
  }

  // POST /wallet/refund (credit back - for Saga compensation)
  async refund(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid request data',
            details: errors.array(),
          },
        });
        return;
      }

      const { userId, amount, originalTransactionId, reference, description } = req.body;
      const idempotencyKey = req.headers['idempotency-key'] as string | undefined;

      const result = await walletService.refund(
        { userId, amount, originalTransactionId, reference, description },
        idempotencyKey
      );

      if (!result.success) {
        const statusCode = result.error?.code === 'WALLET_NOT_FOUND' ? 404 : 400;
        
        res.status(statusCode).json({
          success: false,
          error: result.error,
        });
        return;
      }

      res.status(201).json({
        success: true,
        data: result.data,
      });
    } catch (error) {
      logger.error('Error in refund controller', { error: (error as Error).message });
      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred',
        },
      });
    }
  }

  // GET /wallet/transactions/:userId
  async getTransactions(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.params;
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const type = req.query.type as TransactionType | undefined;

      // Validate type if provided
      if (type && !Object.values(TransactionType).includes(type)) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_TYPE',
            message: `Invalid transaction type. Must be one of: ${Object.values(TransactionType).join(', ')}`,
          },
        });
        return;
      }

      const result = await walletService.getTransactions(userId, page, limit, type);

      if (!result.success) {
        res.status(400).json({
          success: false,
          error: result.error,
        });
        return;
      }

      res.json({
        success: true,
        data: result.data,
      });
    } catch (error) {
      logger.error('Error in getTransactions controller', { error: (error as Error).message });
      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred',
        },
      });
    }
  }

  // GET /wallet/transactions/detail/:transactionId
  async getTransaction(req: Request, res: Response): Promise<void> {
    try {
      const { transactionId } = req.params;

      const result = await walletService.getTransaction(transactionId);

      if (!result.success) {
        const statusCode = result.error?.code === 'TRANSACTION_NOT_FOUND' ? 404 : 400;
        
        res.status(statusCode).json({
          success: false,
          error: result.error,
        });
        return;
      }

      res.json({
        success: true,
        data: result.data,
      });
    } catch (error) {
      logger.error('Error in getTransaction controller', { error: (error as Error).message });
      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred',
        },
      });
    }
  }

  // POST /wallet/create
  async createWallet(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid request data',
            details: errors.array(),
          },
        });
        return;
      }

      const { userId } = req.body;

      const result = await walletService.createWallet(userId);

      if (!result.success) {
        const statusCode = result.error?.code === 'WALLET_EXISTS' ? 409 : 400;
        
        res.status(statusCode).json({
          success: false,
          error: result.error,
        });
        return;
      }

      res.status(201).json({
        success: true,
        data: result.data,
      });
    } catch (error) {
      logger.error('Error in createWallet controller', { error: (error as Error).message });
      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred',
        },
      });
    }
  }
}

// Singleton instance
export const walletController = new WalletController();

