/** What the socket server answers when a player is let into Outlands */
export interface OutlandsPass {
  mode: "free" | "match";
  team: "red" | "blue" | "gm";
  teamNumber: number;
  avatarURL: string;
}

const LOOK_SPEED = 0.005;
const DEFAULT_GRAVITY = 40;
// The cannon's own barrel surrounds the player, so shots start beyond it
const TURRET_MUZZLE = 8;
// Effects that shots pass through
const EFFECTS = ["we_obj", "beam_trans", "aapd_trans"];

const isTyping = (target: any): boolean =>
  target && (/^(input|textarea|select)$/i.test(target.tagName) || target.isContentEditable);

/**
 * Connects the page to the game script in outlands.wrl, through `browser.bxxGame`.
 * Must be called before the world is loaded, because the script reads it while starting.
 * @param browser X_ITE browser
 * @param element element holding the 3D view
 * @param pass answer from the socket server
 * @param username name of this player
 * @param getUsers returns the other players, by socket id
 * @returns function that ends the game and removes all listeners
 */
export function startOutlands(
  browser: any,
  element: HTMLElement,
  pass: OutlandsPass,
  username: string,
  getUsers: () => any,
): () => void {
  const game: any = {
    avatarURL: pass.avatarURL,
    avatarName: username,
    team: pass.teamNumber,
    panning: false,
    onKey: null,
    onLook: null,
    showScore: null,
    minRange: () => game.onLook ? TURRET_MUZZLE : 0,
    avatars: () => (Object.values(getUsers()) as any[])
      .filter(user => user.inline && user.username)
      .map(user => ({ nickname: user.username, node: user.inline.getValue() })),
    ignore: () => EFFECTS.map(name => browser.currentScene.getNamedNode(name).getValue()),
  };
  browser.bxxGame = game;

  const onKey = (event: KeyboardEvent) => {
    if (!game.onKey || isTyping(event.target)) return;
    // The arrow keys only walk while the 3D view has focus
    const surface = element.querySelector("[tabindex]") as HTMLElement;
    if (surface && !element.contains(document.activeElement)) surface.focus();
    game.onKey({
      type: event.type,
      keyCode: event.keyCode,
      shiftKey: event.shiftKey ? 1 : 0,
      ctrlKey: event.ctrlKey ? 1 : 0,
    }, browser.getCurrentTime());
  };
  const onMouse = (event: MouseEvent) => {
    if (!game.panning || !(event.buttons & 1)) return;
    browser.bxxLook(-event.movementX * LOOK_SPEED, -event.movementY * LOOK_SPEED);
    if (game.onLook) game.onLook(browser.viewpointOrientation);
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);
  element.addEventListener("mousemove", onMouse, true);

  return () => {
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("keyup", onKey);
    element.removeEventListener("mousemove", onMouse, true);
    browser.bxxGame = null;
    browser.setBrowserOption("Gravity", DEFAULT_GRAVITY);
  };
}
