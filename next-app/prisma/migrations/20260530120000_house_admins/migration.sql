-- Remove any already-empty houses before making creatorId required.
DELETE FROM "House" h
WHERE NOT EXISTS (
    SELECT 1 FROM "HouseMember" hm WHERE hm."houseId" = h."id"
);

ALTER TABLE "HouseMember" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'MEMBER';
ALTER TABLE "House" ADD COLUMN "creatorId" TEXT;

WITH first_members AS (
    SELECT DISTINCT ON ("houseId") "houseId", "userId"
    FROM "HouseMember"
    ORDER BY "houseId", "createdAt" ASC, "id" ASC
)
UPDATE "House" h
SET "creatorId" = fm."userId"
FROM first_members fm
WHERE h."id" = fm."houseId";

WITH first_members AS (
    SELECT DISTINCT ON ("houseId") "id"
    FROM "HouseMember"
    ORDER BY "houseId", "createdAt" ASC, "id" ASC
)
UPDATE "HouseMember" hm
SET "role" = 'ADMIN'
FROM first_members fm
WHERE hm."id" = fm."id";

ALTER TABLE "House" ALTER COLUMN "creatorId" SET NOT NULL;

ALTER TABLE "House" ADD CONSTRAINT "House_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
