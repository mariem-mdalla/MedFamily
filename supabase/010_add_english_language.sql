-- Allow English ('en') in addition to French ('fr') and Arabic ('ar')
alter table public.profiles
  drop constraint if exists profiles_language_check;

alter table public.profiles
  add constraint profiles_language_check
  check (language in ('fr', 'ar', 'en'));
