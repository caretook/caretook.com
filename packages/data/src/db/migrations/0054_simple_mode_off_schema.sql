-- The retired simple-mode columns leave the Drizzle schema but stay in the database: the code
-- still live, or one rollback away, selects them. "care_group"."simple_tiles" is nullable and
-- "care_group_member"."simple_mode" and "simple_mode_locked" default to false, so inserts that
-- no longer name them still work. A later migration drops them; the snapshot already has them
-- gone, so no later generate emits their drop.
SELECT 1;
