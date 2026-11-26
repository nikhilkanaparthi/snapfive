import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth/auth.guard';
import { FirebaseService } from './auth/firebase.service';
import { ConfigModule } from './config/config.module';
import { DbModule } from './db/db.module';
import { HealthController } from './health/health.controller';
import { MeController } from './me/me.controller';
import { PermissionsModule } from './permissions/permissions.module';
import { ActionGuard } from './permissions/require-action';

@Module({
  imports: [ConfigModule, DbModule, PermissionsModule],
  controllers: [HealthController, MeController],
  providers: [
    FirebaseService,
    // Order matters: authenticate first, then authorize.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: ActionGuard },
  ],
})
export class AppModule {}
