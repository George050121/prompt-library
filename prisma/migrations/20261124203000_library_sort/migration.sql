-- Remember how each user sorts their prompt lists (PRO-27).

-- AlterTable
ALTER TABLE "User" ADD COLUMN "librarySort" TEXT;
