CREATE TABLE `notifications_sent` (
	`user_id` integer NOT NULL,
	`key` text NOT NULL,
	`sent_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `key`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
