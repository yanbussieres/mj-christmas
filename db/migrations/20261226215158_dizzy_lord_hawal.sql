CREATE TABLE `suspension_plays` (
	`viewer` text NOT NULL,
	`playback` text NOT NULL,
	`started_at` integer NOT NULL,
	`completed_at` integer,
	PRIMARY KEY(`viewer`, `playback`)
);
