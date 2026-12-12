-- CreateTable
CREATE TABLE "CatalogSource" (
    "key" TEXT NOT NULL,
    "repo" TEXT NOT NULL,
    "stars" INTEGER NOT NULL DEFAULT 0,
    "license" TEXT,
    "pushedAt" TIMESTAMP(3),
    "syncedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogSource_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "CatalogItem" (
    "id" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "content" TEXT,
    "license" TEXT,
    "url" TEXT NOT NULL,
    "licenseUrl" TEXT,
    "tags" TEXT[],
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CatalogItem_sourceKey_path_key" ON "CatalogItem"("sourceKey", "path");

-- AddForeignKey
ALTER TABLE "CatalogItem" ADD CONSTRAINT "CatalogItem_sourceKey_fkey" FOREIGN KEY ("sourceKey") REFERENCES "CatalogSource"("key") ON DELETE CASCADE ON UPDATE CASCADE;
