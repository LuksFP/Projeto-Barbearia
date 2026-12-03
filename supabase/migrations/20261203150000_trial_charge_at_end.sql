-- Quem assina durante o teste grátis só paga quando o teste acaba.
-- mp_authorized_at = quando o dono autorizou a assinatura no Mercado Pago, antes
-- da primeira cobrança. Com ela, o fim do teste espera até 3 dias pela cobrança
-- (a mesma carência do pagamento atrasado) em vez de bloquear na hora.

ALTER TABLE public.saas_accounts
  ADD COLUMN IF NOT EXISTS mp_authorized_at timestamptz;

CREATE OR REPLACE FUNCTION public.prevent_billing_field_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
BEGIN
  IF v_role IN ('authenticated', 'anon') THEN
    IF NEW.plan                   IS DISTINCT FROM OLD.plan
    OR NEW.plan_status            IS DISTINCT FROM OLD.plan_status
    OR NEW.plan_started_at        IS DISTINCT FROM OLD.plan_started_at
    OR NEW.stripe_customer_id     IS DISTINCT FROM OLD.stripe_customer_id
    OR NEW.stripe_subscription_id IS DISTINCT FROM OLD.stripe_subscription_id
    OR NEW.mp_preapproval_id      IS DISTINCT FROM OLD.mp_preapproval_id
    OR NEW.mp_payer_email         IS DISTINCT FROM OLD.mp_payer_email
    OR NEW.mp_pending_plan        IS DISTINCT FROM OLD.mp_pending_plan
    OR NEW.mp_paid_at             IS DISTINCT FROM OLD.mp_paid_at
    OR NEW.mp_authorized_at       IS DISTINCT FROM OLD.mp_authorized_at
    OR NEW.trial_ends_at          IS DISTINCT FROM OLD.trial_ends_at
    OR NEW.cancel_at              IS DISTINCT FROM OLD.cancel_at
    OR NEW.trial_reminder_sent_at IS DISTINCT FROM OLD.trial_reminder_sent_at
    OR NEW.past_due_since         IS DISTINCT FROM OLD.past_due_since
    OR NEW.barbershop_id          IS DISTINCT FROM OLD.barbershop_id
    OR NEW.user_id                IS DISTINCT FROM OLD.user_id
    THEN
      RAISE EXCEPTION 'Alteração de campos de cobrança não permitida pelo cliente'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

SELECT cron.unschedule('expire-trials') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'expire-trials'
);
SELECT cron.schedule(
  'expire-trials',
  '5 * * * *',
  $$
    UPDATE public.saas_accounts
    SET plan_status = 'cancelled', plan = NULL
    WHERE plan_status = 'trial'
      AND trial_ends_at IS NOT NULL
      AND trial_ends_at < now()
      AND NOT (
        mp_authorized_at IS NOT NULL
        AND mp_pending_plan IS NOT NULL
        AND trial_ends_at > now() - interval '3 days'
      );
  $$
);
