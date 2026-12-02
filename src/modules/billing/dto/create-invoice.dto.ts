import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsNumber,
  Min,
} from 'class-validator';

export class CreateInvoiceDto {
  @IsString()
  @IsNotEmpty({ message: 'Tenant identifier or name is required' })
  tenant!: string;

  @IsString()
  @IsOptional()
  tenantId?: string;

  @IsString()
  @IsOptional()
  leaseId?: string;

  @IsString()
  @IsOptional()
  unitLocation?: string;

  @IsString()
  @IsOptional()
  dueDate?: string;

  @IsNumber()
  @IsNotEmpty({ message: 'Total amount is required' })
  @Min(0)
  totalAmount!: number;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsString()
  @IsOptional()
  status?: string;

  @IsString()
  @IsOptional()
  lineItemsSummary?: string;
}
