CREATE TABLE `booking_submissions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`submitted_at` integer NOT NULL,
	`participant` text NOT NULL,
	`starts_at` integer NOT NULL,
	`action` text NOT NULL,
	`outcome` text NOT NULL,
	`moved_to` integer
);
