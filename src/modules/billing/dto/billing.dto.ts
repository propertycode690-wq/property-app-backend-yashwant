import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';
import { PaymentMethod, PaymentStatus } from '@prisma/client';

export class CreateInvoiceDto {
  @IsString()
  @IsNotEmpty({ message: 'leaseId is required' })
  leaseId!: string;

  @IsString()
  @IsOptional()
  invoiceNo?: string;

  @IsNumber()
  @IsPositive({ message: 'Invoice amount must be greater than zero' })
  amount!: number;

  @IsDateString({}, { message: 'dueDate must be a valid ISO date string' })
  dueDate!: string;
}

export class UpdateInvoiceDto {
  @IsNumber()
  @IsPositive({ message: 'Invoice amount must be greater than zero' })
  @IsOptional()
  amount?: number;

  @IsDateString({}, { message: 'dueDate must be a valid ISO date string' })
  @IsOptional()
  dueDate?: string;

  @IsEnum(PaymentStatus)
  @IsOptional()
  status?: PaymentStatus;
}

export class QuotePaymentDto {
  @IsNumber()
  @IsPositive({ message: 'Payment amount must be greater than zero' })
  amount!: number;

  @IsEnum(PaymentMethod)
  @IsOptional()
  method?: PaymentMethod;
}

export class RecordPaymentDto {
  @IsString()
  @IsNotEmpty({ message: 'tenantId is required' })
  tenantId!: string;

  @IsString()
  @IsOptional()
  invoiceId?: string;

  @IsNumber()
  @IsPositive({ message: 'Payment amount must be greater than zero' })
  amount!: number;

  @IsEnum(PaymentMethod)
  @IsOptional()
  method?: PaymentMethod;

  @IsString()
  @IsOptional()
  referenceNo?: string;
}
