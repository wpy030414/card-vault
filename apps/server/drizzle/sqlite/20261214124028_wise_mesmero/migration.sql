CREATE TABLE `packs` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_packs_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `cards` ADD `pack_id` text REFERENCES packs(id) ON DELETE CASCADE;--> statement-breakpoint
CREATE INDEX `cards_pack_date_idx` ON `cards` (`pack_id`,`card_date`);--> statement-breakpoint
CREATE INDEX `packs_user_idx` ON `packs` (`user_id`,`created_at`);