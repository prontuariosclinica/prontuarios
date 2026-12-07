-- =====================================================================
-- Sistema de Prontuários — estrutura do banco de dados (Supabase)
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run
-- Pode ser executado de novo sem apagar dados (é idempotente).
-- =====================================================================

-- ---------- Perfis de usuário (quem pode entrar e o que pode fazer)
create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  papel text not null default 'equipe' check (papel in ('admin','equipe')),
  criado_em timestamptz not null default now()
);

-- Cria o perfil automaticamente quando um usuário é adicionado no Supabase
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (id, nome) values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.novo_usuario();

-- Perfis de usuários que já existiam antes deste script
insert into public.perfis (id, nome)
  select id, coalesce(email, '') from auth.users
  on conflict (id) do nothing;

create or replace function public.eh_membro() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = auth.uid());
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = auth.uid() and papel = 'admin');
$$;

-- ---------- Pacientes (um registro por prontuário)
create table if not exists public.pacientes (
  numero text primary key check (numero ~ '^[0-9]{5,}$'),
  cpf text,
  nome text not null default '',
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);
create unique index if not exists pacientes_cpf_unico on public.pacientes (cpf) where cpf is not null;
create index if not exists pacientes_nome on public.pacientes (nome);

-- Mantém as colunas CPF e nome iguais ao que está dentro de "dados"
create or replace function public.sincroniza_paciente() returns trigger
language plpgsql as $$
begin
  new.dados := coalesce(new.dados, '{}'::jsonb) || jsonb_build_object('numero', new.numero);
  new.cpf := nullif(regexp_replace(coalesce(new.dados->>'cpf', ''), '\D', '', 'g'), '');
  new.nome := coalesce(new.dados->>'nome', '');
  new.atualizado_em := now();
  return new;
end $$;

drop trigger if exists antes_salvar_paciente on public.pacientes;
create trigger antes_salvar_paciente before insert or update on public.pacientes
  for each row execute function public.sincroniza_paciente();

-- Atualiza só os campos enviados (sem apagar o resto do prontuário)
create or replace function public.atualizar_paciente(p_numero text, p_campos jsonb) returns void
language plpgsql security invoker as $$
begin
  update public.pacientes set dados = dados || p_campos where numero = p_numero;
  if not found then
    raise exception 'Prontuário % não encontrado', p_numero using errcode = 'P0002';
  end if;
end $$;

-- ---------- Configurações da clínica, termos e fechamentos do dia
create table if not exists public.config (
  id text primary key,
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.termos (
  id text primary key,
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.termos_padrao (
  id text primary key,
  titulo text not null,
  corpo text not null,
  ordem int not null default 0
);

create table if not exists public.fechamentos (
  dia text primary key,
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

-- ---------- Segurança: ninguém de fora acessa nada (RLS)
alter table public.perfis        enable row level security;
alter table public.pacientes     enable row level security;
alter table public.config        enable row level security;
alter table public.termos        enable row level security;
alter table public.termos_padrao enable row level security;
alter table public.fechamentos   enable row level security;

drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select to authenticated
  using (id = auth.uid() or public.eh_admin());
drop policy if exists perfis_admin on public.perfis;
create policy perfis_admin on public.perfis for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists pacientes_ler on public.pacientes;
create policy pacientes_ler on public.pacientes for select to authenticated using (public.eh_membro());
drop policy if exists pacientes_criar on public.pacientes;
create policy pacientes_criar on public.pacientes for insert to authenticated with check (public.eh_membro());
drop policy if exists pacientes_alterar on public.pacientes;
create policy pacientes_alterar on public.pacientes for update to authenticated
  using (public.eh_membro()) with check (public.eh_membro());
drop policy if exists pacientes_excluir on public.pacientes;
create policy pacientes_excluir on public.pacientes for delete to authenticated using (public.eh_admin());

drop policy if exists fechamentos_ler on public.fechamentos;
create policy fechamentos_ler on public.fechamentos for select to authenticated using (public.eh_membro());
drop policy if exists fechamentos_gravar on public.fechamentos;
create policy fechamentos_gravar on public.fechamentos for insert to authenticated with check (public.eh_membro());
drop policy if exists fechamentos_alterar on public.fechamentos;
create policy fechamentos_alterar on public.fechamentos for update to authenticated
  using (public.eh_membro()) with check (public.eh_membro());

drop policy if exists config_ler on public.config;
create policy config_ler on public.config for select to authenticated using (public.eh_membro());
drop policy if exists config_admin on public.config;
create policy config_admin on public.config for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists termos_ler on public.termos;
create policy termos_ler on public.termos for select to authenticated using (public.eh_membro());
drop policy if exists termos_admin on public.termos;
create policy termos_admin on public.termos for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists termos_padrao_ler on public.termos_padrao;
create policy termos_padrao_ler on public.termos_padrao for select to authenticated using (public.eh_membro());

-- Quem não está logado não acessa nada
revoke all on public.pacientes, public.config, public.termos, public.termos_padrao, public.fechamentos, public.perfis from anon;
grant select, insert, update, delete on public.pacientes, public.config, public.termos, public.fechamentos to authenticated;
grant select on public.termos_padrao to authenticated;
grant select, update on public.perfis to authenticated;
grant execute on function public.atualizar_paciente(text, jsonb) to authenticated;
revoke execute on function public.atualizar_paciente(text, jsonb) from anon;

-- ---------- Tempo real: toda máquina recebe as mudanças na hora
alter table public.pacientes   replica identity full;
alter table public.config      replica identity full;
alter table public.termos      replica identity full;
alter table public.fechamentos replica identity full;

do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['pacientes','config','termos','fechamentos'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
