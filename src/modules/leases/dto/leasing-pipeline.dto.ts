import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreateLeadDto {
  @IsOptional()
  @IsString()
  propertyId?: string;

  @IsString()
  name!: string;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  source?: string;

  @IsOptional()
  @IsString()
  stage?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  budget?: number;

  @IsOptional()
  @IsDateString()
  desiredMoveIn?: string;

  @IsOptional()
  @IsDateString()
  followUpDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateLeadDto {
  @IsOptional()
  @IsString()
  propertyId?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  source?: string;

  @IsOptional()
  @IsString()
  stage?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  budget?: number;

  @IsOptional()
  @IsDateString()
  desiredMoveIn?: string;

  @IsOptional()
  @IsDateString()
  followUpDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateLeaseApplicationDto {
  @IsOptional()
  @IsString()
  propertyId?: string;

  @IsOptional()
  @IsString()
  unitId?: string;

  @IsString()
  applicantName!: string;

  @IsEmail()
  applicantEmail!: string;

  @IsOptional()
  @IsString()
  applicantPhone?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlyIncome?: number;

  @IsOptional()
  @IsString()
  employerName?: string;

  @IsOptional()
  @IsDateString()
  desiredStartDate?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  proposedRent?: number;
}

export class UpdateLeaseApplicationDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  reviewNotes?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  proposedRent?: number;
}

export class ReviewApplicationDto {
  @IsOptional()
  @IsString()
  reviewNotes?: string;
}

export class CreateTenantScreeningDto {
  @IsOptional()
  @IsString()
  applicationId?: string;

  @IsOptional()
  @IsString()
  tenantId?: string;

  @IsString()
  applicantName!: string;

  @IsOptional()
  @IsInt()
  @Min(300)
  @Max(850)
  creditScore?: number;

  @IsOptional()
  @IsString()
  backgroundStatus?: string;

  @IsOptional()
  @IsBoolean()
  evictionHistory?: boolean;

  @IsOptional()
  @IsBoolean()
  incomeVerified?: boolean;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  summary?: string;
}

export class UpdateTenantScreeningDto {
  @IsOptional()
  @IsInt()
  @Min(300)
  @Max(850)
  creditScore?: number;

  @IsOptional()
  @IsString()
  backgroundStatus?: string;

  @IsOptional()
  @IsBoolean()
  evictionHistory?: boolean;

  @IsOptional()
  @IsBoolean()
  incomeVerified?: boolean;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  summary?: string;
}
