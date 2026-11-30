import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';
import { CursorPaginationQueryDto } from '../../common/dto/cursor-pagination.dto';

export class ToggleLikeDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Acting pet ID owned by current user',
  })
  @IsUUID()
  petId: string;
}

export class CreateCommentDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Acting pet ID owned by current user',
  })
  @IsUUID()
  petId: string;

  @ApiProperty({ example: 'So cute! Which café is this?', maxLength: 1000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  content: string;
}

export class ToggleFollowDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Follower pet ID owned by current user',
  })
  @IsUUID()
  followerPetId: string;
}

export class CommentsQueryDto extends CursorPaginationQueryDto {}
