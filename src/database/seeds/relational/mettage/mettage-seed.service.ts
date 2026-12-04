import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { CommentEntity } from '../../../../interactions/entities/comment.entity';
import { PetFollowEntity } from '../../../../interactions/entities/pet-follow.entity';
import { PostLikeEntity } from '../../../../interactions/entities/post-like.entity';
import { HOTEL_REPRESENTATIVE_SPOTS } from '../../../../map/data/representative-spots';
import { PetSpotCuratedEntity } from '../../../../map/entities/pet-spot-curated.entity';
import {
  PetEntity,
  PetGender,
  PetSpecies,
} from '../../../../pets/entities/pet.entity';
import { PostPetLinkEntity } from '../../../../posts/entities/post-pet-link.entity';
import {
  PostEntity,
  PostMediaKind,
  PostVisibility,
} from '../../../../posts/entities/post.entity';
import { RoleEnum } from '../../../../roles/roles.enum';
import { StatusEnum } from '../../../../statuses/statuses.enum';
import { UserEntity } from '../../../../users/infrastructure/persistence/relational/entities/user.entity';

@Injectable()
export class MettageSeedService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(PetEntity)
    private readonly petRepo: Repository<PetEntity>,
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
    @InjectRepository(PostPetLinkEntity)
    private readonly linkRepo: Repository<PostPetLinkEntity>,
    @InjectRepository(CommentEntity)
    private readonly commentRepo: Repository<CommentEntity>,
    @InjectRepository(PostLikeEntity)
    private readonly likeRepo: Repository<PostLikeEntity>,
    @InjectRepository(PetFollowEntity)
    private readonly followRepo: Repository<PetFollowEntity>,
    @InjectRepository(PetSpotCuratedEntity)
    private readonly curatedSpotRepo: Repository<PetSpotCuratedEntity>,
  ) {}

  async run(): Promise<void> {
    await this.seedHotelSpots();

    const existing = await this.userRepo.findOne({
      where: { email: 'xiaoman@mettage.app' },
    });
    if (existing) {
      return;
    }

    const salt = await bcrypt.genSalt();
    const password = await bcrypt.hash('secret', salt);

    const [lin, clara, lucas] = await this.userRepo.save([
      this.userRepo.create({
        email: 'xiaoman@mettage.app',
        password,
        firstName: 'Xiaoman',
        lastName: 'Lin',
        displayName: '林小满',
        handle: '@linxiaoman',
        region: 'CN',
        locale: 'zh-Hans',
        role: { id: RoleEnum.user, name: 'User' },
        status: { id: StatusEnum.active, name: 'Active' },
      }),
      this.userRepo.create({
        email: 'clara@mettage.eu',
        password,
        firstName: 'Clara',
        lastName: 'Weber',
        displayName: 'Clara Weber',
        handle: '@clara.berlin',
        region: 'EU',
        locale: 'en',
        role: { id: RoleEnum.user, name: 'User' },
        status: { id: StatusEnum.active, name: 'Active' },
      }),
      this.userRepo.create({
        email: 'lucas@mettage.eu',
        password,
        firstName: 'Lucas',
        lastName: 'Martin',
        displayName: 'Lucas Martin',
        handle: '@lucas.paris',
        region: 'EU',
        locale: 'en',
        role: { id: RoleEnum.user, name: 'User' },
        status: { id: StatusEnum.active, name: 'Active' },
      }),
    ]);

    const [mochi, baozi, luna, milo, noodle, olive] = await this.petRepo.save([
      this.petRepo.create({
        ownerId: lin.id,
        nickname: '奶酪 Mochi',
        species: PetSpecies.CAT,
        breed: '英短金渐层 · British Shorthair',
        gender: PetGender.FEMALE,
        birthday: new Date('2024-11-15T00:00:00.000Z'),
        bio: '专业窗台晒太阳选手，最爱鸡肉冻干、三文鱼蛋糕和快递纸箱。',
        avatarColorHex: '#E97D3F',
        followerCount: 2,
        followingCount: 1,
      }),
      this.petRepo.create({
        ownerId: lin.id,
        nickname: '豆包 Baozi',
        species: PetSpecies.DOG,
        breed: '柴犬 · Shiba Inu',
        gender: PetGender.MALE,
        birthday: new Date('2024-05-10T00:00:00.000Z'),
        bio: '每天准点催铲屎官出门散步的元气柴，下雨也要穿小黄雨衣巡街。',
        avatarColorHex: '#5B9A8B',
        followerCount: 1,
        followingCount: 1,
      }),
      this.petRepo.create({
        ownerId: clara.id,
        nickname: 'Luna',
        species: PetSpecies.CAT,
        breed: '布偶猫 · Ragdoll',
        gender: PetGender.FEMALE,
        birthday: new Date('2025-07-01T00:00:00.000Z'),
        bio: 'Blue-eyed cloud living in Prenzlauer Berg. Certified blanket connoisseur.',
        avatarColorHex: '#7868E6',
        followerCount: 1,
        followingCount: 1,
      }),
      this.petRepo.create({
        ownerId: clara.id,
        nickname: 'Milo',
        species: PetSpecies.DOG,
        breed: '金毛 · Golden Retriever',
        gender: PetGender.MALE,
        birthday: new Date('2023-07-20T00:00:00.000Z'),
        bio: 'Will trade high-fives for salmon treats at any sunny café terrace.',
        avatarColorHex: '#C89D54',
        followerCount: 1,
        followingCount: 0,
      }),
      this.petRepo.create({
        ownerId: lucas.id,
        nickname: 'Noodle',
        species: PetSpecies.DOG,
        breed: '柯基 · Welsh Corgi',
        gender: PetGender.MALE,
        birthday: new Date('2025-09-12T00:00:00.000Z'),
        bio: 'Short legs, big coastal dreams. Powered by croissants and sea breeze.',
        avatarColorHex: '#E08E45',
        followerCount: 0,
        followingCount: 1,
      }),
      this.petRepo.create({
        ownerId: lucas.id,
        nickname: 'Olive',
        species: PetSpecies.CAT,
        breed: '虎斑猫 · European Shorthair',
        gender: PetGender.FEMALE,
        birthday: new Date('2024-02-02T00:00:00.000Z'),
        bio: 'Bookshop patrol officer in Le Marais.',
        avatarColorHex: '#6D597A',
        followerCount: 0,
        followingCount: 1,
      }),
    ]);

    const posts = await this.postRepo.save([
      this.postRepo.create({
        authorUserId: lin.id,
        authorPetId: mochi.id,
        content: '午后窗台晒太阳，和豆包一起霸占了整个阳台垫子。',
        mediaItems: [
          { id: 'seed-m1', kind: PostMediaKind.PRESET, value: 'sunny_nap' },
        ],
        visibility: PostVisibility.PUBLIC,
        locationTag: 'Shanghai · JingAn',
        likeCount: 2,
        commentCount: 2,
      }),
      this.postRepo.create({
        authorUserId: lin.id,
        authorPetId: mochi.id,
        content:
          '年度体检记录（仅自己可见）：体重 4.3kg，牙齿与心脏听诊全部正常。',
        mediaItems: [
          { id: 'seed-m2', kind: PostMediaKind.PRESET, value: 'vet_check' },
        ],
        visibility: PostVisibility.PRIVATE,
        locationTag: 'Shanghai · Pet Clinic',
        likeCount: 0,
        commentCount: 0,
      }),
      this.postRepo.create({
        authorUserId: clara.id,
        authorPetId: luna.id,
        content: 'Winter blanket burrito mode activated in Prenzlauer Berg.',
        mediaItems: [
          { id: 'seed-m3', kind: PostMediaKind.PRESET, value: 'cozy_blanket' },
        ],
        visibility: PostVisibility.PUBLIC,
        locationTag: 'Berlin · Prenzlauer Berg',
        likeCount: 1,
        commentCount: 1,
      }),
      this.postRepo.create({
        authorUserId: clara.id,
        authorPetId: milo.id,
        content: 'Morning espresso for Clara, pup cup for me on the terrace.',
        mediaItems: [
          { id: 'seed-m4', kind: PostMediaKind.PRESET, value: 'cafe_date' },
        ],
        visibility: PostVisibility.PUBLIC,
        locationTag: 'Berlin · Mitte',
        likeCount: 0,
        commentCount: 0,
      }),
      this.postRepo.create({
        authorUserId: lucas.id,
        authorPetId: noodle.id,
        content: 'Coastal sprint with full corgi ear aerodynamics!',
        mediaItems: [
          { id: 'seed-m5', kind: PostMediaKind.PRESET, value: 'corgi_beach' },
        ],
        visibility: PostVisibility.PUBLIC,
        locationTag: 'Nice · Promenade',
        likeCount: 1,
        commentCount: 0,
      }),
      this.postRepo.create({
        authorUserId: lucas.id,
        authorPetId: olive.id,
        content: 'Afternoon bookshelf patrol between art monographs.',
        mediaItems: [
          { id: 'seed-m6', kind: PostMediaKind.PRESET, value: 'cat_bookshelf' },
        ],
        visibility: PostVisibility.PUBLIC,
        locationTag: 'Paris · Le Marais',
        likeCount: 0,
        commentCount: 0,
      }),
    ]);

    const [p1, p2, p3, p4, p5, p6] = posts;

    await this.linkRepo.save([
      this.linkRepo.create({ postId: p1.id, petId: mochi.id }),
      this.linkRepo.create({ postId: p1.id, petId: baozi.id }),
      this.linkRepo.create({ postId: p2.id, petId: mochi.id }),
      this.linkRepo.create({ postId: p3.id, petId: luna.id }),
      this.linkRepo.create({ postId: p4.id, petId: milo.id }),
      this.linkRepo.create({ postId: p5.id, petId: noodle.id }),
      this.linkRepo.create({ postId: p6.id, petId: olive.id }),
    ]);

    await this.commentRepo.save([
      this.commentRepo.create({
        postId: p1.id,
        authorUserId: clara.id,
        authorPetId: luna.id,
        content: 'Mochi looks so cozy! Sending purrs from Berlin.',
      }),
      this.commentRepo.create({
        postId: p1.id,
        authorUserId: lucas.id,
        authorPetId: noodle.id,
        content: 'Save a sunny spot on that cushion for me!',
      }),
      this.commentRepo.create({
        postId: p3.id,
        authorUserId: lin.id,
        authorPetId: mochi.id,
        content: '软绵绵的小布偶，看起来超级暖和！',
      }),
    ]);

    await this.likeRepo.save([
      this.likeRepo.create({ postId: p1.id, likerPetId: luna.id }),
      this.likeRepo.create({ postId: p1.id, likerPetId: noodle.id }),
      this.likeRepo.create({ postId: p3.id, likerPetId: mochi.id }),
      this.likeRepo.create({ postId: p5.id, likerPetId: baozi.id }),
    ]);

    await this.followRepo.save([
      this.followRepo.create({ followerPetId: mochi.id, targetPetId: luna.id }),
      this.followRepo.create({ followerPetId: luna.id, targetPetId: mochi.id }),
      this.followRepo.create({ followerPetId: baozi.id, targetPetId: milo.id }),
      this.followRepo.create({
        followerPetId: noodle.id,
        targetPetId: baozi.id,
      }),
      this.followRepo.create({
        followerPetId: olive.id,
        targetPetId: mochi.id,
      }),
    ]);
  }

  private async seedHotelSpots(): Promise<void> {
    for (const spot of HOTEL_REPRESENTATIVE_SPOTS) {
      const existing = await this.curatedSpotRepo.findOne({
        where: { id: spot.id },
        select: ['id'],
      });
      if (existing) {
        continue;
      }
      await this.curatedSpotRepo.save(
        this.curatedSpotRepo.create({
          id: spot.id,
          name: spot.name,
          category: spot.category,
          latitude: spot.latitude,
          longitude: spot.longitude,
          address: spot.address,
          city: spot.city,
          petFriendlyNotes: spot.petFriendlyNotes,
          tags: spot.tags,
          attribution: spot.attribution,
          ownerId: null,
          status: 'approved',
        }),
      );
    }
  }
}
