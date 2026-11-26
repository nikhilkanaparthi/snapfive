-- =====================================================================
-- Row-level security for every tenant table.
--
-- Model:
--  * The API connects as `snap5_app` (non-owner, NOBYPASSRLS). Table owners
--    bypass RLS (we deliberately do NOT use FORCE), which lets the SECURITY
--    DEFINER helpers below read membership tables without policy recursion.
--  * The current user comes ONLY from `app.user_id`, set transaction-locally
--    by withUserContext() from the verified Firebase session.
--  * No context => helpers return NULL/false => zero rows visible.
--  * snap5_app has no DELETE privilege anywhere: deletes are soft
--    (deleted_at), and only the workspace owner may change deleted_at
--    (enforced by trigger). Hard purge runs under a separate role later.
-- =====================================================================

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'snap5_app') THEN
    CREATE ROLE snap5_app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS app;
--> statement-breakpoint
REVOKE ALL ON SCHEMA app FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO snap5_app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO snap5_app;
--> statement-breakpoint

CREATE FUNCTION app.current_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.user_id', true), '')::uuid
$$;
--> statement-breakpoint

-- Workspace role of the current user ('owner' | 'studio_staff') or NULL.
CREATE FUNCTION app.workspace_role(ws uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT wm.role::text FROM workspace_members wm
  WHERE wm.workspace_id = ws AND wm.user_id = app.current_user_id() AND wm.revoked_at IS NULL
$$;
--> statement-breakpoint

-- Event role of the current user via event_members, or NULL.
CREATE FUNCTION app.event_role(ev uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT em.role::text FROM event_members em
  WHERE em.event_id = ev AND em.user_id = app.current_user_id() AND em.revoked_at IS NULL
$$;
--> statement-breakpoint

-- Does the current user have any live event membership in this workspace?
-- (lets guests see the studio name/branding)
CREATE FUNCTION app.has_event_in_workspace(ws uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM event_members em
    WHERE em.workspace_id = ws AND em.user_id = app.current_user_id() AND em.revoked_at IS NULL)
$$;
--> statement-breakpoint

CREATE FUNCTION app.is_workspace_creator(ws uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM workspaces w WHERE w.id = ws AND w.owner_user_id = app.current_user_id())
$$;
--> statement-breakpoint

-- Album visibility: workspace members see all; event members see all unless
-- they are viewers with 'selected' access, then only granted albums.
-- Trashed albums are visible to the workspace owner only.
CREATE FUNCTION app.can_view_album(alb uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM albums a
    WHERE a.id = alb
      AND (a.deleted_at IS NULL OR app.workspace_role(a.workspace_id) = 'owner')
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
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO snap5_app;
--> statement-breakpoint

-- Table privileges: no DELETE, no TRUNCATE for the app role.
GRANT SELECT, INSERT, UPDATE ON users, workspaces, workspace_members, clients, events,
  event_members, albums, album_grants, photos, invites TO snap5_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON audit_log TO snap5_app;
--> statement-breakpoint
GRANT USAGE ON SEQUENCE audit_log_id_seq TO snap5_app;
--> statement-breakpoint

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE event_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE albums ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE album_grants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE photos ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invites ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

-- users: a user sees/updates only their own row. Rows are created at first
-- login by a SECURITY DEFINER upsert (Sprint 1), so no INSERT policy here.
CREATE POLICY users_self_select ON users FOR SELECT TO snap5_app USING (id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY users_self_update ON users FOR UPDATE TO snap5_app
  USING (id = app.current_user_id()) WITH CHECK (id = app.current_user_id());
--> statement-breakpoint

-- workspaces
CREATE POLICY ws_select ON workspaces FOR SELECT TO snap5_app USING (
  app.workspace_role(id) IS NOT NULL OR app.has_event_in_workspace(id) OR owner_user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY ws_insert ON workspaces FOR INSERT TO snap5_app WITH CHECK (owner_user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY ws_update ON workspaces FOR UPDATE TO snap5_app
  USING (app.workspace_role(id) = 'owner') WITH CHECK (app.workspace_role(id) = 'owner');
--> statement-breakpoint

-- workspace_members: owners manage; the creator may bootstrap themselves as owner.
CREATE POLICY wm_select ON workspace_members FOR SELECT TO snap5_app USING (
  app.workspace_role(workspace_id) IS NOT NULL OR user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY wm_insert ON workspace_members FOR INSERT TO snap5_app WITH CHECK (
  app.workspace_role(workspace_id) = 'owner'
  OR (role = 'owner' AND user_id = app.current_user_id() AND app.is_workspace_creator(workspace_id)));
--> statement-breakpoint
CREATE POLICY wm_update ON workspace_members FOR UPDATE TO snap5_app
  USING (app.workspace_role(workspace_id) = 'owner') WITH CHECK (app.workspace_role(workspace_id) = 'owner');
--> statement-breakpoint

-- clients: studio team only
CREATE POLICY clients_all ON clients FOR ALL TO snap5_app
  USING (app.workspace_role(workspace_id) IS NOT NULL)
  WITH CHECK (app.workspace_role(workspace_id) IS NOT NULL);
--> statement-breakpoint

-- events: team sees all; event members see their events (trash: owner only)
CREATE POLICY events_select ON events FOR SELECT TO snap5_app USING (
  app.workspace_role(workspace_id) IS NOT NULL
  OR (deleted_at IS NULL AND app.event_role(id) IS NOT NULL));
--> statement-breakpoint
CREATE POLICY events_insert ON events FOR INSERT TO snap5_app WITH CHECK (
  app.workspace_role(workspace_id) IS NOT NULL AND created_by = app.current_user_id());
--> statement-breakpoint
CREATE POLICY events_update ON events FOR UPDATE TO snap5_app
  USING (app.workspace_role(workspace_id) IS NOT NULL)
  WITH CHECK (app.workspace_role(workspace_id) IS NOT NULL);
--> statement-breakpoint

-- event_members: team manages all; hosts may add/see members but only as host/viewer.
CREATE POLICY em_select ON event_members FOR SELECT TO snap5_app USING (
  app.workspace_role(workspace_id) IS NOT NULL
  OR app.event_role(event_id) = 'host'
  OR user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY em_insert ON event_members FOR INSERT TO snap5_app WITH CHECK (
  (app.workspace_role(workspace_id) IS NOT NULL AND role <> 'owner')
  OR (app.event_role(event_id) = 'host' AND role IN ('host', 'viewer')));
--> statement-breakpoint
CREATE POLICY em_update ON event_members FOR UPDATE TO snap5_app
  USING (app.workspace_role(workspace_id) IS NOT NULL OR (app.event_role(event_id) = 'host' AND role IN ('host','viewer')))
  WITH CHECK (app.workspace_role(workspace_id) IS NOT NULL OR (app.event_role(event_id) = 'host' AND role IN ('host','viewer')));
--> statement-breakpoint

-- albums
CREATE POLICY albums_select ON albums FOR SELECT TO snap5_app USING (app.can_view_album(id));
--> statement-breakpoint
CREATE POLICY albums_insert ON albums FOR INSERT TO snap5_app WITH CHECK (app.workspace_role(workspace_id) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY albums_update ON albums FOR UPDATE TO snap5_app
  USING (app.workspace_role(workspace_id) IS NOT NULL) WITH CHECK (app.workspace_role(workspace_id) IS NOT NULL);
--> statement-breakpoint

-- album_grants
CREATE POLICY ag_select ON album_grants FOR SELECT TO snap5_app USING (
  app.workspace_role(workspace_id) IS NOT NULL
  OR EXISTS (SELECT 1 FROM event_members m WHERE m.id = event_member_id AND m.user_id = app.current_user_id()));
--> statement-breakpoint
CREATE POLICY ag_insert ON album_grants FOR INSERT TO snap5_app WITH CHECK (app.workspace_role(workspace_id) IS NOT NULL);
--> statement-breakpoint

-- photos: visible iff album visible; trashed photos owner-only.
CREATE POLICY photos_select ON photos FOR SELECT TO snap5_app USING (
  app.can_view_album(album_id)
  AND (deleted_at IS NULL OR app.workspace_role(workspace_id) = 'owner'));
--> statement-breakpoint
CREATE POLICY photos_insert ON photos FOR INSERT TO snap5_app WITH CHECK (
  uploaded_by = app.current_user_id()
  AND (app.workspace_role(workspace_id) IS NOT NULL
       OR (app.event_role(event_id) = 'host'
           AND EXISTS (SELECT 1 FROM events e WHERE e.id = event_id AND e.host_can_upload))));
--> statement-breakpoint
CREATE POLICY photos_update ON photos FOR UPDATE TO snap5_app
  USING (app.workspace_role(workspace_id) IS NOT NULL) WITH CHECK (app.workspace_role(workspace_id) IS NOT NULL);
--> statement-breakpoint

-- invites: team and hosts. Redemption is a SECURITY DEFINER function (Sprint 4).
CREATE POLICY invites_select ON invites FOR SELECT TO snap5_app USING (
  app.workspace_role(workspace_id) IS NOT NULL OR app.event_role(event_id) = 'host');
--> statement-breakpoint
CREATE POLICY invites_insert ON invites FOR INSERT TO snap5_app WITH CHECK (
  created_by = app.current_user_id()
  AND ((app.workspace_role(workspace_id) IS NOT NULL)
       OR (app.event_role(event_id) = 'host' AND role IN ('host', 'viewer'))));
--> statement-breakpoint
CREATE POLICY invites_update ON invites FOR UPDATE TO snap5_app
  USING (app.workspace_role(workspace_id) IS NOT NULL OR app.event_role(event_id) = 'host')
  WITH CHECK (app.workspace_role(workspace_id) IS NOT NULL OR app.event_role(event_id) = 'host');
--> statement-breakpoint

-- audit_log: append-only; actor must be the session user; owners read.
CREATE POLICY audit_insert ON audit_log FOR INSERT TO snap5_app WITH CHECK (actor_user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY audit_select ON audit_log FOR SELECT TO snap5_app USING (app.workspace_role(workspace_id) = 'owner');
--> statement-breakpoint

-- Only the workspace owner may trash or restore content (defence in depth
-- behind the API permission guard).
CREATE FUNCTION app.guard_soft_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
     AND coalesce(app.workspace_role(NEW.workspace_id), '') <> 'owner' THEN
    RAISE EXCEPTION 'only the owner can delete or restore' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER events_guard_soft_delete BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION app.guard_soft_delete();
--> statement-breakpoint
CREATE TRIGGER albums_guard_soft_delete BEFORE UPDATE ON albums FOR EACH ROW EXECUTE FUNCTION app.guard_soft_delete();
--> statement-breakpoint
CREATE TRIGGER photos_guard_soft_delete BEFORE UPDATE ON photos FOR EACH ROW EXECUTE FUNCTION app.guard_soft_delete();
--> statement-breakpoint
CREATE TRIGGER clients_guard_soft_delete BEFORE UPDATE ON clients FOR EACH ROW EXECUTE FUNCTION app.guard_soft_delete();
--> statement-breakpoint

-- Tenant consistency: child rows must carry their parent's workspace_id, so a
-- forged workspace_id can never smuggle a row into another tenant's policies.
CREATE FUNCTION app.check_tenant_consistency() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE parent_ws uuid;
BEGIN
  IF TG_TABLE_NAME IN ('event_members', 'albums', 'invites') THEN
    SELECT workspace_id INTO parent_ws FROM events WHERE id = NEW.event_id;
  ELSIF TG_TABLE_NAME = 'photos' THEN
    SELECT a.workspace_id INTO parent_ws FROM albums a WHERE a.id = NEW.album_id AND a.event_id = NEW.event_id;
  ELSIF TG_TABLE_NAME = 'album_grants' THEN
    SELECT a.workspace_id INTO parent_ws FROM albums a JOIN event_members m ON m.event_id = a.event_id
      WHERE a.id = NEW.album_id AND m.id = NEW.event_member_id;
  ELSIF TG_TABLE_NAME = 'events' THEN
    IF NEW.client_id IS NULL THEN RETURN NEW; END IF;
    SELECT workspace_id INTO parent_ws FROM clients WHERE id = NEW.client_id;
  END IF;
  IF parent_ws IS NULL OR parent_ws <> NEW.workspace_id THEN
    RAISE EXCEPTION 'tenant mismatch on %', TG_TABLE_NAME USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER em_tenant BEFORE INSERT OR UPDATE ON event_members FOR EACH ROW EXECUTE FUNCTION app.check_tenant_consistency();
--> statement-breakpoint
CREATE TRIGGER albums_tenant BEFORE INSERT OR UPDATE ON albums FOR EACH ROW EXECUTE FUNCTION app.check_tenant_consistency();
--> statement-breakpoint
CREATE TRIGGER invites_tenant BEFORE INSERT OR UPDATE ON invites FOR EACH ROW EXECUTE FUNCTION app.check_tenant_consistency();
--> statement-breakpoint
CREATE TRIGGER photos_tenant BEFORE INSERT OR UPDATE ON photos FOR EACH ROW EXECUTE FUNCTION app.check_tenant_consistency();
--> statement-breakpoint
CREATE TRIGGER ag_tenant BEFORE INSERT OR UPDATE ON album_grants FOR EACH ROW EXECUTE FUNCTION app.check_tenant_consistency();
--> statement-breakpoint
CREATE TRIGGER events_tenant BEFORE INSERT OR UPDATE ON events FOR EACH ROW EXECUTE FUNCTION app.check_tenant_consistency();
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.guard_soft_delete(), app.check_tenant_consistency() FROM PUBLIC;
