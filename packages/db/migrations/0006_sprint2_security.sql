-- =====================================================================
-- Sprint 2: uploads, trash visibility, storage usage.
-- =====================================================================

-- The uploader may finish/abort their OWN pending upload (needed for hosts,
-- who otherwise have no UPDATE on photos). Team members already have UPDATE.
CREATE POLICY photos_update_own_pending ON photos FOR UPDATE TO snap5_app
  USING (uploaded_by = app.current_user_id() AND status = 'pending')
  WITH CHECK (uploaded_by = app.current_user_id() AND status IN ('pending', 'processing', 'failed'));
--> statement-breakpoint

-- Trash is owner-only: a trashed EVENT now hides its albums and photos from
-- staff, hosts and guests too (previously only trashed albums/photos were hidden).
CREATE OR REPLACE FUNCTION app.can_view_album(alb uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM albums a JOIN events e ON e.id = a.event_id
    WHERE a.id = alb
      AND ((a.deleted_at IS NULL AND e.deleted_at IS NULL) OR app.workspace_role(a.workspace_id) = 'owner')
      AND (
        app.workspace_role(a.workspace_id) IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM event_members m
          WHERE m.event_id = a.event_id AND m.user_id = app.current_user_id() AND m.revoked_at IS NULL
            AND (m.role <> 'viewer' OR m.album_access = 'all'
                 OR EXISTS (SELECT 1 FROM album_grants g WHERE g.event_member_id = m.id AND g.album_id = a.id))
        )
      )
  )
$$;
--> statement-breakpoint
DROP POLICY events_select ON events;
--> statement-breakpoint
CREATE POLICY events_select ON events FOR SELECT TO snap5_app USING (
  (deleted_at IS NULL AND (app.workspace_role(workspace_id) IS NOT NULL OR app.event_role(id) IS NOT NULL))
  OR app.workspace_role(workspace_id) = 'owner');
--> statement-breakpoint

-- Storage used by a workspace (original bytes, incl. trash and in-flight
-- uploads; failed uploads excluded). Definer so hosts uploading into one event
-- still get the workspace-wide figure the quota is based on. Members only.
CREATE FUNCTION app.workspace_usage_bytes(ws uuid) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN app.workspace_role(ws) IS NOT NULL OR app.has_event_in_workspace(ws)
    THEN coalesce((SELECT sum(p.original_bytes) FROM photos p WHERE p.workspace_id = ws AND p.status <> 'failed'), 0)::bigint
  END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.workspace_usage_bytes(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.workspace_usage_bytes(uuid) TO snap5_app;
