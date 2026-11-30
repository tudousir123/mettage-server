import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FileType } from '../../files/domain/file';
import { PetEntity } from '../../pets/entities/pet.entity';
import { Role } from '../../roles/domain/role';
import { Status } from '../../statuses/domain/status';
import { User } from '../domain/user';

export class UserMeResponseDto {
  @ApiProperty({ oneOf: [{ type: 'integer' }, { type: 'string' }] })
  id: User['id'];

  @ApiProperty({ type: String, nullable: true })
  email: string | null;

  @ApiProperty()
  provider: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  socialId?: string | null;

  @ApiProperty({ type: String, nullable: true })
  firstName: string | null;

  @ApiProperty({ type: String, nullable: true })
  lastName: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  displayName?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  handle?: string | null;

  @ApiPropertyOptional()
  region?: string;

  @ApiPropertyOptional()
  locale?: string;

  @ApiPropertyOptional({ type: () => FileType, nullable: true })
  photo?: FileType | null;

  @ApiPropertyOptional({ type: () => Role, nullable: true })
  role?: Role | null;

  @ApiPropertyOptional({ type: () => Status })
  status?: Status;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiProperty({ type: Date, nullable: true })
  deletedAt: Date | null;

  @ApiProperty({ type: () => [PetEntity] })
  pets: PetEntity[];
}
