/**
 * Referee for the Outlands game. Players' browsers only say what they fired at. This module
 * decides who is beamed out, keeps the stink clouds, and reports points to the API.
 */
const RANGE = 110; // weapons reach 100 meters, plus some for movement in flight
const CLOUD_RADIUS = 10;
const CLOUD_TIME = 10000;
const OUT_TIME = 6000; // beamed up, then back at the base
const PROTECTED_TIME = 10000;
const TURRET_TIME = 10000;
const BOOT_TIME = 15000;
const SCORE_DELAY = 1500;
// Slightly under the reload times in outlands.wrl, to allow for uneven network timing
const RELOAD = { BeamerEvent: 80, RepulsorEvent: 1800, AapdEvent: 2700 };
const TEAM_NUMBER = { red: 1, blue: 2, gm: 3 };
const AVATAR_PATH = "/assets/worlds/ne_game/vrml/avatars/";

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const isPoint = (point) => Array.isArray(point) && point.length === 3
  && point.every(Number.isFinite);

/**
 * @param io socket.io server
 * @param users Map of socket to user, shared with server.js
 * @param api { enter(token, request), addPoint(mode, team) }, both returning promises
 */
module.exports = function createOutlands(io, users, api, now = Date.now) {
  const clouds = new Set();
  const turrets = new Map();
  const booted = new Map();

  const roomName = (mode) => `outlands:${mode}`;

  function players(room) {
    return Array.from(users.entries())
      .filter(([, user]) => user.game && user.room === room)
      .map(([socket, user]) => ({ socket, user }));
  }

  /** Asks the API whether the player may enter. The answer is used by the next JOIN. */
  async function enter(socket, request, reply) {
    if (typeof reply !== "function") return;
    const user = users.get(socket);
    const { token, placeId, mode, team, body, password } = request || {};
    try {
      const result = await api.enter(token, { mode, team, password });
      const until = booted.get(result.username) || 0;
      if (until > now()) {
        reply({ error: "A Game Master removed you. You can return in a few seconds." });
        return;
      }
      const figure = body === "f" ? "f" : "m";
      const name = result.team === "gm" ? "gm" : `${result.team}${figure}`;
      user.pendingGame = {
        placeId,
        mode,
        team: result.team,
        avatar: { url: `${AVATAR_PATH}outlands_${name}.wrl` },
      };
      reply({
        mode,
        team: result.team,
        teamNumber: TEAM_NUMBER[result.team],
        avatarURL: user.pendingGame.avatar.url,
      });
    } catch (error) {
      reply({ error: error.message || "Outlands is not available right now." });
    }
  }

  /** Called on JOIN. Returns the game room and avatar when the player was let in. */
  function join(socket, placeId) {
    const user = users.get(socket);
    const pending = user.pendingGame;
    user.pendingGame = null;
    user.game = null;
    if (!pending || String(pending.placeId) !== String(placeId)) return null;
    user.game = {
      mode: pending.mode,
      team: pending.team,
      outUntil: 0,
      protectedUntil: now() + PROTECTED_TIME,
      fired: {},
    };
    return { room: roomName(pending.mode), avatar: pending.avatar };
  }

  function leave(socket) {
    const user = users.get(socket);
    if (!user || !user.game) return;
    for (const [key, turret] of turrets) {
      if (turret.socket === socket) turrets.delete(key);
    }
    user.game = null;
  }

  function canBeHit(game) {
    return game.team !== "gm" && game.outUntil <= now() && game.protectedUntil <= now();
  }

  function beamOut(target, shooterTeam) {
    const { socket, user } = target;
    const { mode } = user.game;
    const room = user.room;
    user.game.outUntil = now() + OUT_TIME;
    user.game.protectedUntil = user.game.outUntil + PROTECTED_TIME;
    socket.emit("SE", {
      name: "BeamerEvent",
      type: "string",
      value: `${TEAM_NUMBER[shooterTeam]}${user.username}`,
    });
    return api.addPoint(mode, shooterTeam)
      .then(score => {
        setTimeout(() => io.to(room).emit("OUTLANDS:SCORE", score), SCORE_DELAY);
      })
      .catch(error => console.error("Outlands point was not saved:", error.message));
  }

  function boot(target) {
    booted.set(target.user.username, now() + BOOT_TIME);
    leave(target.socket);
    target.socket.leave(target.user.room);
    io.to(target.user.room).emit("AV:del", {
      id: target.socket.id,
      username: target.user.username,
    });
    target.user.room = null;
    target.socket.emit("OUTLANDS:BOOTED", { seconds: BOOT_TIME / 1000 });
  }

  function beamer(shooter, value) {
    const name = String(value).substring(1);
    const target = players(shooter.room).find(player => player.user.username === name);
    if (!target || target.user === shooter) return;
    if (distance(shooter.pos, target.user.pos) > RANGE) return;
    if (shooter.game.team === "gm") {
      if (target.user.game.team !== "gm") boot(target);
      return;
    }
    if (target.user.game.team === shooter.game.team || !canBeHit(target.user.game)) return;
    beamOut(target, shooter.game.team);
  }

  function stinkBomb(shooter, value) {
    const point = [value.x, value.y, value.z];
    if (!isPoint(point) || distance(shooter.pos, point) > RANGE) return;
    io.to(shooter.room).emit("SE", {
      name: "AapdEvent",
      type: "rotation",
      value: { x: value.x, y: value.y, z: value.z, angle: TEAM_NUMBER[shooter.game.team] },
    });
    // A Game Master's cloud is only for show, so it never changes a score.
    if (shooter.game.team === "gm") return;
    clouds.add({
      point,
      room: shooter.room,
      team: shooter.game.team,
      until: now() + CLOUD_TIME,
    });
    checkClouds();
  }

  /** Beams out opponents who are in, or walk into, a cloud. Runs a few times a second. */
  function checkClouds() {
    for (const cloud of clouds) {
      if (cloud.until <= now()) {
        clouds.delete(cloud);
        continue;
      }
      players(cloud.room).forEach(player => {
        const { game, pos } = player.user;
        if (game.team !== cloud.team && canBeHit(game)
          && distance(pos, cloud.point) <= CLOUD_RADIUS) {
          beamOut(player, cloud.team);
        }
      });
    }
  }

  /** One player per turret. A turret is free again when it has not moved for a while. */
  function turret(socket, user, msg) {
    const lock = /^turretlock_(\d)$/.exec(msg.name);
    const motion = /^turretMotion(\d)$/.exec(msg.name);
    const key = `${user.room}:${(lock || motion)[1]}`;
    const owner = turrets.get(key);
    const taken = owner && owner.socket !== socket && owner.until > now();
    if (taken || (motion && (!owner || owner.socket !== socket))) return;
    turrets.set(key, { socket, until: now() + TURRET_TIME });
    io.to(user.room).emit("SE", {
      name: msg.name,
      type: lock ? "string" : "rotation",
      value: lock ? user.username : msg.value,
    });
  }

  /** Handles a shared event. Returns false when it is not from an Outlands player. */
  function sharedEvent(socket, msg) {
    const user = users.get(socket);
    if (!user || !user.game) return false;
    if (!msg || typeof msg.name !== "string") return true;
    if (/^turret(lock_|Motion)\d$/.test(msg.name)) {
      if (user.game.outUntil <= now()) turret(socket, user, msg);
      return true;
    }
    if (msg.name === "BeamOutEvent") {
      // Only the light column at a spot where the referee did beam someone out
      if (user.game.outUntil > now()) io.to(user.room).emit("SE", msg);
      return true;
    }
    if (!RELOAD[msg.name] || msg.value === null || msg.value === undefined) return true;
    if (user.game.outUntil > now()) return true;
    if (now() - (user.game.fired[msg.name] || 0) < RELOAD[msg.name]) return true;
    user.game.fired[msg.name] = now();
    if (msg.name === "BeamerEvent") beamer(user, msg.value);
    if (msg.name === "AapdEvent") stinkBomb(user, msg.value);
    if (msg.name === "RepulsorEvent") io.to(user.room).emit("SE", msg);
    return true;
  }

  return { enter, join, leave, sharedEvent, checkClouds, clouds };
};
