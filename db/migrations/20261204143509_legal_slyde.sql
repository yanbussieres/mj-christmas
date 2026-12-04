CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`session_id` text NOT NULL,
	`subscription` text NOT NULL,
	`last_event` text,
	`updated_at` integer NOT NULL
);
