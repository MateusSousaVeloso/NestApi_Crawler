import { parseIberiaResponse } from './iberia.parser';
import { describeParserContract } from './parser-contract.helper';

const valid = require('./__fixtures__/iberia/valid.json');
const empty = require('./__fixtures__/iberia/empty.json');
const invalid = require('./__fixtures__/iberia/invalid.json');
const multiOffer = require('./__fixtures__/iberia/multi-offer.json');
const mixedCabinConnection = require('./__fixtures__/iberia/mixed-cabin-connection.json');
const missingFields = require('./__fixtures__/iberia/missing-fields.json');
const noMiles = require('./__fixtures__/iberia/no-miles.json');
const premiumTourist = require('./__fixtures__/iberia/premium-tourist.json');

describeParserContract('Iberia', parseIberiaResponse, {
  valid,
  empty,
  invalid,
  missingFields,
  multiCabin: { fixture: multiOffer, expectedCabins: ['BUSINESS', 'ECONOMIC'] },
});

describe('parseIberiaResponse — específico da Iberia', () => {
  it('lê miles de offer.totalPrice.fare (AVIOS) e não preenche currency (sem preço em dinheiro nessa busca)', () => {
    const result = parseIberiaResponse(valid);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    expect(result.flights[0].miles).toBe(45000);
    expect(result.flights[0].currency).toBeUndefined();
  });

  it('mapeia flight.aircraft.description (nome legível) para aircraft em cada leg', () => {
    const result = parseIberiaResponse(mixedCabinConnection);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    const legs = result.flights[0].legs;
    expect(legs?.[0].aircraft).toBe('Boeing 787-9');
    expect(legs?.[1].aircraft).toBe('Boeing 737');
  });

  // Peculiaridade real da Iberia: cada segmento de uma conexão pode ter sua
  // própria offer/cabine (ex: ECONOMY no 1º trecho, BUSINESS no 2º, voo
  // operado por parceira). Diferente da Azul, onde a cabine é uniforme pra
  // toda a conexão. Confirmado com busca real GRU→CMN→BCN via Royal Air Maroc.
  it('cada leg reflete a cabine real do próprio segmento; o voo usa a de menor tier', () => {
    const result = parseIberiaResponse(mixedCabinConnection);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;

    const flight = result.flights[0];
    expect(flight.legs?.[0].cabin).toBe('ECONOMIC');
    expect(flight.legs?.[1].cabin).toBe('BUSINESS');
    // ECONOMIC é o menor tier entre os dois legs, então o voo (nível topo) usa esse.
    expect(flight.cabin).toBe('ECONOMIC');
  });

  it('offer sem totalPrice.fare (sem preço em milhas) não gera voo — NO_AVAILABILITY se for a única', () => {
    // Mesma resposta real GRU-CMN-BCN via Royal Air Maroc, sem totalPrice em
    // nenhum segmento — antes isso virava PARSE_MISSING, agora é filtrado
    // igual a TAP faz (app é só milhas, sem oferta em milhas não é resultado).
    expect(parseIberiaResponse(noMiles)).toEqual({ status: 'NO_AVAILABILITY' });
  });

  it('mapeia PREMIUM_TOURIST para PREMIUM_ECONOMIC (nome que a própria Iberia usa pra Economy Premium)', () => {
    const result = parseIberiaResponse(premiumTourist);
    expect(result.status).toBe('OK');
    if (result.status !== 'OK') return;
    expect(result.flights[0].cabin).toBe('PREMIUM_ECONOMIC');
  });
});
