'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

const links = [
  { href: '/painel', label: 'Painel', icon: '⌂' },
  { href: '/cartas', label: 'Cartas', icon: '✦' },
  { href: '/matches', label: 'Matches', icon: '♥', badgeKey: 'matches' as const },
  { href: '/acordo', label: 'Acordo', icon: '✎' },
  { href: '/ajustes', label: 'Ajustes', icon: '⚙' },
];

export function AppNav({ matchCount = 0 }: { matchCount?: number }) {
  const pathname = usePathname();

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <nav className="mt-8 hidden items-center gap-1 sm:flex" aria-label="Navegação principal">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={cn(
              'relative rounded-full px-4 py-2 text-sm transition-colors',
              isActive(link.href)
                ? 'bg-surface-2 text-cream'
                : 'text-muted hover:bg-surface-2/60 hover:text-cream',
            )}
          >
            {link.label}
            {link.badgeKey === 'matches' && matchCount > 0 ? (
              <span className="ml-2 rounded-full bg-rose px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {matchCount}
              </span>
            ) : null}
          </Link>
        ))}
      </nav>

      <nav
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink/95 backdrop-blur sm:hidden"
        aria-label="Navegação principal"
      >
        <ul className="mx-auto flex max-w-md items-stretch justify-between px-2 pt-1">
          {links.map((link) => {
            const active = isActive(link.href);
            return (
              <li key={link.href} className="flex-1">
                <Link
                  href={link.href}
                  className={cn(
                    'relative flex flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-[11px]',
                    active ? 'text-cream' : 'text-muted',
                  )}
                >
                  <span aria-hidden className={cn('text-base', active && 'text-rose')}>
                    {link.icon}
                  </span>
                  {link.label}
                  {link.badgeKey === 'matches' && matchCount > 0 ? (
                    <span className="absolute right-2 top-1 size-2 rounded-full bg-rose" />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
