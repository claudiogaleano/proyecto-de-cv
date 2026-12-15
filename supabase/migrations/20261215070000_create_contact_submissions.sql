create table if not exists public.contact_submissions (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(name) between 1 and 100),
    email text not null check (char_length(email) between 3 and 254),
    subject text not null check (char_length(subject) between 1 and 150),
    message text not null check (char_length(message) between 1 and 5000),
    created_at timestamptz not null default now()
);

alter table public.contact_submissions enable row level security;

revoke all on table public.contact_submissions from anon, authenticated;
grant insert on table public.contact_submissions to service_role;
