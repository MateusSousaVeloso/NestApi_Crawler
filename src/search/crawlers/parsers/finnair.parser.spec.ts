import { parseFinnairResponse } from './finnair.parser';

const valid = require('./__fixtures__/finnair/valid.json');
const empty = require('./__fixtures__/finnair/empty.json');
const invalid = require('./__fixtures__/finnair/invalid.json');

describe('parseFinnairResponse', () => {
  it('retorna OK com voos para uma resposta válida', () => {
    const result = parseFinnairResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status === 'OK') expect(result.flights.length).toBeGreaterThan(0);
  });

  it('retorna NO_AVAILABILITY para uma resposta válida sem voos', () => {
    expect(parseFinnairResponse(empty)).toEqual({ status: 'NO_AVAILABILITY' });
  });

  it('retorna PARSE_ERROR para uma resposta com shape inválido', () => {
    const result = parseFinnairResponse(invalid);
    expect(result.status).toBe('PARSE_ERROR');
  });
});
