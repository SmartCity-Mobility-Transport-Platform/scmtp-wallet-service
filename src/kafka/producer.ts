import { Kafka, Producer, ProducerRecord, RecordMetadata } from 'kafkajs';
import { config } from '../config';
import { logger } from '../utils/logger';
import { WalletEvent, WalletEventType } from '../types';
import { v4 as uuidv4 } from 'uuid';

class KafkaProducer {
  private kafka: Kafka;
  private producer: Producer;
  private isConnected: boolean = false;

  constructor() {
    this.kafka = new Kafka({
      clientId: config.kafka.clientId,
      brokers: config.kafka.brokers,
      retry: {
        initialRetryTime: 100,
        retries: 8,
      },
    });

    this.producer = this.kafka.producer({
      allowAutoTopicCreation: true,
      transactionTimeout: 30000,
    });
  }

  async connect(): Promise<void> {
    try {
      await this.producer.connect();
      this.isConnected = true;
      logger.info('Kafka producer connected successfully');
    } catch (error) {
      logger.error('Failed to connect Kafka producer', { error: (error as Error).message });
      // Don't throw - allow service to run without Kafka in dev mode
      if (config.nodeEnv === 'production') {
        throw error;
      }
    }
  }

  async disconnect(): Promise<void> {
    try {
      await this.producer.disconnect();
      this.isConnected = false;
      logger.info('Kafka producer disconnected');
    } catch (error) {
      logger.error('Error disconnecting Kafka producer', { error: (error as Error).message });
    }
  }

  async send(record: ProducerRecord): Promise<RecordMetadata[] | null> {
    if (!this.isConnected) {
      logger.warn('Kafka producer not connected, skipping message');
      return null;
    }

    try {
      const result = await this.producer.send(record);
      logger.debug('Message sent to Kafka', { 
        topic: record.topic, 
        partitions: result.map(r => r.partition) 
      });
      return result;
    } catch (error) {
      logger.error('Failed to send message to Kafka', { 
        topic: record.topic, 
        error: (error as Error).message 
      });
      throw error;
    }
  }

  // Wallet-specific event methods
  async publishWalletEvent(event: Omit<WalletEvent, 'eventId' | 'timestamp'>): Promise<void> {
    const fullEvent: WalletEvent = {
      ...event,
      eventId: uuidv4(),
      timestamp: new Date(),
    };

    await this.send({
      topic: config.kafka.topics.walletEvents,
      messages: [
        {
          key: event.userId,
          value: JSON.stringify(fullEvent),
          headers: {
            'event-type': event.eventType,
            'correlation-id': event.reference || uuidv4(),
          },
        },
      ],
    });

    logger.info('Wallet event published', { 
      eventType: event.eventType, 
      userId: event.userId,
      transactionId: event.transactionId,
    });
  }

  async publishTopupCompleted(
    userId: string,
    amount: number,
    transactionId: string,
    balance: number,
    reference?: string
  ): Promise<void> {
    await this.publishWalletEvent({
      eventType: WalletEventType.WALLET_TOPUP_COMPLETED,
      userId,
      amount,
      transactionId,
      balance,
      reference,
    });
  }

  async publishWalletDebited(
    userId: string,
    amount: number,
    transactionId: string,
    balance: number,
    reference?: string
  ): Promise<void> {
    await this.publishWalletEvent({
      eventType: WalletEventType.WALLET_DEBITED,
      userId,
      amount,
      transactionId,
      balance,
      reference,
    });
  }

  async publishWalletRefunded(
    userId: string,
    amount: number,
    transactionId: string,
    balance: number,
    reference?: string
  ): Promise<void> {
    await this.publishWalletEvent({
      eventType: WalletEventType.WALLET_REFUNDED,
      userId,
      amount,
      transactionId,
      balance,
      reference,
    });
  }

  async publishDebitFailed(
    userId: string,
    amount: number,
    reference?: string,
    metadata?: Record<string, unknown>
  ): Promise<void> {
    await this.publishWalletEvent({
      eventType: WalletEventType.WALLET_DEBIT_FAILED,
      userId,
      amount,
      transactionId: '',
      balance: 0,
      reference,
      metadata,
    });
  }

  isProducerConnected(): boolean {
    return this.isConnected;
  }
}

// Singleton instance
export const kafkaProducer = new KafkaProducer();

