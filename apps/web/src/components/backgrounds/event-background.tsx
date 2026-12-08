import { ambientPalette, type EventType } from '@snap5/shared';
import { LivingBackground } from '@/components/living/living-background';

/** An event type's mood: slow drifting light, motion-safe. */
export function EventBackground({ type, className }: { type: EventType; className?: string }) {
  return <LivingBackground palette={ambientPalette(type)} className={className} />;
}
