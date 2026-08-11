import { parseCopaResponse } from './copa.parser';

const valid = require('./__fixtures__/copa/valid.json');
const empty = require('./__fixtures__/copa/empty.json');
const invalid = require('./__fixtures__/copa/invalid.json');

describe('parseCopaResponse', () => {
  it('retorna OK com voos para uma resposta válida', () => {
    const result = parseCopaResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status === 'OK') expect(result.flights.length).toBeGreaterThan(0);
  });

  it('retorna NO_AVAILABILITY para uma resposta válida sem voos', () => {
    expect(parseCopaResponse(empty)).toEqual({ status: 'NO_AVAILABILITY' });
  });

  it('retorna PARSE_ERROR para uma resposta com shape inválido', () => {
    const result = parseCopaResponse(invalid);
    expect(result.status).toBe('PARSE_ERROR');
  });
});
