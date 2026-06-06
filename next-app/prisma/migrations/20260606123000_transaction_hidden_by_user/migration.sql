-- Track transactions hidden by individual users without deleting the shared transaction.
CREATE TABLE "TransactionHidden" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,

    CONSTRAINT "TransactionHidden_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TransactionHidden_userId_transactionId_key" ON "TransactionHidden"("userId", "transactionId");
CREATE INDEX "TransactionHidden_userId_idx" ON "TransactionHidden"("userId");

ALTER TABLE "TransactionHidden" ADD CONSTRAINT "TransactionHidden_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TransactionHidden" ADD CONSTRAINT "TransactionHidden_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
