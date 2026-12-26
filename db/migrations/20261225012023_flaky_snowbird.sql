ALTER TABLE `bookings` ADD `duration_minutes` integer DEFAULT 30 NOT NULL;
--> statement-breakpoint
-- Intervals are half-open. Check within the write so simultaneous requests
-- cannot reserve overlapping times even when their starting hours differ.
CREATE TRIGGER bookings_no_overlap_insert
BEFORE INSERT ON bookings
WHEN EXISTS (
  SELECT 1 FROM bookings
  WHERE starts_at < NEW.starts_at + NEW.duration_minutes * 60000
    AND starts_at + duration_minutes * 60000 > NEW.starts_at
)
BEGIN
  SELECT RAISE(IGNORE);
END;
--> statement-breakpoint
CREATE TRIGGER bookings_no_overlap_update
BEFORE UPDATE OF starts_at, duration_minutes ON bookings
WHEN EXISTS (
  SELECT 1 FROM bookings
  WHERE starts_at <> OLD.starts_at
    AND starts_at < NEW.starts_at + NEW.duration_minutes * 60000
    AND starts_at + duration_minutes * 60000 > NEW.starts_at
)
BEGIN
  SELECT RAISE(IGNORE);
END;
