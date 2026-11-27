-- Trash frees storage straight away.
--
-- Before: storage used = every non-failed original, INCLUDING the 30-day trash,
-- so deleting photos did not give space back for a month.
-- Now: photos that are trashed themselves, or sit in a trashed album or a
-- trashed event, no longer count; decor in a trashed event doesn't either.
-- To stop trash being used to dodge the plan (upload, trash, upload, restore),
-- the API re-checks the quota on restore and refuses one that would go over.
CREATE OR REPLACE FUNCTION app.workspace_usage_bytes(ws uuid) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN app.workspace_role(ws) IS NOT NULL OR app.has_event_in_workspace(ws) THEN (
    coalesce((
      SELECT sum(p.original_bytes)
      FROM photos p
      JOIN albums a ON a.id = p.album_id
      JOIN events e ON e.id = p.event_id
      WHERE p.workspace_id = ws AND p.status <> 'failed'
        AND p.deleted_at IS NULL AND a.deleted_at IS NULL AND e.deleted_at IS NULL
    ), 0)
    + coalesce((SELECT sum(greatest(d.total - 524288000, 0)) FROM (
        SELECT m.event_id, sum(m.bytes) AS total
        FROM theme_media m JOIN events e ON e.id = m.event_id
        WHERE m.workspace_id = ws AND m.status <> 'failed' AND m.deleted_at IS NULL
          AND e.deleted_at IS NULL
        GROUP BY m.event_id) d), 0)
  )::bigint END
$$;
