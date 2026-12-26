DROP TRIGGER `bookings_no_overlap_insert`;
--> statement-breakpoint
DROP TRIGGER `bookings_no_overlap_update`;
--> statement-breakpoint
CREATE TRIGGER `bookings_no_overlap_insert` -- void:managed
BEFORE INSERT ON `bookings`
FOR EACH ROW WHEN EXISTS (
    SELECT 1 FROM `bookings`
    WHERE `starts_at` < NEW.`starts_at` + NEW.`duration_minutes` * 60000
      AND `starts_at` + `duration_minutes` * 60000 > NEW.`starts_at`
  )
BEGIN
  SELECT RAISE(IGNORE);
END;
--> statement-breakpoint
CREATE TRIGGER `bookings_no_overlap_update` -- void:managed
BEFORE UPDATE OF `starts_at`, `duration_minutes` ON `bookings`
FOR EACH ROW WHEN EXISTS (
    SELECT 1 FROM `bookings`
    WHERE `starts_at` <> OLD.`starts_at` AND `starts_at` < NEW.`starts_at` + NEW.`duration_minutes` * 60000
      AND `starts_at` + `duration_minutes` * 60000 > NEW.`starts_at`
  )
BEGIN
  SELECT RAISE(IGNORE);
END;
