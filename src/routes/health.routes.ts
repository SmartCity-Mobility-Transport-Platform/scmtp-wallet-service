import { Router, Request, Response } from 'express';
import { checkConnection } from '../database/connection';
import { kafkaProducer } from '../kafka/producer';
import { config } from '../config';

const router = Router();

interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  service: string;
  version: string;
  timestamp: string;
  uptime: number;
  checks: {
    database: {
      status: 'up' | 'down';
      latency?: number;
    };
    kafka: {
      status: 'up' | 'down' | 'not_configured';
    };
  };
}

/**
 * @route   GET /health
 * @desc    Basic health check
 * @access  Public
 */
router.get('/', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: config.serviceName,
    timestamp: new Date().toISOString(),
  });
});

/**
 * @route   GET /health/live
 * @desc    Kubernetes liveness probe
 * @access  Public
 */
router.get('/live', (req: Request, res: Response) => {
  res.json({ status: 'alive' });
});

/**
 * @route   GET /health/ready
 * @desc    Kubernetes readiness probe - checks dependencies
 * @access  Public
 */
router.get('/ready', async (req: Request, res: Response) => {
  const startTime = Date.now();
  const dbHealthy = await checkConnection();
  const dbLatency = Date.now() - startTime;

  const kafkaConnected = kafkaProducer.isProducerConnected();

  const healthStatus: HealthStatus = {
    status: dbHealthy ? 'healthy' : 'unhealthy',
    service: config.serviceName,
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    checks: {
      database: {
        status: dbHealthy ? 'up' : 'down',
        latency: dbLatency,
      },
      kafka: {
        status: kafkaConnected ? 'up' : config.nodeEnv === 'production' ? 'down' : 'not_configured',
      },
    },
  };

  // Determine overall status
  if (!dbHealthy) {
    healthStatus.status = 'unhealthy';
    res.status(503).json(healthStatus);
    return;
  }

  if (!kafkaConnected && config.nodeEnv === 'production') {
    healthStatus.status = 'degraded';
  }

  res.json(healthStatus);
});

/**
 * @route   GET /health/detailed
 * @desc    Detailed health status with all component checks
 * @access  Public
 */
router.get('/detailed', async (req: Request, res: Response) => {
  const startTime = Date.now();
  const dbHealthy = await checkConnection();
  const dbLatency = Date.now() - startTime;

  const kafkaConnected = kafkaProducer.isProducerConnected();

  res.json({
    status: dbHealthy ? 'healthy' : 'unhealthy',
    service: config.serviceName,
    version: '1.0.0',
    environment: config.nodeEnv,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    checks: {
      database: {
        status: dbHealthy ? 'up' : 'down',
        latency: dbLatency,
        host: config.database.host,
        port: config.database.port,
        database: config.database.name,
      },
      kafka: {
        status: kafkaConnected ? 'up' : 'down',
        brokers: config.kafka.brokers,
        clientId: config.kafka.clientId,
      },
    },
  });
});

export { router as healthRoutes };

