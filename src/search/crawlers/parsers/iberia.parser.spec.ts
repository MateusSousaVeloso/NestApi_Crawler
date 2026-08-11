import { parseIberiaResponse } from './iberia.parser';

const valid = require('./__fixtures__/iberia/valid.json');
const empty = require('./__fixtures__/iberia/empty.json');
const invalid = require('./__fixtures__/iberia/invalid.json');

describe('parseIberiaResponse', () => {
  it('retorna OK com voos para uma resposta válida', () => {
    const result = parseIberiaResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status === 'OK') expect(result.flights.length).toBeGreaterThan(0);
  });

  it('retorna NO_AVAILABILITY para uma resposta válida sem voos', () => {
    expect(parseIberiaResponse(empty)).toEqual({ status: 'NO_AVAILABILITY' });
  });

  it('retorna PARSE_ERROR para uma resposta com shape inválido', () => {
    const result = parseIberiaResponse(invalid);
    expect(result.status).toBe('PARSE_ERROR');
  });
});
