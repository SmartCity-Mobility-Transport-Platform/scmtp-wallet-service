import { Router } from 'express';
import { body, param } from 'express-validator';
import { walletController } from '../controllers/wallet.controller';

const router = Router();

// Validation middleware
const userIdParamValidation = [
  param('userId')
    .notEmpty()
    .withMessage('User ID is required')
    .isString()
    .withMessage('User ID must be a string'),
];

const topupValidation = [
  body('userId')
    .notEmpty()
    .withMessage('User ID is required')
    .isString()
    .withMessage('User ID must be a string'),
  body('amount')
    .notEmpty()
    .withMessage('Amount is required')
    .isFloat({ min: 0.01 })
    .withMessage('Amount must be a positive number'),
  body('reference')
    .optional()
    .isString()
    .withMessage('Reference must be a string'),
  body('description')
    .optional()
    .isString()
    .withMessage('Description must be a string'),
];

const debitValidation = [
  body('userId')
    .notEmpty()
    .withMessage('User ID is required')
    .isString()
    .withMessage('User ID must be a string'),
  body('amount')
    .notEmpty()
    .withMessage('Amount is required')
    .isFloat({ min: 0.01 })
    .withMessage('Amount must be a positive number'),
  body('reference')
    .optional()
    .isString()
    .withMessage('Reference must be a string'),
  body('description')
    .optional()
    .isString()
    .withMessage('Description must be a string'),
];

const refundValidation = [
  body('userId')
    .notEmpty()
    .withMessage('User ID is required')
    .isString()
    .withMessage('User ID must be a string'),
  body('amount')
    .notEmpty()
    .withMessage('Amount is required')
    .isFloat({ min: 0.01 })
    .withMessage('Amount must be a positive number'),
  body('originalTransactionId')
    .notEmpty()
    .withMessage('Original transaction ID is required')
    .isString()
    .withMessage('Original transaction ID must be a string'),
  body('reference')
    .optional()
    .isString()
    .withMessage('Reference must be a string'),
  body('description')
    .optional()
    .isString()
    .withMessage('Description must be a string'),
];

const createWalletValidation = [
  body('userId')
    .notEmpty()
    .withMessage('User ID is required')
    .isString()
    .withMessage('User ID must be a string'),
];

const transactionIdParamValidation = [
  param('transactionId')
    .notEmpty()
    .withMessage('Transaction ID is required')
    .isString()
    .withMessage('Transaction ID must be a string'),
];

// Routes

/**
 * @route   GET /wallet/balance/:userId
 * @desc    Get wallet balance for a user
 * @access  Private (should be protected in production)
 */
router.get(
  '/balance/:userId',
  userIdParamValidation,
  walletController.getBalance.bind(walletController)
);

/**
 * @route   POST /wallet/topup
 * @desc    Add funds to wallet
 * @access  Private
 * @body    { userId: string, amount: number, reference?: string, description?: string }
 * @header  Idempotency-Key: optional UUID for idempotent requests
 */
router.post(
  '/topup',
  topupValidation,
  walletController.topup.bind(walletController)
);

/**
 * @route   POST /wallet/debit
 * @desc    Deduct funds from wallet (used by payment-service)
 * @access  Private
 * @body    { userId: string, amount: number, reference?: string, description?: string }
 * @header  Idempotency-Key: optional UUID for idempotent requests
 */
router.post(
  '/debit',
  debitValidation,
  walletController.debit.bind(walletController)
);

/**
 * @route   POST /wallet/refund
 * @desc    Credit funds back to wallet (for Saga compensation)
 * @access  Private
 * @body    { userId: string, amount: number, originalTransactionId: string, reference?: string, description?: string }
 * @header  Idempotency-Key: optional UUID for idempotent requests
 */
router.post(
  '/refund',
  refundValidation,
  walletController.refund.bind(walletController)
);

/**
 * @route   POST /wallet/credit
 * @desc    Alias for refund - Credit funds to wallet
 * @access  Private
 */
router.post(
  '/credit',
  refundValidation,
  walletController.refund.bind(walletController)
);

/**
 * @route   GET /wallet/transactions/:userId
 * @desc    Get transaction history for a user
 * @access  Private
 * @query   page: number (default: 1), limit: number (default: 20), type: TOPUP|DEBIT|REFUND
 */
router.get(
  '/transactions/:userId',
  userIdParamValidation,
  walletController.getTransactions.bind(walletController)
);

/**
 * @route   GET /wallet/transactions/detail/:transactionId
 * @desc    Get a specific transaction by ID
 * @access  Private
 */
router.get(
  '/transactions/detail/:transactionId',
  transactionIdParamValidation,
  walletController.getTransaction.bind(walletController)
);

/**
 * @route   POST /wallet/create
 * @desc    Create a new wallet for a user
 * @access  Private
 * @body    { userId: string }
 */
router.post(
  '/create',
  createWalletValidation,
  walletController.createWallet.bind(walletController)
);

export { router as walletRoutes };

