import { PULSE, SCAN, SENSES, SIGHT, SWEEP, daylight, farShapes, fieldOfView, pulsePhase, runsCool, seesPlainly, sightIsCalm, sightPictures, sightScan, sweepTurn, wallLines } from "./senses.js";

// The map filter for sight by the rules. It draws the map sharp where it is seen clearly or
// already explored, blurred and pale where it is seen from afar or not looked at, and in the look
// of the chosen sight where another sight than plain sight looks.

// How many sources' fields of view are taken into account; with more, none is.
const FIELDS = 8;

// Rays per scan with points of light: two per point of a ring, as every other ring is offset.
const SCAN_RAYS = SCAN.rays * 2;

// Brightness of a picture that tells walls apart: behind no wall, one, two, and more.
const FRONTS = Object.freeze([1, 0.62, 0.38, 0.24]);

// How hard an edge must be for a radiograph to show it, and from where on it shows in full.
const FILM = Object.freeze({ faint: "0.7", hard: "1.5" });

// A number as the shaders read it.
const decimal = number => number.toFixed(4);

// The colour of the wall lines in a material scan: that of its outlines.
const LINE = SENSES.tRay.colour.map(part => part.toFixed(3)).join(", ");

// The brightest light of low-light sight; a sweep's walls are as bright.
const BRIGHT = "0.82, 0.95, 0.85";

// The arguments of the shader's glow() for something that fades behind a wiper or pulse.
const fading = ({ fades, least, most }, { lead }) => [lead, fades, least, most].map(decimal).join(", ");

// GLSL: how much of a place lies in a field of view, fading towards either side. The source's
// own space lies in it whole.
const CONE = `
  float inCone(vec2 to, vec2 ahead, float wide, float own, float edge, float band) {
    float away = length(to);
    if (wide >= 3.14 || away <= own) return 1.0;
    float inside = wide - acos(clamp(dot(to / away, ahead), -1.0, 1.0));
    if (inside <= 0.0) return 0.0;
    if (inside >= 1.5708) return 1.0;
    return smoothstep(0.0, max(away * sin(edge), band), away * sin(inside));
  }`;

// The map picture, judged pixel by pixel.
// - uMask: r own clear sight, g clear sight shared through a tacnet, b wall lines, a tokens
//   (1 drawn as they are, 0.5 drawn with a filter)
// - uVision: Foundry's mask of what the user sees right now, in r
// - uFields: the fields of view, g how much each looks at what it sees; uHasFields: they are drawn
// - uSense: what the sights draw: r sketches, g low light, b infrared, a where plain sight is off
// - uLight: r where light falls, g warmth of a standing light, b warmth of a carried light,
//   a bodies that run cool; uDay: daylight lies on the whole map
// - uFringe: view pixels by which what is seen may lie past the rim of what the sights draw
// - uScan: a row per scan, a place per ray: rg how far the ray gets as a part of the reach,
//   b what stops it (0 nothing, 0.5 a wall, 1 a body)
// - uScanAt: per scan its origin, the token's own radius and its reach; uDot: point radius in
//   map pixels; uFine: screen pixels per view pixel
// - uDepth: pictures that tell walls apart: a brightness, less per wall; b coverage (brightness
//   is a / b at a rim); r material scan, g radiograph
// - uSweeps, uSweepAt, uSweep: number of sweeps, per sweep its origin and reach, the wiper's direction
// - uPulses, uPulseAt, uPulse: number of pulsing sights, per sight its origin and reach, the pulse's phase
// - uSharps, uSharpAt: number of sights with a picture, per sight its origin and sharp range
// - uScanOnly, uMatterOnly, uFilmOnly, uSweepOnly: every sketch in the picture has that one look
const FILTER_FRAGMENT = `
  precision highp float;
  varying vec2 vTextureCoord;
  uniform sampler2D uSampler;
  uniform sampler2D uMask;
  uniform sampler2D uFog;
  uniform sampler2D uVision;
  uniform sampler2D uSense;
  uniform sampler2D uLight;
  uniform sampler2D uScan;
  uniform float uScans;
  uniform float uScanOnly;
  uniform float uDot;
  uniform float uFine;
  uniform vec4 uScanAt[${FIELDS}];
  uniform sampler2D uDepth;
  uniform float uHasDepth;
  uniform float uMatterOnly;
  uniform float uFilmOnly;
  uniform float uSweepOnly;
  uniform float uSweeps;
  uniform float uSweep;
  uniform vec3 uSweepAt[${FIELDS}];
  uniform float uPulses;
  uniform float uPulse;
  uniform vec3 uPulseAt[${FIELDS}];
  uniform float uSharps;
  uniform vec3 uSharpAt[${FIELDS}];
  uniform float uDay;
  uniform float uFringe;
  uniform highp vec4 inputSize;
  uniform highp vec4 outputFrame;
  uniform vec2 uScreen;
  uniform vec3 uStage;
  uniform vec4 uFogRect;
  uniform float uHasFog;
  uniform float uSoft;
  uniform float uFeed;
  uniform float uCalm;
  uniform float uHasSense;
  uniform float uHasVision;
  uniform sampler2D uFields;
  uniform float uHasFields;

  float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

  // How much somebody looks at a place right now: it is seen and lies in the field of view of
  // somebody who sees it.
  float lookedAt(vec2 pos, float seen) {
    if (uHasFields < 0.5 || seen < 0.001) return seen;
    return texture2D(uFields, pos / uScreen).g * seen;
  }

  // How much of the place lies past where the sights' pictures are sharp; set once per place.
  float gBeyond;

  // The map so many pixels beside the place; read further apart past where a picture is sharp.
  vec3 tap(float x, float y) {
    vec2 at = vTextureCoord + vec2(x, y) * (1.0 + gBeyond) * inputSize.zw;
    if (gBeyond < 0.001 || abs(x) + abs(y) > 0.001) return texture2D(uSampler, at).rgb;
    vec2 by = 3.0 * gBeyond * inputSize.zw;
    return (texture2D(uSampler, at + by).rgb + texture2D(uSampler, at - by).rgb + texture2D(uSampler, at + vec2(by.x, -by.y)).rgb + texture2D(uSampler, at + vec2(-by.x, by.y)).rgb) * 0.25;
  }

  // How much of a place lies past where the pictures are sharp; the sharpest sight counts.
  float beyond(vec2 pos) {
    vec2 at = (pos - uStage.xy) / uStage.z;
    float soft = 0.5 * uSoft / uStage.z;
    float far = 1.0;
    for (int i = 0; i < ${FIELDS}; i++) {
      if (float(i) >= uSharps) break;
      far = min(far, smoothstep(uSharpAt[i].z - soft, uSharpAt[i].z + soft, length(at - uSharpAt[i].xy)));
    }
    return far;
  }

  // How strongly the map keeps a place.
  float keptAt(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
    return texture2D(uFog, uv).r;
  }

  // Kept at full strength, ground was seen; at half or less it is known only vaguely.
  float knownAt(vec2 uv) { return smoothstep(0.6, 0.9, keptAt(uv)); }

  // What the sights draw at a place. Where the place is seen, what is drawn right next to it counts too.
  vec4 senseAt(vec2 uv, float seen) {
    vec4 sense = texture2D(uSense, uv);
    if (seen < 0.001 || max(max(sense.r, sense.g), max(sense.b, sense.a)) > 0.999) return sense;
    vec2 by = uFringe / uScreen;
    vec4 around = max(max(texture2D(uSense, uv + by), texture2D(uSense, uv - by)), max(texture2D(uSense, uv + vec2(by.x, -by.y)), texture2D(uSense, uv + vec2(-by.x, by.y))));
    return mix(sense, max(sense, around), seen);
  }

  vec3 blurred() {
    float s = 3.0;
    return (tap(-s, -s) + tap(0.0, -s) + tap(s, -s) + tap(-s, 0.0) + tap(0.0, 0.0) + tap(s, 0.0) + tap(-s, s) + tap(0.0, s) + tap(s, s)) / 9.0;
  }

  // Camera-feed look: colours shifted apart, and scanlines.
  vec3 feed(vec3 color) {
    vec2 shift = vec2(3.0 * inputSize.z, 0.0);
    color.r = texture2D(uSampler, vTextureCoord + shift).r;
    color.b = texture2D(uSampler, vTextureCoord - shift).b;
    return color * (1.0 - 0.25 * (0.5 + 0.5 * sin(gl_FragCoord.y * 1.0472)));
  }

  // Low-light look: shades of green up to almost white; light floods the picture.
  vec3 lowLight(vec3 color, float lit) {
    float l = min(lum(color) * 1.25, 1.0);
    l = mix(l, 0.95 + 0.05 * l, lit);
    vec3 green = mix(vec3(0.0, 0.06, 0.02), vec3(0.35, 1.0, 0.45), l);
    return mix(green, vec3(${BRIGHT}), smoothstep(0.7, 1.0, l));
  }

  // Infrared look: brighter is warmer. Ground from black through blue to yellow, living figures
  // from purple to white, machines from blue to yellow; warmth around lights lies on the ground.
  vec3 heat(float figure, float cool, float glow, float beam) {
    float l = lum(blurred());
    vec3 cold = vec3(0.0, 0.08, 0.4);
    vec3 hot = vec3(1.0, 0.9, 0.3);
    vec3 chill = vec3(0.1, 0.3, 0.85);
    vec3 red = vec3(0.9, 0.08, 0.1);
    vec3 orange = vec3(1.0, 0.5, 0.0);
    vec3 ground = l < 0.4 ? mix(vec3(0.0), cold, l / 0.4) : mix(cold, hot, (l - 0.4) / 0.6);
    if (glow > 0.001) {
      vec3 warmth = glow < 0.35 ? chill : glow < 0.65 ? mix(chill, hot, (glow - 0.35) / 0.3) : mix(hot, vec3(1.0, 0.45, 0.0), (glow - 0.65) / 0.35);
      ground = mix(ground, warmth, smoothstep(0.0, 0.3, glow));
    }
    if (beam > 0.001) {
      vec3 warmth = beam < 0.35 ? hot : beam < 0.7 ? mix(hot, orange, (beam - 0.35) / 0.35) : mix(orange, red, (beam - 0.7) / 0.3);
      ground = mix(ground, warmth, smoothstep(0.0, 0.3, beam));
    }
    if (figure < 0.001) return ground;
    vec3 yellow = vec3(1.0, 0.92, 0.3);
    vec3 living = l < 0.3 ? mix(vec3(0.4, 0.0, 0.55), red, l / 0.3)
      : l < 0.55 ? mix(red, orange, (l - 0.3) / 0.25)
      : l < 0.8 ? mix(orange, yellow, (l - 0.55) / 0.25)
      : mix(yellow, vec3(1.0, 1.0, 0.92), (l - 0.8) / 0.2);
    vec3 sky = vec3(0.15, 0.75, 0.9);
    vec3 lime = vec3(0.65, 0.92, 0.4);
    vec3 machine = l < 0.25 ? mix(vec3(0.05, 0.12, 0.55), chill, l / 0.25)
      : l < 0.5 ? mix(chill, sky, (l - 0.25) / 0.25)
      : l < 0.75 ? mix(sky, lime, (l - 0.5) / 0.25)
      : mix(lime, vec3(1.0, 0.95, 0.5), (l - 0.75) / 0.25);
    return mix(ground, mix(living, machine, cool), figure);
  }

  // How hard an edge the map has at the place, read so many pixels apart: nothing on even ground.
  float edges(float e) {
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
    return length(vec2(gx, gy)) * 3.0;
  }


  // Radiograph look: only hard edges, cold and bright on almost black; figures glow faintly.
  vec3 radiograph(float figure) {
    float l = lum(tap(0.0, 0.0));
    float edge = smoothstep(${FILM.faint}, ${FILM.hard}, edges(1.5) / (0.3 + 1.6 * l));
    vec3 ground = vec3(0.03, 0.05, 0.09) + l * vec3(0.04, 0.07, 0.12);
    vec3 film = mix(ground, vec3(0.74, 0.87, 1.0), edge);
    return film + vec3(0.07, 0.13, 0.22) * figure;
  }

  // A rougher edges() from four reads.
  float edgesRough(float e) {
    float gx = lum(tap(e, 0.0)) - lum(tap(-e, 0.0));
    float gy = lum(tap(0.0, e)) - lum(tap(0.0, -e));
    return length(vec2(gx, gy)) * 12.0;
  }

  // What the map shows in a wide ring around a place, eight places added up.
  vec3 around() {
    return tap(-7.0, 0.0) + tap(7.0, 0.0) + tap(0.0, -7.0) + tap(0.0, 7.0) + tap(-5.0, -5.0) + tap(5.0, -5.0) + tap(-5.0, 5.0) + tap(5.0, 5.0);
  }

  // The map blurred into areas, without its details.
  vec3 vague() {
    return blurred() * 0.5 + around() / 16.0;
  }

  // Material look: the map blurred into areas, its brightness in four steps of colour.
  vec3 material() {
    float l = lum(vague());
    float soft = 0.012;
    vec3 colour = mix(vec3(0.02, 0.07, 0.18), vec3(0.0, 0.25, 0.36), smoothstep(0.07 - soft, 0.07 + soft, l));
    colour = mix(colour, vec3(0.08, 0.55, 0.64), smoothstep(0.2 - soft, 0.2 + soft, l));
    return mix(colour, vec3(0.38, 0.84, 0.86), smoothstep(0.42 - soft, 0.42 + soft, l));
  }

  // What part of a turn a place lies behind a sweep's wiper; the nearest wiper counts.
  float swept(vec2 pos) {
    if (uCalm > 0.5) return 0.0;
    vec2 at = (pos - uStage.xy) / uStage.z;
    float ago = 1.0;
    float reached = 0.0;
    for (int i = 0; i < ${FIELDS}; i++) {
      if (float(i) >= uSweeps) break;
      vec2 to = at - uSweepAt[i].xy;
      if (length(to) > uSweepAt[i].z * 1.02) continue;
      ago = min(ago, fract((uSweep - atan(to.y, to.x)) / 6.2831853));
      reached = 1.0;
    }
    return mix(0.5, ago, reached);
  }

  // How long ago a pulse passed a place, as a part of the time between pulses; the latest counts.
  float pulsed(vec2 pos) {
    if (uCalm > 0.5) return 0.0;
    vec2 at = (pos - uStage.xy) / uStage.z;
    float ago = 1.0;
    float reached = 0.0;
    for (int i = 0; i < ${FIELDS}; i++) {
      if (float(i) >= uPulses) break;
      float share = length(at - uPulseAt[i].xy) / uPulseAt[i].z;
      if (share > 1.02) continue;
      ago = min(ago, fract(uPulse - min(share, 1.0) * ${decimal(PULSE.travel)}));
      reached = 1.0;
    }
    return mix(0.5, ago, reached);
  }

  // How brightly something shows that a wiper or pulse passed that long ago; as afterglow() in senses.js.
  float glow(float ago, float lead, float fades, float least, float most) {
    return mix(least, most, max(exp(-ago * fades), smoothstep(1.0 - lead, 1.0, ago)));
  }

  // Pulse look: outlines pulled out of a dim ground in the pulse's colour, sharp behind the
  // pulse, then fading and blurring; walls as nearly white lines; a ring of light at the pulse.
  vec3 pulse(vec2 pos, float lines) {
    float ago = pulsed(pos);
    float apart = mix(${decimal(PULSE.blur.sharp)}, ${decimal(PULSE.blur.vague)}, smoothstep(0.0, ${decimal(PULSE.blur.over)}, ago));
    float outline = clamp(edges(apart) * sqrt(${decimal(PULSE.blur.sharp)} / apart), 0.0, 1.0);
    vec3 colour = vec3(${PULSE.colour.map(decimal).join(", ")});
    vec3 ground = mix(colour * (lum(tap(0.0, 0.0)) * 0.3 + 0.06), mix(colour, vec3(1.0), 0.25) * 0.9, outline) * glow(ago, ${fading(PULSE.ground, PULSE)});
    ground += colour * ${decimal(PULSE.ring.most)} * exp(-ago * ${decimal(PULSE.ring.fades)}) * (1.0 - uCalm);
    return mix(ground, vec3(${PULSE.lines.map(decimal).join(", ")}) * glow(ago, ${fading(PULSE.walls, PULSE)}), lines);
  }

  // Sweep look: the map green, darker behind every wall, walls as lines; sharp with bright
  // outlines right behind the wiper, then vague and fading; a wedge of light at the wiper. In the
  // calm state the map is sharp everywhere and dimmed.
  vec3 sweep(vec2 pos, float front, float lines, float own) {
    float ago = swept(pos);
    float lit = mix(glow(ago, ${fading(SWEEP.ground, SWEEP)}), ${decimal(SWEEP.ground.most)}, own);
    float shown = smoothstep(${decimal(SWEEP.ground.least * 2)}, ${decimal(SWEEP.ground.least * 3)}, lit);
    float clear = glow(ago, ${fading({ fades: SWEEP.clear.fades, least: 0, most: 1 }, SWEEP)}) * (1.0 - own);
    float l = 0.35;
    float outline = 0.0;
    if (shown > 0.001) {
      vec3 here = tap(0.0, 0.0);
      float seen = min(lum((here + around()) / 9.0) * 1.8, 1.0);
      if (clear > 0.04) {
        seen = mix(seen, min(lum(here) * 1.8, 1.0), clear);
        outline = clamp(edgesRough(1.5) * 1.6, 0.0, 1.0) * clear * ${decimal(SWEEP.clear.lines)};
      }
      l = mix(l, seen, shown);
    }
    vec3 ground = mix(mix(vec3(0.05, 0.24, 0.11), vec3(0.24, 0.85, 0.36), l), vec3(0.62, 0.96, 0.68), outline) * lit;
    ground += vec3(0.1, 1.0, 0.2) * ${decimal(SWEEP.beam.most)} * exp(-ago * ${decimal(SWEEP.beam.fades)}) * (1.0 - own) * (1.0 - uCalm);
    ground *= front * mix(1.0, ${decimal(SWEEP.calm)}, uCalm);
    return mix(ground, vec3(${BRIGHT}) * glow(ago, ${fading(SWEEP.walls, SWEEP)}), lines);
  }

  // What a ray of a scan finds: how far it gets, in pixels of the map, and what stops it.
  vec2 rayEnd(float ray, float row, float reach) {
    vec4 end = texture2D(uScan, vec2((mod(ray, ${SCAN_RAYS}.0) + 0.5) / ${SCAN_RAYS}.0, (row + 0.5) / ${FIELDS}.0));
    return vec2((end.r * 65280.0 + end.g * 255.0) / 65535.0 * reach, end.b);
  }

  // How much of a place the point covers that lies where something stops a ray, just before it.
  float pointAtEnd(vec2 to, float ray, vec2 end, float size, float soft) {
    if (end.y < 0.25) return 0.0;
    float turn = ray * ${(Math.PI / SCAN.rays).toFixed(8)};
    vec2 centre = max(end.x - size, 0.0) * vec2(cos(turn), sin(turn));
    return 1.0 - smoothstep(size - soft, size + soft, distance(to, centre));
  }

  // How bright a point of a scan is on ground of a colour: never dark, so the points stay legible.
  float glint(vec3 ground) { return 0.25 + 0.75 * lum(ground); }

  // Points look at a place: brightness of the ground points, coverage by a point where a ray
  // ends at a wall or body, and whether a scan covers the place. Ground points lie on rings that
  // grow by the same part each, and run together where the screen cannot tell them apart. In the
  // calm state they run together everywhere, and no points mark where the rays end.
  vec3 scanned(vec2 pos, vec3 here) {
    vec2 at = (pos - uStage.xy) / uStage.z;
    float pixel = 1.0 / (uStage.z * uFine);
    float between = ${(Math.PI * 2 / SCAN.rays).toFixed(8)};
    float beside = ${(Math.PI / SCAN.rays).toFixed(8)};
    float grows = ${Math.log(1 + Math.PI * 2 / SCAN.rays).toFixed(8)};
    float ended = max(uDot * 1.3, pixel);
    float ground = 0.0;
    float stopped = 0.0;
    float covered = uScanOnly;
    for (int i = 0; i < ${FIELDS}; i++) {
      if (float(i) >= uScans) break;
      float row = float(i);
      vec2 to = at - uScanAt[i].xy;
      float away = length(to);
      float reach = uScanAt[i].w;
      if (away > reach) continue;
      if (away <= uScanAt[i].z) {
        covered = 1.0;
        ground = max(ground, glint(here));
        continue;
      }
      float turn = atan(to.y, to.x);
      float lower = floor(turn / beside);
      vec2 low = rayEnd(lower, row, reach);
      vec2 high = rayEnd(lower + 1.0, row, reach);
      if (away > max(low.x, high.x) * 1.03 + uDot) {
        if (max(low.y, high.y) > 0.75) covered = 1.0;
        continue;
      }
      covered = 1.0;
      float soft = 0.5 * pixel;
      stopped = max(stopped, max(
        max(pointAtEnd(to, lower - 1.0, rayEnd(lower - 1.0, row, reach), ended, soft), pointAtEnd(to, lower, low, ended, soft)),
        max(pointAtEnd(to, lower + 1.0, high, ended, soft), pointAtEnd(to, lower + 2.0, rayEnd(lower + 2.0, row, reach), ended, soft))));

      float ring = floor(log(away) / grows + 0.5);
      float radius = exp(ring * grows);
      float odd = mod(ring, 2.0);
      float ray = floor(turn / between - odd * 0.5 + 0.5);
      float along = (ray + odd * 0.5) * between;
      vec2 centre = radius * vec2(cos(along), sin(along));
      float cell = radius * between;
      float size = max(min(cell * 0.3, uDot), 0.75 * pixel);
      vec2 end = rayEnd(2.0 * ray + odd, row, reach);
      float room = end.x - (end.y > 0.25 ? 2.0 * ended : 0.0);
      float point = (1.0 - smoothstep(size - soft, size + soft, distance(to, centre))) * step(radius + size, room);
      float dense = max(uCalm, 1.0 - smoothstep(2.5, 5.0, cell / pixel));
      float single = 0.0;
      if (point > 0.001 && dense < 0.999) single = point * glint(texture2D(uSampler, vTextureCoord + (centre - to) * uStage.z * inputSize.zw).rgb);
      vec2 nearest = turn / beside - lower < 0.5 ? low : high;
      float run = 0.6 * glint(here) * step(away, nearest.x - (nearest.y > 0.25 ? 2.0 * ended : 0.0));
      ground = max(ground, mix(single, run, dense));
    }
    return vec3(ground, stopped * (1.0 - uCalm), covered);
  }

  void main() {
    gBeyond = 0.0;
    vec4 base = texture2D(uSampler, vTextureCoord);
    vec2 pos = vTextureCoord * inputSize.xy + outputFrame.xy;
    vec4 mask = texture2D(uMask, pos / uScreen);
    float seen = uHasVision > 0.5 ? texture2D(uVision, pos / uScreen).r : 1.0;
    vec4 sense = uHasSense > 0.5 ? senseAt(pos / uScreen, seen) : vec4(0.0);
    float clear = max(mask.r, mask.g);
    float shape = min(mask.a * 2.0, 1.0);
    float figure = shape * seen;
    float body = max(mask.a * 2.0 - 1.0, 0.0);
    float fed = uFeed * mask.g * (1.0 - mask.r) * seen * (1.0 - max(max(sense.r, sense.g), max(sense.b, sense.a)));

    float sharp = clear;
    float kept = clear;
    if (clear <= 0.999) {
      float known = 0.0;
      if (uHasFog > 0.5) {
        vec2 uv = ((pos - uStage.xy) / uStage.z - uFogRect.xy) / uFogRect.zw;
        vec2 reach = (uSoft / uStage.z) * 0.5 / uFogRect.zw;
        for (int i = -1; i <= 1; i++) {
          for (int j = -1; j <= 1; j++) known += knownAt(uv + vec2(float(i), float(j)) * reach);
        }
        known = max(knownAt(uv), known / 9.0);
        if (sense.a > 0.001) kept = max(clear, smoothstep(0.0, 0.4, keptAt(uv)));
      }
      sharp = max(clear, smoothstep(0.0, 1.0, known) * (1.0 - figure));
    }

    float looked = max(clear, lookedAt(pos, seen)) * (1.0 - sense.a);
    vec3 color = mix(mix(vec3(lum(base.rgb)), base.rgb, 0.2), base.rgb, looked);
    float drawn = max(sense.r, sense.b);
    float plain = clamp((seen - drawn) / max(1.0 - drawn, 0.001), 0.0, 1.0);
    if (uCalm < 0.5 && sharp <= 0.999 && drawn <= 0.999) {
      vec3 blur = blurred();
      vec3 far = mix(vec3(lum(blur)), blur, 0.2) * 0.75;
      color = mix(far, color, sharp);
    }
    if (fed > 0.001) color = mix(color, feed(color), fed);
    if (sense.a > 0.001) color *= 1.0 - sense.a * (1.0 - max(kept * (1.0 - shape), plain));
    if (sense.g > 0.001) color = mix(color, lowLight(color, max(uDay, texture2D(uLight, pos / uScreen).r)), sense.g);
    if (uCalm < 0.5 && uSharps > 0.5 && drawn > 0.001) gBeyond = beyond(pos);
    float weaker = 1.0 - 0.3 * gBeyond;
    if (sense.b > 0.001) {
      vec4 warmth = texture2D(uLight, pos / uScreen);
      color = mix(color, heat(body, warmth.a, warmth.g, warmth.b) * weaker * base.a, sense.b);
    }
    if (sense.r > 0.001) {
      vec3 scan = uScans > 0.5 ? scanned(pos, base.rgb) : vec3(0.0);
      vec3 drawing;
      if (scan.z > 0.5) drawing = mix(vec3(1.0, 0.12, 0.08) * scan.x * (1.0 - mask.b), vec3(1.0, 0.45, 0.35), scan.y);
      else {
        vec4 depth = uHasDepth > 0.5 ? texture2D(uDepth, pos / uScreen) : vec4(0.0);
        float front = depth.b > 0.01 ? min(depth.a / depth.b, 1.0) : 1.0;
        float scans = uMatterOnly > 0.5 ? 1.0 : clamp(depth.r / sense.r, 0.0, 1.0);
        float films = uFilmOnly > 0.5 ? 1.0 : clamp(depth.g / sense.r, 0.0, 1.0 - scans);
        float sweeps = uSweepOnly > 0.5 ? 1.0 : uSweeps > 0.5 ? clamp(depth.b / sense.r, 0.0, 1.0 - scans - films) : 0.0;
        float sketched = 1.0 - scans - films - sweeps;
        drawing = vec3(0.0);
        if (sketched > 0.001) drawing += pulse(pos, mask.b) * front * sketched;
        if (films > 0.001) drawing += radiograph(shape) * (1.0 - mask.b) * front * films;
        if (scans > 0.001) drawing += mix(material() * front, vec3(${LINE}), mask.b) * scans;
        if (sweeps > 0.001) drawing += sweep(pos, front, mask.b, body) * sweeps;
      }
      color = mix(color, drawing * weaker * base.a, sense.r);
    }
    gl_FragColor = vec4(color, base.a);
  }`;

// GLSL: one source's clear sight, fading out over the passage; shared sight in g, own in r.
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

// GLSL: how much of a place lies in the field of view of the source a mesh is drawn for.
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

// GLSL: one light. r where it shines, full in bright light and less through dim light; its
// warmth in g for a standing light and in b for a carried one.
const LIGHT_FRAGMENT = `
  precision highp float;
  varying vec2 vPosition;
  uniform vec2 uCenter;
  uniform float uNear;
  uniform float uSoft;
  uniform float uOwn;
  uniform float uGlow;
  uniform float uCarried;

  void main() {
    float away = distance(vPosition, uCenter);
    float glow = 1.0 - smoothstep(uOwn, uGlow, away);
    gl_FragColor = vec4(1.0 - smoothstep(uNear, uNear + uSoft, away), glow * (1.0 - uCarried), glow * uCarried, 0.0);
  }`;

// GLSL: one part of a sight's picture. Each corner says how far along its line from the source
// it lies, and how much of that end is the end of the reach and not a wall.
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

// GLSL: the look's channel, fading out before the end of the reach and towards the sides of the
// field of view. Alpha marks where plain sight is off; uWhole writes the part into b as well.
const PICTURE_FRAGMENT = `
  precision highp float;
  varying vec2 vPosition;
  varying vec2 vRim;
  uniform float uNear;
  uniform float uSoft;
  uniform vec4 uChannel;
  uniform float uWhole;
  ${FIELD}

  void main() {
    float away = distance(vPosition, uCenter);
    float full = 1.0 - smoothstep(uNear, uNear + uSoft, away);
    if (vRim.x > 0.0001) {
      float left = away * (1.0 - vRim.x) / vRim.x;
      full = min(full, mix(1.0, smoothstep(0.0, uSoft, left), clamp(vRim.y / vRim.x, 0.0, 1.0)));
    }
    float field = inField(vPosition);
    vec3 shown = uChannel.rgb * full * field;
    gl_FragColor = vec4(shown.rg, max(shown.b, uWhole), uChannel.a);
  }`;

// GLSL: one source's field of view, laid on what that source sees itself. r how much of a place
// it shows: fading towards the sides of the field and over the last stretch of its reach. g how
// much it looks at the place. Hearing shows all round and looks at nothing.
const FIELD_FRAGMENT = `
  precision highp float;
  varying vec2 vPosition;
  uniform float uNear;
  uniform float uSoft;
  uniform float uWhole;
  ${FIELD}

  void main() {
    float looked = inField(vPosition) * (1.0 - uWhole);
    float within = 1.0 - smoothstep(uNear, uNear + uSoft, distance(vPosition, uCenter));
    gl_FragColor = vec4(max(looked, uWhole) * within, looked, 0.0, 0.0);
  }`;

// GLSL: what the user sees right now, softened where a field of view, far sight or hearing ends.
// Where a picture switches plain sight off, only the picture counts; where it fades out, what
// is seen plainly beside it takes over.
// It is laid on as a minimum and writes no alpha: Foundry's blur of the mask drops whatever has
// less than full alpha.
// - uFields: the fields of view, r how much each shows of what it sees
// - uSense, uScreen, uStage: what the sights draw, and where the map lies in it
const SOFT_FRAGMENT = `
  precision highp float;
  varying vec2 vPosition;
  uniform sampler2D uFields;
  uniform sampler2D uSense;
  uniform float uHasSense;
  uniform vec2 uScreen;
  uniform vec3 uStage;

  void main() {
    vec2 at = (vPosition * uStage.z + uStage.xy) / uScreen;
    float shown = texture2D(uFields, at).r;
    if (uHasSense > 0.5) {
      vec4 sense = texture2D(uSense, at);
      float drawn = max(sense.r, sense.b);
      shown = min(shown * (1.0 - sense.a * drawn) + drawn, 1.0);
    }
    gl_FragColor = vec4(vec3(shown), 0.0);
  }`;

// GLSL: the walls a sketch shows, as lines in b of the mask, fading towards either side.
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
const CHANNELS = Object.freeze({ pulse: [1, 0, 0], points: [1, 0, 0], material: [1, 0, 0], radiograph: [1, 0, 0], sweep: [1, 0, 0], lowLight: [0, 1, 0], infrared: [0, 0, 1] });

// Where a picture that tells walls apart names its look in the depth mask: r and g. A sweep is neither.
const DEPTH_LOOKS = Object.freeze({ material: [1, 0], radiograph: [0, 1], sweep: [0, 0] });

// The looks a picture can be drawn in alone, and what tells the map picture so.
const ALONE = Object.freeze({ material: "uMatterOnly", radiograph: "uFilmOnly", sweep: "uSweepOnly" });

/**
 * Whether every picture that goes into the red of that mask has one look.
 * @param {{look: String}[]} pictures - The parts of the sights' pictures
 * @param {String} look - The look
 * @returns {Boolean} True when no other such look is drawn
 */
const drawnOnlyAs = (pictures, look) => pictures.every(picture => !CHANNELS[picture.look][0] || picture.look === look);

// GLSL: what the sights draw once more over the finished map, since lighting has darkened the
// map underneath. Covers the whole view.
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
    float over = max(max(sense.r, sense.g), sense.b);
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
 * Whether a sight or sense found a token, so that its mark stands for it. The mark of a token
 * seen from afar does not count: the token is seen itself.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True for a found token
 */
const foundBySense = token => !!token.detectionFilter && !token.detectionFilter.far;

/**
 * The tokens the user notices that have a picture: drawn as they are or with a filter. A token
 * shown as a blip has none.
 * @returns {Object[]} The tokens
 */
function seenTokens() {
  return canvas.tokens.placeables.filter(token => token.visible && !token.detectionFilter?.alone && token.mesh && !token.mesh.destroyed && token.mesh.texture?.valid);
}

/**
 * A stamp of everything the mask of clear sight depends on; the mask is redrawn when it changes.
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
  for (const token of tokens) parts.push(`${shapeStamp(token)}:${foundBySense(token) ? 1 : 0}`);
  return parts.join("|");
}

/**
 * A stamp of everything the shape of a token depends on.
 * @param {Object} token - The token
 * @returns {String} The stamp
 */
function shapeStamp(token) {
  const mesh = token.mesh;
  return `${token.id}:${mesh.position.x}:${mesh.position.y}:${mesh.scale.x}:${mesh.scale.y}:${mesh.rotation}:${mesh.texture.baseTexture?.uid}`;
}

/**
 * A stamp of everything the mask of what the sights draw depends on.
 * @param {{width: Number, height: Number}} screen - The size of the view
 * @param {{tx: Number, ty: Number, a: Number}} stage - Where the map lies in the view, and its zoom
 * @param {{source: Object, id: String, reach: Number, bodies: String}[]} pictures - The parts of the sights' pictures
 * @param {Number} soft - The width of the passage in map pixels
 * @returns {String} The stamp
 */
export function pictureStamp(screen, stage, pictures, soft) {
  const parts = [screen.width, screen.height, stage.tx, stage.ty, stage.a, soft];
  for (const { source, id, reach, bodies } of pictures) parts.push(`${source.sourceId}:${source.updateId}:${id}:${reach}${bodies ? `:${bodies}` : ""}`);
  return parts.join("|");
}

/**
 * A stamp of everything the mask of where light falls depends on.
 * @param {{width: Number, height: Number}} screen - The size of the view
 * @param {{tx: Number, ty: Number, a: Number}} stage - Where the map lies in the view, and its zoom
 * @param {Object[]} lights - The light sources
 * @param {Object[]} [cool] - The tokens whose bodies run cool
 * @returns {String} The stamp
 */
export function lightStamp(screen, stage, lights, cool = []) {
  const parts = [screen.width, screen.height, stage.tx, stage.ty, stage.a];
  for (const light of lights) parts.push(`${light.sourceId}:${light.updateId}:${light.x}:${light.y}:${light.data.bright}:${light.data.dim}`);
  for (const token of cool) parts.push(shapeStamp(token));
  return parts.join("|");
}

/**
 * The triangles of a source's clear sight: its line of sight, and the rim of raised surfaces it
 * sees from below.
 * @param {Number[]} points - The outline of the line of sight, x and y in turn
 * @param {Function} earcut - Cuts an outline into triangles
 * @param {{vertices: Float32Array, indices: Uint16Array|Uint32Array}} [rim] - The rim, already cut into triangles
 * @returns {{vertices: Float32Array, indices: Number[]}} The corner points, and three per triangle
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
 * The corner points and triangles that draw walls as lines of one width.
 * @param {{ax: Number, ay: Number, bx: Number, by: Number}[]} walls - The walls
 * @param {Number} width - Line width in map pixels
 * @returns {{vertices: Float32Array, sides: Float32Array, indices: Number[]}} Four corner points per wall, the side each lies on, and two triangles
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
 * The triangles of a picture part that passes walls: a fan from the source to its outline.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {{x: Number, y: Number}} centre - Where the source stands
 * @param {Boolean[]} [stopped] - Per point whether a wall stops the sight there
 * @param {Number[]} [shares] - Per point how much of its line the fan covers; all of it by default
 * @returns {{vertices: Float32Array, rims: Float32Array, indices: Number[]}} The corner points; per corner how far along its line it lies and whether the reach ends there; three corners per triangle
 */
export function fanTriangles(points, centre, stopped = [], shares = []) {
  const count = points.length / 2;
  if (count < 2) return { vertices: new Float32Array(0), rims: new Float32Array(0), indices: [] };
  const vertices = new Float32Array(points.length + 2);
  vertices.set([centre.x, centre.y]);
  const rims = new Float32Array(points.length + 2);
  const indices = [];
  for (let index = 0; index < count; index++) {
    const share = shares[index] ?? 1;
    vertices.set([centre.x + (points[index * 2] - centre.x) * share, centre.y + (points[index * 2 + 1] - centre.y) * share], (index + 1) * 2);
    rims.set([share, stopped[index] ? 0 : share], (index + 1) * 2);
    indices.push(0, index + 1, ((index + 1) % count) + 1);
  }
  return { vertices, rims, indices };
}

/**
 * How much of every line from a source to its outline lies before the wall that counts.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {{x: Number, y: Number}} centre - Where the source stands
 * @param {Number[][]} passed - Per point where the walls stand that its line passes
 * @param {Number} walls - How many walls may lie before the one that counts
 * @returns {Number[]} Per point the share of its line; 1 where it passes no such wall
 */
export function sharesBefore(points, centre, passed, walls) {
  return passed.map((ways, index) => {
    const at = ways[walls];
    const away = Math.hypot(points[index * 2] - centre.x, points[index * 2 + 1] - centre.y);
    return at === undefined || !(away > 0) ? 1 : Math.min(at / away, 1);
  });
}

/**
 * How far from a light its warmth shows: a part of its reach for a standing light, a short
 * stretch past the token's rim for a carried one.
 * @param {Number} dim - The light's reach in pixels
 * @param {Number|null} own - The carrying token's radius in pixels, null for a standing light
 * @param {Number} metre - Pixels per metre
 * @returns {Number} Distance from the light's middle in pixels
 */
export function glowReach(dim, own, metre) {
  return own === null ? dim * SIGHT.glow : own + SIGHT.beam * metre;
}

/**
 * A stamp of everything the picture of the fields of view depends on; it is redrawn when it
 * changes.
 * @param {{width: Number, height: Number}} screen - The size of the view
 * @param {{tx: Number, ty: Number, a: Number}} stage - Where the map lies in the view, and its zoom
 * @param {{source: Object, x: Number, y: Number, facing: Number, half: Number, own: Number, heard: Number, far: Number, drawn: Boolean}[]} fields - Per source the source, its position and its field of view
 * @returns {String} The stamp
 */
export function fieldStamp(screen, stage, fields) {
  const parts = [screen.width, screen.height, stage.tx, stage.ty, stage.a];
  for (const { source, x, y, facing, half, own, heard, far, drawn } of fields) parts.push(`${source.sourceId}:${source.updateId}:${x}:${y}:${facing}:${half}:${own}:${heard}:${far}:${drawn ? 1 : 0}`);
  return parts.join("|");
}

/**
 * Where the sights stand that draw an animated look, as the shader reads it. A sight with
 * several picture parts counts once.
 * @param {{look: String, source: {x: Number, y: Number}, reach: Number}[]} pictures - The parts of the sights' pictures
 * @param {String} look - "sweep" or "pulse"
 * @returns {{count: Number, places: Float32Array}} Their number, and x, y and reach each
 */
export function packTimed(pictures, look) {
  const sights = pictures.filter((picture, index) => picture.look === look && pictures.findIndex(other => other.look === look && other.source === picture.source) === index).slice(0, FIELDS);
  const places = new Float32Array(FIELDS * 3);
  sights.forEach(({ source, reach }, index) => places.set([source.x, source.y, reach], index * 3));
  return { count: sights.length, places };
}

/**
 * Where the sights stand whose pictures have a sharp range, as the shader reads it. Empty
 * unless one goes on past its range; low light is left out.
 * @param {{plain: Boolean, part: Number, source: {x: Number, y: Number}, reach: Number, sharp: Number}[]} pictures - The parts of the sights' pictures
 * @returns {{count: Number, places: Float32Array}} Their number, and x, y and sharp range each
 */
export function packSharp(pictures) {
  const sights = pictures.filter(picture => !picture.plain && picture.part === 0).slice(0, FIELDS);
  const places = new Float32Array(FIELDS * 3);
  if (!sights.some(picture => picture.sharp < picture.reach)) return { count: 0, places };
  sights.forEach(({ source, sharp }, index) => places.set([source.x, source.y, sharp], index * 3));
  return { count: sights.length, places };
}

/**
 * Writes what a scan's rays find into the bytes the shader reads: per ray two bytes for how far
 * it gets, one for what stops it, one full.
 * @param {Uint8Array} bytes - The bytes of all scans, a row per scan
 * @param {Number} row - Which scan
 * @param {{reach: Number, ends: Float32Array, hits: Uint8Array}} scan - As sightScan gives it
 * @returns {void}
 */
export function packScan(bytes, row, { reach, ends, hits }) {
  for (let ray = 0; ray < ends.length; ray++) {
    const part = Math.round(Math.min(ends[ray] / reach, 1) * 65535);
    const at = (row * ends.length + ray) * 4;
    bytes[at] = part >> 8;
    bytes[at + 1] = part & 255;
    bytes[at + 2] = [0, 128, 255][hits[ray]];
    bytes[at + 3] = 255;
  }
}

/**
 * Shapes the mesh of wall lines: the walls of every source that looks with a sketching sight.
 * @param {Object} mesh - The mesh
 * @param {Object[]} sources - The sight sources
 * @param {Number} zoom - The view's zoom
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
 * Shapes a source's clear sight: its line of sight up to clear sight and the passage.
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
 * Shapes what a source's field of view shows: its line of sight up to far sight, or its hearing
 * all round.
 * @param {Object} mesh - The mesh drawn for it
 * @param {{source: Object, far: Number, heard: Number}} field - The source and its field of view
 * @param {Boolean} hearing - Whether the mesh is drawn for the source's hearing
 * @returns {void}
 */
function shapeField(mesh, { source, far, heard }, hearing) {
  const metre = canvas.dimensions.distancePixels;
  shapeMesh(mesh, `${source.sourceId}:${source.updateId}:${hearing ? "heard" : far}`, () => {
    const los = source.los;
    if (hearing) return cutShape(farShapes(source).around);
    return cutShape(far >= los.config.radius ? los : los.applyConstraint(new PIXI.Circle(source.x, source.y, far)));
  });
  const reach = hearing ? heard : far;
  const soft = hearing ? Math.min(SIGHT.rim * metre, heard) : SIGHT.passage * metre;
  fadeMesh(mesh, source, reach - soft, soft);
  mesh.shader.uniforms.uWhole = hearing ? 1 : 0;
}

/**
 * Shapes one part of a sight's picture and sets its look. With a layer, the part ends at the
 * next wall and carries that layer's brightness.
 * @param {Object} mesh - The mesh drawn for the part
 * @param {{source: Object, part: Number, id: String, look: String, plain: Boolean, shape: Object, reach: Number, fade: Number, stopped: Boolean[], passed: Number[][]}} picture - The part, as sightPictures gives it
 * @param {{walls: Number, front: Number}} [layer] - How many walls may lie between, and the brightness behind them
 * @returns {void}
 */
function shapePicture(mesh, picture, layer = null) {
  const { source, part, id, look, plain, shape, reach, fade, stopped, passed, bodies } = picture;
  const whole = !layer || layer.walls === FRONTS.length - 1;
  shapeMesh(mesh, `${source.sourceId}:${source.updateId}:${id}:${part}:${reach}:${layer?.walls ?? ""}:${bodies ?? ""}`, () => {
    if (stopped) return fanTriangles(shape.points, source, stopped, whole ? [] : sharesBefore(shape.points, source, passed, layer.walls));
    const cut = cutShape(shape);
    return { ...cut, rims: new Float32Array(cut.vertices.length) };
  });
  fadeMesh(mesh, source, reach - fade, fade);
  mesh.shader.uniforms.uChannel = layer ? [...(DEPTH_LOOKS[look] ?? [0, 0]), 0, layer.front] : [...CHANNELS[look], plain ? 0 : 1];
  mesh.shader.uniforms.uWhole = layer ? 1 : 0;
}

/**
 * Cuts a shape into triangles: its outline, and the rim of raised surfaces it shows from below.
 * @param {Object} shape - The shape
 * @returns {{vertices: Float32Array, indices: Number[]}} The corner points, and three per triangle
 */
function cutShape(shape) {
  return sightTriangles(shape.points ?? [], PIXI.utils.earcut, shape.surfaceExposure?.triangulation);
}

/**
 * Gives a mesh new triangles when its stamp has changed.
 * @param {Object} mesh - The mesh
 * @param {String} stamp - What the shape depends on
 * @param {Function} cut - Returns vertices, indices and, for a picture part, rims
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
 * Sets where a mesh is full and where it fades: beyond a distance from its source, and towards
 * the sides of the source's field of view.
 * @param {Object} mesh - The mesh
 * @param {Object} source - The vision source at its centre
 * @param {Number} near - How far it is full, in map pixels
 * @param {Number} soft - Width of the fade beyond that, in map pixels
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
 * The mesh for the wall lines of a sketch. Where two lines overlap, the fuller one counts.
 * @returns {Object} The mesh
 */
function wallMesh() {
  const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", new Float32Array(6), 2).addAttribute("aSide", new Float32Array(3), 1).addIndex(new Uint16Array(3));
  const mesh = new PIXI.Mesh(geometry, PIXI.Shader.from(WALL_VERTEX, WALL_FRAGMENT));
  mesh.blendMode = PIXI.BLEND_MODES.MAX_COLOR;
  mesh.filled = false;
  return mesh;
}

// The shaders a mesh is drawn with, by what it is drawn for.
const SHADERS = Object.freeze({ sight: [SIGHT_VERTEX, SIGHT_FRAGMENT], picture: [PICTURE_VERTEX, PICTURE_FRAGMENT], light: [SIGHT_VERTEX, LIGHT_FRAGMENT], field: [SIGHT_VERTEX, FIELD_FRAGMENT] });

/**
 * A mesh for one source's clear sight, one picture part, one light or one field of view. Where
 * two overlap, the fuller one counts.
 * @param {String} [kind] - "sight", "picture", "light" or "field"
 * @returns {Object} The mesh
 */
function sightMesh(kind = "sight") {
  const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", new Float32Array(6), 2);
  if (kind === "picture") geometry.addAttribute("aRim", new Float32Array(6), 2);
  geometry.addIndex(new Uint16Array(3));
  const uniforms = { uCenter: [0, 0], uNear: 0, uSoft: 1, uShared: 0, uChannel: [0, 0, 0, 0], uAhead: [1, 0], uHalf: Math.PI, uEdge: 0, uBand: 0, uOwn: 0, uGlow: 1, uCarried: 0, uWhole: 0 };
  const mesh = new PIXI.Mesh(geometry, PIXI.Shader.from(...SHADERS[kind], uniforms));
  mesh.blendMode = PIXI.BLEND_MODES.MAX_COLOR;
  mesh.filled = false;
  return mesh;
}

/**
 * Fills a container with one black sprite per token, placed like the token's own picture.
 * @param {Object} container - The container
 * @param {Object[]} tokens - The tokens
 * @param {Function} [strength] - Returns how strongly a token's shape is drawn
 * @returns {void}
 */
function tokenShapes(container, tokens, strength = () => 1) {
  while (container.children.length < tokens.length) {
    const sprite = container.addChild(new PIXI.Sprite());
    sprite.tint = 0x000000;
  }
  container.children.forEach((sprite, index) => {
    const mesh = tokens[index]?.mesh;
    sprite.visible = !!mesh;
    sprite.texture = mesh?.texture ?? PIXI.Texture.EMPTY;
    if (!mesh) return;
    sprite.anchor.copyFrom(mesh.anchor);
    sprite.position.copyFrom(mesh.position);
    sprite.scale.copyFrom(mesh.scale);
    sprite.rotation = mesh.rotation;
    sprite.alpha = strength(tokens[index]);
  });
}

/**
 * Redraws the mask: the noticed tokens, the clear sight of every source that looks with plain
 * sight, and the wall lines.
 * @param {Object[]} sources - The sight sources
 * @param {Object[]} tokens - The seen tokens
 * @param {Number} soft - The width of the passage in map pixels
 * @param {Object} stage - The transform from the map to the view
 * @returns {void}
 */
function drawMask(sources, tokens, soft, stage) {
  const screen = canvas.app.renderer.screen;
  if ((view.mask.width !== screen.width) || (view.mask.height !== screen.height)) view.mask.resize(screen.width, screen.height);

  tokenShapes(view.tokens, tokens, token => (foundBySense(token) ? 0.5 : 1));

  while (view.sights.children.length < sources.length) view.sights.addChild(sightMesh());
  view.sights.children.forEach((mesh, index) => {
    if (sources[index] && seesPlainly(sources[index].object)) shapeSight(mesh, sources[index], soft);
    else mesh.visible = false;
  });
  shapeWalls(view.walls, sources, stage.a);

  canvas.app.renderer.render(view.layer, { renderTexture: view.mask, clear: true, transform: stage });
}

/**
 * Redraws the mask of what the sights draw, and the depth mask: a part that tells walls apart
 * is drawn once per layer of FRONTS.
 * @param {Object[]} pictures - The parts of the sights' pictures
 * @param {Object} stage - The transform from the map to the view
 * @returns {void}
 */
function drawSense(pictures, stage) {
  const screen = canvas.app.renderer.screen;
  if ((view.sense.width !== screen.width) || (view.sense.height !== screen.height)) view.sense.resize(screen.width, screen.height);

  while (view.pictures.children.length < pictures.length) view.pictures.addChild(sightMesh("picture"));
  view.pictures.children.forEach((mesh, index) => {
    if (pictures[index]) shapePicture(mesh, pictures[index]);
    else mesh.visible = false;
  });

  canvas.app.renderer.render(view.pictures, { renderTexture: view.sense, clear: true, transform: stage });

  const layers = pictures.filter(picture => picture.depth)
    .flatMap(picture => (picture.passed ? FRONTS.map((front, walls) => ({ picture, walls, front })) : [{ picture, walls: 0, front: FRONTS[0] }]));
  if (!layers.length) return;
  if ((view.depth.width !== screen.width) || (view.depth.height !== screen.height)) view.depth.resize(screen.width, screen.height);
  while (view.fronts.children.length < layers.length) view.fronts.addChild(sightMesh("picture"));
  view.fronts.children.forEach((mesh, index) => {
    if (layers[index]) shapePicture(mesh, layers[index].picture, layers[index]);
    else mesh.visible = false;
  });

  canvas.app.renderer.render(view.fronts, { renderTexture: view.depth, clear: true, transform: stage });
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
 * Redraws the mask of where light falls: the cool bodies, then every light with its warmth.
 * @param {Object[]} lights - The light sources
 * @param {Object[]} cool - The tokens whose bodies run cool
 * @param {Object} stage - The transform from the map to the view
 * @returns {void}
 */
function drawLights(lights, cool, stage) {
  const screen = canvas.app.renderer.screen;
  if ((view.light.width !== screen.width) || (view.light.height !== screen.height)) view.light.resize(screen.width, screen.height);

  tokenShapes(view.cool, cool);
  while (view.lights.children.length < lights.length) view.lights.addChild(sightMesh("light"));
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
    const own = light.object?.document?.documentName === "Token" ? light.object.externalRadius : null;
    uniforms.uCarried = own === null ? 0 : 1;
    uniforms.uOwn = own ?? 0;
    uniforms.uGlow = Math.max(glowReach(dim, own, canvas.dimensions.distancePixels), uniforms.uOwn + 0.001);
  });

  canvas.app.renderer.render(view.lit, { renderTexture: view.light, clear: true, transform: stage });
}

/**
 * Brings the filter up to date before every frame. It rests while nobody sees by the rules.
 * @returns {void}
 */
function update() {
  if (!view || !canvas?.ready) return;
  canvas.stage.transform.updateLocalTransform();
  const stage = canvas.stage.localTransform;
  const screen = canvas.app.renderer.screen;
  const fields = shownFields();
  showFields(fields, screen, stage);
  const sources = sightSources();
  view.filter.enabled = sources.length > 0;
  if (!sources.length) {
    view.overlay.visible = false;
    softenByPictures(false);
    return;
  }

  const soft = SIGHT.passage * canvas.dimensions.distancePixels;
  const uniforms = view.filter.uniforms;
  uniforms.uHasFields = fields ? 1 : 0;
  uniforms.uScreen = [screen.width, screen.height];
  uniforms.uStage = [stage.tx, stage.ty, stage.a];
  uniforms.uSoft = Math.max(soft * stage.a, 0.001);
  const seen = canvas.masks?.vision?.renderTexture;
  uniforms.uCalm = sightIsCalm() ? 1 : 0;
  uniforms.uFeed = feedLook && !uniforms.uCalm && seen?.valid ? 1 : 0;
  uniforms.uVision = seen?.valid ? seen : PIXI.Texture.EMPTY;
  uniforms.uHasVision = seen?.valid ? 1 : 0;
  uniforms.uFringe = 1.5 + (canvas.blur?.enabled ? canvas.blur.strength * stage.a : 0);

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
  if (!pictures.length) {
    softenByPictures(false);
    return;
  }
  readScans(sources, pictures);
  const map = canvas.primary.renderTexture;
  view.overlay.shader.uniforms.uScreen = [screen.width, screen.height];
  view.overlay.shader.uniforms.uMap = map?.valid ? map : PIXI.Texture.EMPTY;
  const floods = pictures.some(picture => picture.look === "lowLight");
  const warm = pictures.some(picture => picture.look === "infrared");
  uniforms.uDay = floods && daylight() ? 1 : 0;
  if (warm || (floods && !uniforms.uDay)) {
    const lights = shiningLights();
    const cool = warm ? tokens.filter(runsCool) : [];
    const stamp = lightStamp(screen, stage, lights, cool);
    if (stamp !== view.lightStamp) {
      view.lightStamp = stamp;
      drawLights(lights, cool, stage);
    }
  }
  const looks = new Set(pictures.map(picture => picture.look));
  uniforms.uHasDepth = pictures.some(picture => picture.depth) ? 1 : 0;
  for (const [look, only] of Object.entries(ALONE)) uniforms[only] = looks.has(look) && drawnOnlyAs(pictures, look) ? 1 : 0;
  const sweeps = packTimed(pictures, "sweep");
  uniforms.uSweeps = sweeps.count;
  if (sweeps.count) {
    uniforms.uSweepAt = sweeps.places;
    uniforms.uSweep = sweepTurn(canvas.app.ticker.lastTime);
  }
  const pulses = packTimed(pictures, "pulse");
  uniforms.uPulses = pulses.count;
  if (pulses.count) {
    uniforms.uPulseAt = pulses.places;
    uniforms.uPulse = pulsePhase(canvas.app.ticker.lastTime);
  }
  const sharps = packSharp(pictures);
  uniforms.uSharps = sharps.count;
  if (sharps.count) uniforms.uSharpAt = sharps.places;
  const senseStamp = pictureStamp(screen, stage, pictures, soft);
  const anew = senseStamp !== view.senseStamp;
  if (anew) {
    view.senseStamp = senseStamp;
    drawSense(pictures, stage);
  }
  softenByPictures(true, anew);
}

/**
 * Hands the shader what the scans with points of light find; written only when a scan changed.
 * @param {Object[]} sources - The sight sources
 * @param {{look: String}[]} pictures - The parts of the sights' pictures
 * @returns {void}
 */
function readScans(sources, pictures) {
  const scans = [];
  for (const source of sources) {
    const scan = scans.length < FIELDS ? sightScan(source) : null;
    if (scan) scans.push({ source, scan });
  }
  const uniforms = view.filter.uniforms;
  uniforms.uScans = scans.length;
  uniforms.uScanOnly = scans.length && drawnOnlyAs(pictures, "points") ? 1 : 0;
  if (!scans.length) return;
  uniforms.uDot = SCAN.dot * canvas.dimensions.distancePixels;
  uniforms.uFine = canvas.app.renderer.resolution;
  const places = new Float32Array(FIELDS * 4);
  scans.forEach(({ source, scan }, row) => places.set([source.x, source.y, source.object.externalRadius, scan.reach], row * 4));
  uniforms.uScanAt = places;
  const stamp = scans.map(({ source, scan }) => `${source.sourceId}:${scan.stamp}`).join("/");
  if (stamp === view.scanStamp) return;
  view.scanStamp = stamp;
  const bytes = view.scan.baseTexture.resource.data;
  scans.forEach(({ scan }, row) => packScan(bytes, row, scan));
  view.scan.baseTexture.update();
}

/**
 * Tells the softening whether the sights' pictures are there, and where the map lies in them.
 * @param {Boolean} on - Whether the pictures are drawn
 * @param {Boolean} [anew] - Whether they were just redrawn
 * @returns {void}
 */
function softenByPictures(on, anew = false) {
  if (!softener || softener.destroyed) return;
  const uniforms = softener.shader.uniforms;
  const was = uniforms.uHasSense;
  uniforms.uHasSense = on ? 1 : 0;
  if (on) {
    uniforms.uSense = view.sense;
    uniforms.uScreen = view.filter.uniforms.uScreen;
    uniforms.uStage = view.filter.uniforms.uStage;
  }
  const mask = canvas.masks?.vision;
  if (mask && (anew || was !== uniforms.uHasSense)) mask.renderDirty = true;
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
 * The fields of view of everything that shows the user the map right now.
 * @returns {Object[]|null} Per source the source, its position and its field of view; null where the softening does not apply
 */
function shownFields() {
  for (const light of canvas.effects.lightSources) if (light.hasActiveLayer && light.data.vision) return null;
  const fields = [];
  for (const source of canvas.effects.visionSources) {
    if (!source.hasActiveLayer) continue;
    if (source.isBlinded || !source.los || !source.object?.getLightRadius) return null;
    fields.push({ source, x: source.x, y: source.y, ...fieldOfView(source) });
  }
  return fields.length ? fields : null;
}

/**
 * Draws the picture of the fields of view when it has changed, and hands it to the softening: per
 * source what its far sight shows and looks at, and what its hearing shows, each on the ground
 * that source itself sees or hears.
 * @param {Object[]|null} fields - As shownFields gives them
 * @param {{width: Number, height: Number}} screen - The size of the view
 * @param {Object} stage - The transform from the map to the view
 * @returns {void}
 */
function showFields(fields, screen, stage) {
  const soft = softener && !softener.destroyed ? softener : null;
  const mask = canvas.masks?.vision;
  if (soft && (soft.visible !== !!fields)) {
    soft.visible = !!fields;
    if (mask) mask.renderDirty = true;
  }
  if (!fields) return;
  if (soft) Object.assign(soft.shader.uniforms, { uFields: view.fields, uScreen: [screen.width, screen.height], uStage: [stage.tx, stage.ty, stage.a] });
  const stamp = fieldStamp(screen, stage, fields);
  if (stamp === view.fieldStamp) return;
  view.fieldStamp = stamp;
  if ((view.fields.width !== screen.width) || (view.fields.height !== screen.height)) view.fields.resize(screen.width, screen.height);
  const parts = fields.flatMap(field => [...(!field.drawn && field.far > 0 ? [{ field, hearing: false }] : []), ...(field.heard > 0 ? [{ field, hearing: true }] : [])]);
  while (view.fielded.children.length < parts.length) view.fielded.addChild(sightMesh("field"));
  view.fielded.children.forEach((mesh, index) => {
    if (parts[index]) shapeField(mesh, parts[index].field, parts[index].hearing);
    else mesh.visible = false;
  });
  canvas.app.renderer.render(view.fielded, { renderTexture: view.fields, clear: true, transform: stage });
  if (mask) mask.renderDirty = true;
}

/**
 * Lays the softening over Foundry's mask of what the user sees: towards the sides of every
 * field of view, the end of far sight and of every picture, and the rim of hearing.
 * @returns {void}
 */
function softenSeen() {
  const mask = canvas.masks?.vision;
  if (!mask || mask.destroyed) return;
  if (!softener || softener.destroyed) {
    const { x, y, width, height } = canvas.dimensions.rect;
    const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", new Float32Array([x, y, x + width, y, x + width, y + height, x, y + height]), 2).addIndex(new Uint16Array([0, 1, 2, 0, 2, 3]));
    const shader = PIXI.Shader.from(SIGHT_VERTEX, SOFT_FRAGMENT, { uFields: PIXI.Texture.EMPTY, uSense: PIXI.Texture.EMPTY, uHasSense: 0, uScreen: [1, 1], uStage: [0, 0, 1] });
    softener = new PIXI.Mesh(geometry, shader);
    softener.blendMode = PIXI.BLEND_MODES.MIN_COLOR;
    softener.eventMode = "none";
    softener.visible = false;
  }
  if (mask.children.at(-1) !== softener) mask.addChild(softener);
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
  view.lit.destroy({ children: true });
  view.light.destroy(true);
  view.scan.destroy(true);
  view.fronts.destroy({ children: true });
  view.depth.destroy(true);
  view.fielded.destroy({ children: true });
  view.fields.destroy(true);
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
  const scan = PIXI.Texture.fromBuffer(new Uint8Array(SCAN_RAYS * FIELDS * 4), SCAN_RAYS, FIELDS);
  const depth = PIXI.RenderTexture.create({ width: screen.width, height: screen.height });
  const fields = PIXI.RenderTexture.create({ width: screen.width, height: screen.height });
  const filter = new PIXI.Filter(undefined, FILTER_FRAGMENT, {
    uMask: mask, uFog: PIXI.Texture.WHITE, uVision: PIXI.Texture.EMPTY, uSense: sense, uLight: light, uScreen: [1, 1], uStage: [0, 0, 1], uFogRect: [0, 0, 1, 1],
    uHasFog: 0, uSoft: 1, uFeed: 1, uCalm: 0, uHasSense: 0, uHasVision: 0, uDay: 0, uFringe: 1.5,
    uFields: fields, uHasFields: 0,
    uScan: scan, uScans: 0, uScanOnly: 0, uDot: 1, uFine: 1, uScanAt: new Float32Array(FIELDS * 4),
    uDepth: depth, uHasDepth: 0, uMatterOnly: 0, uFilmOnly: 0, uSweepOnly: 0, uSweeps: 0, uSweep: 0, uSweepAt: new Float32Array(FIELDS * 3), uPulses: 0, uPulse: 0, uPulseAt: new Float32Array(FIELDS * 3), uSharps: 0, uSharpAt: new Float32Array(FIELDS * 3)
  });
  filter.enabled = false;
  const layer = new PIXI.Container();
  const tokens = layer.addChild(new PIXI.Container());
  const sights = layer.addChild(new PIXI.Container());
  const walls = layer.addChild(wallMesh());
  const pictures = new PIXI.Container();
  const lit = new PIXI.Container();
  const cool = lit.addChild(new PIXI.Container());
  const lights = lit.addChild(new PIXI.Container());
  const fronts = new PIXI.Container();
  view = { group, filter, mask, layer, tokens, sights, walls, stamp: "", sense, pictures, senseStamp: "", light, lit, cool, lights, lightStamp: "", scan, scanStamp: "", depth, fronts, fields, fielded: new PIXI.Container(), fieldStamp: "", overlay: senseOverlay(sense) };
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
