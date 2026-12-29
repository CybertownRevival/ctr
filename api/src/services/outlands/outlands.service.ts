import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { Service } from 'typedi';

import { OutlandsRepository, PlaceRepository } from '../../repositories';
import { OutlandsMode, OutlandsTeam } from '../../types/models';
import { PlaceService } from '../place/place.service';

const SALT_ROUNDS = 10;

/** Service for the Outlands game: scores, private match passwords and staff rights */
@Service()
export class OutlandsService {
  constructor(
    private outlandsRepository: OutlandsRepository,
    private placeRepository: PlaceRepository,
    private placeService: PlaceService,
  ) { }

  public static isMode(mode: unknown): mode is OutlandsMode {
    return mode === 'free' || mode === 'match';
  }

  public static isTeam(team: unknown): team is OutlandsTeam {
    return team === 'red' || team === 'blue';
  }

  public async getScore(mode: OutlandsMode): Promise<{ red: number, blue: number }> {
    const match = await this.outlandsRepository.find(mode);
    return { red: match.red_score, blue: match.blue_score };
  }

  public async addPoint(mode: OutlandsMode, team: OutlandsTeam):
    Promise<{ red: number, blue: number }> {
    await this.outlandsRepository.addPoint(mode, team);
    return this.getScore(mode);
  }

  public async resetScore(mode: OutlandsMode): Promise<void> {
    await this.outlandsRepository.resetScore(mode);
  }

  /** Outlands Chief, Outlands Deputy, Places Chief and admins. */
  public async isStaff(memberId: number): Promise<boolean> {
    const place = await this.placeRepository.findBySlug('outlands');
    return this.placeService.canAdmin('outlands', place.id, memberId);
  }

  public async hasPasswords(): Promise<boolean> {
    const match = await this.outlandsRepository.find('match');
    return Boolean(match.red_password && match.blue_password);
  }

  public async setPasswords(red: string, blue: string): Promise<void> {
    await this.outlandsRepository.setPasswords(
      await bcrypt.hash(red, SALT_ROUNDS),
      await bcrypt.hash(blue, SALT_ROUNDS),
    );
  }

  /** Finds which team a private match password belongs to, if any. */
  public async getTeamByPassword(password: string): Promise<OutlandsTeam | null> {
    const match = await this.outlandsRepository.find('match');
    for (const team of ['red', 'blue'] as OutlandsTeam[]) {
      const hash = match[`${team}_password` as const];
      if (hash && await bcrypt.compare(password, hash)) return team;
    }
    return null;
  }

  /** Checks a request really comes from the socket server, which shares the JWT secret. */
  public isGameServer(token: unknown): boolean {
    try {
      const data = jwt.verify(String(token), process.env.JWT_SECRET) as jwt.JwtPayload;
      return data.service === 'outlands';
    } catch (error) {
      return false;
    }
  }
}
