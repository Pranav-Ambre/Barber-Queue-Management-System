-- Add optional same-day appointment time support to existing booking tables.
-- Existing bookings remain unchanged and continue to use normal queue behavior.
SET @booking_table_exists := (
  SELECT COUNT(*)
  FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'payment_bookings'
);
SET @scheduled_time_exists := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'payment_bookings'
    AND COLUMN_NAME = 'scheduled_time'
);
SET @scheduled_time_ddl := IF(
  @booking_table_exists = 0,
  'SELECT 1',
  IF(
    @scheduled_time_exists = 0,
    'ALTER TABLE payment_bookings ADD COLUMN scheduled_time TIME NULL AFTER booking_date',
    'SELECT 1'
  )
);
PREPARE scheduled_time_stmt FROM @scheduled_time_ddl;
EXECUTE scheduled_time_stmt;
DEALLOCATE PREPARE scheduled_time_stmt;
