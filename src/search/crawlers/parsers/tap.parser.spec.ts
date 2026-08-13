import { parseTapResponse } from './tap.parser';
import { describeParserContract } from './parser-contract.helper';

const valid = require('./__fixtures__/tap/valid.json');
const empty = require('./__fixtures__/tap/empty.json');
const invalid = require('./__fixtures__/tap/invalid.json');
const connecting = require('./__fixtures__/tap/connecting.json');
const missingFields = require('./__fixtures__/tap/missing-fields.json');
const multiCabin = require('./__fixtures__/tap/multi-cabin.json');

describeParserContract('TAP', parseTapResponse, {
  valid,
  empty,
  invalid,
  missingFields,
  multiCabin: { fixture: multiCabin, expectedCabins: ['ECONOMIC', 'BUSINESS'] },
});

describe('parseTapResponse — específico da TAP', () => {
  it('cabin vem em maiúsculo (padrão do resto do sistema), mapeado a partir do código de booking class', () => {
    const result = parseTapResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    // outCabin "C" no fixture -> BUSINESS
    expect(result.flights[0].cabin).toBe('BUSINESS');
  });

  it('price soma tax + obFee + ccFee, não só tax (bate com o valor exibido no site)', () => {
    const result = parseTapResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    expect(result.flights[0].price).toBeCloseTo(197.7);
  });

  it('mapeia s.equipment (código IATA cru) para aircraft em cada leg de uma conexão', () => {
    const result = parseTapResponse(connecting);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    const legs = result.flights[0].legs;
    expect(legs?.[0].aircraft).toBe('339');
    expect(legs?.[1].aircraft).toBe('32Q');
  });

  it('usa flight.duration (já vem somado da fonte, incluindo conexão) em vez de calcular por diferença de timestamp', () => {
    const result = parseTapResponse(connecting);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    // 1090 min = 18h10min
    expect(result.flights[0].duration).toEqual({ hours: 18, minutes: 10 });
  });

  it('sem preço em milhas (totalPoints.price === 0) não gera voo — NO_AVAILABILITY se for o único', () => {
    expect(parseTapResponse(empty)).toEqual({ status: 'NO_AVAILABILITY' });
  });
});
