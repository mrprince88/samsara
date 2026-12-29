/** The Firestore REST API wraps every value in its type. These two unwrap and wrap them. */
type FirestoreValue = Record<string, any>;

export interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
}

function decode(value: FirestoreValue): unknown {
  const [type, inside] = Object.entries(value)[0] ?? [];
  switch (type) {
    case 'integerValue':
    case 'doubleValue':
      return Number(inside);
    case 'timestampValue':
      // Firestore counts in nanoseconds, which not every engine can read.
      return Date.parse(String(inside).replace(/(\.\d{3})\d+/, '$1'));
    case 'arrayValue':
      return ((inside.values ?? []) as FirestoreValue[]).map(decode);
    case 'mapValue':
      return decodeFields(inside.fields);
    case undefined:
      return null;
    default:
      return inside;
  }
}

function encode(value: unknown): FirestoreValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return encodeNumber(value);
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  if (typeof value === 'object') return { mapValue: { fields: encodeFields(value as Record<string, unknown>) } };
  return { stringValue: String(value) };
}

/** JSON has no way to write infinity, so it goes as a word, and whole numbers go as text to keep all their digits. */
function encodeNumber(value: number): FirestoreValue {
  if (Number.isSafeInteger(value)) return { integerValue: String(value) };
  return { doubleValue: Number.isFinite(value) ? value : String(value) };
}

export function decodeFields(fields: Record<string, FirestoreValue> = {}): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, decode(value)]));
}

/** A field without a value is left out rather than sent as nothing. */
export function encodeFields(data: Record<string, unknown>): Record<string, FirestoreValue> {
  const given = Object.entries(data).filter(([, value]) => value !== undefined);
  return Object.fromEntries(given.map(([name, value]) => [name, encode(value)]));
}
