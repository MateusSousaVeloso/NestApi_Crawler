import { parseAzulResponse } from './azul.parser';
import { describeParserContract } from './parser-contract.helper';

const valid = require('./__fixtures__/azul/valid.json');
const empty = require('./__fixtures__/azul/empty.json');
const invalid = require('./__fixtures__/azul/invalid.json');
const multiFareConnection = require('./__fixtures__/azul/multi-fare-connection.json');
const missingFields = require('./__fixtures__/azul/missing-fields.json');

describeParserContract('Azul', parseAzulResponse, {
  valid,
  empty,
  invalid,
  missingFields,
  multiCabin: { fixture: multiFareConnection, expectedCabins: ['BUSINESS', 'ECONOMIC'] },
});

describe('parseAzulResponse — específico da Azul', () => {
  it('preenche todos os campos do voo corretamente a partir da resposta válida', () => {
    const result = parseAzulResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;

    expect(result.flights).toEqual([
      {
        uid: 'AD4050',
        airline: 'Azul',
        cabin: 'ECONOMIC',
        availableSeats: 5,
        stops: 0,
        departure: {
          flightCode: 'AD4050',
          date: '2026-09-10T10:00:00',
          airport: 'GRU',
          name: '',
        },
        arrival: {
          date: '2026-09-10T13:00:00',
          airport: 'REC',
          name: '',
        },
        duration: { hours: 3, minutes: 0 },
        miles: 18000,
        currency: 'BRL',
      },
    ]);
  });

  it('resolve cabin via fare.productClass.category ("Business" vira BUSINESS, qualquer outro vira ECONOMIC)', () => {
    const result = parseAzulResponse(multiFareConnection);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;

    const businessFlight = result.flights.find((f) => f.cabin === 'BUSINESS');
    const economyFlight = result.flights.find((f) => f.cabin === 'ECONOMIC');
    expect(businessFlight).toBeDefined();
    expect(economyFlight).toBeDefined();
    // cabin é decidido por fare, não por segmento — precisa refletir em todos os legs da conexão.
    expect(businessFlight?.legs?.every((l) => l.cabin === 'BUSINESS')).toBe(true);
    expect(economyFlight?.legs?.every((l) => l.cabin === 'ECONOMIC')).toBe(true);
  });

  it('mapeia seg.equipment.name (nome legível, ex: "Boeing 767-300") para aircraft em cada leg', () => {
    const result = parseAzulResponse(multiFareConnection);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    const legs = result.flights[0].legs;
    expect(legs?.[0].aircraft).toBe('Airbus A320');
    expect(legs?.[1].aircraft).toBe('Boeing 767-300');
  });
});
