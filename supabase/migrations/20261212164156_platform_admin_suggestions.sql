-- Caixa de sugestões chega no painel da plataforma (/admin): a gente lê o que
-- todas as barbearias pediram e muda status/resposta por aqui, sem abrir o Supabase.
-- Mesma trava do platform_admin_overview: só quem está em platform_admins.

create or replace function public.platform_admin_suggestions()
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

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'barbearia', b.name,
      'slug', b.slug,
      'autor', s.author_name,
      'email', u.email,
      'area', s.area,
      'texto', s.body,
      'status', s.status,
      'resposta', s.reply,
      'criado_em', s.created_at,
      'atualizado_em', s.updated_at
    ) order by s.created_at desc)
    from public.app_suggestions s
    join public.barbershops b on b.id = s.barbershop_id
    left join auth.users u on u.id = s.user_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.platform_admin_answer_suggestion(
  p_id uuid,
  p_status text,
  p_reply text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reply text := nullif(btrim(coalesce(p_reply, '')), '');
begin
  if auth.uid() is null
     or not exists (select 1 from public.platform_admins p where p.user_id = auth.uid()) then
    raise exception 'sem acesso' using errcode = '42501';
  end if;

  if p_status not in ('recebida', 'analisando', 'vai_entrar', 'no_ar', 'nao_agora') then
    raise exception 'status inválido' using errcode = '22023';
  end if;

  if v_reply is not null and char_length(v_reply) > 1000 then
    raise exception 'resposta longa demais' using errcode = '22023';
  end if;

  update public.app_suggestions
     set status = p_status,
         reply = v_reply
   where id = p_id;

  if not found then
    raise exception 'sugestão não encontrada' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.platform_admin_suggestions() from public, anon;
revoke all on function public.platform_admin_answer_suggestion(uuid, text, text) from public, anon;
grant execute on function public.platform_admin_suggestions() to authenticated;
grant execute on function public.platform_admin_answer_suggestion(uuid, text, text) to authenticated;
