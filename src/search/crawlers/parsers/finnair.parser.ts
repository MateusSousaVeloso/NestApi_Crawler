import { ParsedFlight, FlightLeg } from '../../search.interfaces';
import { ParseResult } from './parse-result';

const CABIN_MAP: Record<string, string> = {
  ECONOMY: 'ECONOMIC',
  PREMIUM_ECONOMY: 'PREMIUM_ECONOMIC',
  BUSINESS: 'BUSINESS',
  FIRST: 'FIRST',
};

interface FinnairOffer {
  offerId: string;
  outboundId: string;
  outboundFareFamily: string;
  outboundFareInformation?: { cabinClass?: string }[];
  outboundPointsPrice?: string;
  outboundPrice?: string;
}

interface FinnairItinerarySegment {
  type?: string;
  flightNumber?: string;
  operatingAirline?: { code?: string; name?: string };
  aircraftName?: string;
  departure?: { dateTime?: string; locationCode?: string };
  arrival?: { dateTime?: string; locationCode?: string };
}

interface FinnairOutbound {
  departure?: { dateTime?: string; locationCode?: string };
  arrival?: { dateTime?: string; locationCode?: string };
  duration?: { hours?: number; minutes?: number };
  stops?: number;
  itinerary?: FinnairItinerarySegment[];
  operatingAirlineCodes?: string[];
  uniqueAirlineNames?: string[];
  quotas?: Record<string, number | null>;
}

function flightSegments(outbound: FinnairOutbound): FinnairItinerarySegment[] {
  return (outbound.itinerary || []).filter((seg) => seg.type === 'FLIGHT' || seg.flightNumber);
}

function resolveSegmentAirline(
  seg: FinnairItinerarySegment,
  airlines: Record<string, { name?: string }>,
): string {
  const code = seg.operatingAirline?.code;
  if (code && airlines[code]?.name) return airlines[code].name as string;
  return seg.operatingAirline?.name || code || '';
}

function resolveAirlineName(
  outbound: FinnairOutbound,
  airlines: Record<string, { name?: string }>,
): string {
  const firstSeg = flightSegments(outbound)[0];
  const code = outbound.operatingAirlineCodes?.[0] || firstSeg?.operatingAirline?.code;
  if (code && airlines[code]?.name) return airlines[code].name as string;
  return outbound.uniqueAirlineNames?.[0] || firstSeg?.operatingAirline?.name || code || '';
}

function buildFlightCode(outbound: FinnairOutbound): string {
  return flightSegments(outbound)
    .map((seg) => seg.flightNumber || '')
    .filter(Boolean)
    .join(', ');
}

function buildLegs(
  outbound: FinnairOutbound,
  airlines: Record<string, { name?: string }>,
  cabin: string,
): FlightLeg[] | undefined {
  const segments = flightSegments(outbound);
  if (segments.length <= 1) return undefined;
  return segments.map((seg) => ({
    flightCode: seg.flightNumber || '',
    cabin,
    airline: resolveSegmentAirline(seg, airlines),
    aircraft: seg.aircraftName,
    departure: {
      date: seg.departure?.dateTime || '',
      airport: seg.departure?.locationCode || '',
    },
    arrival: {
      date: seg.arrival?.dateTime || '',
      airport: seg.arrival?.locationCode || '',
    },
  }));
}

export function parseFinnairResponse(data: any): ParseResult {
  if (!Array.isArray(data?.offers) || !data?.outbounds || typeof data.outbounds !== 'object') {
    return { status: 'PARSE_ERROR', reason: 'campos offers/outbounds ausentes ou inválidos' };
  }

  const airlines: Record<string, { name?: string }> = data.airlines || {};
  const outbounds: Record<string, FinnairOutbound> = data.outbounds || {};
  const currency: string = data.currency || 'EUR';

  const flights: ParsedFlight[] = [];
  const missingFieldIssues: string[] = [];

  try {
    for (const offer of (data.offers || []) as FinnairOffer[]) {
      const outbound = outbounds[offer.outboundId];
      if (!outbound) continue;

      const miles = Number(offer.outboundPointsPrice ?? 0) || undefined;
      const price = Number(offer.outboundPrice ?? 0) || undefined;
      const cabinRaw = offer.outboundFareInformation?.[0]?.cabinClass || '';
      const cabin = CABIN_MAP[cabinRaw] || cabinRaw || 'ECONOMIC';
      // quotas costuma vir null (não 0) quando a disponibilidade não é
      // informada pra essa fare family — 0 significaria "esgotado de verdade".
      const availableSeats: number | null = outbound.quotas?.[offer.outboundFareFamily] ?? null;

      const flightRef = `uid=${offer.offerId}`;
      if (!outbound.departure?.locationCode) missingFieldIssues.push(`aeroporto de partida ausente (${flightRef})`);
      if (!outbound.arrival?.locationCode) missingFieldIssues.push(`aeroporto de chegada ausente (${flightRef})`);
      if (availableSeats == null) missingFieldIssues.push(`availableSeats ausente (${flightRef})`);
      if (!outbound.duration) missingFieldIssues.push(`duration ausente (${flightRef})`);

      const flight: ParsedFlight = {
        uid: offer.offerId,
        airline: resolveAirlineName(outbound, airlines),
        cabin,
        availableSeats,
        stops: outbound.stops ?? 0,
        departure: {
          flightCode: buildFlightCode(outbound) || undefined,
          date: outbound.departure?.dateTime || '',
          airport: outbound.departure?.locationCode || '',
          name: '',
        },
        arrival: {
          date: outbound.arrival?.dateTime || '',
          airport: outbound.arrival?.locationCode || '',
          name: '',
        },
        duration: {
          hours: outbound.duration?.hours ?? 0,
          minutes: outbound.duration?.minutes ?? 0,
        },
        miles,
        price,
        currency,
      };

      const legs = buildLegs(outbound, airlines, cabin);
      if (legs) flight.legs = legs;

      flights.push(flight);
    }
  } catch (e: any) {
    return { status: 'PARSE_ERROR', reason: e.message };
  }

  if (flights.length === 0) return { status: 'NO_AVAILABILITY' };

  if (missingFieldIssues.length > 0) {
    return { status: 'PARSE_MISSING', reason: missingFieldIssues.join('; '), flights };
  }

  return { status: 'OK', flights };
}
