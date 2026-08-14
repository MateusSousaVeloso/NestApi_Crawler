import { parseFinnairResponse } from './finnair.parser';
import { describeParserContract } from './parser-contract.helper';

const valid = require('./__fixtures__/finnair/valid.json');
const empty = require('./__fixtures__/finnair/empty.json');
const invalid = require('./__fixtures__/finnair/invalid.json');
const connecting = require('./__fixtures__/finnair/connecting.json');
const multiCabin = require('./__fixtures__/finnair/multi-cabin.json');
const missingFields = require('./__fixtures__/finnair/missing-fields.json');

describeParserContract('Finnair', parseFinnairResponse, {
  valid,
  empty,
  invalid,
  missingFields,
  multiCabin: { fixture: multiCabin, expectedCabins: ['ECONOMIC', 'BUSINESS'] },
});

describe('parseFinnairResponse — específico da Finnair', () => {
  it('mapeia PREMIUM_ECONOMY para PREMIUM_ECONOMIC (padrão do resto do sistema, não "PREMIUM")', () => {
    const withPremium = {
      ...valid,
      offers: [{ ...valid.offers[0], outboundFareInformation: [{ cabinClass: 'PREMIUM_ECONOMY' }] }],
    };
    const result = parseFinnairResponse(withPremium);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    expect(result.flights[0].cabin).toBe('PREMIUM_ECONOMIC');
  });

  it('filtra segmentos do tipo LAYOVER e mapeia aircraftName (nome legível) + companhia por leg', () => {
    const result = parseFinnairResponse(connecting);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;

    const legs = result.flights[0].legs;
    expect(legs).toHaveLength(2);
    expect(legs?.[0].aircraft).toBe('Airbus A350-900');
    expect(legs?.[0].airline).toBe('Finnair');
    expect(legs?.[1].aircraft).toBe('Airbus A320NEO');
    // 2º trecho operado por parceira (código compartilhado) — companhia do
    // leg precisa refletir isso, não ficar fixa na Finnair.
    expect(legs?.[1].airline).toBe('British Airways');
  });

  it('leg.cabin recebe a cabine resolvida do voo (antes ficava sempre string vazia)', () => {
    const result = parseFinnairResponse(connecting);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    expect(result.flights[0].legs?.every((l) => l.cabin === 'ECONOMIC')).toBe(true);
  });

  it('availableSeats vem null quando outbound.quotas não informa a fare family (não 0 = esgotado)', () => {
    const result = parseFinnairResponse(missingFields);
    expect(result.status).toBe('PARSE_MISSING');
    if (result.status !== 'PARSE_MISSING') return;
    expect(result.flights[0].availableSeats).toBeNull();
  });
});
