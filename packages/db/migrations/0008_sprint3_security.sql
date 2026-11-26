-- =====================================================================
-- Sprint 3: worker role, décor (themes/theme_media) RLS, décor quota.
-- =====================================================================

-- ---- Background worker role -------------------------------------------
-- Least privilege: reads what it processes, updates only processing columns.
-- No INSERT, no DELETE (purge gets its own grant in Sprint 5), no user tables.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'snap5_worker') THEN
    CREATE ROLE snap5_worker NOLOGIN NOBYPASSRLS;
  END IF;
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO snap5_worker;
--> statement-breakpoint
GRANT SELECT ON photos, theme_media, themes, events, albums, workspaces TO snap5_worker;
--> statement-breakpoint
GRANT UPDATE (status, width, height, taken_at, web_bytes, thumb_bytes) ON photos TO snap5_worker;
--> statement-breakpoint
GRANT UPDATE (status, width, height, duration_sec, processed_bytes, poster_key) ON theme_media TO snap5_worker;
--> statement-breakpoint
CREATE POLICY photos_worker ON photos FOR ALL TO snap5_worker USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY theme_media_worker ON theme_media FOR ALL TO snap5_worker USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY themes_worker ON themes FOR SELECT TO snap5_worker USING (true);
--> statement-breakpoint
CREATE POLICY events_worker ON events FOR SELECT TO snap5_worker USING (true);
--> statement-breakpoint
CREATE POLICY albums_worker ON albums FOR SELECT TO snap5_worker USING (true);
--> statement-breakpoint
CREATE POLICY workspaces_worker ON workspaces FOR SELECT TO snap5_worker USING (true);
--> statement-breakpoint
-- The soft-delete guard calls app.workspace_role(); the worker never changes
-- deleted_at, but it needs schema usage for the trigger to resolve.
GRANT USAGE ON SCHEMA app TO snap5_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.workspace_role(uuid), app.current_user_id(), app.check_tenant_consistency(),
  app.guard_soft_delete() TO snap5_worker;
--> statement-breakpoint

-- ---- Décor ---------------------------------------------------------------
ALTER TABLE themes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE theme_media ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON themes, theme_media TO snap5_app;
--> statement-breakpoint

-- May the current user SEE this event (live, or trashed for the owner)?
CREATE FUNCTION app.can_view_event(ev uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = ev AND (
    (e.deleted_at IS NULL AND (app.workspace_role(e.workspace_id) IS NOT NULL OR app.event_role(e.id) IS NOT NULL))
    OR app.workspace_role(e.workspace_id) = 'owner'))
$$;
--> statement-breakpoint
-- Décor managers: owner, studio staff and hosts (CLAUDE.md décor spec).
CREATE FUNCTION app.can_manage_decor(ev uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = ev AND e.deleted_at IS NULL AND (
    app.workspace_role(e.workspace_id) IS NOT NULL OR app.event_role(e.id) = 'host'))
$$;
--> statement-breakpoint
-- A theme is visible iff its event is, and (for album themes) the album is:
-- a guest never sees décor for an album that wasn't shared with them.
CREATE FUNCTION app.can_view_theme(th uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM themes t WHERE t.id = th AND app.can_view_event(t.event_id)
    AND (t.album_id IS NULL OR app.can_view_album(t.album_id)))
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.can_view_event(uuid), app.can_manage_decor(uuid), app.can_view_theme(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.can_view_event(uuid), app.can_manage_decor(uuid), app.can_view_theme(uuid) TO snap5_app;
--> statement-breakpoint

CREATE POLICY themes_select ON themes FOR SELECT TO snap5_app USING (
  deleted_at IS NULL AND app.can_view_event(event_id) AND (album_id IS NULL OR app.can_view_album(album_id)));
--> statement-breakpoint
CREATE POLICY themes_insert ON themes FOR INSERT TO snap5_app WITH CHECK (app.can_manage_decor(event_id));
--> statement-breakpoint
CREATE POLICY themes_update ON themes FOR UPDATE TO snap5_app
  USING (app.can_manage_decor(event_id)) WITH CHECK (app.can_manage_decor(event_id));
--> statement-breakpoint
CREATE POLICY theme_media_select ON theme_media FOR SELECT TO snap5_app USING (
  deleted_at IS NULL AND app.can_view_theme(theme_id));
--> statement-breakpoint
CREATE POLICY theme_media_insert ON theme_media FOR INSERT TO snap5_app WITH CHECK (
  uploaded_by = app.current_user_id() AND app.can_manage_decor(event_id));
--> statement-breakpoint
CREATE POLICY theme_media_update ON theme_media FOR UPDATE TO snap5_app
  USING (app.can_manage_decor(event_id)) WITH CHECK (app.can_manage_decor(event_id));
--> statement-breakpoint

-- Tenant consistency for décor rows.
CREATE FUNCTION app.check_decor_tenant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE ok boolean;
BEGIN
  IF TG_TABLE_NAME = 'themes' THEN
    SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = NEW.event_id AND e.workspace_id = NEW.workspace_id)
       AND (NEW.album_id IS NULL OR EXISTS (SELECT 1 FROM albums a WHERE a.id = NEW.album_id AND a.event_id = NEW.event_id))
       AND (NEW.music_media_id IS NULL OR EXISTS (SELECT 1 FROM theme_media m WHERE m.id = NEW.music_media_id
            AND m.theme_id = NEW.id AND m.kind = 'audio'))
      INTO ok;
  ELSE
    SELECT EXISTS (SELECT 1 FROM themes t WHERE t.id = NEW.theme_id AND t.event_id = NEW.event_id
                   AND t.workspace_id = NEW.workspace_id) INTO ok;
  END IF;
  IF NOT ok THEN RAISE EXCEPTION 'tenant mismatch on %', TG_TABLE_NAME USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER themes_tenant BEFORE INSERT OR UPDATE ON themes FOR EACH ROW EXECUTE FUNCTION app.check_decor_tenant();
--> statement-breakpoint
CREATE TRIGGER theme_media_tenant BEFORE INSERT OR UPDATE OF workspace_id, event_id, theme_id ON theme_media
  FOR EACH ROW EXECUTE FUNCTION app.check_decor_tenant();
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.check_decor_tenant() FROM PUBLIC;
--> statement-breakpoint

-- ---- Quota: décor beyond the free per-event allowance counts ----------------
-- 500 MB per event (CLAUDE.md). Originals only; failed/removed items excluded.
CREATE OR REPLACE FUNCTION app.workspace_usage_bytes(ws uuid) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN app.workspace_role(ws) IS NOT NULL OR app.has_event_in_workspace(ws) THEN (
    coalesce((SELECT sum(p.original_bytes) FROM photos p WHERE p.workspace_id = ws AND p.status <> 'failed'), 0)
    + coalesce((SELECT sum(greatest(d.total - 524288000, 0)) FROM (
        SELECT m.event_id, sum(m.bytes) AS total FROM theme_media m
        WHERE m.workspace_id = ws AND m.status <> 'failed' AND m.deleted_at IS NULL GROUP BY m.event_id) d), 0)
  )::bigint END
$$;
--> statement-breakpoint
CREATE FUNCTION app.event_decor_bytes(ev uuid) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN app.can_manage_decor(ev) THEN
    coalesce((SELECT sum(bytes) FROM theme_media WHERE event_id = ev AND status <> 'failed' AND deleted_at IS NULL), 0)::bigint
  END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.event_decor_bytes(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.event_decor_bytes(uuid) TO snap5_app;
