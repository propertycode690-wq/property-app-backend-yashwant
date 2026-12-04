import { IsDateString, IsEmail, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { MaintenanceCategory, MaintenanceStatus, PriorityLevel } from '@prisma/client';

export class CreateMaintenanceDto {
  @IsString()
  propertyId!: string;

  @IsOptional()
  @IsString()
  tenantId?: string;

  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(MaintenanceCategory)
  category!: MaintenanceCategory;

  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @IsOptional()
  @IsNumber()
  @Min(0)
  estimatedCost?: number;
}

export class UpdateMaintenanceStatusDto {
  @IsEnum(MaintenanceStatus)
  status!: MaintenanceStatus;
}

export class CreateWorkOrderDto {
  @IsOptional()
  @IsString()
  assignedUserId?: string;

  @IsOptional()
  @IsString()
  instructions?: string;

  @IsOptional()
  @IsDateString()
  scheduledDate?: string;
}

export class UpdateWorkOrderDto {
  @IsOptional()
  @IsEnum(MaintenanceStatus)
  status?: MaintenanceStatus;

  @IsOptional()
  @IsString()
  assignedUserId?: string;

  @IsOptional()
  @IsString()
  instructions?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  actualCost?: number;

  @IsOptional()
  @IsDateString()
  completedDate?: string;
}

export class CreateMaintenanceStaffDto {
  @IsString()
  @IsNotEmpty({ message: 'Full name is required' })
  fullName!: string;

  @IsEmail({}, { message: 'Please provide a valid email address' })
  @IsNotEmpty({ message: 'Email is required' })
  email!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  propertyId?: string;
}

export class AssignStaffDto {
  @IsString()
  @IsNotEmpty({ message: 'propertyId is required' })
  propertyId!: string;

  @IsString()
  @IsNotEmpty({ message: 'staffId is required' })
  staffId!: string;
}

export class CreateInspectionDto {
  @IsString()
  @IsNotEmpty({ message: 'propertyId is required' })
  propertyId!: string;

  @IsOptional()
  @IsString()
  unitId?: string;

  @IsOptional()
  @IsString()
  inspectorId?: string;

  @IsDateString()
  scheduledDate!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateInspectionDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  findings?: string;

  @IsOptional()
  @IsDateString()
  scheduledDate?: string;
}
