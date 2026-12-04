import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  companyName?: string;
  @IsOptional()
  @IsIn(['PERCENTAGE', 'FIXED', 'FLAT'])
  lateFeeType?: 'PERCENTAGE' | 'FIXED' | 'FLAT';

  @IsOptional()
  @IsNumber()
  @Min(0)
  lateFeeAmount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  gracePeriodDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  mgmtFeePct?: number;
}
