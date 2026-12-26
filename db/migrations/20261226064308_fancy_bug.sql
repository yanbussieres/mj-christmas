CREATE TABLE `sms_receipts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`attempted_at` integer NOT NULL,
	`recipient` text NOT NULL,
	`title` text NOT NULL,
	`status_code` integer,
	`response` text
);
