import { pool, query } from './connection';
import { logger } from '../utils/logger';

const migrations = [
  {
    name: '001_create_wallet_accounts',
    up: `
      CREATE TABLE IF NOT EXISTS wallet_accounts (
        user_id VARCHAR(255) PRIMARY KEY,
        current_balance DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
        currency VARCHAR(3) NOT NULL DEFAULT 'USD',
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_wallet_accounts_active ON wallet_accounts(is_active);
    `,
    down: `DROP TABLE IF EXISTS wallet_accounts;`,
  },
  {
    name: '002_create_wallet_transactions',
    up: `
      CREATE TABLE IF NOT EXISTS wallet_transactions (
        id VARCHAR(255) PRIMARY KEY,
        user_id VARCHAR(255) NOT NULL REFERENCES wallet_accounts(user_id),
        amount DECIMAL(15, 2) NOT NULL,
        type VARCHAR(20) NOT NULL CHECK (type IN ('TOPUP', 'DEBIT', 'REFUND')),
        reference VARCHAR(255),
        description TEXT,
        balance_after DECIMAL(15, 2) NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_id ON wallet_transactions(user_id);
      CREATE INDEX IF NOT EXISTS idx_wallet_transactions_type ON wallet_transactions(type);
      CREATE INDEX IF NOT EXISTS idx_wallet_transactions_reference ON wallet_transactions(reference);
      CREATE INDEX IF NOT EXISTS idx_wallet_transactions_created_at ON wallet_transactions(created_at DESC);
    `,
    down: `DROP TABLE IF EXISTS wallet_transactions;`,
  },
  {
    name: '003_create_migrations_table',
    up: `
      CREATE TABLE IF NOT EXISTS migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        executed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `,
    down: `DROP TABLE IF EXISTS migrations;`,
  },
  {
    name: '004_add_idempotency_key',
    up: `
      ALTER TABLE wallet_transactions 
      ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(255) UNIQUE;
      
      CREATE INDEX IF NOT EXISTS idx_wallet_transactions_idempotency 
      ON wallet_transactions(idempotency_key);
    `,
    down: `
      ALTER TABLE wallet_transactions DROP COLUMN IF EXISTS idempotency_key;
    `,
  },
];

async function ensureMigrationsTable(): Promise<void> {
  await query(`
    CREATE TABLE IF NOT EXISTS migrations (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      executed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

async function getExecutedMigrations(): Promise<string[]> {
  const result = await query<{ name: string }>('SELECT name FROM migrations ORDER BY id');
  return result.rows.map((row) => row.name);
}

async function runMigrations(): Promise<void> {
  logger.info('Starting database migrations...');

  await ensureMigrationsTable();
  const executed = await getExecutedMigrations();

  for (const migration of migrations) {
    if (executed.includes(migration.name)) {
      logger.debug(`Migration ${migration.name} already executed, skipping`);
      continue;
    }

    logger.info(`Running migration: ${migration.name}`);
    try {
      await query(migration.up);
      await query('INSERT INTO migrations (name) VALUES ($1)', [migration.name]);
      logger.info(`Migration ${migration.name} completed successfully`);
    } catch (error) {
      logger.error(`Migration ${migration.name} failed`, { error: (error as Error).message });
      throw error;
    }
  }

  logger.info('All migrations completed');
}

async function rollbackMigrations(): Promise<void> {
  logger.info('Rolling back all migrations...');

  const executed = await getExecutedMigrations();
  const reversedMigrations = [...migrations].reverse();

  for (const migration of reversedMigrations) {
    if (!executed.includes(migration.name)) {
      continue;
    }

    logger.info(`Rolling back migration: ${migration.name}`);
    try {
      await query(migration.down);
      await query('DELETE FROM migrations WHERE name = $1', [migration.name]);
      logger.info(`Rollback of ${migration.name} completed`);
    } catch (error) {
      logger.error(`Rollback of ${migration.name} failed`, { error: (error as Error).message });
      throw error;
    }
  }

  logger.info('All rollbacks completed');
}

// CLI execution - only run if explicitly called via CLI
// This prevents the pool from being closed when the module is imported
// To run migrations via CLI: ts-node src/database/migrate.ts [up|down]
if (process.argv[1] && process.argv[1].includes('migrate') && process.argv.length > 2) {
  const command = process.argv[2];

  (async () => {
    try {
      if (command === 'down') {
        await rollbackMigrations();
      } else {
        await runMigrations();
      }
    } catch (error) {
      logger.error('Migration error', { error: (error as Error).message });
      process.exit(1);
    } finally {
      // Only close pool when running as CLI script
      await pool.end();
    }
  })();
}

export { runMigrations, rollbackMigrations };

