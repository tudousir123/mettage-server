import type { SpotCategory } from '../dto/spot.dto';

export interface RepresentativeSpot {
  id: string;
  name: string;
  category: SpotCategory;
  latitude: number;
  longitude: number;
  address: string;
  city: string;
  petFriendlyNotes: string;
  tags: string[];
  attribution: string;
}

/**
 * Independent editorial starter list, checked against venue/government sources on
 * 2026-12-01. These are NOT OSM/Overture imports. Approximate WGS-84 area markers
 * are intentionally labelled: they are not surveyed entrances or routing targets.
 * Only names, addresses and short factual paraphrases are retained; no images,
 * reviews or proprietary map-provider datasets are copied.
 * Keep this migration snapshot immutable; corrections belong in a later migration.
 */
export const REPRESENTATIVE_SPOTS: RepresentativeSpot[] = [
  {
    id: 'f17d9f10-ec01-4000-8000-000000000001',
    name: '长寿公园',
    category: 'park',
    latitude: 31.241,
    longitude: 121.442,
    address: '上海市普陀区长寿路260号',
    city: '上海',
    petFriendlyNotes:
      '公园允许牵绳遛宠，大型犬需佩戴嘴套并及时清理。坐标为区域近似位置，入口及当日规则请现场确认。',
    tags: ['dogs-on-leash', 'approx-location'],
    attribution:
      '上海市政府 / 普陀区政府；https://www.shanghai.gov.cn/nw17239/20260224/cccf3c19d52e4c9887ce0270515875c7.html',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000002',
    name: 'OR.SO Coffee Lab & Bar',
    category: 'cafe',
    latitude: 31.227,
    longitude: 121.373,
    address: '上海市普陀区光复西路3543号',
    city: '上海',
    petFriendlyNotes:
      '苏州河畔宠物友好咖啡馆。坐标为区域近似位置，携宠要求和入口请到访前向店方确认。',
    tags: ['dog-friendly', 'approx-location'],
    attribution:
      'Shanghai Government / Putuo district government；https://english.shanghai.gov.cn/en-WaterfrontCoffee/20260922/abb7e5c0ddce40c9808ef1e53c1a1674.html',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000003',
    name: '申普宠物医院（徐家汇路）',
    category: 'hospital',
    latitude: 31.209,
    longitude: 121.467,
    address: '上海市黄浦区徐家汇路565号',
    city: '上海',
    petFriendlyNotes:
      '政府公开名录中的宠物诊疗机构。坐标为区域近似位置，营业、接诊动物种类及预约请联系医院确认。',
    tags: ['veterinary', 'approx-location'],
    attribution:
      '上海市农业农村委员会公开信息；https://nyncw.sh.gov.cn/xxal/20180705/0009-73681.html',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000004',
    name: '温榆河公园·爪巴宠物乐园',
    category: 'park',
    latitude: 40.045,
    longitude: 116.477,
    address: '北京市朝阳区温榆河公园内宠物专用区域',
    city: '北京',
    petFriendlyNotes:
      '仅指园内指定宠物乐园，不代表整个公园可携犬。需有效疫苗证明并遵守场地牵引规定；坐标为区域近似位置，入口和票务请向园方确认。',
    tags: ['designated-dog-area', 'vaccination-required', 'approx-location'],
    attribution:
      '北京市石景山区政府 / 首都之窗；https://www.bjsjs.gov.cn/gongkai/zwgkpd/ztzl/2025/wmyqyjs/cjwd/202603/t20260302_759176.shtml',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000005',
    name: 'belo park 彼落公园',
    category: 'cafe',
    latitude: 39.969,
    longitude: 116.491,
    address: '北京市朝阳区将台东路23号将府公园南区北门',
    city: '北京',
    petFriendlyNotes:
      '北京旅游网介绍为宠物友好咖啡空间。坐标为区域近似位置，请确认店方携宠要求；不表示公园其他区域均可携犬。',
    tags: ['dog-friendly', 'approx-location'],
    attribution:
      '北京市文化和旅游局宣传中心 / 北京旅游网；https://www.visitbeijing.com.cn/article/4Mgrg7VeeTp?device=amp',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000006',
    name: '中国农业大学动物医院',
    category: 'hospital',
    latitude: 40.027,
    longitude: 116.277,
    address: '北京市海淀区圆明园西路2号',
    city: '北京',
    petFriendlyNotes:
      '大学动物医院，提供宠物及异宠相关诊疗。坐标为区域近似位置，专科及预约请以医院通知为准。',
    tags: ['veterinary', 'approx-location'],
    attribution: '中国农业大学动物医院官网；https://www.cauvet.com/lists/11',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000007',
    name: 'Hyde Park',
    category: 'park',
    latitude: 51.507,
    longitude: -0.166,
    address: 'Hyde Park, London W2',
    city: 'London',
    petFriendlyNotes:
      'Dogs are welcome; leads are required around the Serpentine and in the Rose Garden. Observe signed exclusions. Approximate park marker, not an entrance.',
    tags: ['dog-friendly', 'lead-restrictions', 'approx-location'],
    attribution:
      'The Royal Parks；https://www.royalparks.org.uk/visit/parks/hyde-park/gardens',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000008',
    name: 'Serpentine Bar & Kitchen',
    category: 'cafe',
    latitude: 51.505,
    longitude: -0.165,
    address: 'Hyde Park, Serpentine Road, London',
    city: 'London',
    petFriendlyNotes:
      'Well-behaved dogs on short leads are welcomed by the venue. Approximate location; confirm access and current opening arrangements before visiting.',
    tags: ['dogs-on-leash', 'approx-location'],
    attribution:
      'The Royal Parks；https://www.royalparks.org.uk/visit/parks/hyde-park/serpentine-bar-kitchen',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000009',
    name: 'Beaumont Sainsbury Animal Hospital',
    category: 'hospital',
    latitude: 51.536,
    longitude: -0.133,
    address: 'Royal Veterinary College, Royal College Street, London NW1 0TU',
    city: 'London',
    petFriendlyNotes:
      'Royal Veterinary College teaching hospital for small animals. Approximate location; contact the hospital for appointments and out-of-hours arrangements.',
    tags: ['veterinary', 'approx-location'],
    attribution:
      'Royal Veterinary College；https://www.rvc.ac.uk/Media/Default/Beaumont%20Sainsbury%20Animal%20Hospital/documents/BSAH-Client-Information.pdf',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000010',
    name: 'Hundeauslaufgebiet am Grunewaldsee',
    category: 'park',
    latitude: 52.467,
    longitude: 13.253,
    address: 'Grunewaldsee, Berlin',
    city: 'Berlin',
    petFriendlyNotes:
      'Designated dog exercise area around Grunewaldsee. Follow local signs and nature-protection restrictions. Approximate area marker, not an entrance.',
    tags: ['designated-dog-area', 'approx-location'],
    attribution:
      'Bezirksamt Charlottenburg-Wilmersdorf；https://www.berlin.de/ba-charlottenburg-wilmersdorf/verwaltung/aemter/umwelt-und-naturschutz/umweltschutz/wasser/artikel.723854.php',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000011',
    name: 'AKKA Breakfast & Coffeeshop',
    category: 'cafe',
    latitude: 52.504,
    longitude: 13.377,
    address: 'Gabriele-Tergit-Promenade 17 A–D, Eingang D, 10963 Berlin',
    city: 'Berlin',
    petFriendlyNotes:
      'The venue welcomes calm dogs on leads, including indoors. Approximate location; check current access with the venue.',
    tags: ['dogs-on-leash', 'approx-location'],
    attribution: 'AKKA venue website；https://www.akkaberlin.com/',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000012',
    name: 'Freie Universität Berlin Kleintierklinik',
    category: 'hospital',
    latitude: 52.429,
    longitude: 13.237,
    address: 'Oertzenweg 19b, Building 1, 14163 Berlin',
    city: 'Berlin',
    petFriendlyNotes:
      'University small-animal clinic at Campus Düppel. Approximate location; confirm appointments and emergency arrangements with the clinic.',
    tags: ['veterinary', 'approx-location'],
    attribution:
      'Freie Universität Berlin；https://www.vetmed.fu-berlin.de/en/einrichtungen/kliniken/we20/index.html',
  },
];

/**
 * Curated pet-friendly hotel starter spots added alongside the `hotel` category.
 * Kept separate from REPRESENTATIVE_SPOTS so the initial migration snapshot stays immutable.
 */
export const HOTEL_REPRESENTATIVE_SPOTS: RepresentativeSpot[] = [
  {
    id: 'f17d9f10-ec01-4000-8000-000000000013',
    name: '上海金普顿前滩酒店 Kimpton Qiantan Shanghai',
    category: 'hotel',
    latitude: 31.153,
    longitude: 121.482,
    address: '上海市浦东新区前滩大道199弄9号',
    city: '上海',
    petFriendlyNotes:
      '宠物友好精品酒店，允许携宠入住并设有宠物友好楼层与户外草坪。坐标为区域近似位置，具体体重限制、清洁费及预约政策请在入住前向酒店确认。',
    tags: [
      'pet-friendly-hotel',
      'dog-friendly',
      'cat-friendly',
      'approx-location',
    ],
    attribution: 'Mettage editorial starter list (curated)',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000014',
    name: '上海苏宁宝丽嘉酒店 Bellagio by MGM Shanghai',
    category: 'hotel',
    latitude: 31.244,
    longitude: 121.487,
    address: '上海市虹口区北苏州路188号',
    city: '上海',
    petFriendlyNotes:
      '苏州河畔宠物友好酒店，提供携宠入住礼遇及宠物垫碗配套。坐标为区域近似位置，宠物房型数量、体重要求及费用请提前致电酒店确认。',
    tags: ['pet-friendly-hotel', 'dog-friendly', 'approx-location'],
    attribution: 'Mettage editorial starter list (curated)',
  },
  {
    id: 'f17d9f10-ec01-4000-8000-000000000015',
    name: '25hours Hotel Bikini Berlin',
    category: 'hotel',
    latitude: 52.505,
    longitude: 13.337,
    address: 'Budapester Str. 40, 10787 Berlin',
    city: 'Berlin',
    petFriendlyNotes:
      'Dogs are welcome in guest rooms upon prior notice, near Tiergarten for walks. Approximate location; confirm current pet fees and room policies with the hotel.',
    tags: ['pet-friendly-hotel', 'dog-friendly', 'approx-location'],
    attribution: 'Mettage editorial starter list (curated)',
  },
];
