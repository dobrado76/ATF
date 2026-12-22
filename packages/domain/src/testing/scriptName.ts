const FILE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._ -]{0,119}\.(?:js|mjs|cjs|ts)$/i;
const RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

export function isValidScriptName(value: unknown): value is string {
  return typeof value === 'string' && FILE_NAME.test(value) && !RESERVED.test(value);
}

export function isTestCompleteImportedScriptName(value: string): boolean {
  return /^TC-[a-f0-9]{8}-/i.test(value);
}
