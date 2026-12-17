-- The retired "care_recipient_details"."address" leaves the Drizzle schema but stays in the
-- database: the code still live, or one rollback away, selects it. It is nullable, so inserts
-- that no longer name it still work. A later migration drops it (B-2553); the snapshot already
-- has it gone, so no later generate emits its drop.
SELECT 1;
