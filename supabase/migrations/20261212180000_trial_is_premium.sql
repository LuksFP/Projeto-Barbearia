-- Teste grátis libera tudo do Premium. A conta em teste não tem plano
-- (saas_accounts.plan só é preenchido quando assina), e até aqui isso contava
-- como Básico: 2 pessoas na equipe, sem Clube, sem aviso no celular, 1 produto
-- no "Leve junto" e sem loja. Agora plan_status = 'trial' conta como Premium.
-- Quando o teste vence, a rotina expire-trials passa a conta pra 'cancelled' e
-- o painel trava; o que foi criado no teste continua (as travas do Básico só
-- barram coisa nova). O painel faz a mesma conta em src/lib/planFeatures.ts
-- (featurePlan). Todas as travas e barbershop_has_full_store/bump_limit leem
-- desta função.
CREATE OR REPLACE FUNCTION public.barbershop_store_plan(p_barbershop_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce((
    SELECT CASE
             WHEN sa.plan_status = 'trial'        THEN 'premium'
             WHEN sa.plan IN ('pro', 'premium')   THEN sa.plan
             ELSE 'basic'
           END
      FROM public.barbershops b
      JOIN public.saas_accounts sa ON sa.id = b.saas_account_id
     WHERE b.id = p_barbershop_id
  ), 'basic')
$$;

REVOKE ALL ON FUNCTION public.barbershop_store_plan(uuid) FROM PUBLIC;
