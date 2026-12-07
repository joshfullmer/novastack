CREATE TABLE `melee_link_disputes` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`reported_by` text,
	`note` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`reported_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `melee_link_disputes_open_idx` ON `melee_link_disputes` (`resolved_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `melee_link_disputes_reporter_idx` ON `melee_link_disputes` (`reported_by`);--> statement-breakpoint
CREATE TABLE `melee_links` (
	`username` text PRIMARY KEY NOT NULL,
	`display_username` text NOT NULL,
	`user_id` text NOT NULL,
	`claimed_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`disputed_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "melee_links_username_lower" CHECK("melee_links"."username" = lower("melee_links"."username"))
);
--> statement-breakpoint
CREATE INDEX `melee_links_user_idx` ON `melee_links` (`user_id`);--> statement-breakpoint
CREATE INDEX `players_username_lower_idx` ON `players` (lower("username"));