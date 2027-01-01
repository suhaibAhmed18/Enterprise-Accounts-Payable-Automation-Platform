/*
 * JSON without floats. Business Central writes amounts as JSON numbers, and JSON.parse would turn
 * 1234567890123456.78 into 1234567890123456.8. Numbers are therefore read as the text that was sent,
 * and written the same way.
 */

type Reviver = (key: string, value: unknown, context: { source?: string }) => unknown;

const exactJson = JSON as unknown as {
  parse(text: string, reviver: Reviver): unknown;
  rawJSON(text: string): unknown;
};

/** Every number comes back as text. */
export function parseExact(text: string): unknown {
  return exactJson.parse(text, (_key, value, context) => (typeof value === 'number' ? context.source : value));
}

/** Makes JSON.stringify write this text as a number. */
export const exactNumber = (text: string): unknown => exactJson.rawJSON(text);
