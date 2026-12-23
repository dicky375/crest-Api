process.env.NODE_ENV = "test";
process.env.PORT = process.env.PORT ?? "4000";

const dbUrl = process.env.DATABASE_URL ?? "";
if (!dbUrl.includes("crest_test")) {
  const redacted = dbUrl ? dbUrl.replace(/:[^:@/]+@/, ":***@") : "(unset)";
  throw new Error(
    `Tests require DATABASE_URL to point at a database named crest_test. Got: ${redacted}. ` +
      "Export the crest_test DATABASE_URL before running npm test."
  );
}

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ?? "test-access-secret-at-least-32-characters-long";
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ?? "test-refresh-secret-at-least-32-characters-long";
process.env.CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME ?? "test-cloud";
process.env.CLOUDINARY_API_KEY = process.env.CLOUDINARY_API_KEY ?? "test-key";
process.env.CLOUDINARY_API_SECRET = process.env.CLOUDINARY_API_SECRET ?? "test-secret";
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS ?? "http://localhost:3000";
process.env.BILLING_ENFORCED = process.env.BILLING_ENFORCED ?? "false";
process.env.PAYMENT_PROVIDER = process.env.PAYMENT_PROVIDER ?? "mock";