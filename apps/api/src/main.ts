import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { loadEnv } from './config/env';

async function bootstrap() {
  const env = loadEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true }); // raw body for webhook HMAC;
  app.use(helmet());
  // Behind a proxy the rate limiter must see the real client IP, not the proxy's.
  if (env.TRUST_PROXY_HOPS > 0) app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: false });
  app.enableShutdownHooks();
  // Photo bytes never pass through the API, so keep request bodies tiny.
  app.useBodyParser('json', { limit: '100kb' });
  await app.listen(env.API_PORT);
}
bootstrap();
