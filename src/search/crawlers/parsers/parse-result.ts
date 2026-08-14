import { ParsedFlight } from '../../search.interfaces';

export type ParseResult =
  | { status: 'OK'; flights: ParsedFlight[] }
  | { status: 'NO_AVAILABILITY' }
  | { status: 'PARSE_ERROR'; reason: string }
  // PARSE_MISSING é tratado como OK pro resto do sistema (persiste os voos
  // normalmente) — a diferença é só um log técnico interno do motivo. Nunca
  // deve descartar resultados válidos por causa de campo(s) faltando em
  // outro voo da mesma resposta.
  | { status: 'PARSE_MISSING'; reason: string; flights: ParsedFlight[] };
