import { ParsedFlight, FlightLeg } from '../../search.interfaces';
import { ParseResult } from './parse-result';

interface CopaCarrier {
  flightNumber?: string;
  airlineCode?: string;
  airlineName?: string;
}

interface CopaEndpoint {
  airportCode?: string;
  airportName?: string;
  flightDate?: string;
  flightTime?: string;
}

interface CopaFlight {
  marketingCarrier?: CopaCarrier;
  operatingCarrier?: CopaCarrier | null;
  arrival?: CopaEndpoint;
  departure?: CopaEndpoint;
  aircraftName?: string;
}

interface CopaOffer {
  id: string;
  pricePerAdult?: { miles?: number; taxes?: number };
  fareFamily?: { code?: string; name?: string };
}

interface CopaSolution {
  numberOfLayovers?: number;
  journeyTime?: string;
  flights?: CopaFlight[];
  offers?: CopaOffer[];
}

function parseJourneyTime(journeyTime?: string): { hours: number; minutes: number } {
  const match = /PT(?:(\d+)H)?(?:(\d+)M)?/.exec(journeyTime || '');
  return {
    hours: Number(match?.[1] || 0),
    minutes: Number(match?.[2] || 0),
  };
}

function combineDateTime(endpoint?: CopaEndpoint): string {
  if (!endpoint?.flightDate) return '';
  return `${endpoint.flightDate}T${endpoint.flightTime || '00:00'}:00`;
}

// Não tem campo de cabine explícito — só o nome legível da fare family
// ("Executiva Standard", "Econômica Saver").
function resolveCabin(fareFamilyName?: string): string {
  const name = (fareFamilyName || '').toUpperCase();
  if (name.includes('EXECUTIV') || name.includes('BUSINESS')) return 'BUSINESS';
  return 'ECONOMIC';
}

function buildFlightCode(flights: CopaFlight[]): string {
  return flights
    .map((f) => `${f.marketingCarrier?.airlineCode || ''}${f.marketingCarrier?.flightNumber || ''}`)
    .filter(Boolean)
    .join(', ');
}

function resolveAirline(flights: CopaFlight[]): string {
  const names = [...new Set(flights.map((f) => f.marketingCarrier?.airlineName).filter(Boolean))];
  return names.join(' / ') || '';
}

function buildLegs(flights: CopaFlight[], cabin: string): FlightLeg[] | undefined {
  if (flights.length <= 1) return undefined;
  return flights.map((f) => ({
    flightCode: `${f.marketingCarrier?.airlineCode || ''}${f.marketingCarrier?.flightNumber || ''}`,
    cabin,
    airline: f.operatingCarrier?.airlineName || f.marketingCarrier?.airlineName,
    aircraft: f.aircraftName,
    departure: {
      date: combineDateTime(f.departure),
      airport: f.departure?.airportCode || '',
    },
    arrival: {
      date: combineDateTime(f.arrival),
      airport: f.arrival?.airportCode || '',
    },
  }));
}

export function parseCopaResponse(data: any): ParseResult {
  if (!Array.isArray(data?.solutions)) {
    return { status: 'PARSE_ERROR', reason: 'campo solutions ausente ou inválido' };
  }

  const currency: string = data.currency?.code || 'USD';
  const flightsList: ParsedFlight[] = [];
  const missingFieldIssues: string[] = [];

  try {
    for (const solution of data.solutions as CopaSolution[]) {
      const flights = solution.flights || [];
      if (!flights.length) continue;

      const airline = resolveAirline(flights);
      const firstFlight = flights[0];
      const lastFlight = flights[flights.length - 1];

      for (const offer of solution.offers || []) {
        const cabin = resolveCabin(offer.fareFamily?.name);
        const legs = buildLegs(flights, cabin);

        const flightRef = `uid=${offer.id}`;
        if (!firstFlight.departure?.airportCode) missingFieldIssues.push(`aeroporto de partida ausente (${flightRef})`);
        if (!lastFlight.arrival?.airportCode) missingFieldIssues.push(`aeroporto de chegada ausente (${flightRef})`);
        if (!solution.journeyTime) missingFieldIssues.push(`duration ausente (${flightRef})`);
        if (offer.pricePerAdult?.miles == null) missingFieldIssues.push(`miles ausente (${flightRef})`);

        const flight: ParsedFlight = {
          uid: offer.id,
          airline,
          cabin,
          // Não existe campo de assentos disponíveis em lugar nenhum da
          // resposta da Copa 
          // seta null sempre, em vez de inventar 0 (pareceria esgotado).
          availableSeats: null,
          stops: solution.numberOfLayovers ?? 0,
          departure: {
            flightCode: buildFlightCode(flights) || undefined,
            date: combineDateTime(firstFlight.departure),
            airport: firstFlight.departure?.airportCode || '',
            name: firstFlight.departure?.airportName || '',
          },
          arrival: {
            date: combineDateTime(lastFlight.arrival),
            airport: lastFlight.arrival?.airportCode || '',
            name: lastFlight.arrival?.airportName || '',
          },
          duration: parseJourneyTime(solution.journeyTime),
          miles: offer.pricePerAdult?.miles,
          price: offer.pricePerAdult?.taxes,
          currency,
        };

        if (legs) flight.legs = legs;

        flightsList.push(flight);
      }
    }
  } catch (e: any) {
    return { status: 'PARSE_ERROR', reason: e.message };
  }

  if (flightsList.length === 0) return { status: 'NO_AVAILABILITY' };

  if (missingFieldIssues.length > 0) {
    return { status: 'PARSE_MISSING', reason: missingFieldIssues.join('; '), flights: flightsList };
  }

  return { status: 'OK', flights: flightsList };
}
