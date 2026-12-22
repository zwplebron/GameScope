alter table sync_runs add column if not exists provider text not null default 'steam';
drop index if exists queued;
create unique index if not exists queued_provider on sync_runs(provider) where status='queued';
alter table games add column if not exists edition text;
alter table games add column if not exists concept text;
alter table games add column if not exists first_played timestamptz;
alter table games add column if not exists plays int;
alter table games add column if not exists cover text;
alter table games add column if not exists work_id uuid;
alter table games add column if not exists trophy_checked timestamptz;
alter table achievements add column if not exists grade text;
alter table achievements add column if not exists rarity numeric;
alter table achievements add column if not exists group_id text;
alter table achievements add column if not exists description text;
alter table achievements add column if not exists icon text;
create table if not exists psn_sessions(id uuid primary key default gen_random_uuid(),provider text unique default 'psn',ciphertext text not null,expires timestamptz not null,reauth boolean not null default false);
create table if not exists trophy_links(set_id text primary key,game uuid not null references games,version text,checked timestamptz);
create table if not exists reports(id uuid primary key default gen_random_uuid(),created timestamptz default now(),state text not null default 'queued',payload jsonb not null,image bytea,started timestamptz);
create table if not exists media_cache(ref uuid,kind text,origin text not null,content bytea not null,version uuid default gen_random_uuid(),primary key(ref,kind));
create table if not exists pad_binding(id int primary key check(id=1),code text,expires timestamptz,token text);

-- The hand-held counter already includes all sessions through the snapshot time.
create or replace function pad_lifetime_refresh() returns trigger language plpgsql as $$
declare gid uuid; anchor timestamptz; baseline bigint;
begin
  gid := case when TG_OP='DELETE' then old.game else new.game end;
  select s.captured,s.lifetime into anchor,baseline from games g join snapshots s on s.game=g.id
    where g.id=gid and g.provider='android' and g.external_id='com.xih.fysg.pad'
    order by s.captured desc limit 1;
  if found then
    update games set lifetime=baseline+(select coalesce(sum(floor(extract(epoch from ended-greatest(started,anchor)))),0)::bigint
      from activities where game=gid and kind='session' and ended>anchor),observed=anchor where id=gid;
  end if;
  return null;
end $$;
drop trigger if exists pad_refresh on activities;
create trigger pad_refresh after insert or delete or update of started,ended on activities
for each row execute function pad_lifetime_refresh();
drop trigger if exists pad_anchor on snapshots;
create trigger pad_anchor after insert on snapshots for each row execute function pad_lifetime_refresh();
