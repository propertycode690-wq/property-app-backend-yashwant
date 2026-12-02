import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { diskStorage } = require('multer') as {
  diskStorage: (opts: {
    destination: (
      req: unknown,
      file: { originalname: string },
      cb: (err: Error | null, dest: string) => void,
    ) => void;
    filename: (
      req: unknown,
      file: { originalname: string },
      cb: (err: Error | null, filename: string) => void,
    ) => void;
  }) => unknown;
};
import { randomUUID } from 'crypto';
import { extname } from 'path';
import type { Response } from 'express';
import {
  DOCUMENTS_UPLOAD_DIR,
  DocumentsService,
  ensureDocumentsUploadDir,
  UploadedMulterFile,
} from './documents.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CompanyScopeGuard } from '../../common/guards/company-scope.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CreateDocumentDto, UploadDocumentDto } from './dto/document.dto';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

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
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.documentsService.findAll(this.resolveCompanyId(user, companyId), user);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'TENANT')
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          ensureDocumentsUploadDir();
          cb(null, DOCUMENTS_UPLOAD_DIR);
        },
        filename: (_req, file, cb) => {
          const ext = extname(file.originalname) || '.pdf';
          cb(null, `${randomUUID()}${ext}`);
        },
      }),
      limits: { fileSize: 15 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
          return cb(
            new BadRequestException('Only PDF, PNG, JPEG, and WEBP files are allowed'),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  upload(
    @UploadedFile() file: UploadedMulterFile,
    @Body() body: UploadDocumentDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.documentsService.uploadFile(
      file,
      body,
      this.resolveCompanyId(user, body.companyId),
      user?.id,
      user?.role,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'TENANT', 'COLLECTION')
  @Get(':id/download')
  async download(
    @Param('id') id: string,
    @Query('preview') preview?: string,
    @Query('companyId') companyId?: string,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const { stream, filename, mimeType } = await this.documentsService.getDownloadStream(
      id,
      this.resolveCompanyId(user, companyId),
      user,
    );

    const disposition = preview === 'true' ? 'inline' : 'attachment';
    const safeFilename = filename.replace(/["\r\n]/g, '_');
    res?.set({
      'Content-Type': mimeType,
      'Content-Disposition': `${disposition}; filename="${safeFilename}"`,
    });

    return new StreamableFile(stream);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'OWNER', 'TENANT')
  @Post()
  create(
    @Body() body: CreateDocumentDto,
    @CurrentUser() user?: { id?: string; role?: string; companyId?: string | null },
  ) {
    return this.documentsService.create(
      {
        ...body,
        companyId: this.resolveCompanyId(user, body.companyId),
      },
      user?.id,
      user?.role,
    );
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
