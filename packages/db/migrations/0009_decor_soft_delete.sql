-- Postgres checks an UPDATEd row against SELECT policies too. Décor managers
-- (owner/staff/host) soft-delete items and album overrides, so the deleted row
-- must remain visible to THEM — otherwise the update is refused. Guests still
-- never see deleted décor; the API also filters deleted rows for everyone.
DROP POLICY themes_select ON themes;
--> statement-breakpoint
CREATE POLICY themes_select ON themes FOR SELECT TO snap5_app USING (
  app.can_view_event(event_id) AND (album_id IS NULL OR app.can_view_album(album_id))
  AND (deleted_at IS NULL OR app.can_manage_decor(event_id)));
--> statement-breakpoint
DROP POLICY theme_media_select ON theme_media;
--> statement-breakpoint
CREATE POLICY theme_media_select ON theme_media FOR SELECT TO snap5_app USING (
  app.can_view_theme(theme_id) AND (deleted_at IS NULL OR app.can_manage_decor(event_id)));
--> statement-breakpoint
-- can_view_theme must not hide a theme just because it was soft-deleted when
-- the caller manages décor (needed while removing an album override).
CREATE OR REPLACE FUNCTION app.can_view_theme(th uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM themes t WHERE t.id = th AND app.can_view_event(t.event_id)
    AND (t.album_id IS NULL OR app.can_view_album(t.album_id))
    AND (t.deleted_at IS NULL OR app.can_manage_decor(t.event_id)))
$$;
