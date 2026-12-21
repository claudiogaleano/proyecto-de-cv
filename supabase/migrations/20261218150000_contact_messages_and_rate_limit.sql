create table if not exists public.contact_messages (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(name) between 2 and 100),
    subject text not null check (char_length(subject) between 1 and 150),
    email text not null check (char_length(email) between 3 and 254),
    message text not null check (char_length(message) between 10 and 5000),
    email_sent boolean not null default false,
    created_at timestamptz not null default now()
);

alter table public.contact_messages enable row level security;
revoke all on table public.contact_messages from public, anon, authenticated;
grant all on table public.contact_messages to service_role;

create table if not exists public.contact_rate_limits (
    client_hash text primary key check (client_hash ~ '^[0-9a-f]{64}$'),
    window_started_at timestamptz not null default now(),
    request_count integer not null default 1 check (request_count > 0)
);

alter table public.contact_rate_limits enable row level security;
revoke all on table public.contact_rate_limits from public, anon, authenticated;

create or replace function public.check_contact_rate_limit(p_client_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    request_allowed boolean;
begin
    insert into public.contact_rate_limits as current_limit (
        client_hash,
        window_started_at,
        request_count
    )
    values (p_client_hash, now(), 1)
    on conflict (client_hash) do update
    set
        window_started_at = case
            when current_limit.window_started_at <= now() - interval '15 minutes'
                then now()
            else current_limit.window_started_at
        end,
        request_count = case
            when current_limit.window_started_at <= now() - interval '15 minutes'
                then 1
            else current_limit.request_count + 1
        end
    returning request_count <= 3 into request_allowed;

    return request_allowed;
end;
$$;

revoke all on function public.check_contact_rate_limit(text) from public, anon, authenticated;
grant execute on function public.check_contact_rate_limit(text) to service_role;
