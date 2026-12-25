CREATE TABLE `notifications` (
	`id` text PRIMARY KEY,
	`profileId` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`href` text NOT NULL,
	`createdAt` integer NOT NULL,
	`readAt` integer,
	CONSTRAINT `fk_notifications_profileId_profiles_id_fk` FOREIGN KEY (`profileId`) REFERENCES `profiles`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `planned_courses` (
	`profileId` text NOT NULL,
	`courseCode` text NOT NULL,
	`termKey` text NOT NULL,
	`addedAt` integer NOT NULL,
	CONSTRAINT `planned_courses_pk` PRIMARY KEY(`profileId`, `courseCode`),
	CONSTRAINT `fk_planned_courses_profileId_profiles_id_fk` FOREIGN KEY (`profileId`) REFERENCES `profiles`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` text PRIMARY KEY,
	`studentKey` text UNIQUE,
	`displayName` text,
	`createdAt` integer NOT NULL,
	`lastSeenAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `remembered_logins` (
	`tokenHash` text PRIMARY KEY,
	`sealed` text NOT NULL,
	`createdAt` integer NOT NULL,
	`lastUsedAt` integer NOT NULL,
	CONSTRAINT `fk_remembered_logins_tokenHash_visitor_sessions_tokenHash_fk` FOREIGN KEY (`tokenHash`) REFERENCES `visitor_sessions`(`tokenHash`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `schedule_sections` (
	`scheduleId` text NOT NULL,
	`sectionId` text NOT NULL,
	`courseId` text NOT NULL,
	`courseCode` text NOT NULL,
	`sectionCode` text NOT NULL,
	`color` text NOT NULL,
	`addedAt` integer NOT NULL,
	CONSTRAINT `schedule_sections_pk` PRIMARY KEY(`scheduleId`, `sectionId`),
	CONSTRAINT `fk_schedule_sections_scheduleId_schedules_id_fk` FOREIGN KEY (`scheduleId`) REFERENCES `schedules`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `schedules` (
	`id` text PRIMARY KEY,
	`profileId` text NOT NULL,
	`termCode` text NOT NULL,
	`name` text NOT NULL,
	`shareToken` text UNIQUE,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	CONSTRAINT `fk_schedules_profileId_profiles_id_fk` FOREIGN KEY (`profileId`) REFERENCES `profiles`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `seat_watches` (
	`profileId` text NOT NULL,
	`sectionId` text NOT NULL,
	`courseId` text NOT NULL,
	`termCode` text NOT NULL,
	`label` text NOT NULL,
	`createdAt` integer NOT NULL,
	`lastAvailable` integer,
	`notifiedAt` integer,
	CONSTRAINT `seat_watches_pk` PRIMARY KEY(`profileId`, `sectionId`),
	CONSTRAINT `fk_seat_watches_profileId_profiles_id_fk` FOREIGN KEY (`profileId`) REFERENCES `profiles`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `section_seats` (
	`sectionId` text PRIMARY KEY,
	`courseId` text NOT NULL,
	`available` integer,
	`capacity` integer,
	`enrolled` integer,
	`waitlisted` integer,
	`checkedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `student_records` (
	`profileId` text PRIMARY KEY,
	`sealed` text NOT NULL,
	`fetchedAt` integer NOT NULL,
	CONSTRAINT `fk_student_records_profileId_profiles_id_fk` FOREIGN KEY (`profileId`) REFERENCES `profiles`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `visitor_sessions` (
	`tokenHash` text PRIMARY KEY,
	`profileId` text NOT NULL,
	`createdAt` integer NOT NULL,
	`expiresAt` integer NOT NULL,
	CONSTRAINT `fk_visitor_sessions_profileId_profiles_id_fk` FOREIGN KEY (`profileId`) REFERENCES `profiles`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `notifications_by_profile_id_and_created_at` ON `notifications` (`profileId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `schedule_sections_by_section_id` ON `schedule_sections` (`sectionId`);--> statement-breakpoint
CREATE INDEX `schedules_by_profile_id_and_term_code` ON `schedules` (`profileId`,`termCode`);--> statement-breakpoint
CREATE INDEX `seat_watches_by_section_id` ON `seat_watches` (`sectionId`);--> statement-breakpoint
CREATE INDEX `section_seats_by_course_id` ON `section_seats` (`courseId`);--> statement-breakpoint
CREATE INDEX `visitor_sessions_by_profile_id` ON `visitor_sessions` (`profileId`);--> statement-breakpoint
CREATE INDEX `visitor_sessions_by_expires_at` ON `visitor_sessions` (`expiresAt`);