/*
 * Blaxxun Contact features used by game worlds (Outlands) that X_ITE 4.7 does not have:
 *   Browser.computeRayHit(start, end)   ray casting against the scene
 *   Browser.myAvatarURL / myAvatarName  set by the page through Browser.bxxGame
 *   Browser.setNavigationMode("PAN")    look around with the mouse, see bxxLook
 *   Browser.bxxMoveTo(position, rotation) teleport, used for spawning
 *   Browser.setCollisionDetection       accepted and ignored, collision is always on
 *
 * The page describes the current game through `browser.bxxGame`:
 *   { avatarURL, avatarName, panning, avatars: () => [{ nickname, node }], ignore: () => [node] }
 */
(function () {
  X3D.require([
    "x_ite/Browser/X3DBrowser",
    "x_ite/Bits/TraverseType",
    "standard/Math/Numbers/Matrix4",
    "standard/Math/Numbers/Vector3",
    "standard/Math/Geometry/Line3",
    "standard/Math/Utility/MatrixStack",
  ], function (Browser, TraverseType, Matrix4, Vector3, Line3, MatrixStack) {
    const proto = Browser.prototype;

    /** Collects every triangle hit along a world space ray, for one subtree. */
    function castRay(browser, node, line, hits) {
      const modelView = MatrixStack(Matrix4);
      const identity = MatrixStack(Matrix4);
      const sensors = [{}];
      const pointer = {
        getSensors: () => sensors,
        getHitRay: () => line,
      };
      const renderer = {
        getBrowser: () => pointer,
        getModelViewMatrix: () => modelView,
        getLocalObjects: () => [],
        // Touch sensors read these while being traversed, the ray itself does not.
        getProjectionMatrix: () => identity,
        getCameraSpaceMatrix: () => identity,
        getViewVolume: () => ({ getViewport: () => [0, 0, 1, 1] }),
        getLayer: () => null,
        // Marks a ray cast, see Shape.pointer below.
        bxxHits: hits,
      };
      node.traverse(TraverseType.POINTER, renderer);
    }

    X3D.require(["x_ite/Components/Shape/Shape"], function (Shape) {
      const originalPointer = Shape.prototype.pointer;
      Shape.prototype.pointer = function (renderer) {
        if (!renderer.bxxHits) {
          return originalPointer.call(this, renderer);
        }
        const geometry = this.getGeometry();
        if (!geometry || geometry.getGeometryType() < 2) return;
        const matrix = renderer.getModelViewMatrix().get().copy();
        let inverse;
        try {
          inverse = matrix.copy().inverse();
        } catch (e) {
          return; // flattened to zero size, cannot be hit
        }
        const line = renderer.getBrowser().getHitRay().copy().multLineMatrix(inverse);
        const found = [];
        if (geometry.intersectsLine(line, [], matrix, found)) {
          found.forEach(hit => renderer.bxxHits.push(matrix.multVecMatrix(hit.point.copy())));
        }
      };
    });

    /** Distance along the ray of the nearest hit, or null when nothing is hit. */
    function nearest(browser, node, start, direction, length, closest) {
      const hits = [];
      castRay(browser, node, new Line3(start.copy(), direction.copy()), hits);
      let best = null;
      hits.forEach(point => {
        const distance = Vector3.subtract(point, start).dot(direction);
        if (distance > closest && distance <= length && (best === null || distance < best)) {
          best = distance;
        }
      });
      return best;
    }

    proto.computeRayHit = function (from, to) {
      const start = new Vector3(from.x, from.y, from.z);
      const direction = new Vector3(to.x, to.y, to.z).subtract(start);
      const length = direction.abs();
      direction.normalize();

      const game = this.bxxGame || {};
      const avatars = game.avatars ? game.avatars() : [];
      const skip = new Set(avatars.map(avatar => avatar.node));
      (game.ignore ? game.ignore() : []).forEach(node => skip.add(node));

      const closest = Math.max(0.001, game.minRange ? game.minRange() : 0);
      let best = length;
      let path = [];
      const unwrap = field => field && field.getValue && field.getValue();
      Array.from(this.currentScene.rootNodes).forEach(field => {
        const node = unwrap(field);
        const base = node && node.getInnerNode ? node.getInnerNode() : node;
        if (!base || skip.has(node) || !base.traverse || node.getTypeName() === "HUD") return;
        const distance = nearest(this, base, start, direction, best, closest);
        if (distance !== null) {
          best = distance;
          path = [];
        }
      });
      avatars.forEach(avatar => {
        const distance = nearest(this, avatar.node, start, direction, best, closest);
        if (distance !== null) {
          best = distance;
          path = [{ getType: () => "Avatar", nickname: avatar.nickname }];
        }
      });

      const point = direction.copy().multiply(best).add(start);
      return {
        hitPoint: new X3D.SFVec3f(point.x, point.y, point.z),
        hitPath: path,
      };
    };

    ["myAvatarURL", "myAvatarName"].forEach(name => {
      const key = name === "myAvatarURL" ? "avatarURL" : "avatarName";
      Object.defineProperty(proto, name, {
        configurable: true,
        get() {
          return (this.bxxGame && this.bxxGame[key]) || "";
        },
      });
    });

    /*
     * The general versions in bxx_auth.js hand out X_ITE's internal vectors. Game scripts do
     * math on these every shot, so while a game is running they get their own copies.
     */
    const inherited = name => Object.getOwnPropertyDescriptor(proto, name) || {};
    const position = inherited("viewpointPosition");
    const orientation = inherited("viewpointOrientation");
    const activeViewpoint = browser => browser.getActiveLayer().getViewpoint();

    Object.defineProperty(proto, "viewpointPosition", {
      configurable: true,
      get() {
        if (!this.bxxGame) return position.get && position.get.call(this);
        const point = activeViewpoint(this).getUserPosition();
        return new X3D.SFVec3f(point.x, point.y, point.z);
      },
      set(value) {
        if (position.set) position.set.call(this, value);
      },
    });
    Object.defineProperty(proto, "viewpointOrientation", {
      configurable: true,
      get() {
        if (!this.bxxGame) return orientation.get && orientation.get.call(this);
        return new X3D.SFRotation(activeViewpoint(this).getUserOrientation().copy());
      },
      set(value) {
        if (orientation.set) orientation.set.call(this, value);
      },
    });

    /**
     * Puts the player exactly at a position. X_ITE keeps walked and fallen distance as an
     * offset from the viewpoint, so moving the viewpoint alone would keep that offset.
     */
    proto.bxxMoveTo = function (point, rotation) {
      const viewpoint = activeViewpoint(this);
      viewpoint.position_ = point;
      if (rotation) viewpoint.orientation_ = rotation;
      viewpoint.resetUserOffsets();
    };

    /** Turns the view by the given angles in radians, keeping the horizon level. */
    proto.bxxLook = function (yaw, pitch) {
      const ahead = this.viewpointOrientation.multVec(new X3D.SFVec3f(0, 0, -1));
      const limit = 1.4;
      const heading = Math.atan2(-ahead.x, -ahead.z) + yaw;
      const tilt = Math.max(-limit, Math.min(limit, Math.asin(ahead.y) + pitch));
      const turn = new X3D.SFRotation(0, 1, 0, heading);
      const nod = new X3D.SFRotation(1, 0, 0, tilt);
      this.bxxMoveTo(this.viewpointPosition, nod.multiply(turn));
    };

    // PAN is Contact's "look around" mode, X_ITE has no viewer for it.
    const setNavigationMode = proto.setNavigationMode;
    proto.setNavigationMode = function (mode) {
      if (this.bxxGame) this.bxxGame.panning = mode === "PAN";
      setNavigationMode.call(this, mode === "PAN" ? "NONE" : mode);
    };

    proto.setCollisionDetection = function () {};
    proto.getCollisionDetection = function () { return true; };
  });
})();
