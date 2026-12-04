import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { PropertyStatus, UnitStatus } from '@prisma/client';

export class UpdatePropertyDto {
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  name?: string;

  @IsString()
  @IsNotEmpty()
  @IsOptional()
  address?: string;

  @IsString()
  @IsOptional()
  city?: string;

  @IsString()
  @IsOptional()
  state?: string;

  @IsString()
  @IsOptional()
  zip?: string;

  @IsString()
  @IsOptional()
  type?: any;

  @IsNumber()
  @Min(0)
  @IsOptional()
  totalUnits?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  occupiedUnits?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  monthlyRevenue?: number;

  @IsEnum(PropertyStatus)
  @IsOptional()
  status?: PropertyStatus;

  @IsString()
  @IsOptional()
  manager?: string;

  @IsString()
  @IsOptional()
  managerId?: string;

  @IsString()
  @IsOptional()
  ownerId?: string;

  @IsString()
  @IsOptional()
  description?: string;
}

export class UpdateUnitDto {
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  unitNumber?: string;

  @IsNumber()
  @Min(0)
  @IsOptional()
  bedrooms?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  bathrooms?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  sqft?: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  rentAmount?: number;

  @IsEnum(UnitStatus)
  @IsOptional()
  status?: UnitStatus;
}

export class AssignManagerDto {
  @IsString()
  @IsOptional()
  managerId?: string | null;
}
