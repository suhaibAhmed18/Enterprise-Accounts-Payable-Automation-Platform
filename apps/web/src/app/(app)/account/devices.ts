// What the browser says about itself, in words that people know. The order counts: Edge and Opera also call themselves Chrome, and
// Chrome calls itself Safari.
const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, 'an iPhone'],
  [/iPad/, 'an iPad'],
  [/Android/, 'an Android device'],
  [/CrOS/, 'a Chromebook'],
  [/Windows/, 'Windows'],
  [/Mac OS X/, 'a Mac'],
  [/Linux/, 'Linux'],
];

/** "Chrome on Windows". */
export function sayDevice(agent: string | null): string {
  const browser = BROWSERS.find(([r]) => r.test(agent ?? ''))?.[1];
  const system = SYSTEMS.find(([r]) => r.test(agent ?? ''))?.[1];
  return browser && system ? `${browser} on ${system}` : (browser ?? (system ? `A browser on ${system}` : 'A browser that does not say its name'));
}
