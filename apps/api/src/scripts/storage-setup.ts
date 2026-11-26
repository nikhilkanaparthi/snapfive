/**
 * Prepare the bucket: create it if missing, make sure it is NOT public, and
 * allow the web origin to PUT parts / read ETags (needed for multipart).
 * Run: pnpm storage:setup   (uses the root .env)
 */
import {
  CreateBucketCommand,
  DeleteBucketPolicyCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  S3Client,
} from '@aws-sdk/client-s3';

async function main() {
  const { S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, WEB_ORIGIN } =
    process.env;
  if (!S3_ENDPOINT || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY)
    throw new Error('S3_* env vars missing');
  const s3 = new S3Client({
    endpoint: S3_ENDPOINT,
    region: S3_REGION ?? 'auto',
    forcePathStyle: true,
    credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
  });
  try {
    await s3.send(new HeadBucketCommand({ Bucket: S3_BUCKET }));
    console.log(`bucket ${S3_BUCKET} exists`);
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: S3_BUCKET }));
    console.log(`created bucket ${S3_BUCKET}`);
  }
  await s3.send(new DeleteBucketPolicyCommand({ Bucket: S3_BUCKET })).catch(() => undefined);
  console.log('bucket policy cleared (no public access)');
  try {
    await s3.send(
      new PutBucketCorsCommand({
        Bucket: S3_BUCKET,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: [WEB_ORIGIN ?? 'http://localhost:3000'],
              AllowedMethods: ['GET', 'PUT', 'HEAD'],
              AllowedHeaders: ['*'],
              ExposeHeaders: ['ETag'],
              MaxAgeSeconds: 3600,
            },
          ],
        },
      }),
    );
    console.log('CORS set');
  } catch (e) {
    // MinIO configures CORS server-wide instead; R2/S3 accept the call above.
    console.log(`CORS via API not supported here (${(e as Error).name}); using server defaults`);
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
