import { parseCopaResponse } from './copa.parser';
import { describeParserContract } from './parser-contract.helper';

const valid = require('./__fixtures__/copa/valid.json');
const empty = require('./__fixtures__/copa/empty.json');
const invalid = require('./__fixtures__/copa/invalid.json');
const connecting = require('./__fixtures__/copa/connecting.json');
const multiCabin = require('./__fixtures__/copa/multi-cabin.json');
const missingFields = require('./__fixtures__/copa/missing-fields.json');

describeParserContract('Copa', parseCopaResponse, {
  valid,
  empty,
  invalid,
  missingFields,
  multiCabin: { fixture: multiCabin, expectedCabins: ['ECONOMIC', 'BUSINESS'] },
});

describe('parseCopaResponse — específico da Copa', () => {
  it('availableSeats é sempre null (não existe esse campo em lugar nenhum da resposta da Copa)', () => {
    const result = parseCopaResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    expect(result.flights[0].availableSeats).toBeNull();
  });

  it('mapeia flight.aircraftName (nome legível) por leg numa conexão', () => {
    const result = parseCopaResponse(connecting);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    const legs = result.flights[0].legs;
    expect(legs?.[0].aircraft).toBe('Boeing 737MAX 9');
    expect(legs?.[1].aircraft).toBe('Embraer 195 E2');
  });

  // Não tem campo de cabine explícito — resolveCabin detecta pelo nome
  // legível da fare family, não pelo prefixo do código (era frágil: um
  // código econômico que por acaso começasse com "B" seria confundido
  // com Business).
  it('resolve cabin pelo nome da fare family ("Executiva"/"Business" no nome), não pelo prefixo do código', () => {
    const result = parseCopaResponse(multiCabin);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    const economyFlight = result.flights.find((f) => f.uid === 'offer-eco-1');
    const businessFlight = result.flights.find((f) => f.uid === 'offer-biz-1');
    expect(economyFlight?.cabin).toBe('ECONOMIC');
    expect(businessFlight?.cabin).toBe('BUSINESS');
  });
});
