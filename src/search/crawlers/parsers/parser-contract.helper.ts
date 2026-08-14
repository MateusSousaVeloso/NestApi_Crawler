import { ParseResult } from './parse-result';

export interface ParserContractFixtures {
  valid: any;
  empty: any;
  invalid: any;
  /** Resposta válida no shape, mas faltando campo(s) essenciais de algum voo — opcional pq nem todo provider já teve isso mapeado. */
  missingFields?: any;
  /**
   * Resposta onde um mesmo itinerário tem mais de uma cabine/fare disponível
   * (ex: Economy e Business lado a lado). A maioria dos providers já faz
   * certo (loop sobre todas as fares/offers, um voo por opção) — isso pega
   * o caso de um parser pegar só a primeira e descartar as demais em silêncio.
   * Opcional pq nem todo provider já teve essa fixture montada.
   */
  multiCabin?: { fixture: any; expectedCabins: string[] };
}

/**
 * Testes que todo parser de provider precisa satisfazer, independente do shape
 * específico da fonte — o que garante que um parser novo (ou uma correção)
 * não quebre o contrato básico que o resto do sistema (results-consumer,
 * flight-history) espera de qualquer ParseResult.
 */
export function describeParserContract(parserName: string, parseFn: (data: any) => ParseResult, fixtures: ParserContractFixtures) {
  describe(`${parserName} — contrato genérico`, () => {
    it('retorna OK com voos para uma resposta válida', () => {
      const result = parseFn(fixtures.valid);
      expect(result.status).toBe('OK');
      if (result.status === 'OK') expect(result.flights.length).toBeGreaterThan(0);
    });

    it('retorna NO_AVAILABILITY para uma resposta válida sem voos', () => {
      expect(parseFn(fixtures.empty)).toEqual({ status: 'NO_AVAILABILITY' });
    });

    it('retorna PARSE_ERROR para uma resposta com shape inválido', () => {
      const result = parseFn(fixtures.invalid);
      expect(result.status).toBe('PARSE_ERROR');
    });

    if (fixtures.missingFields) {
      it('PARSE_MISSING ainda carrega os voos (é tratado como OK + log, nunca descarta resultado)', () => {
        const result = parseFn(fixtures.missingFields);
        expect(result.status).toBe('PARSE_MISSING');
        if (result.status !== 'PARSE_MISSING') return;
        expect(result.reason).toBeTruthy();
        expect(result.flights.length).toBeGreaterThan(0);
      });
    }

    if (fixtures.multiCabin) {
      it('gera um voo por cabine/fare disponível, sem descartar as demais em silêncio', () => {
        const result = parseFn(fixtures.multiCabin!.fixture);
        expect(result.status).toBe('OK');
        if (result.status !== 'OK') return;

        const expected = [...fixtures.multiCabin!.expectedCabins].sort();
        const actual = result.flights.map((f) => f.cabin).sort();
        expect(actual).toEqual(expected);

        // cada voo precisa de um uid próprio — senão duas cabines diferentes
        // acabam colidindo/se sobrescrevendo em qualquer lugar que agrupe por uid.
        const uids = new Set(result.flights.map((f) => f.uid));
        expect(uids.size).toBe(result.flights.length);
      });
    }

    it('cada voo de uma resposta OK tem os campos essenciais preenchidos', () => {
      const result = parseFn(fixtures.valid);
      if (result.status !== 'OK') return;

      for (const flight of result.flights) {
        expect(flight.uid).toBeTruthy();
        expect(flight.cabin).toBeTruthy();
        expect(flight.departure.airport).toBeTruthy();
        expect(flight.arrival.airport).toBeTruthy();
        expect(flight.duration).toBeDefined();
        expect(typeof flight.duration.hours).toBe('number');
        expect(typeof flight.duration.minutes).toBe('number');
        // availableSeats é tri-state: número real ou null (ausente na fonte) — nunca deve sobrar undefined.
        expect(flight.availableSeats === null || typeof flight.availableSeats === 'number').toBe(true);

        if (flight.legs) {
          for (const leg of flight.legs) {
            expect(leg.cabin).toBeTruthy();
            expect(leg.departure.airport).toBeTruthy();
            expect(leg.arrival.airport).toBeTruthy();
          }
        }
      }
    });
  });
}
