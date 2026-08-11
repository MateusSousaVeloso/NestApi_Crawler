import { parseAirEuropaResponse } from './aireuropa.parser';

const valid = require('./__fixtures__/aireuropa/valid.json');
const empty = require('./__fixtures__/aireuropa/empty.json');
const invalid = require('./__fixtures__/aireuropa/invalid.json');

describe('parseAirEuropaResponse', () => {
  it('retorna OK com voos para uma resposta válida', () => {
    const result = parseAirEuropaResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status === 'OK') expect(result.flights.length).toBeGreaterThan(0);
  });

  it('retorna NO_AVAILABILITY para uma resposta válida sem voos', () => {
    expect(parseAirEuropaResponse(empty)).toEqual({ status: 'NO_AVAILABILITY' });
  });

  it('retorna PARSE_ERROR para uma resposta com shape inválido', () => {
    const result = parseAirEuropaResponse(invalid);
    expect(result.status).toBe('PARSE_ERROR');
  });
});
