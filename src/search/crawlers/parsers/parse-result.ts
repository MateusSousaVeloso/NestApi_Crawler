import { ParsedFlight } from '../../search.interfaces';

export type ParseResult =
  | { status: 'OK'; flights: ParsedFlight[] }
  | { status: 'NO_AVAILABILITY' }
  | { status: 'PARSE_ERROR'; reason: string }
  | { status: 'PARSE_MISSING'; reason: string };
