-- Product renamed Snap5 -> Snapbase: new tax invoices are numbered
-- SNAPBASE/<financial year>/<sequence>. Same function body as 0014 apart from
-- the prefix. CREATE OR REPLACE keeps the owner, SECURITY DEFINER and the
-- existing EXECUTE grant (app role only; PUBLIC stays revoked).
-- The shared sequence continues, so numbers stay unique and gap-free across
-- the rename; invoices already issued keep their original numbers.
CREATE OR REPLACE FUNCTION app.fulfill_order(p_order uuid, p_payment text, p_amount int, p_storage bigint,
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
  VALUES (o.workspace_id, o.id, 'SNAPBASE/' || v_fy || '/' || lpad(nextval('app.invoice_seq')::text, 6, '0'),
          p_invoice->>'kind', p_invoice->>'buyerName', nullif(p_invoice->>'buyerGstin', ''), p_invoice->>'description',
          (p_invoice->>'taxable')::int, (p_invoice->>'cgst')::int, (p_invoice->>'sgst')::int, (p_invoice->>'igst')::int,
          o.amount_paise);

  INSERT INTO audit_log (workspace_id, actor_user_id, action, entity_type, entity_id, meta)
  VALUES (o.workspace_id, o.created_by, 'plan.purchase', 'order', o.id::text,
          jsonb_build_object('plan', o.plan_id, 'amountPaise', o.amount_paise));
  RETURN v_sub;
END $$;
