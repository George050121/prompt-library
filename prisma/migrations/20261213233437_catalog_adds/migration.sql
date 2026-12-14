-- CreateTable
CREATE TABLE "CatalogAdd" (
    "itemId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogAdd_pkey" PRIMARY KEY ("itemId","userId")
);

-- CreateIndex
CREATE INDEX "CatalogAdd_userId_idx" ON "CatalogAdd"("userId");

-- CreateIndex
CREATE INDEX "CatalogAdd_createdAt_idx" ON "CatalogAdd"("createdAt");

-- AddForeignKey
ALTER TABLE "CatalogAdd" ADD CONSTRAINT "CatalogAdd_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "CatalogItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogAdd" ADD CONSTRAINT "CatalogAdd_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
