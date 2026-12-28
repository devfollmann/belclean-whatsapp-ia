-- Sessão do WhatsApp. Rodar uma vez no SQL Editor do Supabase.
create table if not exists public.whatsapp_sessao (
  chave text primary key,
  valor text not null
);

-- RLS ligado e sem políticas: só a chave secreta (servidor) acessa.
alter table public.whatsapp_sessao enable row level security;
revoke all on public.whatsapp_sessao from anon, authenticated;
grant select, insert, update, delete on public.whatsapp_sessao to service_role;
