-- Store user-configured advance reminder lead time in minutes (0 to 120, default 15)
alter table public.profiles
  add column if not exists reminder_minutes_before integer not null default 15
    check (reminder_minutes_before >= 0 and reminder_minutes_before <= 120);
