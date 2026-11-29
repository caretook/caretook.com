-- A connection (a member and an OAuth client) holds one live grant per group: the live unique
-- index moves from (member, client) to (member, client, group). Index only; no row changes, and
-- every live set already has at most one grant, so the new index holds on existing rows.
DROP INDEX "connector_grant_live_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "connector_grant_live_unique" ON "connector_grant" USING btree ("user_id","oauth_client_id","group_id") WHERE "connector_grant"."revoked_at" IS NULL;
