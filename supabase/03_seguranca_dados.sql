-- Segurança dos dados (rodar uma vez no SQL Editor do Supabase; pode rodar de novo sem problema)
-- 1) HISTÓRICO: toda alteração ou exclusão guarda a versão anterior do registro (180 dias).
-- 2) CÓPIA DIÁRIA: todo dia às 03:00 (Brasília) uma cópia completa fica na tabela "copias" (30 dias).
-- Só o administrador lê essas tabelas; ninguém consegue apagá-las pelo sistema.

create table if not exists public.historico (
  id bigserial primary key,
  tabela text not null,
  chave text not null,
  operacao text not null,
  dados_antes jsonb not null,
  feito_por uuid default auth.uid(),
  em timestamptz not null default now()
);
create index if not exists historico_busca on public.historico (tabela, chave, em desc);
alter table public.historico enable row level security;
drop policy if exists historico_admin_le on public.historico;
create policy historico_admin_le on public.historico for select using (public.eh_admin());
revoke all on public.historico from anon, authenticated;
grant select on public.historico to authenticated;

create or replace function public.guardar_historico() returns trigger
language plpgsql security definer set search_path = public as $$
declare v jsonb := to_jsonb(OLD);
begin
  insert into public.historico (tabela, chave, operacao, dados_antes)
  values (TG_TABLE_NAME, coalesce(v->>'numero', v->>'id', v->>'dia', '?'), TG_OP, v);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['pacientes','config','termos','termos_padrao','fechamentos'] loop
    execute format('drop trigger if exists historico_%1$s on public.%1$I', t);
    execute format('create trigger historico_%1$s after update or delete on public.%1$I for each row execute function public.guardar_historico()', t);
  end loop;
end $$;

create table if not exists public.copias (
  dia date primary key,
  dados jsonb not null,
  em timestamptz not null default now()
);
alter table public.copias enable row level security;
drop policy if exists copias_admin_le on public.copias;
create policy copias_admin_le on public.copias for select using (public.eh_admin());
revoke all on public.copias from anon, authenticated;
grant select on public.copias to authenticated;

create or replace function public.fazer_copia() returns void
language sql security definer set search_path = public as $$
  insert into public.copias (dia, dados)
  select (now() at time zone 'America/Sao_Paulo')::date, jsonb_build_object(
    'pacientes',     (select coalesce(jsonb_agg(to_jsonb(x) order by x.numero), '[]') from public.pacientes x),
    'config',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.config x),
    'termos',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.termos x),
    'termos_padrao', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.termos_padrao x),
    'fechamentos',   (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.fechamentos x),
    'perfis',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.perfis x))
  on conflict (dia) do update set dados = excluded.dados, em = now();
  delete from public.copias where dia < (now() at time zone 'America/Sao_Paulo')::date - 30;
  delete from public.historico where em < now() - interval '180 days';
$$;
revoke all on function public.fazer_copia() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('copia-diaria-prontuarios', '0 6 * * *', 'select public.fazer_copia()');

select public.fazer_copia();
select dia, jsonb_array_length(dados->'pacientes') as pacientes, jsonb_array_length(dados->'config') as config, em from public.copias order by dia desc;
