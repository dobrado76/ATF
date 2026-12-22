/**
 * Ambient stubs for packages that live in the shared main-copy node_modules.
 * The worktree junctions exist but those scoped folders can be empty until the
 * main copy installs; these declarations keep desktop typecheck unblocked.
 */
declare module '@aws-sdk/client-s3' {
  export type S3ClientConfig = Record<string, unknown>;
  export class S3Client {
    constructor(config?: S3ClientConfig);
    send(command: unknown): Promise<any>;
  }
  export class DeleteObjectCommand { constructor(input?: unknown); }
  export class GetObjectCommand { constructor(input?: unknown); }
  export class HeadObjectCommand { constructor(input?: unknown); }
  export class ListObjectsV2Command { constructor(input?: unknown); }
  export class PutObjectCommand { constructor(input?: unknown); }
}

declare module '@codemirror/commands' {
  export const defaultKeymap: unknown[];
  export const historyKeymap: unknown[];
  export const indentWithTab: unknown;
  export const history: () => unknown;
  export function undo(view: unknown): boolean;
  export function redo(view: unknown): boolean;
}

declare module '@codemirror/language' {
  export class LanguageSupport {
    constructor(language: unknown, support?: unknown);
  }
  export const StreamLanguage: {
    define(spec: unknown): unknown;
  };
  export const bracketMatching: () => unknown;
  export const defaultHighlightStyle: unknown;
  export const foldGutter: () => unknown;
  export const foldKeymap: unknown[];
  export const indentOnInput: () => unknown;
  export const syntaxHighlighting: (style: unknown, options?: unknown) => unknown;
}

declare module '@codemirror/lint' {
  export type Diagnostic = {
    from: number;
    to: number;
    severity: 'error' | 'warning' | 'info' | 'hint';
    message: string;
  };
  export const linter: (fn: (view: import('@codemirror/view').EditorView) => Diagnostic[] | Promise<Diagnostic[]>, options?: unknown) => unknown;
  export const lintGutter: () => unknown;
  export const openLintPanel: (view: import('@codemirror/view').EditorView) => boolean;
}

declare module '@codemirror/search' {
  export const searchKeymap: unknown[];
  export const highlightSelectionMatches: () => unknown;
  export const openSearchPanel: (view: import('@codemirror/view').EditorView) => boolean;
}

declare module '@codemirror/state' {
  export type TextLine = {
    from: number;
    to: number;
    number: number;
    text: string;
  };

  export class Text {
    length: number;
    toString(): string;
    lineAt(pos: number): TextLine;
    line(n: number): TextLine;
    lines: number;
  }

  export type SelectionRange = {
    from: number;
    to: number;
    head: number;
    anchor: number;
    empty: boolean;
  };

  export class EditorState {
    static create(config?: unknown): EditorState;
    doc: Text;
    selection: { main: SelectionRange };
    sliceDoc(from?: number, to?: number): string;
    update(...specs: unknown[]): unknown;
  }

  export class EditorSelection {
    static cursor(pos: number): unknown;
    static range(from: number, to: number): unknown;
  }

  export class Compartment {
    of(ext: unknown): unknown;
    reconfigure(ext: unknown): unknown;
  }

  export class RangeSetBuilder<T = unknown> {
    add(from: number, to: number, value: T): void;
    finish(): any;
  }

  export type Extension = unknown;
}

declare module '@codemirror/view' {
  export type DecorationSet = {
    update?(tr: unknown): DecorationSet;
  };

  export class Decoration {
    static set(ranges: unknown[]): DecorationSet;
    static mark(spec: unknown): any;
    static none: DecorationSet;
  }

  export class ViewUpdate {
    docChanged: boolean;
    selectionSet: boolean;
    state: import('@codemirror/state').EditorState;
  }

  export class EditorView {
    constructor(config?: unknown);
    state: import('@codemirror/state').EditorState;
    dom: HTMLElement;
    contentDOM: HTMLElement;
    scrollDOM: HTMLElement;
    destroy(): void;
    focus(): void;
    dispatch(...args: unknown[]): void;
    posAtCoords(coords: { x: number; y: number }): number | null;
    coordsAtPos(pos: number): { top: number; left: number; bottom: number; right: number } | null;
    static theme(spec: unknown): unknown;
    static lineWrapping: unknown;
    static scrollIntoView(pos: number, options?: unknown): unknown;
    static contentAttributes: { of(attrs: Record<string, string>): unknown };
    static domEventHandlers(handlers: Record<string, (event: any, view: EditorView) => any>): unknown;
    static updateListener: { of(fn: (update: ViewUpdate) => void): unknown };
    static decorations: { of(deco: unknown): unknown };
  }

  export class ViewPlugin {
    static fromClass(cls: unknown, options?: unknown): unknown;
  }

  export const keymap: { of(keys: unknown[]): unknown };
  export const lineNumbers: () => unknown;
  export const placeholder: (text: string) => unknown;
  export const drawSelection: () => unknown;
  export const dropCursor: () => unknown;
  export const highlightActiveLine: () => unknown;
  export const highlightActiveLineGutter: () => unknown;
  export const highlightSpecialChars: () => unknown;
  export const rectangularSelection: () => unknown;
  export const crosshairCursor: () => unknown;
  export function hoverTooltip(
    source: (view: EditorView, position: number) => Promise<{ pos: number; end: number; create(): { dom: HTMLElement } } | null>,
  ): unknown;
}

declare module '@codemirror/theme-one-dark' {
  export const oneDark: unknown;
}

declare module '@codemirror/lang-css' {
  import type { LanguageSupport } from '@codemirror/language';
  export function css(): LanguageSupport;
}

declare module '@codemirror/lang-html' {
  import type { LanguageSupport } from '@codemirror/language';
  export function html(): LanguageSupport;
}

declare module '@codemirror/lang-javascript' {
  import type { LanguageSupport } from '@codemirror/language';
  export function javascript(config?: unknown): LanguageSupport;
  export const javascriptLanguage: {
    parser: {
      parse(text: string): {
        cursor(): {
          type: { isError: boolean };
          from: number;
          to: number;
          next(): boolean;
        };
      };
    };
  };
  export const typescriptLanguage: typeof javascriptLanguage;
}

declare module '@codemirror/lang-json' {
  import type { LanguageSupport } from '@codemirror/language';
  export function json(): LanguageSupport;
}

declare module '@codemirror/lang-markdown' {
  import type { LanguageSupport } from '@codemirror/language';
  export function markdown(config?: unknown): LanguageSupport;
}

declare module '@codemirror/lang-xml' {
  import type { LanguageSupport } from '@codemirror/language';
  export function xml(): LanguageSupport;
}
