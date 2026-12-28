ALTER TABLE items ADD COLUMN translations text NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE categories ADD COLUMN translations text NOT NULL DEFAULT '{}';
