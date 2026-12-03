import Link from 'next/link';
import { cn } from '@/lib/cn';

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="group inline-flex items-center gap-3" aria-label="Desejo Aberto">
      <span className="relative grid size-9 place-items-center rounded-full border border-rose/50 bg-rose/10 transition-colors group-hover:border-rose">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" aria-hidden>
          <path
            d="M12 3.5c-4.1 0-7 2.6-7 6.1 0 3.2 2.2 5 3.5 6.8.7.9 1.1 1.8 1.1 3.1h4.8c0-1.3.4-2.2 1.1-3.1C16.8 14.6 19 12.8 19 9.6c0-3.5-2.9-6.1-7-6.1Z"
            stroke="currentColor"
            strokeWidth="1.4"
            className="text-rose"
          />
          <circle cx="12" cy="9.4" r="1.7" className="fill-rose" />
        </svg>
      </span>
      <span className={cn('flex flex-col leading-none', compact && 'sr-only sm:flex')}>
        <span className="font-display text-lg tracking-wide text-cream">Desejo Aberto</span>
        <span className="text-[10px] uppercase tracking-[0.28em] text-muted">só entre adultos</span>
      </span>
    </Link>
  );
}
