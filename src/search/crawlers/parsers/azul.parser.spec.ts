import { parseAzulResponse } from './azul.parser';

const valid = require('./__fixtures__/azul/valid.json');
const empty = require('./__fixtures__/azul/empty.json');
const invalid = require('./__fixtures__/azul/invalid.json');

describe('parseAzulResponse', () => {
  it('retorna OK com voos para uma resposta válida', () => {
    const result = parseAzulResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status === 'OK') expect(result.flights.length).toBeGreaterThan(0);
  });

  it('retorna NO_AVAILABILITY para uma resposta válida sem voos', () => {
    expect(parseAzulResponse(empty)).toEqual({ status: 'NO_AVAILABILITY' });
  });

  it('retorna PARSE_ERROR para uma resposta com shape inválido', () => {
    const result = parseAzulResponse(invalid);
    expect(result.status).toBe('PARSE_ERROR');
  });
});
