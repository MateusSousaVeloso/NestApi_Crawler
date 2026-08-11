import { parseSmilesResponse } from './smiles.parser';

const valid = require('./__fixtures__/smiles/valid.json');
const empty = require('./__fixtures__/smiles/empty.json');
const invalid = require('./__fixtures__/smiles/invalid.json');

describe('parseSmilesResponse', () => {
  it('retorna OK com voos para uma resposta válida', () => {
    const result = parseSmilesResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status === 'OK') expect(result.flights.length).toBeGreaterThan(0);
  });

  it('retorna NO_AVAILABILITY para uma resposta válida sem voos', () => {
    expect(parseSmilesResponse(empty)).toEqual({ status: 'NO_AVAILABILITY' });
  });

  it('retorna PARSE_ERROR para uma resposta com shape inválido', () => {
    const result = parseSmilesResponse(invalid);
    expect(result.status).toBe('PARSE_ERROR');
  });
});
