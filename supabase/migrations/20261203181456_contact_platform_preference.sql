-- The existing sales form already asks this question. Keep older submissions valid.
alter table public.contact_requests
  add column if not exists platform_preference text
  check (char_length(platform_preference) between 1 and 300);
