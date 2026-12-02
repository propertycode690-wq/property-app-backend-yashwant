import { IsOptional, IsString, IsNumber, Min } from 'class-validator';

export class UpdateTenantDto {
  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsString()
  @IsOptional()
  preferredName?: string;

  @IsString()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  alternatePhone?: string;

  @IsString()
  @IsOptional()
  password?: string;

  @IsString()
  @IsOptional()
  dob?: string;

  @IsString()
  @IsOptional()
  gender?: string;

  @IsString()
  @IsOptional()
  nationality?: string;

  @IsString()
  @IsOptional()
  idType?: string;

  @IsString()
  @IsOptional()
  idNumber?: string;

  @IsString()
  @IsOptional()
  emergencyName?: string;

  @IsString()
  @IsOptional()
  emergencyRelation?: string;

  @IsString()
  @IsOptional()
  emergencyPhone?: string;

  @IsString()
  @IsOptional()
  employerName?: string;

  @IsString()
  @IsOptional()
  jobPosition?: string;

  @IsString()
  @IsOptional()
  monthlyIncome?: string;

  @IsString()
  @IsOptional()
  employmentStatus?: string;

  @IsString()
  @IsOptional()
  currentAddress?: string;

  @IsString()
  @IsOptional()
  previousAddress?: string;

  @IsOptional()
  pets?: any;

  @IsOptional()
  vehicles?: any;

  @IsString()
  @IsOptional()
  photoFile?: string;

  @IsString()
  @IsOptional()
  govIdFile?: string;

  @IsString()
  @IsOptional()
  incomeProofFile?: string;

  @IsString()
  @IsOptional()
  status?: string;

  @IsString()
  @IsOptional()
  propertyId?: string;

  @IsString()
  @IsOptional()
  propertyName?: string;

  @IsString()
  @IsOptional()
  unitId?: string;

  @IsString()
  @IsOptional()
  unitNumber?: string;

  @IsString()
  @IsOptional()
  leaseStart?: string;

  @IsString()
  @IsOptional()
  leaseEnd?: string;

  @IsNumber()
  @IsOptional()
  @Min(0)
  monthlyRent?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  securityDeposit?: number;

  @IsNumber()
  @IsOptional()
  openingBalance?: number;
}
