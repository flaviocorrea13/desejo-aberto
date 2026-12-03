'use client';

import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/lib/cn';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    'bg-rose text-white hover:bg-rose-soft focus-visible:outline-rose shadow-[0_10px_30px_-12px_rgba(224,68,107,0.8)]',
  secondary:
    'bg-surface-2 text-cream border border-line hover:border-rose/60 hover:bg-surface-2/80',
  ghost: 'text-muted hover:text-cream hover:bg-surface-2/60',
  danger: 'bg-transparent text-rose border border-rose/40 hover:bg-rose/10',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-sm',
  md: 'h-11 px-5 text-sm',
  lg: 'h-12 px-6 text-base',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent',
        className,
      )}
    />
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        'h-12 w-full rounded-xl border border-line bg-ink/60 px-4 text-base text-cream',
        'placeholder:text-muted/60 focus:border-rose focus:outline-none',
        className,
      )}
    />
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        'min-h-24 w-full rounded-xl border border-line bg-ink/60 px-4 py-3 text-base leading-relaxed text-cream',
        'placeholder:text-muted/60 focus:border-rose focus:outline-none',
        className,
      )}
    />
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  optional = false,
}: {
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-2">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-cream">{label}</span>
        {optional ? (
          <span className="text-[11px] uppercase tracking-wide text-muted/70">opcional</span>
        ) : null}
      </span>
      {children}
      {hint && !error ? <span className="block text-xs leading-relaxed text-muted">{hint}</span> : null}
      {error ? <span className="block text-xs text-rose">{error}</span> : null}
    </label>
  );
}

export function Panel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        'rounded-2xl border border-line bg-surface/80 p-5 shadow-[0_20px_60px_-40px_rgba(0,0,0,0.9)] backdrop-blur',
        className,
      )}
    >
      {children}
    </section>
  );
}

const badgeTones = {
  neutral: 'border-line bg-surface-2 text-muted',
  rose: 'border-rose/40 bg-rose/10 text-rose-soft',
  gold: 'border-gold/40 bg-gold/10 text-gold',
  green: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
} as const;

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: keyof typeof badgeTones;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium uppercase tracking-wide',
        badgeTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const alertTones = {
  info: 'border-line bg-surface-2 text-muted',
  danger: 'border-rose/40 bg-rose/10 text-rose-soft',
  success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
  warning: 'border-gold/40 bg-gold/10 text-gold',
} as const;

export function Alert({
  tone = 'info',
  children,
  className,
}: {
  tone?: keyof typeof alertTones;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : undefined}
      className={cn('rounded-xl border p-3 text-sm leading-relaxed', alertTones[tone], className)}
    >
      {children}
    </div>
  );
}

export function Chip({
  active,
  onClick,
  children,
  disabled,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        'rounded-full border px-3.5 py-2 text-sm transition-colors',
        active
          ? 'border-rose bg-rose/20 text-cream'
          : 'border-line bg-surface-2/50 text-muted hover:border-rose/40 hover:text-cream',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      {children}
    </button>
  );
}

export function SectionTitle({
  eyebrow,
  title,
  description,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
}) {
  return (
    <header className="space-y-2">
      {eyebrow ? (
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-rose">{eyebrow}</p>
      ) : null}
      <h1 className="font-display text-3xl leading-tight text-cream text-balance sm:text-4xl">
        {title}
      </h1>
      {description ? <p className="max-w-2xl text-sm leading-relaxed text-muted">{description}</p> : null}
    </header>
  );
}
