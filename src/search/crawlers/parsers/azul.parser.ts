import { ParsedFlight, FlightLeg } from '../../search.interfaces';
import { ParseResult } from './parse-result';

interface ExtractedFields {
  uid: string;
  std?: string;
  sta?: string;
  depAirport: string;
  arrAirport: string;
  durHours: number;
  durMinutes: number;
  stops: number;
  flightCode?: string;
  availableSeats: number | null;
  legs?: FlightLeg[];
  airline: string;
}

// A Azul não manda nome de companhia em lugar nenhum da resposta, só o
// código do operador real (identifier.operatedBy, que pode divergir do
// carrierCode "AD" em voos com conexão operados por parceiro). Sem uma
// tabela de nomes, usamos "Azul" pro código AD e o próprio código nos
// demais casos — melhor que inventar um nome que não temos confirmação.
function resolveOperatorName(code: string | undefined): string {
  if (!code || code === 'AD') return 'Azul';
  return code;
}

// fare.cabin vem sempre null na Azul, não dá pra usar. fare.productClass.category
// só é confiável em voos internacionais ("Economy"/"Business" de verdade); em
// domésticos vem o nome do produto tarifário (ex: "Regular"/"Azul"), não uma
// cabine — não tem distinção de cabine em voos domésticos, tudo é ECONOMIC.
function resolveCabin(fare: any): string {
  const category: string = fare?.productClass?.category || '';
  return category.toUpperCase() === 'BUSINESS' ? 'BUSINESS' : 'ECONOMIC';
}

function extractJourneyFields(journey: any): ExtractedFields {
  const identifier = journey.identifier || {};
  const segments: any[] = journey.segments || [];
  const connections = identifier.connections;

  const carrier = identifier.carrierCode || '';
  const flightNum = identifier.flightNumber || '';
  const uid = journey.journeyKey || `${carrier}${flightNum}`;

  const std = identifier.std;
  const sta = identifier.sta;
  const duration = identifier.duration || {};
  const durHours = duration.hours ?? 0;
  const durMinutes = duration.minutes ?? 0;

  const depAirport = identifier.departureStation || '';
  const arrAirport = identifier.arrivalStation || '';

  let stops: number;
  if (Array.isArray(connections)) stops = connections.length;
  else stops = Math.max(0, segments.length - 1);

  let flightCode: string | undefined;
  if (segments.length) {
    const codes = segments
      .map((s) => {
        const id = s.identifier || {};
        return `${id.carrierCode || ''}${id.flightNumber || ''}`.trim();
      })
      .filter(Boolean);
    flightCode = codes.join(', ') || undefined;
  } else {
    flightCode = `${carrier}${flightNum}`.trim() || undefined;
  }

  // Assentos: mínimo entre todos os legs
  const allRemaining: number[] = [];
  for (const seg of segments) {
    for (const leg of seg.legs || []) {
      const remaining = leg.legInfo?.remainingSeats;
      if (remaining != null) allRemaining.push(remaining);
    }
  }
  const availableSeats = allRemaining.length ? Math.min(...allRemaining) : null;

  let legs: FlightLeg[] | undefined;
  if (segments.length > 1) {
    legs = segments.map((seg) => {
      const segId = seg.identifier || {};
      return {
        flightCode: `${segId.carrierCode || ''}${segId.flightNumber || ''}`.trim(),
        // cabin é decidido por fare (uma mesma rota pode ter opção Economy e
        // Business), não por segmento — preenchido depois, por fare, em parseMilesResponse.
        cabin: '',
        airline: resolveOperatorName(segId.operatedBy || segId.carrierCode),
        aircraft: seg.equipment?.name || undefined,
        departure: {
          date: segId.std || '',
          airport: segId.departureStation || '',
        },
        arrival: {
          date: segId.sta || '',
          airport: segId.arrivalStation || '',
        },
      } as FlightLeg;
    });
    legs.sort((a, b) => (a.arrival.date || '').localeCompare(b.arrival.date || ''));
  }

  const airline = legs
    ? [...new Set(legs.map((l) => l.airline).filter(Boolean))].join(' / ')
    : resolveOperatorName(identifier.operatedBy || carrier);

  return { uid, std, sta, depAirport, arrAirport, durHours, durMinutes, stops, flightCode, availableSeats, legs, airline };
}

function parseMilesResponse(data: any): ParseResult {
  if (!Array.isArray(data?.data?.trips)) {
    return { status: 'PARSE_ERROR', reason: 'campo data.trips ausente ou inválido' };
  }

  const flights: ParsedFlight[] = [];
  const missingFieldIssues: string[] = [];

  try {
    for (const trip of data.data.trips) {
      for (const journey of trip.journeys || []) {
        if (!(journey.status?.available ?? true)) continue;
        const availableFares = (journey.fares || []).filter((f: any) => f.available ?? true);
        if (!availableFares.length) continue;

        const fields = extractJourneyFields(journey);

        for (const fare of availableFares) {
          const paxPoints: any[] = fare.paxPoints || [];
          const level = paxPoints[0]?.levels?.[0] || {};
          const rawMiles = level.points?.discountedAmount ?? level.points?.amount;
          const cabin = resolveCabin(fare);
          // Quando a journey tem mais de uma fare (cabines diferentes), o
          // uid original se repetiria — desambigua com a classe/fare key.
          const uid =
            availableFares.length > 1 ? `${fields.uid}-${fare.classOfService || fare.key || cabin}` : fields.uid;

          const flightRef = `uid=${uid}`;
          if (!fields.uid) missingFieldIssues.push(`uid ausente (${flightRef})`);
          if (!fields.airline) missingFieldIssues.push(`airline ausente (${flightRef})`);
          if (!fields.depAirport) missingFieldIssues.push(`aeroporto de partida ausente (${flightRef})`);
          if (!fields.arrAirport) missingFieldIssues.push(`aeroporto de chegada ausente (${flightRef})`);
          if (fields.availableSeats == null) missingFieldIssues.push(`availableSeats ausente (${flightRef})`);
          if (rawMiles == null) missingFieldIssues.push(`miles ausente (${flightRef})`);
          if (!fields.std || !fields.sta) missingFieldIssues.push(`duration/horários ausentes (${flightRef})`);

          const flight: ParsedFlight = {
            uid,
            airline: fields.airline,
            cabin,
            availableSeats: fields.availableSeats,
            stops: fields.stops,
            departure: {
              ...(fields.flightCode ? { flightCode: fields.flightCode } : {}),
              date: fields.std || '',
              airport: fields.depAirport,
              name: '',
            },
            arrival: {
              date: fields.sta || '',
              airport: fields.arrAirport,
              name: '',
            },
            duration: { hours: fields.durHours, minutes: fields.durMinutes },
            miles: rawMiles || undefined,
            currency: 'BRL',
          };
          if (fields.legs) flight.legs = fields.legs.map((leg) => ({ ...leg, cabin }));
          flights.push(flight);
        }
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

export function parseAzulResponse(milesData: any): ParseResult {
  return parseMilesResponse(milesData);
}
