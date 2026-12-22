import type { NxAdapterSpec, NxTestAction } from './types.js';

const PROMPTS: Record<string, readonly string[]> = {
  DELETETRUSSES: ['a', 'y'],
  DELETEHIPSETS: ['a', 'y'],
  DELETEWALLCOMPONENTS: ['a'],
  INSERTMULTIPLETRUSSES: ['a'],
  BUILDHIPCOMPONENTS: ['a'],
  DESIGNTRUSSES: ['a', 'y'],
  BUILDROOFTIEDOWNS: [],
  REBUILDHIPSETTRUSSCONNECTIONS: [],
  BUILDWALLPANEL: ['a'],
  EXPORTTOCMD: [],
  EXPORTBOM: [],
};

/**
 * Import only the command/prompt vocabulary observed in the supplied NX macros.
 * The terminal _STOPSCRIPT ends the source macro; it must not stop ATF's
 * subsequent completion-manifest commands in the generated batch.
 */
export function parseNxImportedScript(source: string): { actions: NxTestAction[]; hadStopScript: boolean } {
  if (source.length > 65536 || Array.from(source).some((char) => {
    const code = char.charCodeAt(0);
    return (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127;
  })) {
    throw new Error('NX script is too large or contains control characters.');
  }
  const lines = source.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  if (!lines.length) throw new Error('NX script is empty.');
  const actions: NxTestAction[] = [];
  let hadStopScript = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    const command = line.toUpperCase();
    if (command === '_STOPSCRIPT') {
      if (i !== lines.length - 1 || actions.length === 0) throw new Error('_STOPSCRIPT must follow the final command.');
      hadStopScript = true;
      break;
    }
    if (!Object.prototype.hasOwnProperty.call(PROMPTS, command)) {
      throw new Error(`Unsupported NX command at line ${i + 1}: ${line || '(empty)'}.`);
    }
    actions.push({ op: 'run_command', command: line });
    for (const prompt of PROMPTS[command]!) {
      i++;
      const actual = lines[i]?.trim();
      if (actual?.toLowerCase() !== prompt) {
        throw new Error(`Expected prompt response "${prompt}" at line ${i + 1}.`);
      }
      actions.push({ op: 'run_command', command: actual });
    }
  }
  return { actions, hadStopScript };
}

export function validateImportedNxScript(spec: NxAdapterSpec): void {
  if (spec.importedScript === undefined) return;
  const imported = parseNxImportedScript(spec.importedScript);
  if (spec.mode !== 'scr_batch' || JSON.stringify(spec.actions) !== JSON.stringify(imported.actions)) {
    throw new Error('Imported script actions do not match the reviewed source or use .scr batch mode.');
  }
  if (!/^[a-zA-Z0-9_ .\\/-]+\.dwg$/i.test(spec.drawingFile)
    || spec.drawingFile.startsWith('/') || spec.drawingFile.startsWith('\\')
    || spec.drawingFile.split(/[\\/]/).some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Imported scripts require a safe fixture-relative .dwg drawing path.');
  }
}
