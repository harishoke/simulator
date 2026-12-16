export const MAP_SIZE = 19000;
export const MAP_HALF = MAP_SIZE / 2;
export const SEA_BED = -14;
export const WATER_LEVEL = -1.4;
export const ROAD_STEP = 4;

export type RoadClass = 'lane' | 'urban' | 'arterial' | 'rural' | 'hill' | 'expressway';

export interface RoadSpec {
  id: string;
  name: string;
  klass: RoadClass;
  points: [number, number][];
  lanes: number;
  laneWidth: number;
  oneway: boolean;
  hatched: boolean;
  limit: number;
}

export interface ClassProfile {
  laneWidth: number;
  kerb: boolean;
  sidewalk: number;
  shoulder: number;
  markingSpacing: number;
}

export const CLASS_PROFILE: Record<RoadClass, ClassProfile> = {
  lane: { laneWidth: 3, kerb: true, sidewalk: 1.4, shoulder: 0, markingSpacing: 0 },
  urban: { laneWidth: 3.5, kerb: true, sidewalk: 2.6, shoulder: 0, markingSpacing: 0 },
  arterial: { laneWidth: 3.5, kerb: true, sidewalk: 1.8, shoulder: 1.2, markingSpacing: 0 },
  rural: { laneWidth: 3.4, kerb: false, sidewalk: 0, shoulder: 1.6, markingSpacing: 0 },
  hill: { laneWidth: 3.1, kerb: false, sidewalk: 0, shoulder: 0.8, markingSpacing: 0 },
  expressway: { laneWidth: 3.75, kerb: false, sidewalk: 0, shoulder: 2.6, markingSpacing: 0 },
};

interface RoadInput {
  id: string;
  name: string;
  klass: RoadClass;
  points: [number, number][];
  lanes?: number;
  laneWidth?: number;
  oneway?: boolean;
  hatched?: boolean;
  limit: number;
}

function road(input: RoadInput): RoadSpec {
  const profile = CLASS_PROFILE[input.klass];
  return {
    id: input.id,
    name: input.name,
    klass: input.klass,
    points: input.points,
    lanes: input.lanes ?? 1,
    laneWidth: input.laneWidth ?? profile.laneWidth,
    oneway: input.oneway ?? false,
    hatched: input.hatched ?? false,
    limit: input.limit,
  };
}

export const ROADS: RoadSpec[] = [
  road({
    id: 'galle-fort',
    name: 'Galle Road - Fort',
    klass: 'urban',
    lanes: 2,
    limit: 40,
    points: [
      [-1080, -1500],
      [-1100, -1240],
      [-1116, -1000],
      [-1128, -760],
      [-1138, -520],
      [-1145, -280],
      [-1150, -40],
      [-1152, 240],
    ],
  }),
  road({
    id: 'galle-south',
    name: 'Galle Road - Dehiwala',
    klass: 'arterial',
    limit: 56,
    points: [
      [-1152, 240],
      [-1170, 560],
      [-1192, 880],
      [-1210, 1180],
      [-1212, 1460],
      [-1188, 1750],
      [-1140, 2020],
      [-1075, 2300],
      [-1000, 2600],
      [-930, 2900],
      [-880, 3200],
    ],
  }),
  road({
    id: 'marine-drive',
    name: 'Marine Drive',
    klass: 'urban',
    lanes: 2,
    limit: 40,
    points: [
      [-1268, -1400],
      [-1284, -1080],
      [-1294, -760],
      [-1298, -440],
      [-1294, -120],
      [-1282, 180],
      [-1262, 460],
      [-1240, 700],
    ],
  }),
  road({
    id: 'baseline',
    name: 'Baseline Road',
    klass: 'urban',
    lanes: 2,
    limit: 40,
    points: [
      [-1145, -200],
      [-940, -186],
      [-700, -140],
      [-440, -60],
      [-170, 20],
      [120, 96],
      [400, 150],
    ],
  }),
  road({
    id: 'high-level',
    name: 'High Level Road',
    klass: 'urban',
    limit: 40,
    points: [
      [400, 150],
      [370, 540],
      [330, 900],
      [292, 1240],
      [262, 1500],
      [250, 1600],
    ],
  }),
  road({
    id: 'nugegoda-town',
    name: 'Nugegoda Town Road',
    klass: 'urban',
    limit: 40,
    points: [
      [250, 1600],
      [140, 1760],
      [60, 1900],
    ],
  }),
  road({
    id: 'south-expressway',
    name: 'Southern Expressway E01',
    klass: 'expressway',
    lanes: 2,
    limit: 100,
    points: [
      [250, 1600],
      [320, 2050],
      [420, 2500],
      [540, 2950],
      [700, 3400],
      [820, 3800],
    ],
  }),
  road({
    id: 'kandy-road',
    name: 'Kandy Road A1',
    klass: 'arterial',
    limit: 56,
    points: [
      [400, 150],
      [640, 290],
      [880, 390],
      [1130, 470],
      [1400, 540],
      [1660, 600],
      [1900, 660],
      [2050, 700],
    ],
  }),
  road({
    id: 'hill-switchback',
    name: 'Kandy - Nuwara Eliya A5',
    klass: 'hill',
    limit: 40,
    hatched: true,
    points: [
      [2050, 700],
      [2190, 830],
      [2380, 870],
      [2500, 1000],
      [2390, 1130],
      [2170, 1170],
      [2090, 1300],
      [2200, 1420],
      [2400, 1460],
      [2540, 1590],
      [2430, 1720],
      [2210, 1760],
      [2130, 1890],
      [2250, 2010],
      [2460, 2050],
      [2590, 2180],
      [2600, 2330],
    ],
  }),
  road({
    id: 'nuwara-town',
    name: 'Nuwara Eliya Town',
    klass: 'lane',
    limit: 30,
    points: [
      [2600, 2330],
      [2500, 2420],
      [2560, 2540],
      [2680, 2500],
      [2700, 2380],
      [2600, 2330],
    ],
  }),
  road({
    id: 'tea-estate',
    name: 'Tea Estate Road',
    klass: 'hill',
    limit: 30,
    hatched: true,
    points: [
      [2540, 1590],
      [2760, 1700],
      [2960, 1760],
      [3080, 1900],
    ],
  }),
  road({
    id: 'outer-circular',
    name: 'Outer Circular Expressway E02',
    klass: 'expressway',
    lanes: 2,
    limit: 100,
    points: [
      [-1330, -1600],
      [-900, -1720],
      [-400, -1700],
      [50, -1560],
      [420, -1300],
      [700, -950],
      [880, -520],
      [900, -60],
      [780, 420],
      [520, 820],
      [160, 1080],
      [-260, 1130],
      [-700, 1000],
      [-1050, 760],
      [-1270, 420],
      [-1380, -120],
      [-1420, -780],
      [-1390, -1250],
      [-1330, -1600],
    ],
  }),
  road({
    id: 'katunayake-expressway',
    name: 'Colombo - Katunayake Expressway E03',
    klass: 'expressway',
    lanes: 2,
    limit: 100,
    points: [
      [-900, -1720],
      [-860, -2050],
      [-830, -2350],
      [-815, -2650],
      [-810, -2950],
    ],
  }),
  road({
    id: 'airport-road',
    name: 'Katunayake Airport Road',
    klass: 'rural',
    limit: 72,
    points: [
      [-810, -2950],
      [-1000, -2980],
      [-1180, -2940],
      [-1330, -2860],
    ],
  }),
  road({
    id: 'negombo-road',
    name: 'Negombo Road',
    klass: 'arterial',
    limit: 56,
    points: [
      [-1330, -2860],
      [-1290, -2500],
      [-1240, -2150],
      [-1180, -1830],
      [-1120, -1620],
      [-1080, -1500],
    ],
  }),
  road({
    id: 'kelaniya-road',
    name: 'Kelaniya Road',
    klass: 'urban',
    limit: 40,
    points: [
      [-1145, -760],
      [-1090, -1060],
      [-980, -1360],
      [-880, -1560],
      [-800, -1700],
      [-760, -1830],
    ],
  }),
  road({
    id: 'pettah-street',
    name: 'Pettah Market Street',
    klass: 'lane',
    oneway: true,
    limit: 30,
    points: [
      [-1180, -520],
      [-1080, -500],
      [-980, -470],
      [-900, -440],
    ],
  }),
  road({
    id: 'fort-street',
    name: 'Fort Main Street',
    klass: 'lane',
    oneway: true,
    limit: 30,
    points: [
      [-1250, -980],
      [-1160, -950],
      [-1060, -920],
      [-980, -900],
    ],
  }),
  road({
    id: 'chatham-street',
    name: 'Chatham Street',
    klass: 'lane',
    limit: 30,
    points: [
      [-1230, -760],
      [-1120, -760],
      [-1010, -740],
      [-920, -720],
    ],
  }),
  road({
    id: 'beira-ring',
    name: 'Beira Lake Drive',
    klass: 'urban',
    limit: 40,
    points: [
      [-1300, -180],
      [-1080, -330],
      [-860, -260],
      [-790, -60],
      [-900, 120],
      [-1140, 180],
      [-1320, 40],
      [-1300, -180],
    ],
  }),
  road({
    id: 'kandy-lake-loop',
    name: 'Kandy Lake Round',
    klass: 'lane',
    limit: 30,
    points: [
      [1860, 600],
      [1980, 560],
      [2080, 600],
      [2060, 700],
      [1960, 740],
      [1870, 700],
      [1860, 600],
    ],
  }),
  road({
    id: 'peradeniya-road',
    name: 'Peradeniya Road',
    klass: 'arterial',
    limit: 56,
    points: [
      [1400, 540],
      [1310, 760],
      [1240, 980],
      [1200, 1200],
      [1180, 1400],
    ],
  }),
  road({
    id: 'kotte-road',
    name: 'Kotte Road',
    klass: 'urban',
    limit: 40,
    points: [
      [400, 150],
      [520, 420],
      [600, 700],
      [640, 980],
      [620, 1240],
      [520, 1400],
    ],
  }),
  road({
    id: 'paddy-road',
    name: 'Paddy Field Road',
    klass: 'rural',
    limit: 56,
    points: [
      [500, -1500],
      [760, -1200],
      [880, -880],
      [700, -560],
      [480, -420],
    ],
  }),
  road({
    id: 'industrial-spur',
    name: 'Kelaniya Industrial Estate',
    klass: 'lane',
    limit: 30,
    points: [
      [-760, -1830],
      [-420, -1880],
      [-120, -1820],
      [120, -1700],
    ],
  }),
];

export type DistrictKind = 'city' | 'suburb' | 'village' | 'industrial' | 'park' | 'paddy';

export interface District {
  id: string;
  name: string;
  center: [number, number];
  radius: number;
  kind: DistrictKind;
  density: number;
}

export const DISTRICTS: District[] = [
  { id: 'colombo-fort', name: 'Colombo Fort', center: [-1120, -950], radius: 520, kind: 'city', density: 0.85 },
  { id: 'pettah', name: 'Pettah', center: [-1080, -430], radius: 400, kind: 'city', density: 0.9 },
  { id: 'kollupitiya', name: 'Kollupitiya', center: [-1210, 140], radius: 460, kind: 'city', density: 0.8 },
  { id: 'borella', name: 'Borella', center: [-520, -60], radius: 520, kind: 'city', density: 0.72 },
  { id: 'rajagiriya', name: 'Rajagiriya', center: [340, 130], radius: 470, kind: 'suburb', density: 0.6 },
  { id: 'nugegoda', name: 'Nugegoda', center: [250, 1560], radius: 520, kind: 'suburb', density: 0.62 },
  { id: 'kelaniya', name: 'Kelaniya', center: [-720, -1760], radius: 500, kind: 'suburb', density: 0.5 },
  { id: 'negombo', name: 'Negombo', center: [-1290, -2760], radius: 420, kind: 'suburb', density: 0.48 },
  { id: 'kandy', name: 'Kandy', center: [2000, 700], radius: 600, kind: 'city', density: 0.68 },
  { id: 'peradeniya', name: 'Peradeniya', center: [1420, 620], radius: 360, kind: 'village', density: 0.4 },
  { id: 'nuwara-eliya', name: 'Nuwara Eliya', center: [2600, 2380], radius: 440, kind: 'village', density: 0.42 },
  { id: 'paddy-north', name: 'Makandura Paddy Fields', center: [820, -880], radius: 700, kind: 'paddy', density: 0.1 },
  { id: 'paddy-south', name: 'Kottawa Paddy Fields', center: [-260, 2300], radius: 700, kind: 'paddy', density: 0.1 },
  { id: 'industrial', name: 'Kelaniya Industrial Estate', center: [-200, -1800], radius: 520, kind: 'industrial', density: 0.5 },
  { id: 'galle-face', name: 'Galle Face Green', center: [-1330, 330], radius: 300, kind: 'park', density: 0.05 },
  { id: 'kandy-lake', name: 'Kandy Lake', center: [1975, 650], radius: 180, kind: 'park', density: 0.02 },
];

export const START_POINT = { x: -1145, z: -280 };

export interface LakeSpec {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rot: number;
}

export const LAKES: LakeSpec[] = [
  { x: -1080, z: -160, rx: 210, rz: 110, rot: 0.25 },
  { x: 1975, z: 650, rx: 110, rz: 80, rot: 0 },
  { x: 320, z: 2300, rx: 400, rz: 220, rot: -0.2 },
];

export const TIME_SCALE = 60;
