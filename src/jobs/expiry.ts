import cron from "node-cron";
import { prisma } from "../config/prisma.js";
import { logger } from "../lib/logger.js";

/**
 * Expire PUBLISHED listings whose expiresAt has passed.
 * Public search already filters by `expiresAt > now`, so this is a
 * cleanup job, not a correctness dependency.
 */
export async function expireListings(): Promise<number> {
  const now = new Date();
  const result = await prisma.property.updateMany({
    where: { status: "PUBLISHED", expiresAt: { lt: now } },
    data: { status: "EXPIRED" }
  });
  return result.count;
}

let task: ReturnType<typeof cron.schedule> | null = null;

export function startExpiryJob(): void {
  if (task) return;
  // Daily at 03:00 server time.
  task = cron.schedule("0 3 * * *", async () => {
    try {
      const count = await expireListings();
      if (count > 0) {
        logger.info({ count }, "Expired listings");
      }
    } catch (err) {
      logger.error({ err }, "Expiry job failed");
    }
  });
  logger.info("Expiry job scheduled (daily 03:00)");
}
