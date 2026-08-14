import { ParsedFlight, FlightLeg } from '../../search.interfaces';
import { ParseResult } from './parse-result';

const CABIN_MAP: Record<string, string> = {
  COACH: 'ECONOMIC',
  PREMIUM_ECONOMY: 'PREMIUM',
  BUSINESS: 'BUSINESS',
  FIRST: 'FIRST',
};

interface AALegProductDetail {
  productType?: string;
  cabinType?: string;
}

interface AASegmentLeg {
  aircraft?: { name?: string; shortName?: string };
  productDetails?: AALegProductDetail[];
}

interface AASegment {
  flight?: { carrierCode?: string; carrierName?: string; flightNumber?: string };
  departureDateTime?: string;
  arrivalDateTime?: string;
  origin?: { code?: string; name?: string };
  destination?: { code?: string; name?: string };
  legs?: AASegmentLeg[];
}

interface AAPricingDetail {
  productType?: string;
  benefitKey?: string;
  productAvailable?: boolean;
  seatsRemaining?: number;
  perPassengerAwardPoints?: number | string;
  allPassengerDisplayTotal?: { amount?: number; currency?: string };
  solutionID?: string;
}

interface AASlice {
  hash?: string;
  stops?: number;
  durationInMinutes?: number;
  carrierNames?: string[];
  origin?: { code?: string; name?: string };
  destination?: { code?: string; name?: string };
  departureDateTime?: string;
  arrivalDateTime?: string;
  segments?: AASegment[];
  pricingDetail?: AAPricingDetail[];
}

function buildFlightCode(segments: AASegment[]): string {
  return segments
    .map((seg) => `${seg.flight?.carrierCode || ''}${seg.flight?.flightNumber || ''}`)
    .filter(Boolean)
    .join(', ');
}

function buildLegs(segments: AASegment[], cabinRaw: string, cabin: string): FlightLeg[] | undefined {
  if (segments.length <= 1) return undefined;
  return segments.map((seg) => {
    const legInfo = seg.legs?.[0];
    // Cada trecho pode ter cabines diferentes disponíveis (ex: COACH e FIRST
    // no mesmo leg) — casa com o productType da fare escolhida pra esse voo;
    // se esse trecho não tiver essa cabine específica, cai pra cabine geral.
    const matchedProduct = legInfo?.productDetails?.find((pd) => pd.productType === cabinRaw);
    const legCabinRaw = matchedProduct?.cabinType || matchedProduct?.productType;
    const legCabin = legCabinRaw ? CABIN_MAP[legCabinRaw] || legCabinRaw : cabin;

    return {
      flightCode: `${seg.flight?.carrierCode || ''}${seg.flight?.flightNumber || ''}`,
      cabin: legCabin,
      airline: seg.flight?.carrierName,
      aircraft: legInfo?.aircraft?.name || legInfo?.aircraft?.shortName,
      departure: {
        date: seg.departureDateTime || '',
        airport: seg.origin?.code || '',
      },
      arrival: {
        date: seg.arrivalDateTime || '',
        airport: seg.destination?.code || '',
      },
    };
  });
}

export function parseAAResponse(data: any): ParseResult {
  if (!Array.isArray(data?.slices)) {
    return { status: 'PARSE_ERROR', reason: 'campo slices ausente ou inválido' };
  }

  const flights: ParsedFlight[] = [];
  const missingFieldIssues: string[] = [];

  try {
    for (const slice of data.slices as AASlice[]) {
      const segments = slice.segments || [];
      const airline = slice.carrierNames?.[0] || segments[0]?.flight?.carrierName || '';

      for (const pricing of slice.pricingDetail || []) {
        if (!pricing.productAvailable) continue;

        const cabinRaw = pricing.productType || pricing.benefitKey || '';
        const cabin = CABIN_MAP[cabinRaw] || cabinRaw || 'ECONOMIC';
        const miles = Number(pricing.perPassengerAwardPoints ?? 0) || undefined;
        const legs = buildLegs(segments, cabinRaw, cabin);

        const uid = pricing.solutionID || `${slice.hash || ''}-${cabinRaw}`;
        const flightRef = `uid=${uid}`;
        if (!slice.origin?.code) missingFieldIssues.push(`aeroporto de partida ausente (${flightRef})`);
        if (!slice.destination?.code) missingFieldIssues.push(`aeroporto de chegada ausente (${flightRef})`);
        if (!slice.durationInMinutes) missingFieldIssues.push(`duration ausente (${flightRef})`);
        if (miles == null) missingFieldIssues.push(`miles ausente (${flightRef})`);

        const flight: ParsedFlight = {
          uid,
          airline,
          cabin,
          // A AA nunca preenche seatsRemaining de verdade nesse endpoint —
          // confirmado que vem 0 tanto pra fares disponíveis quanto
          // indisponíveis. Em vez de mostrar "0 assentos" (parece esgotado),
          // fica null (desconhecido) sempre, pra não o bot deduzir errado.
          availableSeats: null,
          stops: slice.stops ?? 0,
          departure: {
            flightCode: buildFlightCode(segments) || undefined,
            date: slice.departureDateTime || '',
            airport: slice.origin?.code || '',
            name: slice.origin?.name || '',
          },
          arrival: {
            date: slice.arrivalDateTime || '',
            airport: slice.destination?.code || '',
            name: slice.destination?.name || '',
          },
          duration: {
            hours: Math.floor((slice.durationInMinutes ?? 0) / 60),
            minutes: (slice.durationInMinutes ?? 0) % 60,
          },
          miles,
          price: pricing.allPassengerDisplayTotal?.amount,
          currency: pricing.allPassengerDisplayTotal?.currency,
        };

        if (legs) flight.legs = legs;

        flights.push(flight);
      }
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
