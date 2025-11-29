import { WalletService } from '../services/wallet.service';
import { walletRepository } from '../repositories/wallet.repository';
import { TransactionType } from '../types';

// Mock the repository
jest.mock('../repositories/wallet.repository');

describe('WalletService', () => {
  let walletService: WalletService;

  beforeEach(() => {
    walletService = new WalletService();
    jest.clearAllMocks();
  });

  describe('getBalance', () => {
    it('should return balance for existing user', async () => {
      const mockAccount = {
        user_id: 'user-123',
        current_balance: 100.50,
        currency: 'USD',
        is_active: true,
        created_at: new Date(),
        updated_at: new Date(),
      };

      (walletRepository.getOrCreateAccount as jest.Mock).mockResolvedValue(mockAccount);

      const result = await walletService.getBalance('user-123');

      expect(result.success).toBe(true);
      expect(result.data?.userId).toBe('user-123');
      expect(result.data?.balance).toBe(100.50);
      expect(result.data?.currency).toBe('USD');
    });

    it('should handle errors gracefully', async () => {
      (walletRepository.getOrCreateAccount as jest.Mock).mockRejectedValue(
        new Error('Database error')
      );

      const result = await walletService.getBalance('user-123');

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('BALANCE_FETCH_FAILED');
    });
  });

  describe('topup', () => {
    it('should successfully top up wallet', async () => {
      const mockResult = {
        account: {
          user_id: 'user-123',
          current_balance: 150.00,
          updated_at: new Date(),
        },
        transaction: {
          id: 'tx-123',
          user_id: 'user-123',
          amount: 50.00,
          type: TransactionType.TOPUP,
          reference: 'ref-123',
          description: 'Top-up',
          created_at: new Date(),
        },
      };

      (walletRepository.topup as jest.Mock).mockResolvedValue(mockResult);

      const result = await walletService.topup({
        userId: 'user-123',
        amount: 50.00,
        reference: 'ref-123',
      });

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('tx-123');
      expect(result.data?.amount).toBe(50.00);
      expect(result.data?.type).toBe(TransactionType.TOPUP);
    });

    it('should reject invalid amount', async () => {
      const result = await walletService.topup({
        userId: 'user-123',
        amount: -10,
      });

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('INVALID_AMOUNT');
    });

    it('should reject zero amount', async () => {
      const result = await walletService.topup({
        userId: 'user-123',
        amount: 0,
      });

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('INVALID_AMOUNT');
    });
  });

  describe('debit', () => {
    it('should successfully debit wallet', async () => {
      const mockResult = {
        account: {
          user_id: 'user-123',
          current_balance: 75.00,
          updated_at: new Date(),
        },
        transaction: {
          id: 'tx-456',
          user_id: 'user-123',
          amount: 25.00,
          type: TransactionType.DEBIT,
          reference: 'booking-123',
          description: 'Ticket payment',
          created_at: new Date(),
        },
      };

      (walletRepository.debit as jest.Mock).mockResolvedValue(mockResult);

      const result = await walletService.debit({
        userId: 'user-123',
        amount: 25.00,
        reference: 'booking-123',
      });

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('tx-456');
      expect(result.data?.type).toBe(TransactionType.DEBIT);
    });

    it('should handle insufficient balance', async () => {
      (walletRepository.debit as jest.Mock).mockRejectedValue(
        new Error('INSUFFICIENT_BALANCE')
      );

      const result = await walletService.debit({
        userId: 'user-123',
        amount: 1000.00,
      });

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('INSUFFICIENT_BALANCE');
    });

    it('should handle wallet not found', async () => {
      (walletRepository.debit as jest.Mock).mockRejectedValue(
        new Error('WALLET_NOT_FOUND')
      );

      const result = await walletService.debit({
        userId: 'nonexistent-user',
        amount: 25.00,
      });

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('WALLET_NOT_FOUND');
    });
  });

  describe('refund', () => {
    it('should successfully refund to wallet', async () => {
      const mockResult = {
        account: {
          user_id: 'user-123',
          current_balance: 125.00,
          updated_at: new Date(),
        },
        transaction: {
          id: 'tx-789',
          user_id: 'user-123',
          amount: 25.00,
          type: TransactionType.REFUND,
          reference: 'tx-456',
          description: 'Refund for tx-456',
          created_at: new Date(),
        },
      };

      (walletRepository.refund as jest.Mock).mockResolvedValue(mockResult);

      const result = await walletService.refund({
        userId: 'user-123',
        amount: 25.00,
        originalTransactionId: 'tx-456',
      });

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('tx-789');
      expect(result.data?.type).toBe(TransactionType.REFUND);
    });
  });

  describe('getTransactions', () => {
    it('should return paginated transactions', async () => {
      const mockTransactions = [
        {
          id: 'tx-1',
          user_id: 'user-123',
          amount: 50.00,
          type: TransactionType.TOPUP,
          reference: null,
          description: 'Top-up',
          created_at: new Date(),
        },
        {
          id: 'tx-2',
          user_id: 'user-123',
          amount: 25.00,
          type: TransactionType.DEBIT,
          reference: 'booking-1',
          description: 'Ticket',
          created_at: new Date(),
        },
      ];

      (walletRepository.getTransactions as jest.Mock).mockResolvedValue({
        transactions: mockTransactions,
        total: 2,
      });

      const result = await walletService.getTransactions('user-123', 1, 10);

      expect(result.success).toBe(true);
      expect(result.data?.transactions).toHaveLength(2);
      expect(result.data?.pagination.total).toBe(2);
      expect(result.data?.pagination.page).toBe(1);
    });

    it('should filter by transaction type', async () => {
      (walletRepository.getTransactions as jest.Mock).mockResolvedValue({
        transactions: [],
        total: 0,
      });

      await walletService.getTransactions('user-123', 1, 10, TransactionType.DEBIT);

      expect(walletRepository.getTransactions).toHaveBeenCalledWith(
        'user-123',
        1,
        10,
        TransactionType.DEBIT
      );
    });
  });
});

