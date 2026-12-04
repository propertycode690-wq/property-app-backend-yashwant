import { Module } from '@nestjs/common';
import { LeasesController } from './leases.controller';
import { LeasesService } from './leases.service';
import { LeasingController } from './leasing.controller';
import { LeasingService } from './leasing.service';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  controllers: [LeasesController, LeasingController],
  providers: [LeasesService, LeasingService],
  exports: [LeasesService, LeasingService],
})
export class LeasesModule {}
