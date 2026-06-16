-- Store one uploaded housing agreement PDF per house.
CREATE TABLE "HouseAgreement" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "houseId" TEXT NOT NULL,

    CONSTRAINT "HouseAgreement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HouseAgreement_houseId_key" ON "HouseAgreement"("houseId");

ALTER TABLE "HouseAgreement" ADD CONSTRAINT "HouseAgreement_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House"("id") ON DELETE CASCADE ON UPDATE CASCADE;
