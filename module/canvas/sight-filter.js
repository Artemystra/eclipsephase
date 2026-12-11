import { SIGHT, daylight, fieldOfView, seesOnlyNow, seesPlainly, sightPictures, wallLines } from "./senses.js";

// How the map is drawn for a figure that sees by the rules: sharp within clear sight and on ground
// already explored, blurred and almost colourless where it is only seen from afar. Tokens seen from
// afar are never sharp, whatever ground they stand on, and neither is one a sense outlines there. What is seen through a tacnet only, and seen
// right now, looks like a camera feed. A figure that looks with another sight than plain sight sees the
// map in that sight's look as far as it reaches: in shades of green without light, flooded where light
// falls, as a heat picture, or as a sketch of outlines. Except for the first, nothing of plain sight shows there. A sketch shows
// the walls as dark lines. Ground the map keeps only weakly - touched by a sketching sight, never
// seen - is known vaguely and stays blurred. Some sights show only what is perceived right now, and
// nothing the map keeps. Nothing a figure perceives ends at a hard line unless a wall ends it: a field
// of view fades out towards either side, what it hears around itself towards its rim, and a sight that
// passes walls before the end of its reach behind them. Ground nobody looks at right now is pale, almost
// colourless, however well it is known: behind a figure, around it where it only hears, and wherever
// the map shows what is remembered.

// How many sources' fields of view are taken into account; with more, none is.
const FIELDS = 8;

// How much of a place lies in a field of view, by the line from the source to it: all of it, less over
// the last stretch towards either side, which is at least a band wide. The source's own space lies in
// it whole, and so does everything where it looks all round.
const CONE = `
  float inCone(vec2 to, vec2 ahead, float wide, float own, float edge, float band) {
    float away = length(to);
    if (wide >= 3.14 || away <= own) return 1.0;
    float inside = wide - acos(clamp(dot(to / away, ahead), -1.0, 1.0));
    if (inside <= 0.0) return 0.0;
    if (inside >= 1.5708) return 1.0;
    return smoothstep(0.0, max(away * sin(edge), band), away * sin(inside));
  }`;

// The map picture, judged pixel by pixel. uMask holds the user's own clear sight in red, clear sight
// shared through a tacnet in green, the walls a sketch shows in blue and the tokens in alpha: in full
// those drawn as they are, by half those drawn with a filter of their own. uVision is Foundry's own
// mask of what the user sees right now, in red. uSense holds what the sights draw: the sketch in red,
// sight without light in green, the heat picture in blue, and in alpha where plain sight is off.
// uLight holds where light falls, in red; uDay says that daylight lies on all of the map.
const FILTER_FRAGMENT = `
  precision highp float;
  varying vec2 vTextureCoord;
  uniform sampler2D uSampler;
  uniform sampler2D uMask;
  uniform sampler2D uFog;
  uniform sampler2D uVision;
  uniform sampler2D uSense;
  uniform sampler2D uLight;
  uniform float uDay;
  uniform highp vec4 inputSize;
  uniform highp vec4 outputFrame;
  uniform vec2 uScreen;
  uniform vec3 uStage;
  uniform vec4 uFogRect;
  uniform float uHasFog;
  uniform float uSoft;
  uniform float uFeed;
  uniform float uHasSense;
  uniform float uOnlyNow;
  uniform float uHasVision;
  uniform float uCount;
  uniform float uEdge;
  uniform float uBand;
  uniform vec4 uPlace[${FIELDS}];
  uniform vec4 uField[${FIELDS}];
  ${CONE}

  float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

  // How much somebody looks at a place right now: it is seen, and lies in a field of view. Where the
  // fields of view are not known, all that is seen counts.
  float lookedAt(vec2 pos) {
    float seen = uHasVision > 0.5 ? texture2D(uVision, pos / uScreen).r : 1.0;
    if (uCount < 0.5 || seen < 0.001) return seen;
    vec2 at = (pos - uStage.xy) / uStage.z;
    float looked = 0.0;
    for (int i = 0; i < ${FIELDS}; i++) {
      if (float(i) >= uCount) break;
      looked = max(looked, inCone(at - uPlace[i].xy, uField[i].xy, uField[i].z, uPlace[i].z, uEdge, uBand));
    }
    return looked * seen;
  }
  vec3 tap(float x, float y) { return texture2D(uSampler, vTextureCoord + vec2(x, y) * inputSize.zw).rgb; }

  // Ground kept at full strength was seen; kept at half strength or less it is known only vaguely.
  float knownAt(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
    return smoothstep(0.6, 0.9, texture2D(uFog, uv).r);
  }

  vec3 blurred() {
    float s = 3.0;
    return (tap(-s, -s) + tap(0.0, -s) + tap(s, -s) + tap(-s, 0.0) + tap(0.0, 0.0) + tap(s, 0.0) + tap(-s, s) + tap(0.0, s) + tap(s, s)) / 9.0;
  }

  // The picture as a camera feed shows it: colours shifted apart, and scanlines.
  vec3 feed(vec3 color) {
    vec2 shift = vec2(3.0 * inputSize.z, 0.0);
    color.r = texture2D(uSampler, vTextureCoord + shift).r;
    color.b = texture2D(uSampler, vTextureCoord - shift).b;
    return color * (1.0 - 0.25 * (0.5 + 0.5 * sin(gl_FragCoord.y * 1.0472)));
  }

  // The picture as sight without light shows it, the little light there is made more: shades of green,
  // the brightest of them almost white. Where light falls it floods the picture, and hardly a detail is left.
  vec3 lowLight(vec3 color, float lit) {
    float l = min(lum(color) * 1.25, 1.0);
    l = mix(l, 0.95 + 0.05 * l, lit);
    vec3 green = mix(vec3(0.0, 0.06, 0.02), vec3(0.35, 1.0, 0.45), l);
    return mix(green, vec3(0.82, 0.95, 0.85), smoothstep(0.7, 1.0, l));
  }

  // The picture as warmth shows it. The brighter a thing, the warmer it counts: the ground from black
  // through dark blue to yellow, a figure from purple through red to a pale yellow.
  vec3 heat(float figure) {
    float l = lum(blurred());
    vec3 cold = vec3(0.0, 0.08, 0.4);
    vec3 ground = l < 0.4 ? mix(vec3(0.0), cold, l / 0.4) : mix(cold, vec3(1.0, 0.9, 0.3), (l - 0.4) / 0.6);
    float warmth = 0.45 + 0.55 * l;
    vec3 warm = vec3(1.0, 0.25, 0.0);
    vec3 body = warmth < 0.5 ? mix(vec3(0.35, 0.0, 0.45), warm, warmth * 2.0) : mix(warm, vec3(1.0, 0.95, 0.4), warmth * 2.0 - 1.0);
    return mix(ground, body, figure);
  }

  // The picture as a sketch: the outlines of things, pulled out of a dim ground.
  vec3 sketch() {
    float e = 1.5;
    float tl = lum(tap(-e, -e));
    float tc = lum(tap(0.0, -e));
    float tr = lum(tap(e, -e));
    float ml = lum(tap(-e, 0.0));
    float mr = lum(tap(e, 0.0));
    float bl = lum(tap(-e, e));
    float bc = lum(tap(0.0, e));
    float br = lum(tap(e, e));
    float gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
    float gy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr);
    float edge = clamp(length(vec2(gx, gy)) * 3.0, 0.0, 1.0);
    vec3 ground = vec3(lum(tap(0.0, 0.0)) * 0.25 + 0.05);
    return mix(ground, vec3(0.8), edge);
  }

  void main() {
    vec4 base = texture2D(uSampler, vTextureCoord);
    vec2 pos = vTextureCoord * inputSize.xy + outputFrame.xy;
    vec4 mask = texture2D(uMask, pos / uScreen);
    vec4 sense = uHasSense > 0.5 ? texture2D(uSense, pos / uScreen) : vec4(0.0);
    float clear = max(mask.r, mask.g);
    // A token on ground seen right now is a figure looked at or not, whatever is known of the ground.
    float figure = min(mask.a * 2.0, 1.0);
    if (figure > 0.001 && uHasVision > 0.5) figure *= texture2D(uVision, pos / uScreen).r;
    float body = max(mask.a * 2.0 - 1.0, 0.0);
    float fed = uFeed * mask.g * (1.0 - mask.r);
    if (fed > 0.001) fed *= texture2D(uVision, pos / uScreen).r;

    float sharp = clear;
    if (clear <= 0.999) {
      float known = 0.0;
      if (uHasFog > 0.5) {
        vec2 uv = ((pos - uStage.xy) / uStage.z - uFogRect.xy) / uFogRect.zw;
        vec2 reach = (uSoft / uStage.z) * 0.5 / uFogRect.zw;
        for (int i = -1; i <= 1; i++) {
          for (int j = -1; j <= 1; j++) known += knownAt(uv + vec2(float(i), float(j)) * reach);
        }
        // Known ground is sharp up to its edge; the passage lies outside it.
        known = max(knownAt(uv), known / 9.0);
      }
      sharp = max(clear, smoothstep(0.0, 1.0, known) * (1.0 - figure));
    }

    // Ground nobody looks at is pale, sharp as it may be.
    float looked = max(clear, lookedAt(pos));
    vec3 color = mix(mix(vec3(lum(base.rgb)), base.rgb, 0.2), base.rgb, looked);
    if (sharp <= 0.999 && sense.a <= 0.999) {
      vec3 blur = blurred();
      vec3 far = mix(vec3(lum(blur)), blur, 0.2) * 0.75;
      color = mix(far, color, sharp);
    }
    if (fed > 0.001) color = mix(color, feed(color), fed);
    if (sense.a > 0.001) color *= 1.0 - sense.a;
    if (sense.g > 0.001) color = mix(color, lowLight(color, max(uDay, texture2D(uLight, pos / uScreen).r)), sense.g);
    if (sense.b > 0.001) color = mix(color, heat(body) * base.a, sense.b);
    if (sense.r > 0.001) color = mix(color, sketch() * (1.0 - mask.b) * base.a, sense.r);
    if (uOnlyNow > 0.5) color *= texture2D(uVision, pos / uScreen).r;
    gl_FragColor = vec4(color, base.a);
  }`;

// One source's clear sight: full inside its range, fading out over the passage. Sight shared through
// a tacnet goes into green, the user's own into red.
const SIGHT_VERTEX = `
  precision highp float;
  attribute vec2 aVertexPosition;
  uniform mat3 projectionMatrix;
  uniform mat3 translationMatrix;
  varying vec2 vPosition;

  void main() {
    vPosition = aVertexPosition;
    gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
  }`;

// How much of a place lies in the field of view of the source a mesh is drawn for.
const FIELD = `
  uniform vec2 uCenter;
  uniform vec2 uAhead;
  uniform float uHalf;
  uniform float uEdge;
  uniform float uBand;
  uniform float uOwn;
  ${CONE}

  float inField(vec2 place) {
    return inCone(place - uCenter, uAhead, uHalf, uOwn, uEdge, uBand);
  }`;

const SIGHT_FRAGMENT = `
  precision highp float;
  varying vec2 vPosition;
  uniform float uNear;
  uniform float uSoft;
  uniform float uShared;
  ${FIELD}

  void main() {
    float clear = (1.0 - smoothstep(uNear, uNear + uSoft, distance(vPosition, uCenter))) * inField(vPosition);
    gl_FragColor = vec4(clear * (1.0 - uShared), clear * uShared, 0.0, 0.0);
  }`;

// One part of what a sight draws. Its corner points say how far along the line from the source to the
// outline each lies, and how much of that end is the end of the sight's reach, not a wall that stops it.
const PICTURE_VERTEX = `
  precision highp float;
  attribute vec2 aVertexPosition;
  attribute vec2 aRim;
  uniform mat3 projectionMatrix;
  uniform mat3 translationMatrix;
  varying vec2 vPosition;
  varying vec2 vRim;

  void main() {
    vPosition = aVertexPosition;
    vRim = aRim;
    gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
  }`;

// The look's channel, full inside the sight's reach and fading out over the passage before its end,
// also where walls have shortened it. Alpha marks where plain sight is off, as far as the part goes.
// Towards the sides of the field of view both fade out.
const PICTURE_FRAGMENT = `
  precision highp float;
  varying vec2 vPosition;
  varying vec2 vRim;
  uniform float uNear;
  uniform float uSoft;
  uniform vec4 uChannel;
  ${FIELD}

  void main() {
    float away = distance(vPosition, uCenter);
    float full = 1.0 - smoothstep(uNear, uNear + uSoft, away);
    if (vRim.x > 0.0001) {
      float left = away * (1.0 - vRim.x) / vRim.x;
      full = min(full, mix(1.0, smoothstep(0.0, uSoft, left), clamp(vRim.y / vRim.x, 0.0, 1.0)));
    }
    float field = inField(vPosition);
    gl_FragColor = vec4(uChannel.rgb * full * field, uChannel.a * field);
  }`;

// What the user sees right now, by Foundry's own mask, taken back where a field of view ends towards
// its sides, where far sight ends and where hearing ends at its rim: per place the most that any source
// shows of it. uPlace holds per source where it stands, its own space and how far it hears; uField the
// way it looks, half the width of its field and how far its far sight goes.
const SOFT_FRAGMENT = `
  precision highp float;
  varying vec2 vPosition;
  uniform float uCount;
  uniform float uEdge;
  uniform float uBand;
  uniform float uRim;
  uniform float uPassage;
  uniform vec4 uPlace[${FIELDS}];
  uniform vec4 uField[${FIELDS}];
  ${CONE}

  void main() {
    float shown = 0.0;
    for (int i = 0; i < ${FIELDS}; i++) {
      if (float(i) >= uCount) break;
      vec2 to = vPosition - uPlace[i].xy;
      float away = length(to);
      float cover = inCone(to, uField[i].xy, uField[i].z, uPlace[i].z, uEdge, uBand);
      float reach = uField[i].w;
      if (reach > 0.0) cover *= 1.0 - smoothstep(reach - uPassage, reach, away);
      float heard = uPlace[i].w;
      if (heard > 0.0) cover = max(cover, 1.0 - smoothstep(heard - min(uRim, heard), heard, away));
      shown = max(shown, cover);
    }
    gl_FragColor = vec4(shown);
  }`;

// The walls a sketch shows, as lines in the blue of the mask: full along the middle, fading out
// towards either side.
const WALL_VERTEX = `
  precision highp float;
  attribute vec2 aVertexPosition;
  attribute float aSide;
  uniform mat3 projectionMatrix;
  uniform mat3 translationMatrix;
  varying float vSide;

  void main() {
    vSide = aSide;
    gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
  }`;

const WALL_FRAGMENT = `
  precision highp float;
  varying float vSide;

  void main() {
    gl_FragColor = vec4(0.0, 0.0, 1.0 - smoothstep(0.35, 1.0, abs(vSide)), 0.0);
  }`;

// How wide a wall's line is, in metres, and at least on the screen, in pixels.
const WALL_LINE = Object.freeze({ metres: 0.6, pixels: 5 });

// Where each look goes in the mask of what the sights draw.
const CHANNELS = Object.freeze({ sketch: [1, 0, 0], lowLight: [0, 1, 0], infrared: [0, 0, 1] });

// What the sights draw once more, laid over the finished map: where it is dark, lighting has darkened
// the map, and none of these is a picture of light. Drawn over the whole view, whatever the map's own
// place in it.
const OVERLAY_VERTEX = `
  precision highp float;
  attribute vec2 aVertexPosition;
  uniform mat3 projectionMatrix;
  uniform vec2 uScreen;
  varying vec2 vPlace;

  void main() {
    vPlace = aVertexPosition;
    gl_Position = vec4((projectionMatrix * vec3(aVertexPosition * uScreen, 1.0)).xy, 0.0, 1.0);
  }`;

const OVERLAY_FRAGMENT = `
  precision highp float;
  varying vec2 vPlace;
  uniform sampler2D uMap;
  uniform sampler2D uSense;

  void main() {
    vec4 sense = texture2D(uSense, vPlace);
    float over = max(max(sense.r, sense.g), max(sense.b, sense.a));
    gl_FragColor = vec4(texture2D(uMap, vPlace).rgb * over, over);
  }`;

let view = null;
let feedLook = true;

/**
 * Whether a source sees for the user only through a tacnet.
 * @param {Object} source - The vision source
 * @returns {Boolean} True for shared sight
 */
const isShared = source => !!source.object?.sightIsShared;

/**
 * Switches the camera-feed look of sight shared through a tacnet.
 * @param {Boolean} on - Whether shared sight is drawn with its look
 * @returns {void}
 */
export function setFeedLook(on) {
  feedLook = !!on;
}

/**
 * The sight sources the map is drawn for: every active one that perceives light.
 * @returns {Object[]} The vision sources
 */
function sightSources() {
  const sources = [];
  for (const source of canvas.effects.visionSources) {
    if (source.active && !source.isBlinded && source.lightRadius > 0 && source.los) sources.push(source);
  }
  return sources;
}

/**
 * The tokens the user notices right now, as far as they have a picture: those drawn as they are, and
 * those drawn with a filter of their own, as an outline for one.
 * @returns {Object[]} The tokens
 */
function seenTokens() {
  return canvas.tokens.placeables.filter(token => token.visible && token.mesh && !token.mesh.destroyed && token.mesh.texture?.valid);
}

/**
 * Everything the mask of clear sight depends on, as one text: the view, the sources and the tokens.
 * The mask is drawn again only when this changes.
 * @param {{width: Number, height: Number}} screen - The size of the view
 * @param {{tx: Number, ty: Number, a: Number}} stage - Where the map lies in the view, and its zoom
 * @param {Object[]} sources - The sight sources
 * @param {Object[]} tokens - The seen tokens
 * @param {Number} soft - The width of the passage in map pixels
 * @returns {String} The stamp
 */
export function maskStamp(screen, stage, sources, tokens, soft) {
  const parts = [screen.width, screen.height, stage.tx, stage.ty, stage.a, soft];
  for (const source of sources) parts.push(`${source.sourceId}:${source.updateId}:${source.x}:${source.y}:${source.lightRadius}:${isShared(source) ? 1 : 0}`);
  for (const token of tokens) {
    const mesh = token.mesh;
    parts.push(`${token.id}:${mesh.position.x}:${mesh.position.y}:${mesh.scale.x}:${mesh.scale.y}:${mesh.rotation}:${mesh.texture.baseTexture?.uid}:${token.detectionFilter ? 1 : 0}`);
  }
  return parts.join("|");
}

/**
 * Everything the mask of what the sights draw depends on, as one text: the view and the parts of
 * their pictures.
 * @param {{width: Number, height: Number}} screen - The size of the view
 * @param {{tx: Number, ty: Number, a: Number}} stage - Where the map lies in the view, and its zoom
 * @param {{source: Object, id: String, reach: Number}[]} pictures - The parts, each with its sight source
 * @param {Number} soft - The width of the passage in map pixels
 * @returns {String} The stamp
 */
export function pictureStamp(screen, stage, pictures, soft) {
  const parts = [screen.width, screen.height, stage.tx, stage.ty, stage.a, soft];
  for (const { source, id, reach } of pictures) parts.push(`${source.sourceId}:${source.updateId}:${id}:${reach}`);
  return parts.join("|");
}

/**
 * Everything the mask of where light falls depends on, as one text: the view and the lights.
 * @param {{width: Number, height: Number}} screen - The size of the view
 * @param {{tx: Number, ty: Number, a: Number}} stage - Where the map lies in the view, and its zoom
 * @param {Object[]} lights - The light sources
 * @returns {String} The stamp
 */
export function lightStamp(screen, stage, lights) {
  const parts = [screen.width, screen.height, stage.tx, stage.ty, stage.a];
  for (const light of lights) parts.push(`${light.sourceId}:${light.updateId}:${light.x}:${light.y}:${light.data.bright}:${light.data.dim}`);
  return parts.join("|");
}

/**
 * The triangles a source's clear sight is drawn with: its line of sight, and the rim of raised
 * surfaces it sees from below.
 * @param {Number[]} points - The outline of the line of sight, x and y in turn
 * @param {Function} earcut - Cuts an outline into triangles
 * @param {{vertices: Float32Array, indices: Uint16Array|Uint32Array}} [rim] - The rim, already cut into triangles
 * @returns {{vertices: Float32Array, indices: Number[]}} The corner points, and three of them per triangle
 */
export function sightTriangles(points, earcut, rim) {
  const indices = points.length >= 6 ? Array.from(earcut(points, null, 2)) : [];
  const outline = indices.length ? points : [];
  if (!rim?.indices?.length) return { vertices: new Float32Array(outline), indices };
  const vertices = new Float32Array(outline.length + rim.vertices.length);
  vertices.set(outline);
  vertices.set(rim.vertices, outline.length);
  const first = outline.length / 2;
  for (const index of rim.indices) indices.push(index + first);
  return { vertices, indices };
}

/**
 * The corner points and triangles walls are drawn with as lines of one width.
 * @param {{ax: Number, ay: Number, bx: Number, by: Number}[]} walls - The walls
 * @param {Number} width - How wide a line is, in map pixels
 * @returns {{vertices: Float32Array, sides: Float32Array, indices: Number[]}} Four corner points per wall, on which side of the wall each lies, and two triangles of them
 */
export function wallQuads(walls, width) {
  const vertices = new Float32Array(walls.length * 8);
  const sides = new Float32Array(walls.length * 4);
  const indices = [];
  walls.forEach(({ ax, ay, bx, by }, index) => {
    const length = Math.hypot(bx - ax, by - ay) || 1;
    const nx = (ay - by) / length * width / 2;
    const ny = (bx - ax) / length * width / 2;
    vertices.set([ax + nx, ay + ny, bx + nx, by + ny, bx - nx, by - ny, ax - nx, ay - ny], index * 8);
    sides.set([1, 1, -1, -1], index * 4);
    const first = index * 4;
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });
  return { vertices, sides, indices };
}

/**
 * The triangles a part of a sight's picture is drawn with where it passes walls: from the source to
 * every stretch of its outline. Each corner point says how far along its line from the source it lies,
 * none at the source and all the way on the outline, and whether the sight's reach ends there.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {{x: Number, y: Number}} centre - Where the source stands
 * @param {Boolean[]} [stopped] - Per point of the outline whether a wall stops the sight there
 * @returns {{vertices: Float32Array, rims: Float32Array, indices: Number[]}} The corner points, the two values of each, and three corner points per triangle
 */
export function fanTriangles(points, centre, stopped = []) {
  const count = points.length / 2;
  if (count < 2) return { vertices: new Float32Array(0), rims: new Float32Array(0), indices: [] };
  const vertices = new Float32Array(points.length + 2);
  vertices.set([centre.x, centre.y]);
  vertices.set(points, 2);
  const rims = new Float32Array(points.length + 2);
  const indices = [];
  for (let index = 0; index < count; index++) {
    rims.set([1, stopped[index] ? 0 : 1], (index + 1) * 2);
    indices.push(0, index + 1, ((index + 1) % count) + 1);
  }
  return { vertices, rims, indices };
}

/**
 * The fields of view of sight sources as the shaders take them.
 * @param {{x: Number, y: Number, facing: Number, half: Number, own: Number, heard: Number, far: Number}[]} fields - Per source where it stands and its field of view
 * @returns {{count: Number, place: Float32Array, field: Float32Array}} How many there are, and four values each for where and for how
 */
export function packFields(fields) {
  const place = new Float32Array(FIELDS * 4);
  const field = new Float32Array(FIELDS * 4);
  fields.slice(0, FIELDS).forEach(({ x, y, facing, half, own, heard, far }, index) => {
    place.set([x, y, own, heard], index * 4);
    field.set([Math.cos(facing), Math.sin(facing), half, far], index * 4);
  });
  return { count: Math.min(fields.length, FIELDS), place, field };
}

/**
 * Gives the mesh of wall lines its shape: the walls every source shows that looks with a sketching
 * sight.
 * @param {Object} mesh - The mesh
 * @param {Object[]} sources - The sight sources
 * @param {Number} zoom - How much larger than the map the view draws
 * @returns {void}
 */
function shapeWalls(mesh, sources, zoom) {
  const width = Math.max(WALL_LINE.metres * canvas.dimensions.distancePixels, WALL_LINE.pixels / zoom);
  const stamp = `${sources.map(source => `${source.sourceId}:${source.updateId}`).join("|")}|${width}`;
  if (mesh.stamp !== stamp) {
    mesh.stamp = stamp;
    const { vertices, sides, indices } = wallQuads(sources.flatMap(wallLines), width);
    mesh.filled = indices.length > 0;
    if (mesh.filled) {
      const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", vertices, 2).addAttribute("aSide", sides, 1)
        .addIndex(vertices.length / 2 > 65535 ? new Uint32Array(indices) : new Uint16Array(indices));
      const old = mesh.geometry;
      mesh.geometry = geometry;
      old.destroy();
    }
  }
  mesh.visible = mesh.filled;
}

/**
 * Gives a source's clear sight its shape: its line of sight as far as clear sight and the passage
 * go, with the rim of raised surfaces inside that range.
 * @param {Object} mesh - The mesh drawn for the source
 * @param {Object} source - The vision source
 * @param {Number} soft - The width of the passage in map pixels
 * @returns {void}
 */
function shapeSight(mesh, source, soft) {
  const near = source.lightRadius;
  const reach = near + soft;
  shapeMesh(mesh, `${source.sourceId}:${source.updateId}:${near}:${soft}`, () => {
    const los = source.los;
    return cutShape(reach >= los.config.radius ? los : los.applyConstraint(new PIXI.Circle(source.x, source.y, reach)));
  });
  fadeMesh(mesh, source, near, soft);
  mesh.shader.uniforms.uShared = isShared(source) ? 1 : 0;
}

/**
 * Gives one part of what a sight draws its shape and its look: as far as the sight reaches, fading
 * out over the passage before its end.
 * @param {Object} mesh - The mesh drawn for the part
 * @param {{source: Object, part: Number, id: String, look: String, plain: Boolean, shape: Object, reach: Number, hard: Boolean, stopped: Boolean[]}} picture - The part with its sight source and its place in that source's picture
 * @param {Number} soft - The width of the passage in map pixels
 * @returns {void}
 */
function shapePicture(mesh, picture, soft) {
  const { source, part, id, look, plain, shape, reach, hard, stopped } = picture;
  shapeMesh(mesh, `${source.sourceId}:${source.updateId}:${id}:${part}:${reach}`, () => {
    if (stopped) return fanTriangles(shape.points, source, stopped);
    const cut = cutShape(shape);
    return { ...cut, rims: new Float32Array(cut.vertices.length) };
  });
  const fade = hard ? 0 : Math.min(soft, reach / 2);
  fadeMesh(mesh, source, reach - fade, fade);
  mesh.shader.uniforms.uChannel = [...CHANNELS[look], plain ? 0 : 1];
}

/**
 * Cuts a shape into triangles: its outline, and the rim of raised surfaces it shows from below.
 * @param {Object} shape - The shape
 * @returns {{vertices: Float32Array, indices: Number[]}} The corner points, and three of them per triangle
 */
function cutShape(shape) {
  return sightTriangles(shape.points ?? [], PIXI.utils.earcut, shape.surfaceExposure?.triangulation);
}

/**
 * Gives a mesh its triangles anew when what it is drawn from has changed.
 * @param {Object} mesh - The mesh
 * @param {String} stamp - What the shape depends on
 * @param {Function} cut - Returns the corner points, three of them per triangle and, for a part of a sight's picture, two values per corner point
 * @returns {void}
 */
function shapeMesh(mesh, stamp, cut) {
  if (mesh.stamp !== stamp) {
    mesh.stamp = stamp;
    const { vertices, indices, rims } = cut();
    mesh.filled = indices.length > 0;
    if (mesh.filled) {
      const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", vertices, 2);
      if (rims) geometry.addAttribute("aRim", rims, 2);
      geometry.addIndex(vertices.length / 2 > 65535 ? new Uint32Array(indices) : new Uint16Array(indices));
      const old = mesh.geometry;
      mesh.geometry = geometry;
      old.destroy();
    }
  }
  mesh.visible = mesh.filled;
}

/**
 * Sets where a mesh is full and where it fades out, measured from its source: beyond a distance, and
 * towards the sides of the source's field of view.
 * @param {Object} mesh - The mesh
 * @param {Object} source - The vision source at its centre
 * @param {Number} near - How far it is full, in map pixels
 * @param {Number} soft - Over what width it fades out beyond that, in map pixels
 * @returns {void}
 */
function fadeMesh(mesh, source, near, soft) {
  const uniforms = mesh.shader.uniforms;
  const { facing, half, own } = fieldOfView(source);
  uniforms.uCenter = [source.x, source.y];
  uniforms.uNear = near;
  uniforms.uSoft = Math.max(soft, 0.001);
  uniforms.uAhead = [Math.cos(facing), Math.sin(facing)];
  uniforms.uHalf = half;
  uniforms.uEdge = SIGHT.edge * Math.PI / 180;
  uniforms.uBand = SIGHT.band * canvas.dimensions.distancePixels;
  uniforms.uOwn = own;
}

/**
 * The mesh the walls a sketch shows are drawn with. Where two lines overlap, the fuller one counts.
 * @returns {Object} The mesh
 */
function wallMesh() {
  const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", new Float32Array(6), 2).addAttribute("aSide", new Float32Array(3), 1).addIndex(new Uint16Array(3));
  const mesh = new PIXI.Mesh(geometry, PIXI.Shader.from(WALL_VERTEX, WALL_FRAGMENT));
  mesh.blendMode = PIXI.BLEND_MODES.MAX_COLOR;
  mesh.filled = false;
  return mesh;
}

/**
 * A mesh for one source's clear sight, or for one part of what a sight draws. Where two overlap, the
 * fuller one counts.
 * @param {Boolean} [picture] - True for a part of what a sight draws
 * @returns {Object} The mesh
 */
function sightMesh(picture = false) {
  const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", new Float32Array(6), 2);
  if (picture) geometry.addAttribute("aRim", new Float32Array(6), 2);
  geometry.addIndex(new Uint16Array(3));
  const uniforms = { uCenter: [0, 0], uNear: 0, uSoft: 1, uShared: 0, uChannel: [0, 0, 0, 0], uAhead: [1, 0], uHalf: Math.PI, uEdge: 0, uBand: 0, uOwn: 0 };
  const shader = picture ? PIXI.Shader.from(PICTURE_VERTEX, PICTURE_FRAGMENT, uniforms) : PIXI.Shader.from(SIGHT_VERTEX, SIGHT_FRAGMENT, uniforms);
  const mesh = new PIXI.Mesh(geometry, shader);
  mesh.blendMode = PIXI.BLEND_MODES.MAX_COLOR;
  mesh.filled = false;
  return mesh;
}

/**
 * Draws the mask again: the tokens noticed as their own shapes, then the clear sight of every source
 * that looks with plain sight, then the walls a sketch shows.
 * @param {Object[]} sources - The sight sources
 * @param {Object[]} tokens - The seen tokens
 * @param {Number} soft - The width of the passage in map pixels
 * @param {Object} stage - The transform from the map to the view
 * @returns {void}
 */
function drawMask(sources, tokens, soft, stage) {
  const screen = canvas.app.renderer.screen;
  if ((view.mask.width !== screen.width) || (view.mask.height !== screen.height)) view.mask.resize(screen.width, screen.height);

  while (view.tokens.children.length < tokens.length) {
    const sprite = view.tokens.addChild(new PIXI.Sprite());
    sprite.tint = 0x000000;
  }
  view.tokens.children.forEach((sprite, index) => {
    const mesh = tokens[index]?.mesh;
    sprite.visible = !!mesh;
    sprite.texture = mesh?.texture ?? PIXI.Texture.EMPTY;
    if (!mesh) return;
    sprite.anchor.copyFrom(mesh.anchor);
    sprite.position.copyFrom(mesh.position);
    sprite.scale.copyFrom(mesh.scale);
    sprite.rotation = mesh.rotation;
    sprite.alpha = tokens[index].detectionFilter ? 0.5 : 1;
  });

  while (view.sights.children.length < sources.length) view.sights.addChild(sightMesh());
  view.sights.children.forEach((mesh, index) => {
    if (sources[index] && seesPlainly(sources[index].object)) shapeSight(mesh, sources[index], soft);
    else mesh.visible = false;
  });
  shapeWalls(view.walls, sources, stage.a);

  canvas.app.renderer.render(view.layer, { renderTexture: view.mask, clear: true, transform: stage });
}

/**
 * Draws the mask of what the sights draw again.
 * @param {Object[]} pictures - The parts of their pictures, each with its sight source
 * @param {Number} soft - The width of the passage in map pixels
 * @param {Object} stage - The transform from the map to the view
 * @returns {void}
 */
function drawSense(pictures, soft, stage) {
  const screen = canvas.app.renderer.screen;
  if ((view.sense.width !== screen.width) || (view.sense.height !== screen.height)) view.sense.resize(screen.width, screen.height);

  while (view.pictures.children.length < pictures.length) view.pictures.addChild(sightMesh(true));
  view.pictures.children.forEach((mesh, index) => {
    if (pictures[index]) shapePicture(mesh, pictures[index], soft);
    else mesh.visible = false;
  });

  canvas.app.renderer.render(view.pictures, { renderTexture: view.sense, clear: true, transform: stage });
}

/**
 * The lights that shine on the map right now, daylight aside.
 * @returns {Object[]} The light sources
 */
function shiningLights() {
  const lights = [];
  for (const light of canvas.effects.lightSources) {
    if (light.active && light !== canvas.environment.globalLightSource && light.shape?.points && light.data.dim > 0) lights.push(light);
  }
  return lights;
}

/**
 * Draws the mask of where light falls again: every light as far as it shines, full in its bright
 * light and less and less through its dim light.
 * @param {Object[]} lights - The light sources
 * @param {Object} stage - The transform from the map to the view
 * @returns {void}
 */
function drawLights(lights, stage) {
  const screen = canvas.app.renderer.screen;
  if ((view.light.width !== screen.width) || (view.light.height !== screen.height)) view.light.resize(screen.width, screen.height);

  while (view.lights.children.length < lights.length) view.lights.addChild(sightMesh());
  view.lights.children.forEach((mesh, index) => {
    const light = lights[index];
    if (!light) {
      mesh.visible = false;
      return;
    }
    const { bright, dim } = light.data;
    shapeMesh(mesh, `${light.sourceId}:${light.updateId}`, () => cutShape(light.shape));
    const uniforms = mesh.shader.uniforms;
    uniforms.uCenter = [light.x, light.y];
    uniforms.uNear = Math.min(bright, dim);
    uniforms.uSoft = Math.max(dim - bright, 0.001);
  });

  canvas.app.renderer.render(view.lights, { renderTexture: view.light, clear: true, transform: stage });
}

/**
 * Brings the filter up to date before every frame. It rests while nobody sees by the rules.
 * @returns {void}
 */
function update() {
  if (!view || !canvas?.ready) return;
  const sources = sightSources();
  view.filter.enabled = sources.length > 0;
  if (!sources.length) {
    view.overlay.visible = false;
    return;
  }

  canvas.stage.transform.updateLocalTransform();
  const stage = canvas.stage.localTransform;
  const screen = canvas.app.renderer.screen;
  const soft = SIGHT.passage * canvas.dimensions.distancePixels;
  const uniforms = view.filter.uniforms;
  uniforms.uScreen = [screen.width, screen.height];
  uniforms.uStage = [stage.tx, stage.ty, stage.a];
  uniforms.uSoft = Math.max(soft * stage.a, 0.001);
  const seen = canvas.masks?.vision?.renderTexture;
  uniforms.uFeed = feedLook && seen?.valid ? 1 : 0;
  uniforms.uVision = seen?.valid ? seen : PIXI.Texture.EMPTY;
  uniforms.uHasVision = seen?.valid ? 1 : 0;
  uniforms.uOnlyNow = seen?.valid && sources.every(source => seesOnlyNow(source.object)) ? 1 : 0;
  const looking = packFields(shownFields() ?? []);
  uniforms.uCount = looking.count;
  uniforms.uPlace = looking.place;
  uniforms.uField = looking.field;
  uniforms.uEdge = SIGHT.edge * Math.PI / 180;
  uniforms.uBand = SIGHT.band * canvas.dimensions.distancePixels;

  const sprite = canvas.fog?.sprite;
  const texture = sprite && !sprite.destroyed ? sprite.texture : null;
  const hasFog = !!(canvas.fog?.fogExploration && texture?.valid && sprite.width > 0 && sprite.height > 0);
  uniforms.uHasFog = hasFog ? 1 : 0;
  uniforms.uFog = hasFog ? texture : PIXI.Texture.WHITE;
  if (hasFog) uniforms.uFogRect = [sprite.position.x, sprite.position.y, sprite.width, sprite.height];

  const tokens = seenTokens();
  const stamp = maskStamp(screen, stage, sources, tokens, soft);
  if (stamp !== view.stamp) {
    view.stamp = stamp;
    drawMask(sources, tokens, soft, stage);
  }

  const pictures = sources.flatMap(source => sightPictures(source).map((picture, part) => ({ source, part, ...picture })));
  uniforms.uHasSense = pictures.length ? 1 : 0;
  view.overlay.visible = pictures.length > 0;
  if (!pictures.length) return;
  const map = canvas.primary.renderTexture;
  view.overlay.shader.uniforms.uScreen = [screen.width, screen.height];
  view.overlay.shader.uniforms.uMap = map?.valid ? map : PIXI.Texture.EMPTY;
  // Sight without light is flooded where light falls.
  const floods = pictures.some(picture => picture.look === "lowLight");
  uniforms.uDay = floods && daylight() ? 1 : 0;
  if (floods && !uniforms.uDay) {
    const lights = shiningLights();
    const stamp = lightStamp(screen, stage, lights);
    if (stamp !== view.lightStamp) {
      view.lightStamp = stamp;
      drawLights(lights, stage);
    }
  }
  const senseStamp = pictureStamp(screen, stage, pictures, soft);
  if (senseStamp === view.senseStamp) return;
  view.senseStamp = senseStamp;
  drawSense(pictures, soft, stage);
}

/**
 * What the sights draw, laid over the lit map, as wide as the view.
 * @param {Object} sense - The mask of what the sights draw
 * @returns {Object} The mesh
 */
function senseOverlay(sense) {
  const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2).addIndex(new Uint16Array([0, 1, 2, 0, 2, 3]));
  const shader = PIXI.Shader.from(OVERLAY_VERTEX, OVERLAY_FRAGMENT, { uScreen: [1, 1], uMap: PIXI.Texture.EMPTY, uSense: sense });
  const overlay = new PIXI.Mesh(geometry, shader);
  overlay.eventMode = "none";
  overlay.visible = false;
  return overlay;
}

let softener = null;

/**
 * The fields of view of everything that shows the user the map right now, or nothing where the
 * softening does not apply: nobody looks, more look than it takes, or something shows ground that no
 * field of view accounts for.
 * @returns {Object[]|null} Per source where it stands and its field of view
 */
function shownFields() {
  for (const light of canvas.effects.lightSources) if (light.hasActiveLayer && light.data.vision) return null;
  const fields = [];
  for (const source of canvas.effects.visionSources) {
    if (!source.hasActiveLayer) continue;
    if (source.isBlinded || !source.los || !source.object?.getLightRadius) return null;
    fields.push({ x: source.x, y: source.y, ...fieldOfView(source) });
  }
  return fields.length && fields.length <= FIELDS ? fields : null;
}

/**
 * Takes Foundry's own mask of what the user sees back towards the sides of every field of view,
 * towards the end of far sight and towards the rim of what is heard. Laid over the mask as its last part, it leaves of every place as
 * much as the fields of view show of it.
 * @returns {void}
 */
function softenSeen() {
  const mask = canvas.masks?.vision;
  if (!mask || mask.destroyed) return;
  if (!softener || softener.destroyed) {
    const { x, y, width, height } = canvas.dimensions.rect;
    const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", new Float32Array([x, y, x + width, y, x + width, y + height, x, y + height]), 2).addIndex(new Uint16Array([0, 1, 2, 0, 2, 3]));
    const shader = PIXI.Shader.from(SIGHT_VERTEX, SOFT_FRAGMENT, { uCount: 0, uEdge: 0, uBand: 0, uRim: 0, uPassage: 1, uPlace: new Float32Array(FIELDS * 4), uField: new Float32Array(FIELDS * 4) });
    softener = new PIXI.Mesh(geometry, shader);
    softener.blendMode = PIXI.BLEND_MODES.DST_IN;
    softener.eventMode = "none";
  }
  if (mask.children.at(-1) !== softener) mask.addChild(softener);
  const fields = shownFields();
  softener.visible = !!fields;
  if (!fields) return;
  const { count, place, field } = packFields(fields);
  const metre = canvas.dimensions.distancePixels;
  const uniforms = softener.shader.uniforms;
  uniforms.uCount = count;
  uniforms.uEdge = SIGHT.edge * Math.PI / 180;
  uniforms.uBand = SIGHT.band * metre;
  uniforms.uRim = SIGHT.rim * metre;
  uniforms.uPassage = SIGHT.passage * metre;
  uniforms.uPlace = place;
  uniforms.uField = field;
}

/**
 * Takes the softening off Foundry's mask.
 * @returns {void}
 */
function hardenSeen() {
  if (softener && !softener.destroyed) softener.destroy();
  softener = null;
}

/**
 * Takes the filter off the map and frees what it drew with.
 * @returns {void}
 */
function detach() {
  if (!view) return;
  canvas.app.ticker.remove(update);
  const filters = view.group.filters;
  const at = filters?.indexOf(view.filter) ?? -1;
  if (at >= 0) filters.splice(at, 1);
  view.layer.destroy({ children: true });
  view.mask.destroy(true);
  if (!view.overlay.destroyed) view.overlay.destroy();
  view.pictures.destroy({ children: true });
  view.sense.destroy(true);
  view.lights.destroy({ children: true });
  view.light.destroy(true);
  view = null;
}

/**
 * Puts the filter on the map of the scene just drawn.
 * @returns {void}
 */
function attach() {
  detach();
  const group = canvas.primary;
  const screen = canvas.app.renderer.screen;
  const mask = PIXI.RenderTexture.create({ width: screen.width, height: screen.height });
  const sense = PIXI.RenderTexture.create({ width: screen.width, height: screen.height });
  const light = PIXI.RenderTexture.create({ width: screen.width, height: screen.height });
  const filter = new PIXI.Filter(undefined, FILTER_FRAGMENT, {
    uMask: mask, uFog: PIXI.Texture.WHITE, uVision: PIXI.Texture.EMPTY, uSense: sense, uLight: light, uScreen: [1, 1], uStage: [0, 0, 1], uFogRect: [0, 0, 1, 1],
    uHasFog: 0, uSoft: 1, uFeed: 1, uHasSense: 0, uOnlyNow: 0, uHasVision: 0, uDay: 0,
    uCount: 0, uEdge: 0, uBand: 0, uPlace: new Float32Array(FIELDS * 4), uField: new Float32Array(FIELDS * 4)
  });
  filter.enabled = false;
  const layer = new PIXI.Container();
  const tokens = layer.addChild(new PIXI.Container());
  const sights = layer.addChild(new PIXI.Container());
  const walls = layer.addChild(wallMesh());
  const pictures = new PIXI.Container();
  view = { group, filter, mask, layer, tokens, sights, walls, stamp: "", sense, pictures, senseStamp: "", light, lights: new PIXI.Container(), lightStamp: "", overlay: senseOverlay(sense) };
  // Above the lighting and below the fog.
  canvas.environment.addChild(view.overlay);
  group.filters ??= [];
  group.filterArea ??= screen;
  group.filters.push(filter);
  feedLook = !!game.settings.get("eclipsephase", "visionEffects");
  canvas.app.ticker.add(update);
}

/**
 * Sets up the map filter: on with every scene drawn, off when it is torn down.
 * @returns {void}
 */
export function registerSightFilter() {
  Hooks.on("canvasReady", attach);
  Hooks.on("canvasTearDown", detach);
  Hooks.on("visibilityRefresh", softenSeen);
  Hooks.on("canvasTearDown", hardenSeen);
}
