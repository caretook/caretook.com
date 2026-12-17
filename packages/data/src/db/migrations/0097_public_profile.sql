CREATE TABLE "public_profile" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text,
	"image" text,
	"avatar_color" text,
	"avatar_icon" text
);
--> statement-breakpoint
ALTER TABLE "public_profile" ADD CONSTRAINT "public_profile_id_user_id_fk" FOREIGN KEY ("id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Hand-written (not generated): the database keeps `public_profile` a copy
-- of each account's public columns. After an account is inserted, or its
-- name, image or avatar ids are updated, the trigger inserts or updates its
-- profile row, writing nothing when no value changed (no needless
-- replication). It runs as whoever wrote the account.
CREATE FUNCTION sync_public_profile() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public_profile AS p (id, name, image, avatar_color, avatar_icon)
  VALUES (NEW.id, NEW.name, NEW.image, NEW.avatar_color, NEW.avatar_icon)
  ON CONFLICT (id) DO UPDATE
    SET name = EXCLUDED.name,
        image = EXCLUDED.image,
        avatar_color = EXCLUDED.avatar_color,
        avatar_icon = EXCLUDED.avatar_icon
    WHERE p.name IS DISTINCT FROM EXCLUDED.name
       OR p.image IS DISTINCT FROM EXCLUDED.image
       OR p.avatar_color IS DISTINCT FROM EXCLUDED.avatar_color
       OR p.avatar_icon IS DISTINCT FROM EXCLUDED.avatar_icon;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER user_public_profile AFTER INSERT OR UPDATE OF name, image, avatar_color, avatar_icon ON "user"
  FOR EACH ROW EXECUTE FUNCTION sync_public_profile();
--> statement-breakpoint
-- Hand-written: every existing account's copy. The trigger's lock on "user"
-- is held to the commit, so no sign-up slips between the two.
INSERT INTO public_profile (id, name, image, avatar_color, avatar_icon)
SELECT id, name, image, avatar_color, avatar_icon FROM "user"
ON CONFLICT (id) DO NOTHING;
