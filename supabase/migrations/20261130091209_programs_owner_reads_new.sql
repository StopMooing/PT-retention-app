-- Creating a program failed with "new row violates row-level security policy" since
-- 20261130050000_program_rules_simplified. The only read rule on programs is
-- private.can_read_program(id), which looks the program up by id; during
-- insert ... returning the new row is not visible to that lookup yet, so the row being
-- returned fails the read rule. This rule checks the row itself, so the owner can read a
-- program the moment it is made. Owners could already read their own programs, so nobody
-- gains access. A plain column check, so no planning cost.
create policy "Owner reads own programs"
  on public.programs for select to authenticated
  using (created_by = (select auth.uid()));
