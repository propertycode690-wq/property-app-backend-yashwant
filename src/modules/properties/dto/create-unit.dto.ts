import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsNumber,
  IsEnum,
  Min,
} from 'class-validator';
import { UnitStatus } from '@prisma/client';

export class CreateUnitDto {
  @IsString()
  @IsNotEmpty({ message: 'Unit number is required' })
  unitNumber!: string;

  @IsNumber()
  @IsOptional()
  @Min(0)
  bedrooms?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  bathrooms?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  sqft?: number;

  @IsNumber()
  @IsNotEmpty({ message: 'Rent amount is required' })
  @Min(0)
  rentAmount!: number;

  @IsEnum(UnitStatus)
  @IsOptional()
  status?: UnitStatus;
}
