import path from 'node:path';
import ts from 'typescript';

export type CompatibilityStep =
  | { kind: 'log' | 'start-log'; text: string }
  | { kind: 'end-log' | 'activate' }
  | { kind: 'delay' | 'wait-command' | 'wait-bom'; timeoutMs: number }
  | { kind: 'keys'; text: string }
  | { kind: 'nx-script'; name: string }
  | { kind: 'call-routine'; routine: 'RunScript' };

export type CompatibilityDiagnostic = { file: string; line: number; message: string };

/** Compile a deliberately small, non-evaluating subset of TestComplete JavaScript. */
export function compileTestCompleteRoutine(
  fileName: string, text: string, routineName: string,
): { steps: CompatibilityStep[]; diagnostics: CompatibilityDiagnostic[] } {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const diagnostics: CompatibilityDiagnostic[] = [];
  const steps: CompatibilityStep[] = [];
  for (const diagnostic of ts.transpileModule(text, { fileName, reportDiagnostics: true }).diagnostics ?? []) {
    if (diagnostic.category !== ts.DiagnosticCategory.Error) continue;
    diagnostics.push({
      file: fileName,
      line: source.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1,
      message: ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
    });
  }
  if (diagnostics.length) return { steps, diagnostics };
  const fail = (node: ts.Node, message: string) => {
    diagnostics.push({ file: fileName, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, message });
  };
  const routines = source.statements.filter((node): node is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(node) && node.name?.text === routineName);
  if (routines.length > 1) return { steps: [], diagnostics: [{ file: fileName, line: 1, message: `Duplicate routine ${routineName}.` }] };
  const routine = routines[0];
  if (!routine?.body) return { steps: [], diagnostics: [{ file: fileName, line: 1, message: `Routine ${routineName} not found.` }] };
  if (routine.asteriskToken || routine.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword)) {
    fail(routine, 'Async and generator routines are not supported.');
  }
  const values = new Map<string, string>();
  for (const parameter of routine.parameters) {
    if (!ts.isIdentifier(parameter.name) || parameter.initializer || parameter.dotDotDotToken) {
      fail(parameter, 'Unsupported routine parameter.');
    } else {
      values.set(parameter.name.text, `{${parameter.name.text}}`);
    }
  }
  const stringValue = (node: ts.Expression): string | undefined => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (ts.isIdentifier(node)) return values.get(node.text);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = stringValue(node.left);
      const right = stringValue(node.right);
      return left === undefined || right === undefined ? undefined : left + right;
    }
    return undefined;
  };
  const numberValue = (node: ts.Expression | undefined): number | undefined => {
    if (!node || !ts.isNumericLiteral(node)) return undefined;
    const value = Number(node.text);
    return Number.isSafeInteger(value) && value >= 0 && value <= 600_000 ? value : undefined;
  };
  for (const statement of routine.body.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const value = declaration.initializer && stringValue(declaration.initializer);
        if (!ts.isIdentifier(declaration.name) || value === undefined || values.has(declaration.name.text)) {
          fail(declaration, 'Only unique literal string variables are supported.');
        } else values.set(declaration.name.text, value);
      }
      continue;
    }
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) {
      fail(statement, 'Unsupported statement; no part of this routine will run.');
      continue;
    }
    const call = statement.expression;
    const name = call.expression.getText(source);
    const args = call.arguments;
    if ((name === 'LogStep' || name === 'StartJobLog') && args.length === 1) {
      const value = stringValue(args[0]!);
      if (value === undefined || value.length > 4096) fail(call, 'Expected a bounded literal or parameter string.');
      else steps.push({ kind: name === 'LogStep' ? 'log' : 'start-log', text: value });
    } else if (name === 'EndJobLog' && args.length === 0) {
      steps.push({ kind: 'end-log' });
    } else if (name === 'RunScript' && args.length === 1) {
      const value = stringValue(args[0]!);
      if (value === undefined || !value || value.length > 120 || /[\\/:\0]/.test(value) || value.includes('..')) {
        fail(call, 'RunScript requires a bounded job name without a path or traversal.');
      } else {
        steps.push({ kind: 'call-routine', routine: 'RunScript' });
      }
    } else if (name === 'Delay' && args.length === 1) {
      const timeoutMs = numberValue(args[0]);
      if (timeoutMs === undefined || timeoutMs > 10_000) fail(call, 'Delay must be a literal from 0 to 10000 ms.');
      else steps.push({ kind: 'delay', timeoutMs });
    } else if (/^WaitForScriptExecution(?:AndAddDealy|AndAddDelay)?$/.test(name) && args.length === 2) {
      const timeoutMs = numberValue(args[0]);
      if (timeoutMs === undefined || stringValue(args[1]!) === undefined) fail(call, 'Invalid command wait arguments.');
      else steps.push({ kind: 'wait-command', timeoutMs });
    } else if (name === 'WaitForBOMFile' && args.length === 3) {
      const timeoutMs = numberValue(args[0]);
      if (timeoutMs === undefined || stringValue(args[1]!) === undefined || stringValue(args[2]!) === undefined) {
        fail(call, 'Invalid BOM wait arguments.');
      } else steps.push({ kind: 'wait-bom', timeoutMs });
    } else if (name === 'Aliases.NX.wndIntelliCADPro8ApplicationWindow.Activate' && args.length === 0) {
      steps.push({ kind: 'activate' });
    } else if (name === 'Aliases.NX.wndIntelliCADPro8ApplicationWindow.Keys' && args.length === 1) {
      const value = stringValue(args[0]!);
      if (value === 'SCRIPT[Enter]') steps.push({ kind: 'keys', text: value });
      else if (value && value.endsWith('[Enter]')) {
        const file = value.slice(0, -'[Enter]'.length);
        const parts = file.split(/[\\/]/);
        const base = path.win32.basename(file);
        if (parts.includes('..') || !/^Script[123]\.scr$/i.test(base) || file.includes('{')) {
          fail(call, 'Only Script1.scr, Script2.scr and Script3.scr without traversal are supported.');
        } else steps.push({ kind: 'nx-script', name: base });
      } else fail(call, 'Unsupported NX key sequence.');
    } else {
      fail(call, `Unsupported call: ${name}.`);
    }
  }
  return { steps: diagnostics.length ? [] : steps, diagnostics };
}
