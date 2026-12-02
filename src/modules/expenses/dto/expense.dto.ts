import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export const EXPENSE_CATEGORIES = [
  'ELECTRICITY',
  'WATER',
  'GAS',
  'INTERNET',
  'CLEANING',
  'SECURITY',
  'MAINTENANCE',
  'MANAGEMENT',
  'INSURANCE',
  'TAX',
  'VENDOR',
  'OTHER',
] as const;

export const EXPENSE_PAYMENT_STATUSES = ['PAID', 'UNPAID', 'PARTIAL', 'CANCELLED'] as const;

export class CreateExpenseDto {
  @IsString()
  propertyId!: string;

  @IsOptional()
  @IsString()
  unitId?: string;

  @IsOptional()
  @IsString()
  workOrderId?: string;

  @IsIn(EXPENSE_CATEGORIES)
  category!: string;

  @IsString()
  vendorName!: string;

  @IsString()
  description!: string;

  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  paidAmount?: number;

  @IsDateString()
  expenseDate!: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsIn(EXPENSE_PAYMENT_STATUSES)
  paymentStatus?: string;

  @IsOptional()
  @IsString()
  paymentMethod?: string;

  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;
}

export class UpdateExpenseDto {
  @IsOptional()
  @IsIn(EXPENSE_CATEGORIES)
  category?: string;

  @IsOptional()
  @IsString()
  vendorName?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @IsDateString()
  expenseDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsIn(EXPENSE_PAYMENT_STATUSES)
  paymentStatus?: string;

  @IsOptional()
  @IsString()
  paymentMethod?: string;

  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;
}

export class RecordExpensePaymentDto {
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsOptional()
  @IsString()
  paymentMethod?: string;
}
