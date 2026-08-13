import { ParsedFlight, FlightLeg } from '../../search.interfaces';
import { ParseResult } from './parse-result';

export function parseSmilesResponse(data: any): ParseResult {
  if (!Array.isArray(data?.requestedFlightSegmentList)) {
    return { status: 'PARSE_ERROR', reason: 'campo requestedFlightSegmentList ausente ou inválido' };
  }

  const rawFlights: any[] = [];
  for (const segment of data.requestedFlightSegmentList) {
    rawFlights.push(...(segment.flightList || []));
  }

  const missingFieldIssues: string[] = [];

  let flights: ParsedFlight[];
  try {
    flights = rawFlights.map((flight) => {
      const fareList: any[] = flight.fareList || [];
      const defaultFare = fareList[0] || {};

      const rawMiles = defaultFare.miles || 0;
      const miles = rawMiles || undefined;

      const dep = flight.departure || {};
      const arr = flight.arrival || {};
      const depAirportCode = dep.airport?.code || '';
      const arrAirportCode = arr.airport?.code || '';

      const duration = flight.duration || {};
      const durHours = duration.hours ?? 0;
      const durMinutes = duration.minutes ?? 0;

      const legList: any[] = flight.legList || [];
      const stops = flight.stops ?? 0;
      const isDirect = stops === 0;

      let flightCode: string | undefined;
      let legs: FlightLeg[] | undefined;

      if (legList.length > 1) {
        const codes = legList
          .map((leg) => {
            const code = leg.operationAirline?.code || leg.marketingAirline?.code || '';
            return `${code}${leg.flightNumber || ''}`.trim();
          })
          .filter(Boolean);
        flightCode = codes.join(', ') || undefined;

        legs = legList.map((leg) => {
          const legCabinRaw = leg.cabin;
          const cabin = legCabinRaw === 'COMFORT' ? 'PREMIUM_ECONOMIC' : legCabinRaw;
          const legCode = (leg.operationAirline?.code || leg.marketingAirline?.code || '') + (leg.flightNumber || '');
          return {
            flightCode: legCode.trim(),
            cabin,
            airline: leg.operationAirline?.name || leg.marketingAirline?.name,
            // leg.equipment é o código IATA de tipo de aeronave (ex: "737", "319"),
            // não o nome — ainda sem tradução pra nome legível.
            aircraft: leg.equipment || undefined,
            departure: {
              date: leg.departure?.date || '',
              airport: leg.departure?.airport?.code || '',
            },
            arrival: {
              date: leg.arrival?.date || '',
              airport: leg.arrival?.airport?.code || '',
            },
          } as FlightLeg;
        });
        legs.sort((a, b) => (a.arrival.date || '').localeCompare(b.arrival.date || ''));
      } else {
        const firstLeg = legList[0];
        const airlineCode = firstLeg?.operationAirline?.code || firstLeg?.marketingAirline?.code || flight.airline?.code || '';
        const flightNumber = firstLeg?.flightNumber || flight.flightNumber || '';
        flightCode = `${airlineCode}${flightNumber}`.trim() || undefined;
      }

      const cabinRaw = flight.cabin;
      const cabin = cabinRaw === 'COMFORT' ? 'PREMIUM_ECONOMIC' : cabinRaw;

      const flightRef = `uid=${flight.uid ?? '?'}`;
      if (!flight.uid) missingFieldIssues.push(`uid ausente (${flightRef})`);
      if (!cabin) missingFieldIssues.push(`cabin ausente (${flightRef})`);
      if (flight.availableSeats == null) missingFieldIssues.push(`availableSeats ausente (${flightRef})`);
      if (!flight.airline?.name) missingFieldIssues.push(`airline ausente (${flightRef})`);
      if (!depAirportCode) missingFieldIssues.push(`aeroporto de partida ausente (${flightRef})`);
      if (!arrAirportCode) missingFieldIssues.push(`aeroporto de chegada ausente (${flightRef})`);
      if (miles == null) missingFieldIssues.push(`miles ausente (${flightRef})`);
      if (!flight.duration) missingFieldIssues.push(`duration ausente (${flightRef})`);

      const parsed: ParsedFlight = {
        uid: flight.uid,
        airline: flight.airline?.name,
        cabin,
        availableSeats: flight.availableSeats ?? null,
        stops,
        departure: {
          ...(isDirect && flightCode ? { flightCode } : {}),
          date: dep.date || '',
          airport: depAirportCode,
          name: dep.airport?.name || '',
        },
        arrival: {
          date: arr.date || '',
          airport: arrAirportCode,
          name: arr.airport?.name || '',
        },
        duration: { hours: durHours, minutes: durMinutes },
        miles,
      };

      if (legs) parsed.legs = legs;
      return parsed;
    });
  } catch (e: any) {
    return { status: 'PARSE_ERROR', reason: e.message };
  }

  if (flights.length === 0) return { status: 'NO_AVAILABILITY' };

  if (missingFieldIssues.length > 0) {
    return { status: 'PARSE_MISSING', reason: missingFieldIssues.join('; '), flights };
  }

  return { status: 'OK', flights };
}
