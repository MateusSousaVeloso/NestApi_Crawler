import { parseAAResponse } from './aa.parser';
import { describeParserContract } from './parser-contract.helper';

const valid = require('./__fixtures__/aa/valid.json');
const empty = require('./__fixtures__/aa/empty.json');
const invalid = require('./__fixtures__/aa/invalid.json');
const connecting = require('./__fixtures__/aa/connecting.json');
const multiCabin = require('./__fixtures__/aa/multi-cabin.json');
const missingFields = require('./__fixtures__/aa/missing-fields.json');

describeParserContract('AA', parseAAResponse, {
  valid,
  empty,
  invalid,
  missingFields,
  multiCabin: { fixture: multiCabin, expectedCabins: ['ECONOMIC', 'BUSINESS'] },
});

describe('parseAAResponse — específico da AA', () => {
  it('availableSeats é sempre null (a fonte nunca retorna esse dado real nesse endpoint)', () => {
    const result = parseAAResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    expect(result.flights[0].availableSeats).toBeNull();
  });

  it('mapeia legs[0].aircraft.name (nome legível) por trecho de uma conexão', () => {
    const result = parseAAResponse(connecting);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    const legs = result.flights[0].legs;
    expect(legs?.[0].aircraft).toBe('Airbus A321 Passenger');
    expect(legs?.[1].aircraft).toBe('Boeing 737-800 Passenger');
  });

  // Peculiaridade da AA: um mesmo trecho pode oferecer mais de uma cabine
  // (ex: COACH e FIRST no mesmo leg). O leg.cabin precisa casar com o
  // productType da fare escolhida pro voo inteiro, não pegar a primeira à toa.
  it('casa leg.cabin com o productType da fare escolhida, mesmo quando o leg oferece múltiplas cabines', () => {
    const result = parseAAResponse(connecting);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    // só a fare COACH está disponível nessa fixture (FIRST tem productAvailable: false)
    const flight = result.flights[0];
    expect(flight.cabin).toBe('ECONOMIC');
    expect(flight.legs?.every((l) => l.cabin === 'ECONOMIC')).toBe(true);
  });

  it('não descarta fares indisponíveis por engano, e ignora as com productAvailable: false', () => {
    const result = parseAAResponse(connecting);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    // FIRST tinha productAvailable: false na fixture — não devia gerar voo.
    expect(result.flights).toHaveLength(1);
  });
});
