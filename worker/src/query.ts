// Vocabulary bridges between everyday wording and the Act's drafting.
const SYNONYMS: [RegExp, string][] = [
  [/\bdeepfakes?\b/i, 'deep fake'],
  [/\b(start|begin|deadline|dates?|when)\b/i, 'application apply'],
  [/\b(fines?|sanctions?)\b/i, 'penalties'],
  [/\b(chatbots?|assistant)\b/i, 'interact directly natural persons'],
  [/\b(watermark\w*|label\w*)\b/i, 'marked machine-readable artificially generated'],
  [/\b(ban|banned|forbidden)\b/i, 'prohibited'],
];
export function expandQuery(q: string) {
  return SYNONYMS.reduce((acc, [re, add]) => (re.test(q) ? `${acc} ${add}` : acc), q);
}

