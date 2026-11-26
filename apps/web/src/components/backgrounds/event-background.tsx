import type { EventType } from '@snap5/shared';
import { cn } from '@/lib/utils';
import { BirthdayBackground } from './birthday';
import { CorporateBackground } from './corporate';
import { CustomBackground } from './custom';
import { FestivalBackground } from './festival';
import { SchoolBackground } from './school';
import { WeddingBackground } from './wedding';

const MAP: Record<EventType, () => React.JSX.Element> = {
  wedding: WeddingBackground,
  birthday: BirthdayBackground,
  corporate: CorporateBackground,
  school: SchoolBackground,
  festival: FestivalBackground,
  custom: CustomBackground,
};

/** Decorative, animated, motion-safe background for an event type. */
export function EventBackground({ type, className }: { type: EventType; className?: string }) {
  const Bg = MAP[type];
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0 grain', className)}>
      <Bg />
    </div>
  );
}
