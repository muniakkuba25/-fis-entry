// Core data types for RaceDiary. Every stored record has id, createdAt, updatedAt (ms epoch).

export type Discipline = 'SL' | 'GS' | 'SG' | 'DH' | 'PAR' | 'AC' | 'FREE' | 'DRILLS';
export const DISCIPLINES: Discipline[] = ['SL', 'GS', 'SG', 'DH', 'PAR', 'AC', 'FREE', 'DRILLS'];
export const RACE_DISCIPLINES: Discipline[] = ['SL', 'GS', 'SG', 'DH', 'PAR', 'AC'];

export type ActivityKind = 'training' | 'competition';
export type SessionType = 'gates' | 'free' | 'technical' | 'race' | 'official' | 'physical' | 'recovery';
export const SESSION_TYPES: SessionType[] = ['gates', 'free', 'technical', 'race', 'official', 'physical', 'recovery'];

export type SnowKind = 'ice' | 'hard' | 'compact' | 'soft' | 'wet';
export const SNOW_KINDS: SnowKind[] = ['ice', 'hard', 'compact', 'soft', 'wet'];
export type CourseCond = 'smooth' | 'uneven' | 'smallRuts' | 'deepRuts' | 'damaged';
export const COURSE_CONDS: CourseCond[] = ['smooth', 'uneven', 'smallRuts', 'deepRuts', 'damaged'];
export type Visibility = 'perfect' | 'good' | 'flat' | 'foggy' | 'poor';
export const VISIBILITIES: Visibility[] = ['perfect', 'good', 'flat', 'foggy', 'poor'];
export type Water = 'injected' | 'surface' | 'none' | 'unknown';
export const WATERS: Water[] = ['injected', 'surface', 'none', 'unknown'];
export type WeatherKind = 'sunny' | 'partly' | 'cloudy' | 'snow' | 'rain' | 'fog' | 'wind';
export const WEATHER_KINDS: WeatherKind[] = ['sunny', 'partly', 'cloudy', 'snow', 'rain', 'fog', 'wind'];
export type Steepness = 'veryFlat' | 'flat' | 'moderate' | 'steep' | 'verySteep' | 'variable';
export const STEEPNESS: Steepness[] = ['veryFlat', 'flat', 'moderate', 'steep', 'verySteep', 'variable'];
export type RunStatus = 'finished' | 'dnf' | 'dsq' | 'dns' | 'interrupted' | 'untimed';
export const RUN_STATUSES: RunStatus[] = ['finished', 'dnf', 'dsq', 'interrupted', 'untimed'];
export const RACE_STATUSES: RunStatus[] = ['finished', 'dnf', 'dns', 'dsq'];

export type CompCategory = 'FIS' | 'CIT' | 'NJR' | 'NC' | 'EC' | 'WC' | 'WJC' | 'WSC' | 'OWG' | 'ICC' | 'NAT' | 'CLUB' | 'OTHER';
export const COMP_CATEGORIES: CompCategory[] = ['FIS', 'CIT', 'NJR', 'NC', 'EC', 'WC', 'WJC', 'WSC', 'OWG', 'ICC', 'NAT', 'CLUB', 'OTHER'];

export const TECH_KEYS = [
  'balance', 'outsideSki', 'upperBody', 'shoulders', 'hands', 'hips', 'angulation', 'inclination',
  'edgeEngagement', 'edgeControl', 'initiation', 'completion', 'transition', 'line', 'timing', 'rhythm',
  'dynamics', 'stability', 'polePlant', 'tuck', 'start', 'confidence',
] as const;
export type TechKey = (typeof TECH_KEYS)[number];
// Which technical categories matter most per discipline (all can be rated anywhere).
export const TECH_BY_DISC: Partial<Record<Discipline, TechKey[]>> = {
  SL: ['balance', 'outsideSki', 'upperBody', 'hands', 'hips', 'angulation', 'edgeEngagement', 'initiation', 'transition', 'line', 'timing', 'rhythm', 'polePlant', 'start'],
  GS: ['balance', 'outsideSki', 'upperBody', 'shoulders', 'hips', 'angulation', 'inclination', 'edgeEngagement', 'edgeControl', 'initiation', 'completion', 'transition', 'line', 'timing', 'dynamics', 'start'],
  SG: ['balance', 'outsideSki', 'upperBody', 'inclination', 'edgeControl', 'line', 'timing', 'stability', 'tuck', 'confidence', 'start'],
  DH: ['balance', 'upperBody', 'edgeControl', 'line', 'stability', 'tuck', 'confidence', 'start'],
};

export const MISTAKE_TAGS = [
  'backseat', 'latePressure', 'insideSki', 'lowOutsidePressure', 'handsLow', 'handsBack', 'upperRotation',
  'hipRotation', 'lateLine', 'tooDirect', 'tooWide', 'earlyInitiation', 'lateInitiation', 'balanceLoss',
  'lowEdgeAngle', 'skidding', 'poorTransition', 'lowDynamics', 'poorTuck', 'braking',
] as const;
export const STRENGTH_TAGS = [
  'goodBalance', 'strongOutsideSki', 'quietUpperBody', 'earlyEdge', 'cleanLine', 'goodRhythm',
  'goodDynamics', 'fastStart', 'goodTuck', 'confident',
] as const;

export interface Stamp { createdAt: number; updatedAt: number; demo?: boolean }

export interface Place extends Stamp {
  id: string;
  name: string;
  country?: string;
  cc?: string; // ISO 3166-1 alpha-2
  region?: string;
  lat?: number;
  lon?: number;
  elevation?: number; // elevation of the point (m)
  baseElev?: number;
  topElev?: number;
  source: 'fis' | 'geocoder' | 'manual' | 'map';
  favorite?: boolean;
  slopes?: string[];
  pistes?: { name: string; difficulty?: string }[];
  lifts?: number;
  photoUrl?: string;
  photoCredit?: string;
  summary?: string;
  wikiUrl?: string;
}
export type PlaceSnap = Pick<Place, 'id' | 'name' | 'country' | 'cc' | 'region' | 'lat' | 'lon' | 'elevation'>;

export type WeatherField = 'temp' | 'feels' | 'wind' | 'windDir' | 'gusts' | 'humidity' | 'cloud' | 'snowfall' | 'rain' | 'freezing';
export interface WeatherData {
  source: 'open-meteo' | 'manual';
  api?: 'forecast' | 'archive';
  fetchedAt?: number;
  lat?: number;
  lon?: number;
  elevation?: number;
  timezone?: string;
  from?: string; // local ISO hour used
  to?: string;
  values: Partial<Record<WeatherField, number>>;
  tempMin?: number;
  tempMax?: number;
  code?: number;
  sunrise?: string;
  sunset?: string;
  manual?: Partial<Record<WeatherField, number>>; // user corrections, shown as reported values
  unavailable?: WeatherField[];
}

export interface CourseInfo {
  gates?: number;
  turningGates?: number;
  gateDistance?: number;
  offset?: number;
  startElev?: number;
  finishElev?: number;
  verticalDrop?: number;
  length?: number;
  runsPlanned?: number;
  durationMin?: number;
  setter?: string;
  timing?: string;
  courseId?: string;
}

export interface Journal {
  wentWell?: string;
  notWell?: string;
  coachSaid?: string;
  biggestMistake?: string;
  improve?: string;
  focusTomorrow?: string;
  bestRun?: string;
  learned?: string;
}

export interface PostRace {
  satisfaction?: number;
  nervous?: number;
  followedPlan?: 'yes' | 'partly' | 'no';
  wentWell?: string;
  lostTime?: string;
  improve?: string;
  coachSaid?: string;
}

export interface CompetitionData {
  category: CompCategory;
  fisCat?: string; // category code as written in the FIS calendar (e.g. ENL, NJC)
  name?: string;
  codex?: string;
  bib?: number;
  startPos?: number;
  competitors?: number;
  runsCount?: number; // 1 for speed events, 2 for SL/GS, 3+ for other formats
  winnerTime?: number; // seconds (total)
  total?: number;
  finalPos?: number;
  behindWinner?: number;
  status?: RunStatus; // overall FIN/DNF/DNS/DSQ
  racePoints?: number;
  penalty?: number;
  fisPoints?: number;
  pointsBefore?: number; // athlete's FIS list points before the race
  posChange?: number; // positions gained (+) or lost (-) in the last run
  post: PostRace;
}

export interface AiNote { text: string; at: number; model: string; kind: 'summary' | 'video' | 'answer' }

export interface Session extends Stamp {
  id: string;
  kind: ActivityKind;
  date: string; // YYYY-MM-DD (local date of the session)
  start?: string; // HH:MM
  end?: string;
  placeId?: string;
  place?: PlaceSnap;
  slope?: string;
  coach?: string;
  group?: string;
  discipline: Discipline;
  objective?: string;
  sessionType: SessionType;
  course: CourseInfo;
  steepness?: Steepness;
  snow: { start: SnowKind[]; end: SnowKind[] };
  courseCond?: CourseCond;
  visibility?: Visibility;
  water?: Water;
  weatherKinds: WeatherKind[];
  difficulty?: number;
  grip?: number;
  weather?: WeatherData;
  equipmentIds: string[];
  journal: Journal;
  voiceNoteIds: string[];
  tech: Partial<Record<TechKey, number>>;
  mistakes: string[];
  strengths: string[];
  rating?: number; // athlete's overall rating 1-10
  coachFeedback?: string;
  goalsNext?: string;
  comp?: CompetitionData;
  ai?: AiNote[];
  favorite?: boolean;
}

export interface Run extends Stamp {
  id: string;
  sessionId: string;
  n: number;
  label?: string;
  videoIds: string[];
  recordedAt?: number;
  time?: number; // official or manually entered run time (s)
  splits: number[];
  status: RunStatus;
  athleteRating?: number;
  coachRating?: number;
  notes?: string;
  coachFeedback?: string;
  mistakes: string[];
  strengths: string[];
  equipmentIds: string[];
  favorite?: boolean;
  gates?: number; // overrides the session's gate count
  // competition runs
  pos?: number;
  startPos?: number;
  behind?: number;
}

export interface Video extends Stamp {
  id: string;
  sessionId?: string;
  runId?: string;
  angle?: string;
  name: string;
  fileName: string;
  size: number;
  type: string;
  duration?: number;
  width?: number;
  height?: number;
  rotation?: number;
  fps?: number;
  codec?: string;
  recordedAt?: number; // ms epoch
  recordedLocal?: string; // local date-time as recorded (YYYY-MM-DDTHH:MM:SS)
  tzOffsetMin?: number;
  dateSource?: 'metadata' | 'file' | 'manual';
  gps?: { lat: number; lon: number; alt?: number };
  fingerprint: string;
  favorite?: boolean;
  tags: string[];
  hasBlob: boolean;
  cloud?: { path: string; state: 'queued' | 'uploading' | 'paused' | 'done' | 'error'; progress?: number; error?: string; uploadedAt?: number };
  ai?: AiNote[];
  viewRotation?: number; // user rotation in the player (degrees, clockwise)
  crop?: { x: number; y: number; w: number; h: number }; // normalised view crop
  reference?: boolean; // a reference video (e.g. another athlete) for comparisons
  converted?: boolean; // converted to MP4 (H.264) on this device; the original file is kept as 'orig:<id>'
  smallerCopy?: boolean; // made smaller to fit the cloud's largest file; the full-quality original stays on the device that made it
}

export interface Shape {
  type: 'line' | 'free' | 'arrow' | 'circle' | 'rect' | 'angle' | 'vline' | 'hline';
  pts: [number, number][]; // normalized 0..1 coordinates in the video frame
  color: string;
  width: number;
}
export interface Annotation extends Stamp {
  id: string;
  videoId: string;
  t: number; // seconds
  dur: number; // how long a drawing stays on screen while playing
  kind: 'drawing' | 'bookmark' | 'comment';
  shapes?: Shape[];
  text?: string;
  author: 'athlete' | 'coach' | 'ai';
  authorName?: string; // set when a coach wrote it from their own account
  coachId?: string;
}

/** Something a coach added to the athlete's diary from the coach's own account. */
export interface CoachNote extends Stamp {
  id: string;
  coachId: string;
  coachName: string;
  kind: 'comment' | 'rating' | 'goal' | 'plan';
  sessionId?: string;
  runId?: string;
  videoId?: string;
  text?: string;
  rating?: number; // 1-10
  goal?: { title: string; period: GoalPeriod; deadline?: string; discipline?: Discipline };
  plan?: { date: string; title: string };
}

export interface Comparison extends Stamp {
  id: string;
  name: string;
  a: string;
  b: string;
  offset: number; // seconds: B time = A time + offset
  mode: 'side' | 'stack' | 'overlay';
  opacity: number;
  shapesA?: Shape[];
  shapesB?: Shape[];
  note?: string;
}

export type EquipKind = 'skis' | 'boots' | 'poles' | 'helmet' | 'goggles' | 'suit' | 'protection' | 'other';
export const EQUIP_KINDS: EquipKind[] = ['skis', 'boots', 'poles', 'helmet', 'goggles', 'suit', 'protection', 'other'];
export interface Equipment extends Stamp {
  id: string;
  kind: EquipKind;
  brand: string;
  model: string;
  discipline?: Discipline;
  length?: number;
  radius?: number;
  serial?: string;
  skiNo?: string;
  photoId?: string;
  purchaseDate?: string;
  binding?: string;
  structure?: string;
  sideEdge?: number;
  baseEdge?: number;
  notes?: string;
  retired?: boolean;
}
export interface Service extends Stamp {
  id: string;
  equipmentId: string;
  date: string;
  wax?: string;
  edges?: boolean;
  grind?: boolean;
  structure?: string;
  repairs?: string;
  technician?: string;
  notes?: string;
}

export interface Wellness extends Stamp {
  id: string; // = date
  date: string;
  sleepH?: number;
  sleepQ?: number;
  energy?: number;
  motivation?: number;
  mental?: number;
  stress?: number;
  legFatigue?: number;
  soreness?: number;
  fatigue?: number;
  rhr?: number;
  hrv?: number;
  weight?: number;
  rpe?: number;
  pain?: number;
  painNotes?: string;
  injury?: string;
  recovery: string[];
}

export type GoalPeriod = 'daily' | 'weekly' | 'monthly' | 'season' | 'technical' | 'competition' | 'fis';
export const GOAL_PERIODS: GoalPeriod[] = ['daily', 'weekly', 'monthly', 'season', 'technical', 'competition', 'fis'];
export type GoalMetric = 'manual' | 'daysOnSnow' | 'sessions' | 'runs' | 'gates' | 'videos' | 'dnfPct' | 'fisPoints' | 'tech' | 'races';
export const GOAL_METRICS: GoalMetric[] = ['manual', 'daysOnSnow', 'sessions', 'runs', 'gates', 'videos', 'races', 'dnfPct', 'fisPoints', 'tech'];
export interface Goal extends Stamp {
  id: string;
  period: GoalPeriod;
  title: string;
  metric: GoalMetric;
  target?: number;
  discipline?: Discipline;
  techKey?: TechKey;
  start?: string; // YYYY-MM-DD the counting starts
  deadline?: string;
  manual?: number;
  done?: boolean;
  doneAt?: number;
  assignedBy?: string;
}

export interface Template extends Stamp { id: string; name: string; data: Partial<Session> }
export interface Collection extends Stamp { id: string; name: string; videoIds: string[] }
export interface CustomTag extends Stamp { id: string; name: string; kind: 'mistake' | 'strength' | 'video' }
export interface FisListPoint extends Stamp { id: string; date: string; discipline: Discipline; points: number; note?: string }

export interface Profile extends Stamp {
  id: 'me';
  name: string;
  nationality?: string;
  cc?: string;
  sport: string;
  season: string; // e.g. 2026/2027
  disciplines: Discipline[];
  photoId?: string;
  club?: string;
  birthYear?: number;
  fisCode?: string;
  role: 'athlete' | 'coach';
}

export interface BlobRec { id: string; blob: Blob; kind: 'video' | 'thumb' | 'photo' | 'voice' | 'frame'; createdAt: number }
export interface Frame extends Stamp { id: string; videoId: string; t: number; name: string }
export interface Outbox { seq?: number; table: string; key: string; op: 'put' | 'delete'; at: number }
export interface Conflict { id: string; table: string; key: string; local: unknown; remote: unknown; at: number; kept?: 'local' | 'remote' }
export interface Kv { key: string; value: unknown }
