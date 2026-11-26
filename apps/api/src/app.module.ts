import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard } from './auth/auth.guard';
import { FirebaseService } from './auth/firebase.service';
import { RecentAuthGuard } from './auth/recent-auth.guard';
import { UsersService } from './auth/users.service';
import { AllExceptionsFilter } from './common/db-errors.filter';
import { ConfigModule } from './config/config.module';
import { DbModule } from './db/db.module';
import { HealthController } from './health/health.controller';
import { MeController } from './me/me.controller';
import { PermissionsModule } from './permissions/permissions.module';
import { ActionGuard } from './permissions/require-action';
import { StaffController } from './staff/staff.controller';
import { StaffService } from './staff/staff.service';
import { WorkspacesController } from './workspaces/workspaces.controller';
import { ClientsService } from './clients/clients.service';
import { EventsController } from './events/events.controller';
import { DecorController } from './decor/decor.controller';
import { MembersController } from './members/members.controller';
import { BillingController } from './billing/billing.controller';
import { BillingService } from './billing/billing.service';
import { DownloadsController } from './downloads/downloads.controller';
import { DownloadsService } from './downloads/downloads.service';
import { MembersService } from './members/members.service';
import { DecorService } from './decor/decor.service';
import { EventsService } from './events/events.service';
import { QueueService } from './queue/queue.service';
import { QuotaService } from './quota/quota.service';
import { StorageService } from './storage/storage.service';
import { PhotosService } from './uploads/photos.service';
import { WorkspacesService } from './workspaces/workspaces.service';

@Module({
  imports: [
    ConfigModule,
    DbModule,
    PermissionsModule,
    // In-memory per instance for now; moves to Redis storage when we scale out.
    ThrottlerModule.forRoot([
      { name: 'default', ttl: 60_000, limit: Number(process.env.RATE_LIMIT_PER_MIN ?? 120) },
    ]),
  ],
  controllers: [
    HealthController,
    MeController,
    WorkspacesController,
    StaffController,
    EventsController,
    DecorController,
    MembersController,
    BillingController,
    DownloadsController,
  ],
  providers: [
    FirebaseService,
    UsersService,
    WorkspacesService,
    StaffService,
    ClientsService,
    EventsService,
    PhotosService,
    DecorService,
    MembersService,
    BillingService,
    DownloadsService,
    QuotaService,
    StorageService,
    QueueService,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Order matters: rate-limit, authenticate, step-up, then authorize.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RecentAuthGuard },
    { provide: APP_GUARD, useClass: ActionGuard },
  ],
})
export class AppModule {}
