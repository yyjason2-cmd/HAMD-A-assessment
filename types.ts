export interface HamdItemResult {
  id: number;
  name?: string;
  score: number;
  reason: string;
}

export interface AssessmentReport {
  totalScore: number;
  severity: string;
  summary: string;
  items: HamdItemResult[];
}

export enum AppState {
  INTRO = 'INTRO',
  ASSESSMENT = 'ASSESSMENT',
  REPORT = 'REPORT',
}
