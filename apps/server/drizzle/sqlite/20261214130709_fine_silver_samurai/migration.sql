CREATE TABLE `identity_directory` (
	`id` text PRIMARY KEY,
	`provider` text NOT NULL,
	`sub` text NOT NULL,
	`name` text,
	`raw` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `oidc_identity_links` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_sub` text NOT NULL,
	`raw_profile` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `passwords` (
	`user_id` text PRIMARY KEY,
	`password_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `refresh_tokens` (
	`token_hash` text PRIMARY KEY,
	`family_id` text NOT NULL,
	`sid` text NOT NULL,
	`sub` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`profile` text
);
--> statement-breakpoint
CREATE TABLE `webauthn_credentials` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`public_key` text NOT NULL,
	`counter` integer NOT NULL,
	`device_type` text NOT NULL,
	`backed_up` integer NOT NULL,
	`transports` text,
	`display_name` text,
	`created_at` integer NOT NULL,
	`last_used_at` integer
);
--> statement-breakpoint
-- 旧 users.qq_open_id 里的身份统一迁移为 homurajs/auth 的 qq 身份关联，
-- 保留原用户 id，已有卡片、卡包、裁切模式与登录握手的数据归属不变。
INSERT INTO `oidc_identity_links` (`id`, `user_id`, `provider`, `provider_sub`, `raw_profile`, `created_at`)
SELECT lower(hex(randomblob(16))), `id`, 'qq', `qq_open_id`, NULL, `created_at`
FROM `users`
WHERE `qq_open_id` IS NOT NULL AND `qq_open_id` <> '';
--> statement-breakpoint
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `__new_users` (
	`id` text PRIMARY KEY,
	`username` text,
	`nickname` text,
	`avatar_url` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users`(`id`, `username`, `nickname`, `avatar_url`, `created_at`, `updated_at`)
SELECT `id`, NULL, `nickname`, `avatar_url`, `created_at`, `created_at` FROM `users`;
--> statement-breakpoint
DROP TABLE `users`;
--> statement-breakpoint
ALTER TABLE `__new_users` RENAME TO `users`;
--> statement-breakpoint
PRAGMA foreign_keys=ON;
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_uidx` ON `users` (`username`);
--> statement-breakpoint
CREATE UNIQUE INDEX `identity_directory_provider_sub_uidx` ON `identity_directory` (`provider`,`sub`);
--> statement-breakpoint
CREATE INDEX `oidc_links_user_idx` ON `oidc_identity_links` (`user_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `oidc_links_provider_sub_uidx` ON `oidc_identity_links` (`provider`,`provider_sub`);
--> statement-breakpoint
CREATE INDEX `refresh_tokens_family_idx` ON `refresh_tokens` (`family_id`);
--> statement-breakpoint
CREATE INDEX `refresh_tokens_sub_idx` ON `refresh_tokens` (`sub`);
--> statement-breakpoint
CREATE INDEX `webauthn_creds_user_idx` ON `webauthn_credentials` (`user_id`);
--> statement-breakpoint
DROP INDEX IF EXISTS `sessions_user_idx`;
--> statement-breakpoint
DROP TABLE `sessions`;
