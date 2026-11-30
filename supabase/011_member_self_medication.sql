-- Allow family members to insert, update, and delete medicines & schedules
-- strictly for their own linked care_profile_id.

drop policy if exists "Members can insert medications for their own profile" on public.medications;
create policy "Members can insert medications for their own profile"
on public.medications
for insert
to authenticated
with check (
  family_id = public.current_family_id()
  and care_profile_id = public.current_linked_care_profile_id()
);

drop policy if exists "Members can update their own medications" on public.medications;
create policy "Members can update their own medications"
on public.medications
for update
to authenticated
using (
  family_id = public.current_family_id()
  and care_profile_id = public.current_linked_care_profile_id()
)
with check (
  family_id = public.current_family_id()
  and care_profile_id = public.current_linked_care_profile_id()
);

drop policy if exists "Members can delete their own medications" on public.medications;
create policy "Members can delete their own medications"
on public.medications
for delete
to authenticated
using (
  family_id = public.current_family_id()
  and care_profile_id = public.current_linked_care_profile_id()
);

drop policy if exists "Members can insert schedules for their own medications" on public.schedules;
create policy "Members can insert schedules for their own medications"
on public.schedules
for insert
to authenticated
with check (
  family_id = public.current_family_id()
  and exists (
    select 1
    from public.medications m
    where m.id = medication_id
      and m.family_id = public.current_family_id()
      and m.care_profile_id = public.current_linked_care_profile_id()
  )
);

drop policy if exists "Members can update their own schedules" on public.schedules;
create policy "Members can update their own schedules"
on public.schedules
for update
to authenticated
using (
  family_id = public.current_family_id()
  and exists (
    select 1
    from public.medications m
    where m.id = medication_id
      and m.family_id = public.current_family_id()
      and m.care_profile_id = public.current_linked_care_profile_id()
  )
)
with check (
  family_id = public.current_family_id()
  and exists (
    select 1
    from public.medications m
    where m.id = medication_id
      and m.family_id = public.current_family_id()
      and m.care_profile_id = public.current_linked_care_profile_id()
  )
);

drop policy if exists "Members can delete their own schedules" on public.schedules;
create policy "Members can delete their own schedules"
on public.schedules
for delete
to authenticated
using (
  family_id = public.current_family_id()
  and exists (
    select 1
    from public.medications m
    where m.id = medication_id
      and m.family_id = public.current_family_id()
      and m.care_profile_id = public.current_linked_care_profile_id()
  )
);
