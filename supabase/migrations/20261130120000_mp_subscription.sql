-- Mensalidade do BarberPro pelo Mercado Pago. O Stripe continua como está.
-- Funções partem das definições da produção (conferidas em 2026-11-30).

ALTER TABLE public.saas_accounts
  ADD COLUMN IF NOT EXISTS mp_preapproval_id text,
  ADD COLUMN IF NOT EXISTS mp_payer_email    text,
  ADD COLUMN IF NOT EXISTS mp_pending_plan   text,
  ADD COLUMN IF NOT EXISTS mp_paid_at        timestamptz;

ALTER TABLE public.saas_accounts DROP CONSTRAINT IF EXISTS saas_accounts_mp_pending_plan_check;
ALTER TABLE public.saas_accounts ADD CONSTRAINT saas_accounts_mp_pending_plan_check
  CHECK (mp_pending_plan IN ('basic', 'pro', 'premium'));

CREATE UNIQUE INDEX IF NOT EXISTS saas_accounts_mp_preapproval_id_key
  ON public.saas_accounts (mp_preapproval_id);

-- Idempotência dos avisos do MP: só a Edge Function (service_role) usa.
CREATE TABLE IF NOT EXISTS public.processed_mp_events (
  event_key    text PRIMARY KEY,
  processed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.processed_mp_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.processed_mp_events FROM anon, authenticated;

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

-- Conta paga = assinatura no Stripe ou cobrança aprovada no Mercado Pago.
create or replace function public.nexora_assinaturas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_chave    text := coalesce(current_setting('request.headers', true)::json ->> 'x-nexora-chave', '');
  v_segredo  text;
begin
  select decrypted_secret into v_segredo from vault.decrypted_secrets where name = 'nexora_chave' limit 1;
  if v_segredo is null or length(v_segredo) < 32 or v_chave <> v_segredo then
    raise exception 'chave inválida' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'produto', 'BarberPro',
    'gerado_em', now(),
    'contas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'nome', a.owner_name,
        'email', u.email,
        'empresa', a.barbershop_name,
        'plano', a.plan,
        'status', a.plan_status,
        'valor_mensal', case a.plan when 'basic' then 19.90 when 'pro' then 59.90 when 'premium' then 79.90 else 0 end,
        'pago', a.stripe_subscription_id is not null or a.mp_paid_at is not null,
        'criado_em', a.created_at,
        'teste_ate', a.trial_ends_at,
        'cancela_em', a.cancel_at,
        'ultimo_acesso', a.last_login_at
      ) order by a.created_at desc)
      from public.saas_accounts a
      left join auth.users u on u.id = a.user_id
    ), '[]'::jsonb)
  );
end;
$function$;

-- Fim do acesso de quem cancelou. Quem reassinou antes (mp_pending_plan) mantém
-- o vínculo com a assinatura nova, que ainda vai fazer a primeira cobrança.
SELECT cron.schedule(
  'revoke-cancelled-plans',
  '5 3 * * *',
  $$
    UPDATE public.saas_accounts
    SET plan_status = 'cancelled',
        stripe_subscription_id = NULL,
        mp_preapproval_id = CASE WHEN mp_pending_plan IS NULL THEN NULL ELSE mp_preapproval_id END
    WHERE plan_status = 'cancelling'
      AND cancel_at IS NOT NULL
      AND cancel_at < now();
  $$
);
