import { ParsedFlight, FlightLeg } from '../../search.interfaces';
import { ParseResult } from './parse-result';

const CABIN_TIERS: Record<string, number> = { ECONOMIC: 0, PREMIUM_ECONOMIC: 1, BUSINESS: 2, FIRST: 3 };

function normalizeCabin(raw: string | undefined): string {
  if (raw === 'ECONOMY') return 'ECONOMIC';
  return raw || 'ECONOMIC';
}

// A Iberia permite cabine mista numa mesma conexão (ex: ECONOMY no 1º trecho,
// BUSINESS no 2º) — cada leg guarda sua própria cabine real, mas o contrato
// (ParsedFlight.cabin) espera um valor único por voo. Fixamos a cabine do voo 
// como a de menorV tier entre os legs
// — o front mostra a diferença por leg depois.
function lowestCabin(cabins: string[]): string {
  if (!cabins.length) return 'ECONOMIC';
  return cabins.reduce((lowest, c) => ((CABIN_TIERS[c] ?? 0) < (CABIN_TIERS[lowest] ?? 0) ? c : lowest));
}

export function parseIberiaResponse(data: any): ParseResult {
  if (!Array.isArray(data?.originDestinations)) {
    return { status: 'PARSE_ERROR', reason: 'campo originDestinations ausente ou inválido' };
  }

  const flights: ParsedFlight[] = [];
  const seen = new Set<string>();
  const missingFieldIssues: string[] = [];

  try {
    for (const od of data.originDestinations) {
      for (const slice of od.slices || []) {
        const segs: any[] = slice.segments || [];
        if (!segs.length) continue;

        const firstSeg = segs[0];
        const lastSeg  = segs[segs.length - 1];

        // Um mesmo slice pode ter mais de uma offer (ex: BUSINESS e ECONOMY
        // pro mesmo horário)
        const offers: any[] = firstSeg.offers || [];
        if (!offers.length) continue;

        const durationMin: number = slice.duration ?? 0;
        const flightCode = segs
          .map((s: any) => `${s.flight?.marketingCarrier?.code ?? ''}${s.flight?.marketingFlightNumber ?? ''}`)
          .join(', ');

        for (const offer of offers) {
          const uid = offer.offerId || `IB-${slice.sliceId}`;
          if (seen.has(uid)) continue;
          seen.add(uid);

          const cabin = normalizeCabin(offer.bookingClass);
          const availableSeats: number | null = offer.remainingSeats ?? null;
          // totalPrice.fare já é o valor em pontos (AVIOS) — tratamos como
          // milhas normais por ora; a Iberia não manda preço em dinheiro nessa 
          // busca (payWithAvios: true), então não tem o que preencher.
          const miles: number | undefined = offer.totalPrice?.fare ?? undefined;

          const flightRef = `uid=${uid}`;
          if (!offer.bookingClass) missingFieldIssues.push(`cabin ausente (${flightRef})`);
          if (offer.remainingSeats == null) missingFieldIssues.push(`availableSeats ausente (${flightRef})`);
          if (offer.totalPrice?.fare == null) missingFieldIssues.push(`miles ausente (${flightRef})`);

          const legs: FlightLeg[] = segs.map((s: any) => ({
            flightCode: `${s.flight?.marketingCarrier?.code ?? ''}${s.flight?.marketingFlightNumber ?? ''}`,
            // cada segmento pode ter sua própria offer/cabine (voo com
            // cabine mista) — usa a do próprio trecho, com fallback pra
            // cabine da offer selecionada só se o segmento não tiver a sua.
            cabin: normalizeCabin(s.offers?.[0]?.bookingClass) || cabin,
            airline: s.flight?.marketingCarrier?.name,
            aircraft: s.flight?.aircraft?.description ?? '',
            departure: {
              date:    s.departureDateTime ?? '',
              airport: s.departure?.airport?.code ?? '',
            },
            arrival: {
              date:    s.arrivalDateTime ?? '',
              airport: s.arrival?.airport?.code ?? '',
            },
          }));

          flights.push({
            uid,
            airline: firstSeg.flight?.marketingCarrier?.name ?? 'Iberia',
            cabin: lowestCabin(legs.map((l) => l.cabin)),
            availableSeats,
            stops: slice.stopsNumber ?? (segs.length - 1),
            departure: {
              flightCode,
              date:    slice.departureDateTime ?? firstSeg.departureDateTime ?? '',
              airport: firstSeg.departure?.airport?.code ?? '',
              name:    firstSeg.departure?.city?.description ?? '',
            },
            arrival: {
              date:    slice.arrivalDateTime ?? lastSeg.arrivalDateTime ?? '',
              airport: lastSeg.arrival?.airport?.code ?? '',
              name:    lastSeg.arrival?.city?.description ?? '',
            },
            duration: {
              hours:   Math.floor(durationMin / 60),
              minutes: durationMin % 60,
            },
            miles,
            legs,
          });
        }
      }
    }
  } catch (e: any) {
    return { status: 'PARSE_ERROR', reason: e.message };
  }

  if (flights.length === 0) return { status: 'NO_AVAILABILITY' };

  if (missingFieldIssues.length > 0) {
    return { status: 'PARSE_MISSING', reason: missingFieldIssues.join('; ') };
  }

  return { status: 'OK', flights };
}
