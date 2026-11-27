import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_UNITS_PER_ORDER } from '../../../domain/services/pricing';

export class CustomerInputDto {
  @ApiProperty({ description: 'Nombre completo', example: 'Daniel Lobo' })
  @IsString({ message: 'El nombre es obligatorio' })
  @Length(3, 120, { message: 'El nombre debe tener entre 3 y 120 caracteres' })
  @Matches(/^[\p{L} .'-]+$/u, { message: 'El nombre contiene caracteres inválidos' })
  fullName: string;

  @ApiProperty({ description: 'Correo electrónico', example: 'cliente@correo.com' })
  @IsEmail({}, { message: 'El correo no es válido' })
  @MaxLength(160, { message: 'El correo es demasiado largo' })
  email: string;

  @ApiProperty({ description: 'Celular colombiano de 10 dígitos', example: '3001234567' })
  @Matches(/^3\d{9}$/, { message: 'El celular debe tener 10 dígitos y empezar por 3' })
  phone: string;
}

export class DeliveryInputDto {
  @ApiProperty({ description: 'Dirección de entrega', example: 'Calle 10 # 5-20, Apto 301' })
  @IsString({ message: 'La dirección es obligatoria' })
  @Length(5, 200, { message: 'La dirección debe tener entre 5 y 200 caracteres' })
  addressLine: string;

  @ApiProperty({ description: 'Ciudad', example: 'Santa Marta' })
  @IsString({ message: 'La ciudad es obligatoria' })
  @Length(2, 80, { message: 'La ciudad debe tener entre 2 y 80 caracteres' })
  city: string;

  @ApiProperty({ description: 'Departamento', example: 'Magdalena' })
  @IsString({ message: 'El departamento es obligatorio' })
  @Length(2, 80, { message: 'El departamento debe tener entre 2 y 80 caracteres' })
  region: string;

  @ApiPropertyOptional({ description: 'Código postal (6 dígitos)', example: '470004' })
  @IsOptional()
  @Matches(/^\d{6}$/, { message: 'El código postal debe tener 6 dígitos' })
  postalCode?: string;
}

export class PaymentInputDto {
  @ApiProperty({
    description: 'Token de tarjeta generado en el cliente. El número y el CVC nunca llegan a esta API.',
    example: 'tok_stagtest_5113_xxxxxxxx',
  })
  @IsString({ message: 'El token de la tarjeta es obligatorio' })
  @Matches(/^tok_[A-Za-z0-9_-]+$/, { message: 'El token de la tarjeta no es válido' })
  @MaxLength(120)
  cardToken: string;

  @ApiProperty({ description: 'Token de aceptación de términos y condiciones' })
  @IsString()
  @IsNotEmpty({ message: 'Debes aceptar los términos y condiciones' })
  @MaxLength(4000)
  acceptanceToken: string;

  @ApiPropertyOptional({ description: 'Token de autorización de tratamiento de datos personales' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  acceptPersonalAuth?: string;

  @ApiProperty({ description: 'Número de cuotas (1 a 36)', example: 1 })
  @IsInt({ message: 'Las cuotas deben ser un número entero' })
  @Min(1, { message: 'Mínimo 1 cuota' })
  @Max(36, { message: 'Máximo 36 cuotas' })
  installments: number;
}

export class CreateTransactionDto {
  @ApiProperty({ description: 'Producto a comprar' })
  @IsUUID('all', { message: 'El producto no es válido' })
  productId: string;

  @ApiProperty({ description: 'Unidades a comprar', example: 1, minimum: 1, maximum: MAX_UNITS_PER_ORDER })
  @IsInt({ message: 'La cantidad debe ser un número entero' })
  @Min(1, { message: 'La cantidad mínima es 1' })
  @Max(MAX_UNITS_PER_ORDER, { message: `La cantidad máxima es ${MAX_UNITS_PER_ORDER}` })
  quantity: number;

  @ApiProperty({ type: CustomerInputDto, description: 'Datos del cliente' })
  @ValidateNested()
  @Type(() => CustomerInputDto)
  customer: CustomerInputDto;

  @ApiProperty({ type: DeliveryInputDto, description: 'Datos de entrega' })
  @ValidateNested()
  @Type(() => DeliveryInputDto)
  delivery: DeliveryInputDto;

  @ApiProperty({ type: PaymentInputDto, description: 'Datos del pago (tokenizados)' })
  @ValidateNested()
  @Type(() => PaymentInputDto)
  payment: PaymentInputDto;
}
