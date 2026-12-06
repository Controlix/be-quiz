-- CreateTable
CREATE TABLE "RateLimiterFlexible" (
    "key" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "expire" TIMESTAMP(3),

    CONSTRAINT "RateLimiterFlexible_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "RateLimiterFlexible_expire_idx" ON "RateLimiterFlexible"("expire");

-- Revoke any legacy unused seed invite for "admin-marc-login" in existing databases
DELETE FROM "Invite"
WHERE "tokenHash" = encode(sha256('admin-marc-login'::bytea), 'hex');
