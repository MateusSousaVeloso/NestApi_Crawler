import { parseSmilesResponse } from './smiles.parser';
import { describeParserContract } from './parser-contract.helper';

const valid = require('./__fixtures__/smiles/valid.json');
const empty = require('./__fixtures__/smiles/empty.json');
const invalid = require('./__fixtures__/smiles/invalid.json');
const connecting = require('./__fixtures__/smiles/connecting.json');
const missingFields = require('./__fixtures__/smiles/missing-fields.json');

describeParserContract('Smiles', parseSmilesResponse, { valid, empty, invalid, missingFields });

describe('parseSmilesResponse — específico da Smiles', () => {
  it('preenche todos os campos do voo corretamente a partir da resposta válida', () => {
    const result = parseSmilesResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;

    expect(result.flights).toEqual([
      {
        uid: 'smiles-1',
        airline: 'Gol',
        cabin: 'ECONOMIC',
        availableSeats: 5,
        stops: 0,
        departure: {
          flightCode: 'G31234',
          date: '2026-09-10T10:00:00',
          airport: 'GRU',
          name: 'Sao Paulo',
        },
        arrival: {
          date: '2026-09-10T12:00:00',
          airport: 'REC',
          name: 'Recife',
        },
        duration: { hours: 2, minutes: 0 },
        miles: 12000,
      },
    ]);
  });

  it('mapeia leg.equipment (código IATA cru, ex: "737") para aircraft em voos com conexão', () => {
    const result = parseSmilesResponse(connecting);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    const legs = result.flights[0].legs;
    expect(legs?.[0].aircraft).toBe('737');
    expect(legs?.[1].aircraft).toBe('319');
  });

  it('mantém COMFORT remapeado para PREMIUM_ECONOMIC no cabin', () => {
    const withComfort = {
      requestedFlightSegmentList: [
        {
          flightList: [
            {
              uid: 'smiles-comfort',
              airline: { code: 'G3', name: 'Gol' },
              cabin: 'COMFORT',
              availableSeats: 3,
              stops: 0,
              departure: { date: '2026-09-10T10:00:00', airport: { code: 'GRU' } },
              arrival: { date: '2026-09-10T12:00:00', airport: { code: 'REC' } },
              duration: { hours: 2, minutes: 0 },
              legList: [{ operationAirline: { code: 'G3' }, flightNumber: '1234' }],
              fareList: [{ miles: 15000 }],
            },
          ],
        },
      ],
    };
    const result = parseSmilesResponse(withComfort);
    expect(result.status).toBe('OK');
    if (result.status === 'OK') expect(result.flights[0].cabin).toBe('PREMIUM_ECONOMIC');
  });
});
