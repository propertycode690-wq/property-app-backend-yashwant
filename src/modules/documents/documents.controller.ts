import { Controller, Get, Post, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { DocumentsService } from './documents.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  private resolveCompanyId(
    user?: { role?: string; companyId?: string | null },
    requestedCompanyId?: string,
  ): string | undefined {
    if (user?.role?.toUpperCase() === 'SUPER_ADMIN') {
      return requestedCompanyId;
    }
    return user?.companyId || undefined;
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'TENANT', 'COLLECTION')
  @Get()
  findAll(
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.documentsService.findAll(this.resolveCompanyId(user, companyId));
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'TENANT')
  @Post()
  create(
    @Body()
    body: {
      companyId?: string;
      name: string;
      category: string;
      propertyName?: string;
      fileUrl: string;
      fileSize: string;
    },
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.documentsService.create({
      ...body,
      companyId: this.resolveCompanyId(user, body.companyId),
    });
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')
  @Delete(':id')
  remove(
    @Param('id') id: string,
    @CurrentUser() user?: { role?: string; companyId?: string | null },
  ) {
    return this.documentsService.remove(id, this.resolveCompanyId(user));
  }
}
