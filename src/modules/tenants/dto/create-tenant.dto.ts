import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsEmail,
  IsNumber,
  Min,
} from 'class-validator';

export class CreateTenantDto {
  @IsString()
  @IsNotEmpty({ message: 'First name is required' })
  firstName!: string;

  @IsString()
  @IsNotEmpty({ message: 'Last name is required' })
  lastName!: string;

  @IsString()
  @IsOptional()
  preferredName?: string;

  @IsEmail({}, { message: 'A valid email is required' })
  @IsNotEmpty({ message: 'Email is required' })
  email!: string;

  @IsString()
  @IsNotEmpty({ message: 'Phone number is required' })
  phone!: string;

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

  // Lease linking fields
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
