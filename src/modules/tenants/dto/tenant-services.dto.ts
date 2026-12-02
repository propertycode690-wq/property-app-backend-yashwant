import { IsDateString, IsOptional, IsString } from 'class-validator';

export class CreateVisitorPassDto {
  @IsOptional()
  @IsString()
  tenantId?: string;

  @IsString()
  visitorName!: string;

  @IsOptional()
  @IsString()
  visitorPhone?: string;

  @IsOptional()
  @IsString()
  purpose?: string;

  @IsDateString()
  visitDate!: string;
}

export class UpdateVisitorPassDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  visitorName?: string;

  @IsOptional()
  @IsString()
  purpose?: string;

  @IsOptional()
  @IsDateString()
  visitDate?: string;
}

export class CreatePackageDeliveryDto {
  @IsString()
  tenantId!: string;

  @IsString()
  carrier!: string;

  @IsOptional()
  @IsString()
  trackingNo?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  lockerCode?: string;
}

export class UpdatePackageDeliveryDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  lockerCode?: string;
}
