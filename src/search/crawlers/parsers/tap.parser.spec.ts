import { parseTapResponse } from './tap.parser';

const valid = require('./__fixtures__/tap/valid.json');
const empty = require('./__fixtures__/tap/empty.json');
const invalid = require('./__fixtures__/tap/invalid.json');

describe('parseTapResponse', () => {
  it('retorna OK com voos para uma resposta válida', () => {
    const result = parseTapResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status === 'OK') expect(result.flights.length).toBeGreaterThan(0);
  });

  it('retorna NO_AVAILABILITY quando o container existe mas nenhuma oferta tem milhas', () => {
    expect(parseTapResponse(empty)).toEqual({ status: 'NO_AVAILABILITY' });
  });

  it('retorna PARSE_ERROR para uma resposta com shape inválido', () => {
    const result = parseTapResponse(invalid);
    expect(result.status).toBe('PARSE_ERROR');
  });
});
