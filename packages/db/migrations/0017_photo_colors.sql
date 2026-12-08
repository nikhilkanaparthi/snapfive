-- Each photo's main colours (#rrggbb, most dominant first), so the event page
-- can theme itself to match its photos. Written by the image worker only.
ALTER TABLE "photos" ADD COLUMN "colors" jsonb;
--> statement-breakpoint
-- The worker may update just this one extra column (it already has status,
-- size and dimension columns). No new read access: it can already read photos.
GRANT UPDATE (colors) ON photos TO snap5_worker;
