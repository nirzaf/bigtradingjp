import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';

export default function SectionHeader({ eyebrow, title, lead, id, align = 'left', action, dark = false, className = '' }: {
  eyebrow?: string;
  title: string;
  lead?: string;
  id: string;
  align?: 'left' | 'center';
  action?: ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <div className={'flex flex-col gap-4 md:flex-row md:items-end md:justify-between ' + className}>
      <div className={align === 'center' ? 'mx-auto text-center' : ''}>
        {eyebrow && <p className={'home-eyebrow mb-4 ' + (dark ? 'text-accent-300' : 'text-brand-orangeText')}>{eyebrow}</p>}
        <h2 id={id} className={'home-heading ' + (dark ? 'text-brand-white' : 'text-brand-ink')}>{title}</h2>
        {lead && <p className={'home-lead mt-4 ' + (dark ? 'text-primary-100' : 'text-secondary-600')}>{lead}</p>}
      </div>
      {action}
    </div>
  );
}

export function ActionArrow() {
  return <ArrowRight aria-hidden="true" className="size-5 shrink-0 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out motion-safe:group-hover:translate-x-0.5" />;
}
