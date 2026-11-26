-- Hosts manage guests' album access, so they must be able to see (and therefore
-- delete/replace) a member's album grants. Postgres only deletes rows that the
-- SELECT policy exposes, so without this a host's change silently did nothing.
DROP POLICY ag_select ON album_grants;
--> statement-breakpoint
CREATE POLICY ag_select ON album_grants FOR SELECT TO snap5_app USING (
  app.workspace_role(workspace_id) IS NOT NULL
  OR EXISTS (SELECT 1 FROM event_members m WHERE m.id = event_member_id
             AND (m.user_id = app.current_user_id() OR app.can_manage_members(m.event_id))));
