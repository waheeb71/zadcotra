ALTER TABLE items ADD COLUMN featured integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE items ADD COLUMN keywords text NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE items SET featured = 1 WHERE name_ar = 'معصوب زاد سقطرى' AND featured = 0;
--> statement-breakpoint
UPDATE items SET featured = 2 WHERE name_ar = 'عريكة زاد سقطرى' AND featured = 0;
--> statement-breakpoint
UPDATE items SET featured = 3 WHERE name_ar = 'فول قلابة' AND featured = 0;
--> statement-breakpoint
UPDATE items SET featured = 4 WHERE name_ar = 'خويشة' AND featured = 0;
--> statement-breakpoint
UPDATE items SET featured = 5 WHERE name_ar = 'كبدة' AND featured = 0;
--> statement-breakpoint
UPDATE items SET featured = 6 WHERE name_ar = 'فحسة لحم صنعاني' AND featured = 0;
--> statement-breakpoint
UPDATE items SET image_asset = 'item-083.jpg' WHERE name_ar = 'بوكس الأصدقاء' AND image_asset IS NULL;
--> statement-breakpoint
UPDATE items SET image_asset = 'item-084.jpg' WHERE name_ar = 'بوكس الشباب' AND image_asset IS NULL;
--> statement-breakpoint
UPDATE items SET image_asset = 'item-085.jpg' WHERE name_ar = 'بوكس عائلة سقطرى' AND image_asset IS NULL;
