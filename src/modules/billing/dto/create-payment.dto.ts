import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsNumber,
  Min,
} from 'class-validator';

export class CreatePaymentDto {
  @IsString()
  @IsNotEmpty({ message: 'Resident / Tenant is required' })
  tenantName!: string;

  @IsString()
  @IsOptional()
  tenantId?: string;

  @IsString()
  @IsOptional()
  invoiceId?: string;

  @IsString()
  @IsOptional()
  unitLocation?: string;

  @IsNumber()
  @IsNotEmpty({ message: 'Payment amount is required' })
  @Min(0.01)
  paymentAmount!: number;

  @IsString()
  @IsOptional()
  channel?: string;

  @IsString()
  @IsOptional()
  paymentDate?: string;

  @IsString()
  @IsOptional()
  dueDateRef?: string;

  @IsString()
  @IsOptional()
  referenceNo?: string;

  @IsNumber()
  @IsOptional()
  rentAlloc?: number;

  @IsNumber()
  @IsOptional()
  utilitiesAlloc?: number;

  @IsNumber()
  @IsOptional()
  parkingAlloc?: number;

  @IsNumber()
  @IsOptional()
  petFeeAlloc?: number;

  @IsString()
  @IsOptional()
  notes?: string;
}
