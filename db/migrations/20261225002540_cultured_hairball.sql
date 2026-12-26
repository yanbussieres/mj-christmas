CREATE TABLE `booking_profiles` (
	`host` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`photo` text,
	`sms_consent_at` integer
);
--> statement-breakpoint
CREATE TABLE `bookings` (
	`starts_at` integer PRIMARY KEY NOT NULL,
	`host` text NOT NULL,
	`token` text NOT NULL,
	`host_token` text NOT NULL,
	`note` text NOT NULL,
	`awaiting` text DEFAULT 'guest' NOT NULL,
	`reminder` integer NOT NULL,
	`remind_at` integer,
	`guest_final_at` integer DEFAULT 0,
	`host_final_at` integer DEFAULT 0
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_token_unique` ON `bookings` (`token`);--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_host_token_unique` ON `bookings` (`host_token`);