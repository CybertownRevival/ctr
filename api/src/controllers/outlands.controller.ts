import { Request, Response } from 'express';
import { Container } from 'typedi';

import { MemberService, OutlandsService } from '../services';

const MIN_PASSWORD_LENGTH = 4;
const MAX_PASSWORD_LENGTH = 64;

class OutlandsController {
  constructor(
    private memberService: MemberService,
    private outlandsService: OutlandsService,
  ) { }

  /** Returns the member id of the request, or answers with an error and returns null. */
  private memberId(request: Request, response: Response): number | null {
    try {
      const session = this.memberService.decodeMemberToken(<string>request.headers.apitoken);
      if (session && session.id) return session.id;
    } catch (error) {
      // answered below
    }
    response.status(401).json({ error: 'Invalid or missing token.' });
    return null;
  }

  private async staffOnly(request: Request, response: Response): Promise<boolean> {
    const id = this.memberId(request, response);
    if (id === null) return false;
    if (await this.outlandsService.isStaff(id)) return true;
    response.status(403).json({ error: 'Only Outlands staff can do this.' });
    return false;
  }

  /** Both scores, and what this member may do. */
  public async getStatus(request: Request, response: Response): Promise<void> {
    const id = this.memberId(request, response);
    if (id === null) return;
    response.status(200).json({
      free: await this.outlandsService.getScore('free'),
      match: await this.outlandsService.getScore('match'),
      matchOpen: await this.outlandsService.hasPasswords(),
      staff: await this.outlandsService.isStaff(id),
    });
  }

  public async resetScore(request: Request, response: Response): Promise<void> {
    if (!await this.staffOnly(request, response)) return;
    const { mode } = request.params;
    if (!OutlandsService.isMode(mode)) {
      response.status(400).json({ error: 'Unknown score.' });
      return;
    }
    await this.outlandsService.resetScore(mode);
    response.status(200).json({ status: 'success' });
  }

  public async setPasswords(request: Request, response: Response): Promise<void> {
    if (!await this.staffOnly(request, response)) return;
    const { red, blue } = request.body;
    const valid = [red, blue].every(password => typeof password === 'string'
      && password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH);
    if (!valid || red === blue) {
      response.status(400).json({
        error: `Use two different passwords of at least ${MIN_PASSWORD_LENGTH} characters.`,
      });
      return;
    }
    await this.outlandsService.setPasswords(red, blue);
    response.status(200).json({ status: 'success' });
  }

  /** Socket server only: may this member enter, and on which team? */
  public async enter(request: Request, response: Response): Promise<void> {
    if (!this.outlandsService.isGameServer(request.headers.gametoken)) {
      response.status(403).json({ error: 'Access denied.' });
      return;
    }
    const id = this.memberId(request, response);
    if (id === null) return;
    const { mode, team, password } = request.body;
    if (!OutlandsService.isMode(mode)) {
      response.status(400).json({ error: 'Unknown game.' });
      return;
    }
    if (team === 'gm') {
      if (await this.outlandsService.isStaff(id)) response.status(200).json({ team });
      else response.status(403).json({ error: 'Only Outlands staff can be Game Master.' });
      return;
    }
    if (mode === 'match') {
      const matchTeam = await this.outlandsService.getTeamByPassword(String(password || ''));
      if (matchTeam) response.status(200).json({ team: matchTeam });
      else response.status(403).json({ error: 'That match password is not right.' });
      return;
    }
    if (OutlandsService.isTeam(team)) response.status(200).json({ team });
    else response.status(400).json({ error: 'Choose a team.' });
  }

  /** Socket server only: adds a point after a beam-out. */
  public async addPoint(request: Request, response: Response): Promise<void> {
    if (!this.outlandsService.isGameServer(request.headers.gametoken)) {
      response.status(403).json({ error: 'Access denied.' });
      return;
    }
    const { mode, team } = request.body;
    if (!OutlandsService.isMode(mode) || !OutlandsService.isTeam(team)) {
      response.status(400).json({ error: 'Unknown game or team.' });
      return;
    }
    response.status(200).json(await this.outlandsService.addPoint(mode, team));
  }
}

const memberService = Container.get(MemberService);
const outlandsService = Container.get(OutlandsService);
export const outlandsController = new OutlandsController(memberService, outlandsService);
