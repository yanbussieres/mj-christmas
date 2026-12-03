CREATE TABLE `sudoku_library` (
	`visitor_id` text NOT NULL,
	`id` text NOT NULL,
	`difficulty` text NOT NULL,
	`status` text NOT NULL,
	`puzzle` text,
	`solution` text,
	`progress` text,
	`title` text,
	`description` text,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`visitor_id`, `id`)
);
