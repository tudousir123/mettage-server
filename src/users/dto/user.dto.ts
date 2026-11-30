import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

export class UserDto {
  @ApiProperty({
    type: Number,
    example: 1,
  })
  @IsInt()
  @Min(1)
  id: number;
}
