import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CommunicationsService } from './communications.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CreateBroadcastDto,
  CreateConversationDto,
  SendMessageDto,
} from './dto/communications.dto';

@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)
@Controller('communications')
export class CommunicationsController {
  constructor(private readonly communicationsService: CommunicationsService) {}

  private resolveCompanyId(
    user?: { role?: string; companyId?: string | null },
    requestedCompanyId?: string,
  ): string | undefined {
    const normalizedRole = user?.role?.toUpperCase().replace(/\s+/g, '_');
    if (normalizedRole === 'SUPER_ADMIN') {
      return requestedCompanyId || undefined;
    }
    return user?.companyId || undefined;
  }

  @Roles('SUPER_ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'TENANT', 'STAFF')
  @Get()
  getHubData(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.communicationsService.getHubData(
      this.resolveCompanyId(user, companyId),
      user?.role,
      user?.id,
    );
  }

  @Roles('SUPER_ADMIN', 'PROPERTY_MANAGER', 'OWNER')
  @Post('conversations')
  createConversation(
    @Body() body: CreateConversationDto,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.communicationsService.createConversation(
      this.resolveCompanyId(user, companyId),
      body,
      user?.id,
      user?.role,
    );
  }

  @Roles('SUPER_ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'TENANT', 'STAFF')
  @Post('conversations/:id/messages')
  sendMessage(
    @Param('id') id: string,
    @Body() body: SendMessageDto,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.communicationsService.sendMessage(
      this.resolveCompanyId(user, companyId),
      id,
      body,
      user?.id,
      user?.role,
    );
  }

  @Roles('SUPER_ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'TENANT', 'STAFF')
  @Patch('conversations/:id/read')
  markAsRead(
    @Param('id') id: string,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    const resolvedCompany = this.resolveCompanyId(user, companyId);
    const normalizedRole = user?.role?.toUpperCase().replace(/\s+/g, '_');
    if (normalizedRole === 'SUPER_ADMIN' || normalizedRole === 'OWNER') {
      return this.communicationsService.markConversationRead(
        resolvedCompany,
        id,
        user?.id,
        user?.role,
      );
    }
    return this.communicationsService.markConversationRead(resolvedCompany, id, user?.id);
  }

  @Roles('PROPERTY_MANAGER')
  @Post('broadcasts')
  createBroadcast(
    @Body() body: CreateBroadcastDto,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.communicationsService.createBroadcast(
      this.resolveCompanyId(user, companyId),
      body,
      user?.role,
    );
  }
}
