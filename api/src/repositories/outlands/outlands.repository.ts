import { Service } from 'typedi';

import { Db } from '../../db/db.class';
import { OutlandsMatch, OutlandsMode, OutlandsTeam } from '../../types/models';

/** Repository for the Outlands scores and match passwords. */
@Service()
export class OutlandsRepository {

  constructor(private db: Db) { }

  public async find(mode: OutlandsMode): Promise<OutlandsMatch> {
    const [match] = await this.db.outlandsMatch.where({ mode });
    return match;
  }

  public async addPoint(mode: OutlandsMode, team: OutlandsTeam): Promise<void> {
    await this.db.outlandsMatch.where({ mode }).increment(`${team}_score`, 1);
  }

  public async resetScore(mode: OutlandsMode): Promise<void> {
    await this.db.outlandsMatch.where({ mode }).update({ red_score: 0, blue_score: 0 });
  }

  /** Stores already hashed passwords for the private match. */
  public async setPasswords(red: string, blue: string): Promise<void> {
    await this.db.outlandsMatch
      .where({ mode: 'match' })
      .update({ red_password: red, blue_password: blue });
  }
}
