import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { QUEUE_JOBS_DLQ, RabbitMQService } from './rabbitmq.service';
import { UserSearchesService } from '../user-searches/user-searches.service';

type DeadJobPayload = {
  userSearchId?: string;
  provider?: string;
};

/**
 * Consome jobs_dlq: mensagens que o RabbitMQ desistiu de entregar (estourou
 * x-delivery-limit, ou o worker rejeitou explicitamente sem requeue). Sem
 * isso, um UserSearch cujo job morreu de vez fica preso em pending/doing
 * para sempre, mesmo a mensagem já tendo sido descartada pelo worker.
 */
@Injectable()
export class DlqConsumerService implements OnModuleInit {
  private readonly logger = new Logger(DlqConsumerService.name);

  constructor(
    private readonly rabbitmq: RabbitMQService,
    private readonly userSearches: UserSearchesService,
  ) {}

  async onModuleInit() {
    this.rabbitmq.consume(QUEUE_JOBS_DLQ, async (payload: DeadJobPayload) => {
      if (!payload.userSearchId) {
        this.logger.warn(`Mensagem em jobs_dlq sem userSearchId, descartando: ${JSON.stringify(payload)}`);
        return 'ack';
      }
      try {
        await this.userSearches.markError(
          payload.userSearchId,
          'Job excedeu o limite de tentativas e foi descartado.',
          new Date(),
        );
  
        await this.userSearches.logTimeoutIfNoAttemptError(payload.userSearchId);
        this.logger.warn(`UserSearch ${payload.userSearchId} marcado como error via jobs_dlq`);
        return 'ack';
      } catch (err) {
        // requeue=true: falha aqui costuma ser transitória (ex: banco fora do
        // ar). Sem isso, a mensagem some de vez e o UserSearch fica preso
        // para sempre — exatamente o problema que este consumidor existe
        // para evitar, só que num degrau acima.
        this.logger.error(`Falha ao processar jobs_dlq para ${payload.userSearchId}: ${(err as Error).message}`);
        return 'nack-requeue';
      }
    });
    this.logger.log('Subscribed to jobs_dlq');
  }
}
