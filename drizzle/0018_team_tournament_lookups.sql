DROP INDEX `players_username_lower_idx`;--> statement-breakpoint
ALTER TABLE `players` ADD `username_key` text GENERATED ALWAYS AS (lower("username")) VIRTUAL;--> statement-breakpoint
CREATE INDEX `players_username_key_idx` ON `players` (`username_key`);--> statement-breakpoint
CREATE INDEX `standings_player_idx` ON `standings` (`player_id`);