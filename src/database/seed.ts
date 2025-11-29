import { pool, query } from './connection';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';

const testUsers = [
  { userId: 'user-001', initialBalance: 100.00 },
  { userId: 'user-002', initialBalance: 250.00 },
  { userId: 'user-003', initialBalance: 50.00 },
  { userId: 'test-user', initialBalance: 500.00 },
];

async function seed(): Promise<void> {
  logger.info('Starting database seeding...');

  try {
    for (const user of testUsers) {
      // Check if user already exists
      const existing = await query(
        'SELECT user_id FROM wallet_accounts WHERE user_id = $1',
        [user.userId]
      );

      if (existing.rows.length > 0) {
        logger.info(`User ${user.userId} already exists, skipping`);
        continue;
      }

      // Create wallet account
      await query(
        `INSERT INTO wallet_accounts (user_id, current_balance) 
         VALUES ($1, $2)`,
        [user.userId, user.initialBalance]
      );

      // Create initial top-up transaction
      const transactionId = uuidv4();
      await query(
        `INSERT INTO wallet_transactions 
         (id, user_id, amount, type, balance_after, reference, description)
         VALUES ($1, $2, $3, 'TOPUP', $4, $5, $6)`,
        [
          transactionId,
          user.userId,
          user.initialBalance,
          user.initialBalance,
          'SEED-' + user.userId,
          'Initial seed balance',
        ]
      );

      logger.info(`Created wallet for ${user.userId} with balance $${user.initialBalance}`);
    }

    // Add some sample transactions for test-user
    const sampleTransactions = [
      { amount: 25.00, type: 'DEBIT', description: 'Bus ticket - Route A' },
      { amount: 15.50, type: 'DEBIT', description: 'Bus ticket - Route B' },
      { amount: 50.00, type: 'TOPUP', description: 'Card top-up' },
      { amount: 10.00, type: 'DEBIT', description: 'Bus ticket - Route C' },
    ];

    // Get current balance for test-user
    const testUserResult = await query<{ current_balance: number }>(
      'SELECT current_balance FROM wallet_accounts WHERE user_id = $1',
      ['test-user']
    );

    if (testUserResult.rows.length > 0) {
      let balance = parseFloat(testUserResult.rows[0].current_balance.toString());

      for (const tx of sampleTransactions) {
        if (tx.type === 'DEBIT') {
          balance -= tx.amount;
        } else {
          balance += tx.amount;
        }

        const txId = uuidv4();
        await query(
          `INSERT INTO wallet_transactions 
           (id, user_id, amount, type, balance_after, reference, description)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT DO NOTHING`,
          [
            txId,
            'test-user',
            tx.amount,
            tx.type,
            balance,
            'SAMPLE-' + txId.substring(0, 8),
            tx.description,
          ]
        );
      }

      // Update final balance
      await query(
        'UPDATE wallet_accounts SET current_balance = $1 WHERE user_id = $2',
        [balance, 'test-user']
      );

      logger.info(`Added sample transactions for test-user, final balance: $${balance}`);
    }

    logger.info('Database seeding completed successfully');
  } catch (error) {
    logger.error('Seeding error', { error: (error as Error).message });
    throw error;
  }
}

// CLI execution
(async () => {
  try {
    await seed();
  } catch (error) {
    logger.error('Seed script failed', { error: (error as Error).message });
    process.exit(1);
  } finally {
    await pool.end();
  }
})();

export { seed };

