-- Teste grátis volta, agora com 7 dias (antes eram 2; em 20261201200000 tinha
-- sido tirado). Conta nova nasce 'trial' com trial_ends_at = agora + 7 dias.
-- Contas que já existem não mudam. Mesmo corpo de 20261201200000, só com
-- plan_status 'trial' e o prazo.
CREATE OR REPLACE FUNCTION public.create_saas_account(p_user_id uuid, p_owner_name text, p_barb_name text, p_barb_slug text, p_embed_key text)
 RETURNS saas_accounts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_account public.saas_accounts;
BEGIN
  IF auth.uid() IS DISTINCT FROM p_user_id
     AND coalesce(auth.jwt() ->> 'role', '') <> 'service_role' THEN
    RAISE EXCEPTION 'create_saas_account: usuário não autorizado'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.saas_accounts (
    user_id,
    owner_name,
    barbershop_name,
    barbershop_slug,
    plan,
    plan_status,
    plan_started_at,
    trial_ends_at
  ) VALUES (
    p_user_id,
    p_owner_name,
    p_barb_name,
    p_barb_slug,
    NULL,
    'trial',
    now(),
    now() + interval '7 days'
  )
  RETURNING * INTO v_account;

  INSERT INTO public.barbershops (
    saas_account_id,
    name,
    slug,
    embed_key,
    primary_color,
    accent_color,
    logo_text,
    site_type,
    tagline,
    description,
    phone,
    whatsapp,
    address,
    city,
    state,
    instagram
  ) VALUES (
    v_account.id,
    p_barb_name,
    p_barb_slug,
    p_embed_key,
    '#C9A84C',
    '#8B6914',
    public.default_logo_text(p_barb_name),
    'generic',
    'Barbearia com agenda online.',
    '',
    '',
    '',
    '',
    '',
    '',
    ''
  );

  RETURN v_account;
END;
$function$;
