import type { Lang } from './i18n';
import type {
  CompCategory, CourseCond, Discipline, EquipKind, GoalMetric, GoalPeriod, RunStatus, SessionType, SnowKind,
  Steepness, TechKey, Visibility, Water, WeatherKind,
} from './types';

type Pair = [string, string];
const pick = (lang: Lang, p: Pair | undefined, fallback = '') => (p ? (lang === 'pl' ? p[1] : p[0]) : fallback);

export const DISC: Record<Discipline, { short: string; name: Pair }> = {
  SL: { short: 'SL', name: ['Slalom', 'Slalom'] },
  GS: { short: 'GS', name: ['Giant slalom', 'Slalom gigant'] },
  SG: { short: 'SG', name: ['Super-G', 'Supergigant'] },
  DH: { short: 'DH', name: ['Downhill', 'Zjazd'] },
  PAR: { short: 'PAR', name: ['Parallel', 'Równoległy'] },
  AC: { short: 'AC', name: ['Alpine combined', 'Kombinacja alpejska'] },
  FREE: { short: 'Free', name: ['Free skiing', 'Jazda swobodna'] },
  DRILLS: { short: 'Drills', name: ['Technical drills', 'Ćwiczenia techniczne'] },
};
export const discName = (lang: Lang, d?: Discipline) => (d ? pick(lang, DISC[d]?.name, d) : '');
export const discShort = (lang: Lang, d?: Discipline) => (d ? (d === 'FREE' ? pick(lang, ['Free', 'Swob.']) : d === 'DRILLS' ? pick(lang, ['Drills', 'Ćwicz.']) : d) : '');

/** Calendar colour categories (the user's colour key). Colours were checked for colour-blind separation; every chip also carries a text label. */
export type ColorKey = 'SL' | 'GS' | 'SG' | 'DH' | 'FREE' | 'RACE' | 'DRILLS' | 'RECOVERY' | 'GYM' | 'PAR' | 'AC';
export const COLORS: Record<ColorKey, { dark: string; light: string; label: Pair }> = {
  SL: { dark: '#eb6263', light: '#ec4647', label: ['Slalom', 'Slalom'] },
  GS: { dark: '#338ced', light: '#257de0', label: ['Giant slalom', 'Slalom gigant'] },
  SG: { dark: '#e76624', light: '#f47230', label: ['Super-G', 'Supergigant'] },
  DH: { dark: '#9887ef', light: '#6a4ce2', label: ['Downhill', 'Zjazd'] },
  FREE: { dark: '#0aac23', light: '#008a17', label: ['Free skiing', 'Jazda swobodna'] },
  RACE: { dark: '#d28e05', light: '#e0a000', label: ['Race day', 'Dzień zawodów'] },
  DRILLS: { dark: '#e24d8b', light: '#ee7fac', label: ['Technical drills', 'Ćwiczenia techniczne'] },
  RECOVERY: { dark: '#8e8e93', light: '#8e8e93', label: ['Recovery day', 'Regeneracja'] },
  GYM: { dark: '#c2a91e', light: '#9c8600', label: ['Gym training', 'Siłownia'] },
  PAR: { dark: '#5ec8d8', light: '#0e8fa3', label: ['Parallel', 'Równoległy'] },
  AC: { dark: '#b8a1f0', light: '#7d5fd6', label: ['Alpine combined', 'Kombinacja'] },
};
export const colorLabel = (lang: Lang, k: ColorKey) => pick(lang, COLORS[k].label);

export const SESSION_TYPE: Record<SessionType, Pair> = {
  gates: ['Gate training', 'Trening w bramkach'],
  free: ['Free skiing', 'Jazda swobodna'],
  technical: ['Technical training', 'Trening techniczny'],
  race: ['Race', 'Zawody'],
  official: ['Official training', 'Trening oficjalny'],
  physical: ['Physical training', 'Trening fizyczny'],
  recovery: ['Recovery', 'Regeneracja'],
};
export const sessionTypeName = (lang: Lang, s?: SessionType) => pick(lang, s ? SESSION_TYPE[s] : undefined);

export const SNOW: Record<SnowKind, { name: Pair; desc: Pair }> = {
  ice: { name: ['Ice', 'Lód'], desc: ['Very hard, icy and slippery surface.', 'Bardzo twarda, lodowa i śliska nawierzchnia.'] },
  hard: { name: ['Hard packed', 'Twardy, ubity'], desc: ['Hard, frozen and stable racing surface.', 'Twarda, zmrożona i stabilna nawierzchnia wyścigowa.'] },
  compact: { name: ['Compact', 'Zbity'], desc: ['Well-prepared, firm and grippy snow.', 'Dobrze przygotowany, zwarty śnieg z dobrą przyczepnością.'] },
  soft: { name: ['Soft', 'Miękki'], desc: ['Soft, loose snow that develops ruts easily.', 'Miękki, luźny śnieg, w którym łatwo robią się koleiny.'] },
  wet: { name: ['Wet / slush', 'Mokry / rozmiękły'], desc: ['Heavy, wet and spring-like snow.', 'Ciężki, mokry, wiosenny śnieg.'] },
};
export const COURSE_COND: Record<CourseCond, Pair> = {
  smooth: ['Perfectly smooth', 'Idealnie gładka'],
  uneven: ['Slightly uneven', 'Lekko nierówna'],
  smallRuts: ['Small ruts', 'Małe koleiny'],
  deepRuts: ['Deep ruts', 'Głębokie koleiny'],
  damaged: ['Extremely damaged', 'Bardzo zniszczona'],
};
export const VISIBILITY: Record<Visibility, Pair> = {
  perfect: ['Perfect', 'Idealna'],
  good: ['Good', 'Dobra'],
  flat: ['Flat light', 'Płaskie światło'],
  foggy: ['Foggy', 'Mgła'],
  poor: ['Very poor', 'Bardzo słaba'],
};
export const WATER: Record<Water, Pair> = {
  injected: ['Water injected', 'Woda wstrzykiwana'],
  surface: ['Surface watered', 'Polewana powierzchnia'],
  none: ['No water preparation', 'Bez przygotowania wodą'],
  unknown: ['Unknown', 'Nie wiem'],
};
export const WEATHER: Record<WeatherKind, Pair> = {
  sunny: ['Sunny', 'Słonecznie'],
  partly: ['Partly cloudy', 'Częściowe zachmurzenie'],
  cloudy: ['Cloudy', 'Pochmurno'],
  snow: ['Snowing', 'Pada śnieg'],
  rain: ['Raining', 'Pada deszcz'],
  fog: ['Foggy', 'Mgła'],
  wind: ['Windy', 'Wietrznie'],
};
export const STEEP: Record<Steepness, Pair> = {
  veryFlat: ['Very flat', 'Bardzo płaski'],
  flat: ['Flat', 'Płaski'],
  moderate: ['Moderate', 'Umiarkowany'],
  steep: ['Steep', 'Stromy'],
  verySteep: ['Very steep', 'Bardzo stromy'],
  variable: ['Variable terrain', 'Zmienny teren'],
};
export const RUN_STATUS: Record<RunStatus, Pair> = {
  finished: ['Finished', 'Ukończony'],
  dnf: ['DNF', 'DNF'],
  dsq: ['DSQ', 'DSQ'],
  dns: ['DNS', 'DNS'],
  interrupted: ['Interrupted', 'Przerwany'],
  untimed: ['Untimed', 'Bez pomiaru'],
};
export const COMP_CAT: Record<CompCategory, Pair> = {
  FIS: ['FIS', 'FIS'],
  CIT: ['CIT (Citizen)', 'CIT (Citizen)'],
  NJR: ['NJR (National Junior Race)', 'NJR (krajowe juniorskie)'],
  NC: ['National Championships', 'Mistrzostwa kraju'],
  EC: ['Europa Cup', 'Puchar Europy'],
  WC: ['World Cup', 'Puchar Świata'],
  WJC: ['Junior World Championships', 'Mistrzostwa świata juniorów'],
  WSC: ['World Championships', 'Mistrzostwa świata'],
  OWG: ['Olympic Games', 'Igrzyska olimpijskie'],
  ICC: ['International Children Competition', 'Międzynarodowe zawody dzieci'],
  NAT: ['National competition', 'Zawody krajowe'],
  CLUB: ['Club competition', 'Zawody klubowe'],
  OTHER: ['Other', 'Inne'],
};
export const TECH: Record<TechKey, Pair> = {
  balance: ['Central balance', 'Centralna równowaga'],
  outsideSki: ['Outside ski pressure', 'Nacisk na zewnętrzną nartę'],
  upperBody: ['Upper body stability', 'Stabilność górnej części ciała'],
  shoulders: ['Shoulder position', 'Pozycja barków'],
  hands: ['Hand position', 'Pozycja rąk'],
  hips: ['Hip position', 'Pozycja bioder'],
  angulation: ['Angulation', 'Angulacja'],
  inclination: ['Inclination', 'Inklinacja'],
  edgeEngagement: ['Edge engagement', 'Zakładanie krawędzi'],
  edgeControl: ['Edge control', 'Kontrola krawędzi'],
  initiation: ['Turn initiation', 'Inicjacja skrętu'],
  completion: ['Turn completion', 'Zakończenie skrętu'],
  transition: ['Transition between turns', 'Przejście między skrętami'],
  line: ['Racing line', 'Linia przejazdu'],
  timing: ['Timing', 'Timing'],
  rhythm: ['Rhythm', 'Rytm'],
  dynamics: ['Dynamics', 'Dynamika'],
  stability: ['Stability', 'Stabilność'],
  polePlant: ['Pole planting', 'Podpór kijem'],
  tuck: ['Aerodynamic tuck', 'Pozycja zjazdowa'],
  start: ['Start technique', 'Technika startu'],
  confidence: ['Confidence', 'Pewność siebie'],
};
export const MISTAKE: Record<string, Pair> = {
  backseat: ['Backseat position', 'Odchylenie do tyłu'],
  latePressure: ['Late pressure', 'Spóźniony nacisk'],
  insideSki: ['Inside ski dominance', 'Dominacja wewnętrznej narty'],
  lowOutsidePressure: ['Insufficient outside ski pressure', 'Za mały nacisk na zewnętrzną nartę'],
  handsLow: ['Hands too low', 'Ręce za nisko'],
  handsBack: ['Hands too far back', 'Ręce za daleko z tyłu'],
  upperRotation: ['Upper body rotation', 'Rotacja tułowia'],
  hipRotation: ['Hip rotation', 'Rotacja bioder'],
  lateLine: ['Late line', 'Spóźniona linia'],
  tooDirect: ['Too direct line', 'Za prosta linia'],
  tooWide: ['Too wide line', 'Za szeroka linia'],
  earlyInitiation: ['Early turn initiation', 'Za wczesna inicjacja skrętu'],
  lateInitiation: ['Late turn initiation', 'Spóźniona inicjacja skrętu'],
  balanceLoss: ['Loss of balance', 'Utrata równowagi'],
  lowEdgeAngle: ['Insufficient edge angle', 'Za mały kąt zakrawędziowania'],
  skidding: ['Skidding', 'Ześlizg'],
  poorTransition: ['Poor transition', 'Słabe przejście'],
  lowDynamics: ['Insufficient dynamics', 'Za mała dynamika'],
  poorTuck: ['Poor tuck position', 'Słaba pozycja zjazdowa'],
  braking: ['Excessive braking', 'Nadmierne hamowanie'],
};
export const STRENGTH: Record<string, Pair> = {
  goodBalance: ['Good balance', 'Dobra równowaga'],
  strongOutsideSki: ['Strong outside ski', 'Mocna zewnętrzna narta'],
  quietUpperBody: ['Quiet upper body', 'Spokojna górna część ciała'],
  earlyEdge: ['Early edge', 'Wczesna krawędź'],
  cleanLine: ['Clean line', 'Czysta linia'],
  goodRhythm: ['Good rhythm', 'Dobry rytm'],
  goodDynamics: ['Good dynamics', 'Dobra dynamika'],
  fastStart: ['Fast start', 'Szybki start'],
  goodTuck: ['Good tuck', 'Dobra pozycja zjazdowa'],
  confident: ['Confident skiing', 'Pewna jazda'],
};
/** Built-in tags have a key in the maps above; custom tags are stored as their own text. */
export const mistakeName = (lang: Lang, k: string) => pick(lang, MISTAKE[k], k);
export const strengthName = (lang: Lang, k: string) => pick(lang, STRENGTH[k], k);

export const EQUIP: Record<EquipKind, Pair> = {
  skis: ['Skis', 'Narty'],
  boots: ['Ski boots', 'Buty narciarskie'],
  poles: ['Poles', 'Kijki'],
  helmet: ['Helmet', 'Kask'],
  goggles: ['Goggles', 'Gogle'],
  suit: ['Racing suit', 'Kombinezon'],
  protection: ['Protective equipment', 'Ochraniacze'],
  other: ['Other', 'Inne'],
};
export const GOAL_PERIOD: Record<GoalPeriod, Pair> = {
  daily: ['Daily', 'Dzienny'],
  weekly: ['Weekly', 'Tygodniowy'],
  monthly: ['Monthly', 'Miesięczny'],
  season: ['Season', 'Sezonowy'],
  technical: ['Technical', 'Techniczny'],
  competition: ['Competition', 'Startowy'],
  fis: ['FIS points', 'Punkty FIS'],
};
export const GOAL_METRIC: Record<GoalMetric, Pair> = {
  manual: ['I update it myself', 'Aktualizuję ręcznie'],
  daysOnSnow: ['Days on snow', 'Dni na śniegu'],
  sessions: ['Training sessions', 'Treningi'],
  runs: ['Runs', 'Przejazdy'],
  gates: ['Gates completed', 'Przejechane bramki'],
  videos: ['Videos uploaded', 'Wgrane filmy'],
  races: ['Races', 'Starty'],
  dnfPct: ['DNF percentage (at most)', 'Procent DNF (maksymalnie)'],
  fisPoints: ['FIS points (at most)', 'Punkty FIS (maksymalnie)'],
  tech: ['Technical rating (average)', 'Ocena techniczna (średnia)'],
};

export const label = (lang: Lang, p?: Pair) => pick(lang, p);
