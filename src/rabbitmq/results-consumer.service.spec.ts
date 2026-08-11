import { ResultsConsumerService } from './results-consumer.service';
import { PROVIDER_REGISTRY } from '../search/crawlers/provider.registry';

jest.mock('../search/crawlers/provider.registry', () => ({
  PROVIDER_REGISTRY: {
    qatar: { label: 'Qatar', dto: class {}, parse: jest.fn() },
  },
}));

describe('ResultsConsumerService.persistResults', () => {
  const saveSearchResults = jest.fn();
  const flightHistory = { saveSearchResults } as any;
  const rabbitmq = {} as any;
  const userSearches = {} as any;
  const prisma = {} as any;

  let service: ResultsConsumerService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ResultsConsumerService(rabbitmq, userSearches, flightHistory, prisma);
  });

  const persistResults = (raw: Record<string, any>) =>
    (service as any).persistResults('user-search-1', 'qatar', 'GRU', 'MIA', raw);

  it('mapeia OK para status=ok com resultId', async () => {
    (PROVIDER_REGISTRY.qatar.parse as jest.Mock).mockReturnValue({
      status: 'OK',
      flights: [{ uid: 'f1' }],
    });
    saveSearchResults.mockResolvedValue({ id: 'result-1' });

    const entries = await persistResults({ '2026-09-10': {} });

    expect(entries).toEqual([{ date: '2026-09-10', status: 'ok', resultId: 'result-1' }]);
  });

  it('mapeia NO_AVAILABILITY sem resultId', async () => {
    (PROVIDER_REGISTRY.qatar.parse as jest.Mock).mockReturnValue({ status: 'NO_AVAILABILITY' });

    const entries = await persistResults({ '2026-09-10': {} });

    expect(entries).toEqual([{ date: '2026-09-10', status: 'no_availability' }]);
    expect(saveSearchResults).not.toHaveBeenCalled();
  });

  it('mapeia PARSE_ERROR guardando o motivo técnico real no errorMessage (banco, não exibido ao usuário)', async () => {
    (PROVIDER_REGISTRY.qatar.parse as jest.Mock).mockReturnValue({
      status: 'PARSE_ERROR',
      reason: 'campo flightOffers ausente ou inválido',
    });

    const entries = await persistResults({ '2026-09-10': {} });

    expect(entries).toEqual([
      {
        date: '2026-09-10',
        status: 'parse_error',
        errorMessage: expect.stringContaining('campo flightOffers ausente ou inválido'),
      },
    ]);
  });

  it('mapeia PARSE_MISSING guardando o motivo técnico real no errorMessage', async () => {
    (PROVIDER_REGISTRY.qatar.parse as jest.Mock).mockReturnValue({
      status: 'PARSE_MISSING',
      reason: 'campo opcional ausente',
    });

    const entries = await persistResults({ '2026-09-10': {} });

    expect(entries).toEqual([
      {
        date: '2026-09-10',
        status: 'parse_missing',
        errorMessage: expect.stringContaining('campo opcional ausente'),
      },
    ]);
  });

  it('pula datas cujo payload já veio marcado com erro pelo crawler', async () => {
    const entries = await persistResults({ '2026-09-10': { error: 'timeout' } });

    expect(entries).toEqual([]);
    expect(PROVIDER_REGISTRY.qatar.parse).not.toHaveBeenCalled();
  });
});
