-- =====================================================================
-- Sprint 5: ZIP downloads, plans/payments/invoices, lifecycle, purge.
-- =====================================================================

-- ---- ZIP exports: visible only to the person who asked for them -------------
ALTER TABLE zip_exports ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT ON zip_exports TO snap5_app;
--> statement-breakpoint
CREATE POLICY zip_select ON zip_exports FOR SELECT TO snap5_app USING (requested_by = app.current_user_id());
--> statement-breakpoint
CREATE POLICY zip_insert ON zip_exports FOR INSERT TO snap5_app
  WITH CHECK (requested_by = app.current_user_id() AND app.can_view_event(event_id));
--> statement-breakpoint

-- ---- Billing: owner-only reads; writes only through fulfil_order() ----------
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE lifecycle_notices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT ON orders TO snap5_app;
--> statement-breakpoint
GRANT SELECT ON subscriptions, invoices TO snap5_app;
--> statement-breakpoint
CREATE POLICY orders_select ON orders FOR SELECT TO snap5_app USING (app.workspace_role(workspace_id) = 'owner');
--> statement-breakpoint
CREATE POLICY orders_insert ON orders FOR INSERT TO snap5_app WITH CHECK (
  app.workspace_role(workspace_id) = 'owner' AND created_by = app.current_user_id() AND status = 'created'
  AND razorpay_payment_id IS NULL AND paid_at IS NULL
  AND (event_id IS NULL OR EXISTS (SELECT 1 FROM events e WHERE e.id = event_id AND e.workspace_id = orders.workspace_id)));
--> statement-breakpoint
CREATE POLICY subs_select ON subscriptions FOR SELECT TO snap5_app USING (app.workspace_role(workspace_id) = 'owner');
--> statement-breakpoint
CREATE POLICY invoices_select ON invoices FOR SELECT TO snap5_app USING (app.workspace_role(workspace_id) = 'owner');
--> statement-breakpoint
-- The app may only record the Razorpay order id on its own fresh order.
GRANT UPDATE (razorpay_order_id) ON orders TO snap5_app;
--> statement-breakpoint
CREATE POLICY orders_update ON orders FOR UPDATE TO snap5_app
  USING (app.workspace_role(workspace_id) = 'owner' AND status = 'created' AND razorpay_order_id IS NULL)
  WITH CHECK (app.workspace_role(workspace_id) = 'owner' AND status = 'created');
--> statement-breakpoint

CREATE SEQUENCE app.invoice_seq;
--> statement-breakpoint

-- Mark an order paid and grant the plan. Called by the API ONLY after it has
-- verified the Razorpay signature (and, for client callbacks, the payment via
-- Razorpay's API). Idempotent; refuses any amount that isn't the order amount.
CREATE FUNCTION app.fulfill_order(p_order uuid, p_payment text, p_amount int, p_storage bigint,
                                  p_months int, p_invoice jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o orders%ROWTYPE;
  v_sub uuid;
  v_start timestamptz;
  v_fy text;
BEGIN
  SELECT * INTO o FROM orders WHERE id = p_order FOR UPDATE;
  IF o.id IS NULL THEN RAISE EXCEPTION 'unknown order' USING ERRCODE = '42501'; END IF;
  IF o.status = 'paid' THEN
    SELECT id INTO v_sub FROM subscriptions WHERE order_id = o.id;
    RETURN v_sub; -- webhook + client callback both arrive: second is a no-op
  END IF;
  IF p_amount IS DISTINCT FROM o.amount_paise THEN
    RAISE EXCEPTION 'amount mismatch' USING ERRCODE = '42501';
  END IF;
  UPDATE orders SET status = 'paid', razorpay_payment_id = p_payment, paid_at = now() WHERE id = o.id;

  -- Renewals extend from the current end date, never shorten it.
  SELECT greatest(now(), coalesce(max(ends_at), now())) INTO v_start FROM subscriptions
   WHERE workspace_id = o.workspace_id AND event_id IS NOT DISTINCT FROM o.event_id AND status IN ('active', 'grace');
  INSERT INTO subscriptions (workspace_id, event_id, plan_id, storage_bytes, starts_at, ends_at, order_id)
  VALUES (o.workspace_id, o.event_id, o.plan_id, p_storage, v_start, v_start + make_interval(months => p_months), o.id)
  RETURNING id INTO v_sub;
  -- Older subscriptions for the same scope ride along to the new end date.
  UPDATE subscriptions SET status = 'active'
   WHERE workspace_id = o.workspace_id AND event_id IS NOT DISTINCT FROM o.event_id AND status = 'grace';

  -- Paying brings read-only or archived events back.
  UPDATE events SET status = 'active'
   WHERE workspace_id = o.workspace_id AND status IN ('grace', 'archived') AND deleted_at IS NULL
     AND (o.event_id IS NULL OR id = o.event_id);

  -- Indian financial year, e.g. 2026-27.
  v_fy := CASE WHEN extract(month FROM now()) >= 4
               THEN to_char(now(), 'YYYY') || '-' || to_char(now() + interval '1 year', 'YY')
               ELSE to_char(now() - interval '1 year', 'YYYY') || '-' || to_char(now(), 'YY') END;
  INSERT INTO invoices (workspace_id, order_id, number, kind, buyer_name, buyer_gstin, description,
                        taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise)
  VALUES (o.workspace_id, o.id, 'SNAP5/' || v_fy || '/' || lpad(nextval('app.invoice_seq')::text, 6, '0'),
          p_invoice->>'kind', p_invoice->>'buyerName', nullif(p_invoice->>'buyerGstin', ''), p_invoice->>'description',
          (p_invoice->>'taxable')::int, (p_invoice->>'cgst')::int, (p_invoice->>'sgst')::int, (p_invoice->>'igst')::int,
          o.amount_paise);

  INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id, meta)
  VALUES (o.workspace_id, o.created_by, 'plan.purchase', 'order', o.id::text,
          jsonb_build_object('plan', o.plan_id, 'amountPaise', o.amount_paise));
  RETURN v_sub;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.fulfill_order(uuid, text, int, bigint, int, jsonb) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.fulfill_order(uuid, text, int, bigint, int, jsonb) TO snap5_app;
--> statement-breakpoint
-- Webhooks have no user session: let the API find the order by Razorpay id.
CREATE FUNCTION app.order_by_razorpay_id(p_rzp text) RETURNS TABLE (id uuid, plan_id text, amount_paise int, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT id, plan_id, amount_paise, status::text FROM orders WHERE razorpay_order_id = p_rzp
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.order_by_razorpay_id(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.order_by_razorpay_id(text) TO snap5_app;
--> statement-breakpoint
-- Buyer details for the invoice (webhook path has no user context).
CREATE FUNCTION app.order_buyer(p_order uuid) RETURNS TABLE (workspace_name text, workspace_type text, gstin text, event_title text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT w.name, w.type::text, w.gstin, e.title FROM orders o JOIN workspaces w ON w.id = o.workspace_id
  LEFT JOIN events e ON e.id = o.event_id WHERE o.id = p_order
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.order_buyer(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.order_buyer(uuid) TO snap5_app;
--> statement-breakpoint

-- Storage the workspace has paid for (active or in grace) and whether it ever paid.
CREATE FUNCTION app.workspace_plan(ws uuid)
RETURNS TABLE (storage_bytes bigint, ever_paid boolean, ends_at timestamptz, status text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT sum(s.storage_bytes) FROM subscriptions s WHERE s.workspace_id = ws AND s.status IN ('active', 'grace')), 0)::bigint,
         EXISTS (SELECT 1 FROM subscriptions s WHERE s.workspace_id = ws),
         (SELECT max(s.ends_at) FROM subscriptions s WHERE s.workspace_id = ws AND s.status IN ('active', 'grace')),
         (SELECT s.status::text FROM subscriptions s WHERE s.workspace_id = ws ORDER BY s.ends_at DESC LIMIT 1),
         w.created_at
  FROM workspaces w
  WHERE w.id = ws AND (app.workspace_role(ws) IS NOT NULL OR app.has_event_in_workspace(ws))
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.workspace_plan(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.workspace_plan(uuid) TO snap5_app;
--> statement-breakpoint

-- ---- Lifecycle: archived events are hidden from everyone but the owner --------
CREATE OR REPLACE FUNCTION app.event_access(ev uuid)
RETURNS TABLE (role text, workspace_id uuid, workspace_type text, host_can_upload boolean, can_download boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(app.workspace_role(e.workspace_id), em.role::text),
         e.workspace_id, w.type::text, e.host_can_upload, coalesce(em.can_download, false)
  FROM events e
  JOIN workspaces w ON w.id = e.workspace_id
  LEFT JOIN event_members em ON em.event_id = e.id AND em.user_id = app.current_user_id() AND em.revoked_at IS NULL
  WHERE e.id = ev AND e.deleted_at IS NULL AND w.deleted_at IS NULL
    AND coalesce(app.workspace_role(e.workspace_id), em.role::text) IS NOT NULL
    AND (e.status IN ('active', 'grace') OR app.workspace_role(e.workspace_id) = 'owner')
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.can_view_album(alb uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM albums a JOIN events e ON e.id = a.event_id
    WHERE a.id = alb
      AND ((a.deleted_at IS NULL AND e.deleted_at IS NULL AND e.status IN ('active', 'grace'))
           OR app.workspace_role(a.workspace_id) = 'owner')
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
CREATE OR REPLACE FUNCTION app.can_view_event(ev uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = ev AND (
    (e.deleted_at IS NULL AND e.status IN ('active', 'grace')
       AND (app.workspace_role(e.workspace_id) IS NOT NULL OR app.event_role(e.id) IS NOT NULL))
    OR app.workspace_role(e.workspace_id) = 'owner'))
$$;
--> statement-breakpoint
DROP POLICY events_select ON events;
--> statement-breakpoint
CREATE POLICY events_select ON events FOR SELECT TO snap5_app USING (
  (deleted_at IS NULL AND status IN ('active', 'grace')
     AND (app.workspace_role(workspace_id) IS NOT NULL OR app.event_role(id) IS NOT NULL))
  OR app.workspace_role(workspace_id) = 'owner');
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.my_shared_events()
RETURNS TABLE (event_id uuid, title text, type text, event_date date, role text, workspace_name text, workspace_type text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT e.id, e.title, e.type::text, e.event_date, m.role::text, w.name, w.type::text
  FROM event_members m JOIN events e ON e.id = m.event_id JOIN workspaces w ON w.id = e.workspace_id
  WHERE m.user_id = app.current_user_id() AND m.revoked_at IS NULL AND e.deleted_at IS NULL
    AND e.status IN ('active', 'grace') AND w.deleted_at IS NULL
  ORDER BY e.created_at DESC
$$;
--> statement-breakpoint

-- ---- Worker: ZIP building, lifecycle and purge -------------------------------
GRANT SELECT ON zip_exports, subscriptions, orders TO snap5_worker;
--> statement-breakpoint
GRANT UPDATE (status, parts, total_bytes, error) ON zip_exports TO snap5_worker;
--> statement-breakpoint
GRANT UPDATE (status) ON subscriptions, events TO snap5_worker;
--> statement-breakpoint
GRANT SELECT, INSERT ON lifecycle_notices TO snap5_worker;
--> statement-breakpoint
CREATE POLICY zip_worker ON zip_exports FOR ALL TO snap5_worker USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY subs_worker ON subscriptions FOR ALL TO snap5_worker USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY orders_worker ON orders FOR SELECT TO snap5_worker USING (true);
--> statement-breakpoint
CREATE POLICY notices_worker ON lifecycle_notices FOR ALL TO snap5_worker USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY events_worker_update ON events FOR UPDATE TO snap5_worker USING (true) WITH CHECK (true);
--> statement-breakpoint

-- Owner contact for reminders (worker only).
CREATE FUNCTION app.lifecycle_contact(ws uuid)
RETURNS TABLE (owner_name text, owner_phone text, owner_email text, workspace_name text, workspace_type text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.display_name, u.phone, u.email, w.name, w.type::text
  FROM workspaces w JOIN users u ON u.id = w.owner_user_id WHERE w.id = ws
$$;
--> statement-breakpoint

-- Hard-delete helpers. Objects are removed from storage by the worker FIRST;
-- these then remove the rows in FK order. Financial records (orders,
-- subscriptions, invoices) are kept and detached from the event.
CREATE FUNCTION app.purge_photos(ids uuid[]) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n int;
BEGIN
  DELETE FROM photos WHERE id = ANY(ids) AND deleted_at IS NOT NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
--> statement-breakpoint
CREATE FUNCTION app.purge_decor(ids uuid[]) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n int;
BEGIN
  UPDATE themes SET music_media_id = NULL WHERE music_media_id = ANY(ids);
  DELETE FROM theme_media WHERE id = ANY(ids) AND (deleted_at IS NOT NULL OR status = 'failed');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
--> statement-breakpoint
CREATE FUNCTION app.purge_album(alb uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE ws uuid;
BEGIN
  SELECT workspace_id INTO ws FROM albums WHERE id = alb AND deleted_at IS NOT NULL;
  IF ws IS NULL THEN RETURN; END IF;
  DELETE FROM zip_exports WHERE album_id = alb;
  UPDATE themes SET music_media_id = NULL WHERE album_id = alb;
  DELETE FROM theme_media WHERE theme_id IN (SELECT id FROM themes WHERE album_id = alb);
  DELETE FROM themes WHERE album_id = alb;
  DELETE FROM group_albums WHERE album_id = alb;
  DELETE FROM album_grants WHERE album_id = alb;
  DELETE FROM photos WHERE album_id = alb;
  DELETE FROM albums WHERE id = alb;
  INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
  VALUES (ws, NULL, 'album.purge', 'album', alb::text);
END $$;
--> statement-breakpoint
CREATE FUNCTION app.purge_event(ev uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE ws uuid;
BEGIN
  SELECT workspace_id INTO ws FROM events WHERE id = ev AND (deleted_at IS NOT NULL OR status = 'deleted');
  IF ws IS NULL THEN RETURN; END IF;
  DELETE FROM zip_exports WHERE event_id = ev;
  UPDATE themes SET music_media_id = NULL WHERE event_id = ev;
  DELETE FROM theme_media WHERE event_id = ev;
  DELETE FROM themes WHERE event_id = ev;
  DELETE FROM group_albums WHERE group_id IN (SELECT id FROM event_groups WHERE event_id = ev);
  DELETE FROM album_grants WHERE album_id IN (SELECT id FROM albums WHERE event_id = ev);
  UPDATE event_members SET group_id = NULL WHERE event_id = ev;
  DELETE FROM event_groups WHERE event_id = ev;
  DELETE FROM event_members WHERE event_id = ev;
  DELETE FROM invites WHERE event_id = ev;
  DELETE FROM photos WHERE event_id = ev;
  DELETE FROM albums WHERE event_id = ev;
  UPDATE orders SET event_id = NULL WHERE event_id = ev;
  UPDATE subscriptions SET event_id = NULL WHERE event_id = ev;
  DELETE FROM events WHERE id = ev;
  INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id)
  VALUES (ws, NULL, 'event.purge', 'event', ev::text);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.lifecycle_contact(uuid), app.purge_photos(uuid[]), app.purge_decor(uuid[]),
  app.purge_album(uuid), app.purge_event(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.lifecycle_contact(uuid), app.purge_photos(uuid[]), app.purge_decor(uuid[]),
  app.purge_album(uuid), app.purge_event(uuid) TO snap5_worker;
