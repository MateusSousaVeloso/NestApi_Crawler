import { ParsedFlight, FlightLeg } from '../../search.interfaces';
import { ParseResult } from './parse-result';

const CABIN_MAP: Record<string, string> = {
  Y: 'ECONOMIC',
  W: 'PREMIUM_ECONOMIC',
  C: 'BUSINESS',
  J: 'BUSINESS',
  F: 'FIRST',
};

function findInner(data: any, depth = 0): any {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (Array.isArray(data.listOutbound)) {
    const hasOffers = Array.isArray(data.offers?.listOffers) && data.offers.listOffers.length > 0;
    if (hasOffers) return data;
  }
  if (data.data) return findInner(data.data, depth + 1);
  return null;
}

// O crawler (tap_portugal_service.py) sempre manda tripType: "O" — a busca
// é sempre one-way. O formato antigo de ida+volta (offerMatrix.listTab)
// nunca é exercitado de verdade, por isso não tem parser pra ele.

/** Busca one-way: usa data.offers.listOffers */
function parseOneWay(inner: any): { flights: ParsedFlight[]; issues: string[] } {
  const listOffers: any[] = inner.offers.listOffers;
  const listOutbound: any[] = inner.listOutbound ?? [];
  const currency: string = inner.offers.currency ?? 'BRL';

  const outMap = new Map<number, any>(listOutbound.map((f: any) => [f.idFlight, f]));
  const seen = new Set<string>();
  const flights: ParsedFlight[] = [];
  const issues: string[] = [];

  for (const offer of listOffers) {
    const totalMiles: number = offer.totalPoints?.price ?? 0;
    // Sem preço em milhas pra essa fare (só dinheiro) — filtro intencional,
    // o app é só milhas. Não é PARSE_MISSING: se TODAS as offers caírem
    // aqui, a data vira NO_AVAILABILITY corretamente.
    if (totalMiles === 0) continue;

    const cabinCode: string = offer.outCabin ?? 'Y';
    const cabin = CABIN_MAP[cabinCode] ?? 'ECONOMIC';
    // O valor "em dinheiro" exibido no site da TAP soma tax + obFee (taxa de
    // emissão) + ccFee — só usar `tax` deixa o valor bem menor que o real
    // (confirmado: 68.61 + 129.09 = 197.70, bate com o site).
    const totalPriceObj = offer.totalPrice ?? {};
    const tax: number = (totalPriceObj.tax ?? 0) + (totalPriceObj.obFee ?? 0) + (totalPriceObj.ccFee ?? 0);

    for (const group of (offer.groupFlights ?? [])) {
      const flight = outMap.get(group.idOutBound);
      if (!flight) continue;

      const segs: any[] = flight.listSegment ?? [];
      if (!segs.length) continue;

      const uid = `TAP-O-${offer.idOffer}-${group.idOutBound}`;
      if (seen.has(uid)) continue;
      seen.add(uid);

      const firstSeg = segs[0];
      const lastSeg = segs[segs.length - 1];
      const flightCode = segs.map((s: any) => `TP${s.flightNumber}`).join(', ');
      const durationMin: number = flight.duration ?? 0;
      const availableSeats: number | null = group.seatOutBound ?? null;

      const flightRef = `uid=${uid}`;
      if (!firstSeg.departureAirport) issues.push(`aeroporto de partida ausente (${flightRef})`);
      if (!lastSeg.arrivalAirport) issues.push(`aeroporto de chegada ausente (${flightRef})`);
      if (availableSeats == null) issues.push(`availableSeats ausente (${flightRef})`);
      if (!flight.duration) issues.push(`duration ausente (${flightRef})`);

      const legs: FlightLeg[] | undefined =
        segs.length > 1
          ? segs.map((s: any) => ({
              flightCode: `TP${s.flightNumber}`,
              cabin,
              airline: 'TAP',
              aircraft: s.equipment,
              departure: { date: s.departureDate, airport: s.departureAirport },
              arrival:   { date: s.arrivalDate,   airport: s.arrivalAirport   },
            }))
          : undefined;

      flights.push({
        uid,
        airline: 'TAP',
        cabin,
        availableSeats,
        stops: flight.numberOfStops ?? 0,
        departure: {
          flightCode,
          date:    firstSeg.departureDate,
          airport: firstSeg.departureAirport,
          name:    firstSeg.departureAirport,
        },
        arrival: {
          date:    lastSeg.arrivalDate,
          airport: lastSeg.arrivalAirport,
          name:    lastSeg.arrivalAirport,
        },
        duration: {
          hours:   Math.floor(durationMin / 60),
          minutes: durationMin % 60,
        },
        miles:    totalMiles,
        price:    tax,
        currency,
        ...(legs ? { legs } : {}),
      });
    }
  }

  return { flights, issues };
}

export function parseTapResponse(rawData: any): ParseResult {
  if (!rawData || typeof rawData !== 'object') {
    return { status: 'PARSE_ERROR', reason: 'payload ausente ou inválido' };
  }

  const inner = findInner(rawData);
  if (!inner) {
    return { status: 'PARSE_ERROR', reason: 'listOutbound/offers.listOffers não encontrados' };
  }

  try {
    const { flights, issues } = parseOneWay(inner);

    if (flights.length === 0) return { status: 'NO_AVAILABILITY' };

    if (issues.length > 0) {
      return { status: 'PARSE_MISSING', reason: issues.join('; '), flights };
    }

    return { status: 'OK', flights };
  } catch (e: any) {
    return { status: 'PARSE_ERROR', reason: e.message };
  }
}
