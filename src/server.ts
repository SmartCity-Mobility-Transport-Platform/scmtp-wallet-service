import { app } from './app';
import { config } from './config';
import { logger } from './utils/logger';
import { closePool, checkConnection } from './database/connection';
import { kafkaProducer } from './kafka/producer';
import { runMigrations } from './database/migrate';

// Track server state
let isShuttingDown = false;

async function startServer(): Promise<void> {
  try {
    logger.info('Starting wallet service...', { 
      nodeEnv: config.nodeEnv,
      port: config.port,
    });

    // Check database connection
    logger.info('Checking database connection...');
    const dbConnected = await checkConnection();
    if (!dbConnected) {
      throw new Error('Failed to connect to database');
    }
    logger.info('Database connection established');

    // Run migrations (in development/staging)
    if (config.nodeEnv !== 'production') {
      logger.info('Running database migrations...');
      try {
        await runMigrations();
        logger.info('Database migrations completed');
      } catch (migrationError) {
        logger.error('Migration failed', { error: (migrationError as Error).message });
        // Don't fail startup if migrations fail - might be because tables already exist
        // In production, run migrations as a separate job before deployment
      }
    }

    // Connect to Kafka
    logger.info('Connecting to Kafka...');
    try {
      await kafkaProducer.connect();
    } catch (kafkaError) {
      logger.warn('Kafka connection failed, continuing without event publishing', {
        error: (kafkaError as Error).message,
      });
      // Don't throw - allow service to run without Kafka in dev mode
    }

    // Start HTTP server
    const server = app.listen(config.port, () => {
      logger.info(`Wallet service started successfully`, {
        port: config.port,
        nodeEnv: config.nodeEnv,
        pid: process.pid,
      });
    });

    // Configure server timeouts
    server.keepAliveTimeout = 65000; // > ALB idle timeout
    server.headersTimeout = 66000;

    // Graceful shutdown handlers
    const gracefulShutdown = async (signal: string): Promise<void> => {
      if (isShuttingDown) {
        logger.info('Shutdown already in progress, ignoring signal');
        return;
      }

      isShuttingDown = true;
      logger.info(`Received ${signal}, starting graceful shutdown...`);

      // Stop accepting new connections
      server.close(async () => {
        logger.info('HTTP server closed');

        try {
          // Disconnect from Kafka
          await kafkaProducer.disconnect();
          logger.info('Kafka producer disconnected');

          // Close database connections
          await closePool();
          logger.info('Database connections closed');

          logger.info('Graceful shutdown completed');
          process.exit(0);
        } catch (error) {
          logger.error('Error during shutdown', { error: (error as Error).message });
          process.exit(1);
        }
      });

      // Force shutdown after timeout
      setTimeout(() => {
        logger.error('Forced shutdown due to timeout');
        process.exit(1);
      }, 30000);
    };

    // Handle shutdown signals
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // Handle uncaught exceptions
    process.on('uncaughtException', (error: Error) => {
      logger.error('Uncaught exception', { 
        error: error.message, 
        stack: error.stack 
      });
      gracefulShutdown('uncaughtException');
    });

    // Handle unhandled promise rejections
    process.on('unhandledRejection', (reason: unknown) => {
      logger.error('Unhandled rejection', { 
        reason: reason instanceof Error ? reason.message : String(reason) 
      });
      gracefulShutdown('unhandledRejection');
    });

  } catch (error) {
    logger.error('Failed to start server', { 
      error: (error as Error).message,
      stack: (error as Error).stack,
    });
    process.exit(1);
  }
}

// Start the server
startServer();

