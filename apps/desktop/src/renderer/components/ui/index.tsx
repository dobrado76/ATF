import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react';

/**
 * Typed component library built on the shared `@mmg/ui-tokens` design tokens.
 * These wrap the tokened CSS classes so screens compose consistent primitives
 * instead of hand-writing class strings.
 */

type Variant = 'default' | 'primary' | 'ghost';

export function Button({
  variant = 'default',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const cls = ['btn', variant === 'primary' ? 'primary' : '', variant === 'ghost' ? 'ghost' : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  return <button type="button" className={cls} {...props} />;
}

export function Toolbar({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return (
    <div className="toolbar" style={{ marginBottom: 0, ...style }}>
      {children}
    </div>
  );
}

export function Panel({
  title,
  children,
  style,
}: {
  title?: ReactNode;
  children: ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <section className="panel" style={style}>
      {title ? <h3>{title}</h3> : null}
      {children}
    </section>
  );
}

type ChipTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export function Chip({ tone = 'neutral', children }: { tone?: ChipTone; children: ReactNode }) {
  const warn = tone === 'warning' || tone === 'danger' || tone === 'info';
  return <span className={`tag${warn ? ' warn' : ''}`}>{children}</span>;
}

export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={className} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={className} {...props}>
      {children}
    </select>
  );
}

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label style={{ display: 'inline-flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
      <span style={{ color: 'var(--color-text-muted)' }}>{label}</span>
      {children}
    </label>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
