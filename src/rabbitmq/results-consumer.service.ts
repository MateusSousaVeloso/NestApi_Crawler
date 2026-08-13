import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { QUEUE_RESULTS, RabbitMQService } from './rabbitmq.service';
import { UserSearchesService } from '../user-searches/user-searches.service';
import { FlightHistoryService } from '../flight-history/flight-history.service';
import { PrismaService } from '../database/prisma.service';
import { isCrawlerProvider } from '../search/crawlers/provider';
import { PROVIDER_REGISTRY } from '../search/crawlers/provider.registry';
import { PersistedResultEntry } from '../search/search.interfaces';

type ResultEvent =
  | { event: 'started'; userSearchId: string; startedAt: string }
  | {
      event: 'completed';
      userSearchId: string;
      provider: string;
      status: 'success' | 'error';
      completedAt: string;
      data?: Record<string, any> | null;
      error?: string | null;
    }
  | { event: 'attempt_error'; userSearchId: string; provider: string; trace: string };

@Injectable()
export class ResultsConsumerService implements OnModuleInit {
  private readonly logger = new Logger(ResultsConsumerService.name);

  constructor(
    private readonly rabbitmq: RabbitMQService,
    private readonly userSearches: UserSearchesService,
    private readonly flightHistory: FlightHistoryService,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit() {
    this.rabbitmq.consume(QUEUE_RESULTS, async (payload: ResultEvent) => {
      try {
        if (payload.event === 'started') {
          await this.handleStarted(payload);
        } else if (payload.event === 'completed') {
          await this.handleCompleted(payload);
        } else if (payload.event === 'attempt_error') {
          await this.handleAttemptError(payload);
        }
        return 'ack';
      } catch (err) {
        this.logger.error(`Falha ao processar result: ${(err as Error).message}`);
        return 'nack';
      }
    });
    this.logger.log('Subscribed to results_queue');
  }

  private async handleStarted(payload: { userSearchId: string; startedAt: string }) {
    await this.userSearches.markStarted(payload.userSearchId, new Date(payload.startedAt));
  }

  private async handleAttemptError(payload: Extract<ResultEvent, { event: 'attempt_error' }>) {
    await this.userSearches.logAttemptError(payload.userSearchId, {
      provider: payload.provider,
      trace: payload.trace,
    });
  }

  private async handleCompleted(payload: Extract<ResultEvent, { event: 'completed' }>) {
    const completedAt = new Date(payload.completedAt);

    const search = await this.prisma.userSearch.findUnique({
      where: { id: payload.userSearchId },
      select: { params: true, provider: true },
    });
    if (!search) {
      this.logger.warn(`UserSearch ${payload.userSearchId} não encontrada`);
      return;
    }

    const params = search.params as { origin: string; destination: string };
    const entries = await this.persistResults(
      payload.userSearchId,
      payload.provider,
      params.origin,
      params.destination,
      payload.data ?? {},
    );

    await this.userSearches.markDone(payload.userSearchId, entries, completedAt);
  }

  private async persistResults(
    userSearchId: string,
    provider: string,
    origin: string,
    destination: string,
    raw: Record<string, any>,
  ): Promise<PersistedResultEntry[]> {
    if (!isCrawlerProvider(provider)) {
      this.logger.warn(`Provider desconhecido: ${provider}`);
      return [];
    }
    const { label: providerLabel, parse } = PROVIDER_REGISTRY[provider];
    const entries: PersistedResultEntry[] = [];

    for (const [date, rawData] of Object.entries(raw)) {
      if (!rawData || typeof rawData !== 'object' || 'error' in rawData) continue;

      const parsed = parse(rawData);

      if (parsed.status === 'PARSE_ERROR') {
        // errorMessage guarda o motivo técnico real — o front nunca exibe
        // esse campo (decide o que mostrar só pelo `status`), então não há
        // vazamento; fica disponível pra quem for investigar via banco/API.
        const shape = JSON.stringify(Object.keys(rawData ?? {}));
        this.logger.error(
          `Parse PARSE_ERROR — provider=${providerLabel} date=${date} userSearchId=${userSearchId} ` +
          `reason=${parsed.reason} shape=${shape}`,
        );
        entries.push({ date, status: 'parse_error', errorMessage: `${parsed.reason} (shape: ${shape})` });
        continue;
      }

      if (parsed.status === 'NO_AVAILABILITY') {
        entries.push({ date, status: 'no_availability' });
        continue;
      }

      // PARSE_MISSING é tratado igual OK a partir daqui — os voos que deram
      // pra montar são persistidos normalmente, só logamos o motivo técnico
      // pra investigação (nunca descarta resultado válido por causa de
      // campo faltando em OUTRO voo da mesma resposta).
      if (parsed.status === 'PARSE_MISSING') {
        this.logger.warn(
          `Parse PARSE_MISSING — provider=${providerLabel} date=${date} userSearchId=${userSearchId} reason=${parsed.reason}`,
        );
      }

      try {
        const saved = await this.flightHistory.saveSearchResults(
          origin,
          destination,
          date,
          providerLabel,
          parsed.flights,
        );
        if (saved) {
          entries.push({ date, status: 'ok', resultId: saved.id });
        } else {
          entries.push({ date, status: 'no_availability' });
        }
      } catch (err) {
        const reason = (err as Error).message;
        this.logger.error(`Erro ao persistir histórico ${providerLabel} ${date}: ${reason}`);
        entries.push({ date, status: 'parse_error', errorMessage: reason });
      }
    }

    return entries;
  }
}
