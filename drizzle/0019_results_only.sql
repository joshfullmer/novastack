ALTER TABLE `tournaments` ADD `results_only` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `tournaments_results_only_idx` ON `tournaments` (`results_only`,`starts_at`);