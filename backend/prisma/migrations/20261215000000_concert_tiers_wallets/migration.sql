/*
 * Concerts, ticket tiers, prices and wallets.
 *
 *   - "Movie" becomes "Concert" (table, columns, indexes, foreign keys).
 *   - Seats gain a price tier: row 1 = VIP, rows 2-4 = FRONT_ROW, the rest GA.
 *   - Tickets snapshot the tier and the price actually paid (in USD cents).
 *   - Users gain a prepaid wallet balance (in USD cents).
 */

-- RenameTable
ALTER TABLE "Movie" RENAME TO "Concert";

-- RenameColumn
ALTER TABLE "SeatArrangement" RENAME COLUMN "movieId" TO "concertId";
ALTER TABLE "Ticket" RENAME COLUMN "movieId" TO "concertId";

-- CreateEnum
CREATE TYPE "TicketTier" AS ENUM ('VIP', 'FRONT_ROW', 'GA');

-- AddColumn
ALTER TABLE "User" ADD COLUMN "walletBalance" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SeatArrangement" ADD COLUMN "tier" "TicketTier" NOT NULL DEFAULT 'GA';
ALTER TABLE "Ticket" ADD COLUMN "tier" "TicketTier" NOT NULL DEFAULT 'GA';
ALTER TABLE "Ticket" ADD COLUMN "priceCents" INTEGER NOT NULL DEFAULT 0;

-- Backfill the seat tiers by row: row 1 is VIP, rows 2-4 are Front Row.
UPDATE "SeatArrangement" SET "tier" = 'VIP' WHERE "row" = 1;
UPDATE "SeatArrangement" SET "tier" = 'FRONT_ROW' WHERE "row" BETWEEN 2 AND 4;

-- RenameIndex
ALTER INDEX "Movie_name_key" RENAME TO "Concert_name_key";
ALTER INDEX "SeatArrangement_movieId_row_col_key" RENAME TO "SeatArrangement_concertId_row_col_key";

-- RenameForeignKey
ALTER TABLE "SeatArrangement" RENAME CONSTRAINT "SeatArrangement_movieId_fkey" TO "SeatArrangement_concertId_fkey";
ALTER TABLE "Ticket" RENAME CONSTRAINT "Ticket_movieId_fkey" TO "Ticket_concertId_fkey";
