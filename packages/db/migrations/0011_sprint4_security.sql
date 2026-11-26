-- =====================================================================
-- Sprint 4: event invites, guest groups, per-album access, members, audit.
-- =====================================================================

-- Event invites only ever grant host or viewer (staff join via workspace invites).
ALTER TABLE invites ADD CONSTRAINT invite_event_roles CHECK (role IN ('host', 'viewer'));
--> statement-breakpoint
ALTER TABLE invites ADD CONSTRAINT invite_channel CHECK (channel IS NULL OR channel IN ('whatsapp', 'sms', 'email', 'link'));
--> statement-breakpoint
ALTER TABLE event_members ADD CONSTRAINT event_member_roles CHECK (role IN ('host', 'viewer'));
--> statement-breakpoint

-- ---- Guest groups ------------------------------------------------------------
ALTER TABLE event_groups ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE group_albums ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON event_groups, group_albums TO snap5_app;
--> statement-breakpoint
GRANT DELETE ON group_albums TO snap5_app; -- pure join rows; removing a grant is not content deletion
--> statement-breakpoint
CREATE FUNCTION app.can_manage_members(ev uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = ev AND e.deleted_at IS NULL AND (
    app.workspace_role(e.workspace_id) IS NOT NULL OR app.event_role(e.id) = 'host'))
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.can_manage_members(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.can_manage_members(uuid) TO snap5_app;
--> statement-breakpoint
CREATE POLICY groups_select ON event_groups FOR SELECT TO snap5_app USING (app.can_manage_members(event_id));
--> statement-breakpoint
CREATE POLICY groups_insert ON event_groups FOR INSERT TO snap5_app WITH CHECK (app.can_manage_members(event_id));
--> statement-breakpoint
CREATE POLICY groups_update ON event_groups FOR UPDATE TO snap5_app
  USING (app.can_manage_members(event_id)) WITH CHECK (app.can_manage_members(event_id));
--> statement-breakpoint
CREATE POLICY group_albums_all ON group_albums FOR ALL TO snap5_app
  USING (EXISTS (SELECT 1 FROM event_groups g WHERE g.id = group_id AND app.can_manage_members(g.event_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM event_groups g WHERE g.id = group_id AND app.can_manage_members(g.event_id)));
--> statement-breakpoint

-- Integrity: groups/grants/invites/members must stay within one event & tenant.
CREATE FUNCTION app.check_sprint4_tenant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE ok boolean := true; ev uuid;
BEGIN
  IF TG_TABLE_NAME = 'event_groups' THEN
    SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = NEW.event_id AND e.workspace_id = NEW.workspace_id) INTO ok;
  ELSIF TG_TABLE_NAME = 'group_albums' THEN
    SELECT EXISTS (SELECT 1 FROM event_groups g JOIN albums a ON a.event_id = g.event_id
      WHERE g.id = NEW.group_id AND a.id = NEW.album_id AND g.workspace_id = NEW.workspace_id) INTO ok;
  ELSIF TG_TABLE_NAME = 'event_members' THEN
    IF NEW.group_id IS NOT NULL THEN
      SELECT EXISTS (SELECT 1 FROM event_groups g WHERE g.id = NEW.group_id AND g.event_id = NEW.event_id) INTO ok;
    END IF;
    IF ok AND NEW.role = 'host' THEN
      -- In a personal workspace the owner is the host; only viewers are invited.
      SELECT NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.id = NEW.workspace_id AND w.type = 'personal') INTO ok;
    END IF;
  ELSIF TG_TABLE_NAME = 'invites' THEN
    IF NEW.group_id IS NOT NULL THEN
      SELECT EXISTS (SELECT 1 FROM event_groups g WHERE g.id = NEW.group_id AND g.event_id = NEW.event_id) INTO ok;
    END IF;
    IF ok AND NEW.album_ids IS NOT NULL AND jsonb_array_length(NEW.album_ids) > 0 THEN
      SELECT count(*) = jsonb_array_length(NEW.album_ids) FROM albums a
        WHERE a.event_id = NEW.event_id AND a.id::text IN (SELECT jsonb_array_elements_text(NEW.album_ids)) INTO ok;
    END IF;
    IF ok AND NEW.role = 'host' THEN
      SELECT NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.id = NEW.workspace_id AND w.type = 'personal') INTO ok;
    END IF;
  END IF;
  IF NOT coalesce(ok, false) THEN RAISE EXCEPTION 'invalid reference on %', TG_TABLE_NAME USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER groups_tenant BEFORE INSERT OR UPDATE ON event_groups FOR EACH ROW EXECUTE FUNCTION app.check_sprint4_tenant();
--> statement-breakpoint
CREATE TRIGGER group_albums_tenant BEFORE INSERT OR UPDATE ON group_albums FOR EACH ROW EXECUTE FUNCTION app.check_sprint4_tenant();
--> statement-breakpoint
CREATE TRIGGER em_sprint4 BEFORE INSERT OR UPDATE ON event_members FOR EACH ROW EXECUTE FUNCTION app.check_sprint4_tenant();
--> statement-breakpoint
CREATE TRIGGER invites_sprint4 BEFORE INSERT OR UPDATE ON invites FOR EACH ROW EXECUTE FUNCTION app.check_sprint4_tenant();
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.check_sprint4_tenant() FROM PUBLIC;
--> statement-breakpoint

-- Album visibility now also honours guest-group grants.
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
                 OR EXISTS (SELECT 1 FROM album_grants g WHERE g.event_member_id = m.id AND g.album_id = a.id)
                 OR EXISTS (SELECT 1 FROM group_albums ga JOIN event_groups gr ON gr.id = ga.group_id
                            WHERE gr.id = m.group_id AND gr.deleted_at IS NULL AND ga.album_id = a.id))
        )
      )
  )
$$;
--> statement-breakpoint
-- Managers may remove a per-member album grant (it's an access setting, not content).
GRANT DELETE ON album_grants TO snap5_app;
--> statement-breakpoint
CREATE POLICY ag_delete ON album_grants FOR DELETE TO snap5_app USING (
  EXISTS (SELECT 1 FROM event_members m WHERE m.id = event_member_id AND app.can_manage_members(m.event_id)));
--> statement-breakpoint
DROP POLICY ag_insert ON album_grants;
--> statement-breakpoint
CREATE POLICY ag_insert ON album_grants FOR INSERT TO snap5_app WITH CHECK (
  EXISTS (SELECT 1 FROM event_members m WHERE m.id = event_member_id AND app.can_manage_members(m.event_id)));
--> statement-breakpoint

-- ---- Accept an event invite ----------------------------------------------------
-- Bound to the caller's VERIFIED phone/email (NULL-safe), single-use, unexpired,
-- unrevoked. Never downgrades an existing member. Same error for every failure.
CREATE FUNCTION app.accept_event_invite(p_token_hash text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_inv invites%ROWTYPE;
  v_user users%ROWTYPE;
  v_m event_members%ROWTYPE;
  v_member_id uuid;
  v_selected boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'invite not valid' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_inv FROM invites i
   WHERE i.token_hash = p_token_hash AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
   FOR UPDATE;
  SELECT * INTO v_user FROM users WHERE id = v_uid;
  IF v_inv.id IS NULL
     OR NOT EXISTS (SELECT 1 FROM events e WHERE e.id = v_inv.event_id AND e.deleted_at IS NULL)
     OR NOT coalesce(
          (v_inv.target_email IS NOT NULL AND v_user.email IS NOT NULL AND lower(v_user.email) = lower(v_inv.target_email))
          OR (v_inv.target_phone IS NOT NULL AND v_user.phone IS NOT NULL AND v_user.phone = v_inv.target_phone),
          false) THEN
    RAISE EXCEPTION 'invite not valid' USING ERRCODE = '42501';
  END IF;

  v_selected := v_inv.group_id IS NOT NULL OR coalesce(jsonb_array_length(v_inv.album_ids), 0) > 0;
  SELECT * INTO v_m FROM event_members WHERE event_id = v_inv.event_id AND user_id = v_uid FOR UPDATE;

  IF v_m.id IS NULL THEN
    INSERT INTO event_members (event_id, workspace_id, user_id, role, album_access, can_download, group_id, invited_by)
    VALUES (v_inv.event_id, v_inv.workspace_id, v_uid, v_inv.role,
            CASE WHEN v_selected THEN 'selected' ELSE 'all' END::album_access,
            v_inv.can_download, v_inv.group_id, v_inv.created_by)
    RETURNING id INTO v_member_id;
  ELSE
    v_member_id := v_m.id;
    UPDATE event_members SET
      revoked_at = NULL,
      -- Active members are never downgraded by a new invite.
      role = CASE WHEN v_m.revoked_at IS NULL AND v_m.role = 'host' THEN 'host' ELSE v_inv.role END::event_role,
      album_access = CASE WHEN v_m.revoked_at IS NULL AND v_m.album_access = 'all' THEN 'all'
                          WHEN v_selected THEN 'selected' ELSE 'all' END::album_access,
      can_download = CASE WHEN v_m.revoked_at IS NULL THEN v_m.can_download OR v_inv.can_download ELSE v_inv.can_download END,
      group_id = coalesce(v_inv.group_id, CASE WHEN v_m.revoked_at IS NULL THEN v_m.group_id END)
    WHERE id = v_member_id;
  END IF;

  IF coalesce(jsonb_array_length(v_inv.album_ids), 0) > 0 THEN
    INSERT INTO album_grants (event_member_id, album_id, workspace_id)
    SELECT v_member_id, a.id, a.workspace_id FROM albums a
     WHERE a.event_id = v_inv.event_id AND a.id::text IN (SELECT jsonb_array_elements_text(v_inv.album_ids))
    ON CONFLICT DO NOTHING;
  END IF;

  UPDATE invites SET used_at = now() WHERE id = v_inv.id;
  INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id, meta)
  VALUES (v_inv.workspace_id, v_uid, 'member.join', 'event_member', v_member_id::text,
          jsonb_build_object('eventId', v_inv.event_id, 'role', v_inv.role));
  RETURN v_inv.event_id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.accept_event_invite(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.accept_event_invite(text) TO snap5_app;
--> statement-breakpoint

-- ---- People on an event (team + hosts only) -----------------------------------
CREATE FUNCTION app.event_people(ev uuid)
RETURNS TABLE (member_id uuid, user_id uuid, role text, album_access text, can_download boolean, group_id uuid,
               joined_at timestamptz, display_name text, email text, phone text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT m.id, m.user_id, m.role::text, m.album_access::text, m.can_download, m.group_id, m.created_at,
         u.display_name, u.email, u.phone
  FROM event_members m JOIN users u ON u.id = m.user_id
  WHERE m.event_id = ev AND m.revoked_at IS NULL AND app.can_manage_members(ev)
  ORDER BY (m.role = 'host') DESC, m.created_at
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.event_people(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.event_people(uuid) TO snap5_app;
--> statement-breakpoint

-- ---- Audit feed (workspace owner) ------------------------------------------------
CREATE FUNCTION app.audit_feed(ws uuid, before timestamptz, lim int)
RETURNS TABLE (id bigint, action text, entity_type text, entity_id text, meta jsonb, created_at timestamptz,
               actor_name text, actor_contact text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT a.id, a.action, a.entity_type, a.entity_id, a.meta, a.created_at,
         u.display_name, coalesce(u.phone, u.email)
  FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id
  WHERE a.workspace_id = ws AND app.workspace_role(ws) = 'owner'
    AND (before IS NULL OR a.created_at < before)
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT least(greatest(lim, 1), 200)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.audit_feed(uuid, timestamptz, int) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.audit_feed(uuid, timestamptz, int) TO snap5_app;
--> statement-breakpoint

-- ---- Events shared with me (guests' home) --------------------------------------
CREATE FUNCTION app.my_shared_events()
RETURNS TABLE (event_id uuid, title text, type text, event_date date, role text, workspace_name text, workspace_type text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT e.id, e.title, e.type::text, e.event_date, m.role::text, w.name, w.type::text
  FROM event_members m JOIN events e ON e.id = m.event_id JOIN workspaces w ON w.id = e.workspace_id
  WHERE m.user_id = app.current_user_id() AND m.revoked_at IS NULL AND e.deleted_at IS NULL AND w.deleted_at IS NULL
  ORDER BY e.created_at DESC
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.my_shared_events() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.my_shared_events() TO snap5_app;
