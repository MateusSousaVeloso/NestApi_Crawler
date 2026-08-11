import { parseQatarResponse } from './qatar.parser';

const valid = require('./__fixtures__/qatar/valid.json');
const empty = require('./__fixtures__/qatar/empty.json');
const invalid = require('./__fixtures__/qatar/invalid.json');

describe('parseQatarResponse', () => {
  it('retorna OK com voos para uma resposta válida', () => {
    const result = parseQatarResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status === 'OK') expect(result.flights.length).toBeGreaterThan(0);
  });

  it('retorna NO_AVAILABILITY para uma resposta válida sem voos', () => {
    expect(parseQatarResponse(empty)).toEqual({ status: 'NO_AVAILABILITY' });
  });

  it('retorna PARSE_ERROR para uma resposta com shape inválido', () => {
    const result = parseQatarResponse(invalid);
    expect(result.status).toBe('PARSE_ERROR');
  });
});
