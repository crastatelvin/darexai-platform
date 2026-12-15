-- AlterTable
ALTER TABLE "TenantSetting" ADD COLUMN     "aiApiKeyEnc" TEXT,
ADD COLUMN     "aiBaseUrl" TEXT,
ADD COLUMN     "aiFastModel" TEXT,
ADD COLUMN     "aiModel" TEXT,
ADD COLUMN     "aiProvider" TEXT NOT NULL DEFAULT 'groq';
