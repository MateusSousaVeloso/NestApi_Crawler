import { parseAAResponse } from './aa.parser';

const valid = require('./__fixtures__/aa/valid.json');
const empty = require('./__fixtures__/aa/empty.json');
const invalid = require('./__fixtures__/aa/invalid.json');

describe('parseAAResponse', () => {
  it('retorna OK com voos para uma resposta válida', () => {
    const result = parseAAResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status === 'OK') expect(result.flights.length).toBeGreaterThan(0);
  });

  it('retorna NO_AVAILABILITY para uma resposta válida sem voos', () => {
    expect(parseAAResponse(empty)).toEqual({ status: 'NO_AVAILABILITY' });
  });

  it('retorna PARSE_ERROR para uma resposta com shape inválido', () => {
    const result = parseAAResponse(invalid);
    expect(result.status).toBe('PARSE_ERROR');
  });
});
