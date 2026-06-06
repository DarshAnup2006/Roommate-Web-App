-- Add a pending state for payer-initiated paid confirmations.
ALTER TABLE "Transaction"
ADD COLUMN "paidConfirmationRequested" BOOLEAN NOT NULL DEFAULT false;
