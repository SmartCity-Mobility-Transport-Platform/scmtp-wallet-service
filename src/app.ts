import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import { config } from './config';
import { walletRoutes } from './routes/wallet.routes';
import { healthRoutes } from './routes/health.routes';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { logger } from './utils/logger';

// Create Express app
const app: Application = express();

// Security middleware
app.use(helmet());

// CORS configuration
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
}));

// Compression
app.use(compression());

// Body parsing
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// Request logging
if (config.nodeEnv !== 'test') {
  app.use(morgan('combined', {
    stream: {
      write: (message: string) => logger.info(message.trim()),
    },
  }));
}

// Request ID middleware
app.use((req, res, next) => {
  const requestId = req.headers['x-request-id'] as string || 
                    `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  req.headers['x-request-id'] = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
});

// Routes
app.use('/health', healthRoutes);
app.use('/wallet', walletRoutes);

// API info route
app.get('/', (req, res) => {
  res.json({
    service: config.serviceName,
    version: '1.0.0',
    description: 'Wallet and Ledger microservice for SCMTP',
    endpoints: {
      health: '/health',
      wallet: '/wallet',
    },
    documentation: '/api-docs',
  });
});

// API versioned routes (optional)
app.use('/api/v1/wallet', walletRoutes);

// 404 handler
app.use(notFoundHandler);

// Error handler
app.use(errorHandler);

export { app };

