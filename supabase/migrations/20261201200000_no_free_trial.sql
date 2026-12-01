-- Fim do teste grátis de 2 dias: conta nova nasce 'pending' e o painel só abre
-- depois do pagamento (billing-webhook ativa). Contas que já existem não mudam.
-- Cópia da versão em produção (20261109130000) com só estas duas trocas:
--   plan_status 'trial' → 'pending' e trial_ends_at → NULL.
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
    'pending',
    now(),
    NULL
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
