// Test setup file
import { config } from '../config';

// Override config for tests
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'error';

// Mock Kafka producer
jest.mock('../kafka/producer', () => ({
  kafkaProducer: {
    connect: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn().mockResolvedValue(undefined),
    publishTopupCompleted: jest.fn().mockResolvedValue(undefined),
    publishWalletDebited: jest.fn().mockResolvedValue(undefined),
    publishWalletRefunded: jest.fn().mockResolvedValue(undefined),
    publishDebitFailed: jest.fn().mockResolvedValue(undefined),
    publishWalletEvent: jest.fn().mockResolvedValue(undefined),
    isProducerConnected: jest.fn().mockReturnValue(false),
  },
}));

// Global test timeout
jest.setTimeout(10000);

// Cleanup after all tests
afterAll(async () => {
  // Add any global cleanup here
});

