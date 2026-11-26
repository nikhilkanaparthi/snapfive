-- Maps a VERIFIED Firebase identity to our users.id, creating the row on first
-- login. Only the API calls this, after verifying the ID token server-side.
-- SECURITY DEFINER because the users table is otherwise self-row-only and the
-- caller does not know its own id yet.
CREATE FUNCTION app.resolve_user(p_firebase_uid text, p_email text, p_phone text, p_display_name text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  IF p_firebase_uid IS NULL OR length(p_firebase_uid) = 0 OR length(p_firebase_uid) > 128 THEN
    RAISE EXCEPTION 'invalid firebase uid';
  END IF;
  INSERT INTO users (firebase_uid, email, phone, display_name)
  VALUES (p_firebase_uid, lower(p_email), p_phone, p_display_name)
  ON CONFLICT (firebase_uid) DO UPDATE
    SET email = coalesce(EXCLUDED.email, users.email),
        phone = coalesce(EXCLUDED.phone, users.phone)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.resolve_user(text, text, text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.resolve_user(text, text, text, text) TO snap5_app;
--> statement-breakpoint

-- Resolves the caller's effective role for an event in one round trip.
-- Workspace owner => 'owner'; staff => 'studio_staff'; else event_members role.
CREATE FUNCTION app.event_access(ev uuid)
RETURNS TABLE (role text, workspace_id uuid, workspace_type text, host_can_upload boolean, can_download boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(app.workspace_role(e.workspace_id), em.role::text),
         e.workspace_id, w.type::text, e.host_can_upload, coalesce(em.can_download, false)
  FROM events e
  JOIN workspaces w ON w.id = e.workspace_id
  LEFT JOIN event_members em ON em.event_id = e.id AND em.user_id = app.current_user_id() AND em.revoked_at IS NULL
  WHERE e.id = ev AND e.deleted_at IS NULL AND w.deleted_at IS NULL
    AND coalesce(app.workspace_role(e.workspace_id), em.role::text) IS NOT NULL
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.event_access(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.event_access(uuid) TO snap5_app;
