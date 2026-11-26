-- =====================================================================
-- Sprint 1: staff invites + membership integrity.
-- =====================================================================

ALTER TABLE workspace_invites ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON workspace_invites TO snap5_app;
--> statement-breakpoint

-- Only the workspace owner manages staff invites (staff cannot add staff:
-- see assignableRoles in packages/shared).
CREATE POLICY wsi_select ON workspace_invites FOR SELECT TO snap5_app
  USING (app.workspace_role(workspace_id) = 'owner');
--> statement-breakpoint
CREATE POLICY wsi_insert ON workspace_invites FOR INSERT TO snap5_app WITH CHECK (
  app.workspace_role(workspace_id) = 'owner'
  AND created_by = app.current_user_id()
  AND EXISTS (SELECT 1 FROM workspaces w WHERE w.id = workspace_id AND w.type = 'studio' AND w.deleted_at IS NULL));
--> statement-breakpoint
CREATE POLICY wsi_update ON workspace_invites FOR UPDATE TO snap5_app
  USING (app.workspace_role(workspace_id) = 'owner')
  WITH CHECK (app.workspace_role(workspace_id) = 'owner');
--> statement-breakpoint

-- Membership integrity (defence in depth behind the API):
--  * an 'owner' row may only belong to workspaces.owner_user_id
--  * the owner can never be revoked or demoted, and nobody is promoted to owner
--    by UPDATE (ownership transfer will be its own audited flow)
CREATE FUNCTION app.guard_workspace_members() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.role = 'owner' AND NOT EXISTS (
      SELECT 1 FROM workspaces w WHERE w.id = NEW.workspace_id AND w.owner_user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'owner membership must match workspace owner' USING ERRCODE = '42501';
    END IF;
    IF NEW.role = 'studio_staff' AND NOT EXISTS (
      SELECT 1 FROM workspaces w WHERE w.id = NEW.workspace_id AND w.type = 'studio') THEN
      RAISE EXCEPTION 'staff exist only in studio workspaces' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF OLD.role = 'owner' AND (NEW.revoked_at IS NOT NULL OR NEW.role <> 'owner') THEN
      RAISE EXCEPTION 'the owner cannot be removed or demoted' USING ERRCODE = '42501';
    END IF;
    IF OLD.role <> 'owner' AND NEW.role = 'owner' THEN
      RAISE EXCEPTION 'use ownership transfer' USING ERRCODE = '42501';
    END IF;
    IF NEW.workspace_id <> OLD.workspace_id OR NEW.user_id <> OLD.user_id THEN
      RAISE EXCEPTION 'membership keys are immutable' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER wm_guard BEFORE INSERT OR UPDATE ON workspace_members
  FOR EACH ROW EXECUTE FUNCTION app.guard_workspace_members();
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.guard_workspace_members() FROM PUBLIC;
--> statement-breakpoint

-- Redeem a staff invite for the CURRENT user. The invite must be unused,
-- unrevoked, unexpired, and bound to the caller's verified email or phone.
-- Every failure returns the same error so tokens/identities cannot be probed.
CREATE FUNCTION app.accept_workspace_invite(p_token_hash text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_inv workspace_invites%ROWTYPE;
  v_user users%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'invite not valid' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv FROM workspace_invites i
  WHERE i.token_hash = p_token_hash AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
  FOR UPDATE;
  SELECT * INTO v_user FROM users WHERE id = v_uid;

  -- NULL-safe on purpose: a user with no email/phone must NOT match. (A plain
  -- `NOT (a = b)` is NULL when either side is NULL, and IF NULL is skipped.)
  IF v_inv.id IS NULL
     OR NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.id = v_inv.workspace_id AND w.deleted_at IS NULL)
     OR NOT coalesce(
          (v_inv.target_email IS NOT NULL AND v_user.email IS NOT NULL
             AND lower(v_user.email) = lower(v_inv.target_email))
          OR (v_inv.target_phone IS NOT NULL AND v_user.phone IS NOT NULL
             AND v_user.phone = v_inv.target_phone),
          false) THEN
    RAISE EXCEPTION 'invite not valid' USING ERRCODE = '42501';
  END IF;

  INSERT INTO workspace_members (workspace_id, user_id, role)
  VALUES (v_inv.workspace_id, v_uid, 'studio_staff')
  ON CONFLICT (workspace_id, user_id) DO UPDATE
    SET revoked_at = NULL
    WHERE workspace_members.role <> 'owner';

  UPDATE workspace_invites SET used_at = now(), used_by = v_uid WHERE id = v_inv.id;

  INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
  VALUES (v_inv.workspace_id, v_uid, 'staff.join', 'workspace_member', v_uid::text);

  RETURN v_inv.workspace_id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.accept_workspace_invite(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.accept_workspace_invite(text) TO snap5_app;
--> statement-breakpoint

-- Members list for a workspace with display info. users is self-row-only under
-- RLS, so team pages read names through this function (team members only).
CREATE FUNCTION app.workspace_team(ws uuid)
RETURNS TABLE (user_id uuid, role text, display_name text, email text, phone text, joined_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT m.user_id, m.role::text, u.display_name, u.email, u.phone, m.created_at
  FROM workspace_members m JOIN users u ON u.id = m.user_id
  WHERE m.workspace_id = ws AND m.revoked_at IS NULL
    AND app.workspace_role(ws) IS NOT NULL
  ORDER BY (m.role = 'owner') DESC, m.created_at
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.workspace_team(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.workspace_team(uuid) TO snap5_app;
