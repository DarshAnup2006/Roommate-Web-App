-- Track which currency each transaction is denominated in so histories/balances
-- can be kept separate per currency instead of mixing amounts together.
ALTER TABLE "Transaction"
ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'USD';
