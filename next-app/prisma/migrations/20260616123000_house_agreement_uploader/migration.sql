ALTER TABLE "HouseAgreement" ADD COLUMN "uploaderId" TEXT;

ALTER TABLE "HouseAgreement" ADD CONSTRAINT "HouseAgreement_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "HouseAgreement_uploaderId_idx" ON "HouseAgreement"("uploaderId");
