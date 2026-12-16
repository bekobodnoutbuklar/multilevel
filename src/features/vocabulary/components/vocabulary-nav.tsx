import Link from 'next/link';

import { translate } from '@/lib/i18n';
import { cn } from '@/lib/utils/cn';

const LINKS = [
  { href: '/vocabulary', key: 'vocabulary.daily' },
  { href: '/vocabulary/revision', key: 'vocabulary.revision' },
  { href: '/vocabulary/words', key: 'vocabulary.allWords' },
  { href: '/vocabulary/difficult', key: 'vocabulary.difficult' },
  { href: '/vocabulary/mastered', key: 'vocabulary.mastered' },
  { href: '/vocabulary/sources', key: 'vocabulary.sources' },
  { href: '/vocabulary/stats', key: 'vocabulary.stats' },
] as const;

/** Secondary navigation shared by all vocabulary pages. */
export function VocabularyNav({ active }: { active: string }) {
  return (
    <nav aria-label={translate('vocabulary.title')} className="flex flex-wrap items-center gap-1.5">
      {LINKS.map((link) => {
        const isActive = link.href === active;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              isActive
                ? 'border-navy bg-navy text-white'
                : 'border-border bg-white text-navy hover:bg-mist',
            )}
          >
            {translate(link.key)}
          </Link>
        );
      })}
    </nav>
  );
}
