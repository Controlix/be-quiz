-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN "venueName" TEXT;
ALTER TABLE "Quiz" ADD COLUMN "address" TEXT;

-- Backfill existing location strings into address before dropping legacy column
UPDATE "Quiz" SET "address" = "location";

-- DropColumn
ALTER TABLE "Quiz" DROP COLUMN "location";
