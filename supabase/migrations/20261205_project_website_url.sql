begin;

alter table public.projects
  add column if not exists website_url text check (website_url ~* '^https://[^[:space:]/?#]+[^[:space:]]*$');

update public.projects
set website_url = 'https://hansan12301.github.io/109leaf/'
where legacy_id = '11-4' and website_url is null;

commit;
