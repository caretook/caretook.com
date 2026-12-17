import { getTableColumns, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createUser, ok, system } from "../../test/fixtures";
import { PUBLIC_PROFILE_FIELDS } from "../permissions/blocks";
import { userService } from "../services";
import { getDb } from "./client";
import { userSchema } from "./schema";

// `public_profile` is the account's public columns, kept by the
// `user_public_profile` trigger. `xmin` (the writing transaction) tells
// whether a write touched the row at all: a write with nothing to change
// must leave it alone, or PowerSync replicates a change that isn't one.

type Row = {
  name: string | null;
  image: string | null;
  avatar_color: string | null;
  avatar_icon: string | null;
};

const profileOf = async (id: string) => {
  const rows = await getDb().execute<Row & { xmin: string }>(
    sql`SELECT name, image, avatar_color, avatar_icon, xmin::text AS xmin FROM public_profile WHERE id = ${id}`,
  );
  return rows.rows[0];
};

const accountOf = async (id: string) => {
  const rows = await getDb().execute<Row>(
    sql`SELECT name, image, avatar_color, avatar_icon FROM "user" WHERE id = ${id}`,
  );
  return rows.rows[0];
};

describe("public_profile", () => {
  it("holds exactly the fields co-members may see", async () => {
    const columns = getTableColumns(userSchema);
    const rows = await getDb().execute<{ column_name: string }>(
      sql`SELECT column_name FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'public_profile'`,
    );
    expect(rows.rows.map((r) => r.column_name).sort()).toEqual(
      PUBLIC_PROFILE_FIELDS.map((f) => columns[f].name).sort(),
    );
  });

  it("copies a new account", async () => {
    const { user } = await createUser("Profile Copy");
    ok(
      await userService.update(system, {
        filter: { id: { type: "eq", value: user.id } },
        data: { image: "https://example.com/a.png" },
      }),
    );
    const { xmin: _, ...profile } = (await profileOf(user.id))!;
    expect(profile).toEqual(await accountOf(user.id));
    expect(profile.name).toBe("Profile Copy");
    expect(profile.image).toBe("https://example.com/a.png");
  });

  it("follows a name or avatar change, and only those", async () => {
    const { user, ctx } = await createUser("Profile Follow");

    ok(await userService.updateOwnName(ctx, "Renamed Example"));
    expect((await profileOf(user.id))?.name).toBe("Renamed Example");

    ok(await userService.updateOwnAvatar(ctx, { color: "coral", icon: "leaf" }));
    const avatar = await profileOf(user.id);
    expect(avatar).toMatchObject({ avatar_color: "coral", avatar_icon: "leaf" });

    ok(await userService.updateOwnPreferences(ctx, { language: "es" }));
    ok(
      await userService.update(system, {
        filter: { id: { type: "eq", value: user.id } },
        data: { email: `profile-moved-${user.id.slice(0, 8)}@example.com` },
      }),
    );
    expect((await profileOf(user.id))?.xmin).toBe(avatar?.xmin);

    // The same name again: the trigger fires, but writes nothing.
    ok(await userService.updateOwnName(ctx, "Renamed Example"));
    expect((await profileOf(user.id))?.xmin).toBe(avatar?.xmin);
  });

  it("goes with its account", async () => {
    const { user } = await createUser("Profile Gone");
    expect(await profileOf(user.id)).toBeDefined();
    ok(await userService.remove(system, { filter: { id: { type: "eq", value: user.id } } }));
    expect(await profileOf(user.id)).toBeUndefined();
  });
});
