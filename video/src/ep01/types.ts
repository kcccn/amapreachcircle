export type LonLat = [number, number];

export type Origin = {
  id: string;
  name: string;
  group: string;
  wgs: LonLat;
  bbox_wgs: [number, number, number, number];
  areas_24: number[][];
  to_landmarks: Record<string, (number | null)[]>;
  area_0300_60m: number;
  area_1800_60m: number;
  shrink_pct_1800: number;
};

export type BeijingManifest = {
  city: string;
  city_name: string;
  grid_size: number;
  hours: number;
  diurnal_delay: number[];
  engine: string;
  citation: string;
  city_id: string;
  report_quarter: string;
  validation_mape: number;
  validation_note: string;
  default_origin: string;
  center: LonLat;
  zoom: number;
  origins: Origin[];
};

export type Word = { word: string; startTime: number; endTime: number };
export type VoiceSegment = { text: string; words: Word[] };
export type VoiceSection = {
  id: string;
  title: string;
  file: string;
  duration_sec: number;
  text: string;
  segments: VoiceSegment[];
};
export type VoiceManifest = {
  speaker: string;
  speed: number;
  model_id: string;
  sections: VoiceSection[];
};
