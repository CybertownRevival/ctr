import { Model } from './model';

export type OutlandsMode = 'free' | 'match';
export type OutlandsTeam = 'red' | 'blue';

/** Running score of an Outlands arena, and the team passwords of the private match */
export interface OutlandsMatch extends Model {
  mode: OutlandsMode;
  red_score: number;
  blue_score: number;
  red_password: string | null;
  blue_password: string | null;
}
