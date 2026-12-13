import type { CSSProperties, ReactNode } from 'react';

type PageTitleProps = {
  children: ReactNode;
  /** Shown as native tooltip on hover — prefer this over page-sub help text. */
  hint?: string;
  className?: string;
  style?: CSSProperties;
};

/** Page H1; put instructional copy in `hint`, never as body text under the title. */
export function PageTitle({ children, hint, className = '', style }: PageTitleProps) {
  return (
    <h1
      className={`page-title${hint ? ' has-hint' : ''}${className ? ` ${className}` : ''}`}
      title={hint}
      style={style}
    >
      {children}
    </h1>
  );
}

type SectionTitleProps = {
  children: ReactNode;
  hint?: string;
  className?: string;
  style?: CSSProperties;
};

/** Panel / section H3 with optional help tooltip. */
export function SectionTitle({ children, hint, className = '', style }: SectionTitleProps) {
  return (
    <h3
      className={`${hint ? 'has-hint' : ''}${className ? ` ${className}` : ''}`.trim() || undefined}
      title={hint}
      style={style}
    >
      {children}
    </h3>
  );
}
