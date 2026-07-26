import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class VehicleDto {
  @ApiProperty({ example: 'ABC1D23' })
  @IsString()
  @IsNotEmpty()
  plate: string;

  @ApiProperty({ example: 'Volkswagen' })
  @IsString()
  @IsNotEmpty()
  make: string;

  @ApiProperty({ example: 'Gol' })
  @IsString()
  @IsNotEmpty()
  model: string;

  @ApiProperty({ example: 2020 })
  @IsInt()
  @Min(1900)
  year: number;
}

export class ServiceOrderItemDto {
  @ApiProperty({ example: 'Troca de óleo' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiProperty({ example: 12000, description: 'Preço unitário em centavos' })
  @IsInt()
  @Min(0)
  unitCents: number;
}

export class CreateServiceOrderDto {
  @ApiProperty({ example: '52998224725' })
  @IsString()
  @IsNotEmpty()
  customerDocument: string;

  @ApiProperty({ example: 'cliente@example.com' })
  @IsEmail()
  customerEmail: string;

  @ApiProperty({ type: VehicleDto })
  @ValidateNested()
  @Type(() => VehicleDto)
  vehicle: VehicleDto;

  @ApiProperty({ type: [ServiceOrderItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ServiceOrderItemDto)
  items: ServiceOrderItemDto[];
}
