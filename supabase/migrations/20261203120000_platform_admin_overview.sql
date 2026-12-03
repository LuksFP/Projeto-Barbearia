-- Painel do dono da plataforma (/admin): quantos assinantes, quanto entra por mês,
-- quem está no teste e quem cancelou. Só quem está em platform_admins lê.

create table if not exists public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- RLS ligada e sem política nenhuma: ninguém lê nem grava pela API.
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

create or replace function public.platform_admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or not exists (select 1 from public.platform_admins p where p.user_id = auth.uid()) then
    raise exception 'sem acesso' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'gerado_em', now(),
    'contas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'dono', a.owner_name,
        'email', u.email,
        'barbearia', a.barbershop_name,
        'slug', a.barbershop_slug,
        'plano', a.plan,
        'status', a.plan_status,
        'pago', a.plan_status = 'active'
                and (a.stripe_subscription_id is not null or a.mp_preapproval_id is not null),
        'meio', case
                  when a.mp_preapproval_id is not null then 'mercado_pago'
                  when a.stripe_subscription_id is not null then 'stripe'
                end,
        'valor_mensal', case a.plan when 'basic' then 19.90 when 'pro' then 59.90 when 'premium' then 79.90 else 0 end,
        'criado_em', a.created_at,
        'teste_ate', a.trial_ends_at,
        'cancela_em', a.cancel_at,
        'atrasado_desde', a.past_due_since,
        'ultimo_acesso', coalesce(a.last_login_at, u.last_sign_in_at),
        'agendamentos_30d', (
          select count(*) from public.appointments ap
          where ap.barbershop_id = a.barbershop_id
            and ap.created_at >= now() - interval '30 days'
        ),
        'clientes', (
          select count(*) from public.clients c where c.barbershop_id = a.barbershop_id
        )
      ) order by a.created_at desc)
      from public.saas_accounts a
      left join auth.users u on u.id = a.user_id
      where not exists (select 1 from public.platform_admins p where p.user_id = a.user_id)
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.platform_admin_overview() from public, anon;
grant execute on function public.platform_admin_overview() to authenticated;
