import { PULSE, SCAN, SENSES, SIGHT, SWEEP, daylight, fieldOfView, pulsePhase, runsCool, seesPlainly, sightPictures, sightScan, sweepTurn, wallLines } from "./senses.js";

// How the map is drawn for a figure that sees by the rules: sharp within clear sight and on ground
// already explored, blurred and almost colourless where it is only seen from afar. Tokens seen from
// afar are never sharp, whatever ground they stand on, and neither is one a sense outlines there. What is seen through a tacnet only, and seen
// right now, looks like a camera feed. A figure that looks with another sight than plain sight sees the
// map in that sight's look as far as it reaches: in shades of green without light, flooded where light
// falls, as a heat picture, or as a sketch of outlines. Except for the first, nothing of plain sight
// shows there: where such a picture fades out before its end, it fades into what the map keeps of the
// ground, or into nothing. A heat picture shows living bodies warm and machines cool, and the warmth
// of a light close around it. A sketch of outlines is lit up by a pulse that runs outward from the
// figure again and again: what it passes shows in every detail, in the pulse's colour, then fades
// and blurs until the next one, the walls as nearly white lines that fade most slowly. A scan of what things are made of shows the map in closed areas of a few
// colours, from deep blue for the darkest to pale cyan for the brightest, darker behind every wall
// it passes, and the walls as bright lines. A sweep shows the map vague and green under a wiper that
// turns round the figure: ground and walls light up as it passes and fade until it comes round
// again, the walls brighter and more slowly than the ground. A scan with points of light shows nothing but its points, red on black:
// on the ground on rings round the figure, close together near it and further and further apart,
// each as bright as the map is there, and brighter ones where a ray ends at a wall or at a body,
// behind which no points lie. Ground the map keeps only weakly - touched by a sketching sight, never
// seen - is known vaguely and stays blurred. A picture that goes on past its sight's range shows the map there with
// fewer details and weaker, whatever its look. Nothing a figure perceives ends at a hard line unless a wall ends it: a field
// of view fades out towards either side, what it hears around itself towards its rim, and every sight
// before the end of its reach, behind walls it passes as well. Ground nobody looks at right now is pale, almost
// colourless, however well it is known: behind a figure, around it where it only hears, and wherever
// the map shows what is remembered.

// How many sources' fields of view are taken into account; with more, none is.
const FIELDS = 8;

// How many rays a scan with points of light is worked out along: two per point of a ring, as every
// other ring lies half a step aside.
const SCAN_RAYS = SCAN.rays * 2;

// How bright a picture that tells walls apart shows what lies behind no wall, behind one, behind
// two, and behind more.
const FRONTS = Object.freeze([1, 0.62, 0.38, 0.24]);

// How hard an edge must be for a radiograph to show it at all, and from where on it shows in full.
const FILM = Object.freeze({ faint: "0.7", hard: "1.5" });

// A number as the shaders read it.
const decimal = number => number.toFixed(4);

// The colour of the lines in such a scan: that of the outline of whom it recognises.
const LINE = SENSES.tRay.colour.map(part => part.toFixed(3)).join(", ");

// The brightest light that sight without light shows. The walls a sweep lights up are as bright.
const BRIGHT = "0.82, 0.95, 0.85";

// How something fades behind the wiper of a sweep or the pulse of a sight, as the shader's glow takes it.
const fading = ({ fades, least, most }, { lead }) => [lead, fades, least, most].map(decimal).join(", ");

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
// uLight holds where light falls, in red, the warmth around a light that stands by itself in green,
// the warmth of a light a token carries in blue, and the bodies that run cool in alpha; uDay says that daylight lies on all of the map. uFringe is how far, in pixels of
// the view, what is seen right now may lie past the rim of what the sights draw. uScan holds what
// the rays of the scans with points of light find, a row per scan and a place per ray: in red and
// green how far the ray gets, as a part of the scan's reach, in blue what stops it: nothing, by
// half a wall, in full a body. uScanAt says per scan where it starts, the radius of the scanning
// token's own space and how far it reaches; uDot is the radius of a point in pixels of the map,
// uFine how many pixels of the screen a pixel of the view is, and uScanOnly says that every sketch
// in the picture is such a scan. uDepth holds the pictures that tell what lies behind walls from
// what lies before them: in alpha how bright each shows a place, less with every wall between, and
// in blue how much of the place such a picture covers at all: read between two pixels at the rim
// of a picture, the brightness is its alpha by its blue. In red it holds how much a scan of what
// things are made of shows of the place, in green how much a radiograph does. uMatterOnly says
// that every sketch in the picture is such a scan, uFilmOnly that every one is a radiograph. What
// such a picture covers without either is a sweep, where there are sweeps at all: uSweeps is how
// many, uSweepAt says per sweep where it turns and how far it reaches, uSweep which way the wipers
// point, and uSweepOnly that every sketch in the picture is a sweep. What is left is a sketch under
// a pulse: uPulses is how many sights pulse, uPulseAt says per sight where its pulses start and how
// far they reach, and uPulse how long ago the last one left. Where a picture goes on past its
// sight's range, uSharps is how many sights draw pictures and uSharpAt says per sight where it
// stands and how far its picture is sharp.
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
  uniform float uHasSense;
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
  float lookedAt(vec2 pos, float seen) {
    if (uCount < 0.5 || seen < 0.001) return seen;
    vec2 at = (pos - uStage.xy) / uStage.z;
    float looked = 0.0;
    for (int i = 0; i < ${FIELDS}; i++) {
      if (float(i) >= uCount) break;
      looked = max(looked, inCone(at - uPlace[i].xy, uField[i].xy, uField[i].z, uPlace[i].z, uEdge, uBand));
    }
    return looked * seen;
  }

  // How much of the place lies past where the sights' pictures are sharp; set once per place.
  float gBeyond;

  // The map so many pixels beside the place. Past where a picture is sharp it is read further
  // apart, and the place itself from around it: the picture loses its details there.
  vec3 tap(float x, float y) {
    vec2 at = vTextureCoord + vec2(x, y) * (1.0 + gBeyond) * inputSize.zw;
    if (gBeyond < 0.001 || abs(x) + abs(y) > 0.001) return texture2D(uSampler, at).rgb;
    vec2 by = 3.0 * gBeyond * inputSize.zw;
    return (texture2D(uSampler, at + by).rgb + texture2D(uSampler, at - by).rgb + texture2D(uSampler, at + vec2(by.x, -by.y)).rgb + texture2D(uSampler, at + vec2(-by.x, by.y)).rgb) * 0.25;
  }

  // How much of a place lies past where the pictures are sharp: of the sights that draw one, the
  // one that shows the place sharpest counts. The passage from sharp to not lies around the end
  // of a sight's range.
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

  // Ground kept at full strength was seen; kept at half strength or less it is known only vaguely.
  float knownAt(vec2 uv) { return smoothstep(0.6, 0.9, keptAt(uv)); }

  // What the sights draw at a place. It is drawn apart from what is seen right now, and the rims of
  // the two do not meet to the pixel: where a place is seen, what is drawn right next to it counts
  // for it as well.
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
    return mix(green, vec3(${BRIGHT}), smoothstep(0.7, 1.0, l));
  }

  // The picture as warmth shows it. The brighter a thing, the warmer it counts: the ground from black
  // through dark blue to yellow, a living figure from purple through red and orange to yellow and
  // white, a machine from dark blue through light blue and green to yellow, never as dark as the
  // ground. Around a light its warmth lies on the ground: orange at the light, then yellow, then
  // blue, then nothing. Before a token that carries a light it is a short beam: red at the token,
  // then orange, then yellow, then nothing.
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


  // The picture as a radiograph: only the hard edges of things, cold and bright on a ground that is
  // almost black; faint edges stay out of it. A figure glows faintly in it.
  vec3 radiograph(float figure) {
    float l = lum(tap(0.0, 0.0));
    // An edge counts by how it stands out where it lies, so a dark map shows its edges as a bright one does.
    float edge = smoothstep(${FILM.faint}, ${FILM.hard}, edges(1.5) / (0.3 + 1.6 * l));
    vec3 ground = vec3(0.03, 0.05, 0.09) + l * vec3(0.04, 0.07, 0.12);
    vec3 film = mix(ground, vec3(0.74, 0.87, 1.0), edge);
    return film + vec3(0.07, 0.13, 0.22) * figure;
  }

  // How hard an edge the map has at the place, read from the four places beside it so many pixels
  // apart: rougher than edges, at half the reads.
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

  // The picture as a scan of what things are made of: the map blurred into areas, its brightness
  // told in four steps and each step in a colour of its own.
  vec3 material() {
    float l = lum(vague());
    float soft = 0.012;
    vec3 colour = mix(vec3(0.02, 0.07, 0.18), vec3(0.0, 0.25, 0.36), smoothstep(0.07 - soft, 0.07 + soft, l));
    colour = mix(colour, vec3(0.08, 0.55, 0.64), smoothstep(0.2 - soft, 0.2 + soft, l));
    return mix(colour, vec3(0.38, 0.84, 0.86), smoothstep(0.42 - soft, 0.42 + soft, l));
  }

  // What part of a turn a place lies behind the wiper of a sweep: of the sweeps that reach it, the
  // one whose wiper is nearest.
  float swept(vec2 pos) {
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

  // How long ago the pulse of a sight passed a place, as a part of the time between two pulses: of
  // the sights that reach it, the one whose pulse passed last.
  float pulsed(vec2 pos) {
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

  // How brightly something shows that a wiper or a pulse passed that long ago: at its brightest
  // right behind it, then fading down to the least that is left, and at its brightest again over
  // the lead before the next one comes up to it.
  float glow(float ago, float lead, float fades, float least, float most) {
    return mix(least, most, max(exp(-ago * fades), smoothstep(1.0 - lead, 1.0, ago)));
  }

  // The picture as a sketch under a pulse, in the pulse's colour: the outlines of things, pulled
  // out of a dim ground, lit up in every detail as the pulse passes, then fading and losing their
  // details: read further and further apart, the outlines grow wide and weak. The walls are lines
  // that are nearly white and fade most slowly. Right behind the pulse lies a ring of its own light.
  vec3 pulse(vec2 pos, float lines) {
    float ago = pulsed(pos);
    float apart = mix(${decimal(PULSE.blur.sharp)}, ${decimal(PULSE.blur.vague)}, smoothstep(0.0, ${decimal(PULSE.blur.over)}, ago));
    float outline = clamp(edges(apart) * sqrt(${decimal(PULSE.blur.sharp)} / apart), 0.0, 1.0);
    vec3 colour = vec3(${PULSE.colour.map(decimal).join(", ")});
    // The outlines are a little paler than the ground, so they stay bright in a dark colour.
    vec3 ground = mix(colour * (lum(tap(0.0, 0.0)) * 0.3 + 0.06), mix(colour, vec3(1.0), 0.25) * 0.9, outline) * glow(ago, ${fading(PULSE.ground, PULSE)});
    ground += colour * ${decimal(PULSE.ring.most)} * exp(-ago * ${decimal(PULSE.ring.fades)});
    return mix(ground, vec3(${PULSE.lines.map(decimal).join(", ")}) * glow(ago, ${fading(PULSE.walls, PULSE)}), lines);
  }

  // The picture as a sweep: the map green, darker behind every wall, and the walls as lines, all
  // of it lit up by the wiper and fading behind it, the walls to the brightest light of sight
  // without light. Right behind the wiper the map shows in every detail, its outlines bright;
  // from there it loses them and turns vague. Right behind the wiper lies a wedge of its own
  // light as well. A token drawn as itself keeps its light.
  vec3 sweep(vec2 pos, float front, float lines, float own) {
    float ago = swept(pos);
    float lit = mix(glow(ago, ${fading(SWEEP.ground, SWEEP)}), ${decimal(SWEEP.ground.most)}, own);
    // Where hardly anything is left of the map's light, the map is not read at all: the ground is one even shade there.
    float shown = smoothstep(${decimal(SWEEP.ground.least * 2)}, ${decimal(SWEEP.ground.least * 3)}, lit);
    float clear = glow(ago, ${fading({ fades: SWEEP.clear.fades, least: 0, most: 1 }, SWEEP)}) * (1.0 - own);
    float l = 0.35;
    float outline = 0.0;
    if (shown > 0.001) {
      vec3 here = tap(0.0, 0.0);
      float seen = min(lum((here + around()) / 9.0) * 1.8, 1.0);
      // The details are read only where enough of them is left to show.
      if (clear > 0.04) {
        seen = mix(seen, min(lum(here) * 1.8, 1.0), clear);
        outline = clamp(edgesRough(1.5) * 1.6, 0.0, 1.0) * clear * ${decimal(SWEEP.clear.lines)};
      }
      l = mix(l, seen, shown);
    }
    vec3 ground = mix(mix(vec3(0.05, 0.24, 0.11), vec3(0.24, 0.85, 0.36), l), vec3(0.62, 0.96, 0.68), outline) * lit;
    // The wiper's own light lies on everything right behind it.
    ground += vec3(0.1, 1.0, 0.2) * ${decimal(SWEEP.beam.most)} * exp(-ago * ${decimal(SWEEP.beam.fades)}) * (1.0 - own);
    ground *= front;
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

  // The picture as scans with points of light show it at a place: how bright the points on the
  // ground are there, how much a point covers it that lies where a ray ends at a wall or a body,
  // and whether a scan covers the place at all. The points on the ground lie on rings whose
  // distance from the scan grows by the same part from ring to ring, so that they lie as far apart
  // along a ray as along a ring. Where they would lie closer than the screen can tell apart, they
  // run together. The scanning token's own space shows the token itself.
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
      // Past where the rays on either side end lies a body's shadow, or ground the scan does not cover.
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
      float dense = 1.0 - smoothstep(2.5, 5.0, cell / pixel);
      float single = 0.0;
      if (point > 0.001 && dense < 0.999) single = point * glint(texture2D(uSampler, vTextureCoord + (centre - to) * uStage.z * inputSize.zw).rgb);
      vec2 nearest = turn / beside - lower < 0.5 ? low : high;
      float run = 0.6 * glint(here) * step(away, nearest.x - (nearest.y > 0.25 ? 2.0 * ended : 0.0));
      ground = max(ground, mix(single, run, dense));
    }
    return vec3(ground, stopped, covered);
  }

  void main() {
    gBeyond = 0.0;
    vec4 base = texture2D(uSampler, vTextureCoord);
    vec2 pos = vTextureCoord * inputSize.xy + outputFrame.xy;
    vec4 mask = texture2D(uMask, pos / uScreen);
    float seen = uHasVision > 0.5 ? texture2D(uVision, pos / uScreen).r : 1.0;
    vec4 sense = uHasSense > 0.5 ? senseAt(pos / uScreen, seen) : vec4(0.0);
    float clear = max(mask.r, mask.g);
    // A token on ground seen right now is a figure looked at or not, whatever is known of the ground.
    float shape = min(mask.a * 2.0, 1.0);
    float figure = shape * seen;
    float body = max(mask.a * 2.0 - 1.0, 0.0);
    float fed = uFeed * mask.g * (1.0 - mask.r) * seen;

    float sharp = clear;
    // Whether the map keeps the place at all, seen or only touched.
    float kept = clear;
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
        if (sense.a > 0.001) kept = max(clear, smoothstep(0.0, 0.4, keptAt(uv)));
      }
      sharp = max(clear, smoothstep(0.0, 1.0, known) * (1.0 - figure));
    }

    // Ground nobody looks at is pale, sharp as it may be, and nobody looks at the map itself where a
    // sight draws in place of plain sight.
    float looked = max(clear, lookedAt(pos, seen)) * (1.0 - sense.a);
    vec3 color = mix(mix(vec3(lum(base.rgb)), base.rgb, 0.2), base.rgb, looked);
    // How much such a sight's picture shows of the place, and how much something else shows of it
    // right now, hearing for one.
    float drawn = max(sense.r, sense.b);
    float plain = clamp((seen - drawn) / max(1.0 - drawn, 0.001), 0.0, 1.0);
    if (sharp <= 0.999 && drawn <= 0.999) {
      vec3 blur = blurred();
      vec3 far = mix(vec3(lum(blur)), blur, 0.2) * 0.75;
      color = mix(far, color, sharp);
    }
    if (fed > 0.001) color = mix(color, feed(color), fed);
    // Where the picture fades out, the map shows under it what something else shows of the place,
    // or else what it keeps of the ground, and no figure.
    if (sense.a > 0.001) color *= 1.0 - sense.a * (1.0 - max(kept * (1.0 - shape), plain));
    if (sense.g > 0.001) color = mix(color, lowLight(color, max(uDay, texture2D(uLight, pos / uScreen).r)), sense.g);
    // Past where a picture is sharp it loses details, and a part of its light.
    if (uSharps > 0.5 && drawn > 0.001) gBeyond = beyond(pos);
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
        // Where the rim of what is seen lies a pixel past such a picture, nothing lies between.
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

// One light: where it shines in red, full in its bright light and less and less through its dim
// light, and its warmth, gone long before the light ends: in green for a light that stands by
// itself, in blue for one a token carries, there full up to the token's rim.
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
// also where walls have shortened it, and towards the sides of the field of view. Alpha marks where
// plain sight is off: all of the part. uWhole puts all of the part into blue as well.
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

// What the user sees right now, by Foundry's own mask, taken back where a field of view ends towards
// its sides, where far sight ends and where hearing ends at its rim: per place the most that any source
// shows of it. uPlace holds per source where it stands, its own space and how far it hears; uField the
// way it looks, half the width of its field and how far its far sight goes. A source whose sight draws
// a picture in place of plain sight names no far sight but less than none, and shows the map as much
// as its picture shows: uSense holds what the sights draw, as the map picture takes it, uScreen and
// uStage say where the map lies in it.
const SOFT_FRAGMENT = `
  precision highp float;
  varying vec2 vPosition;
  uniform sampler2D uSense;
  uniform float uHasSense;
  uniform vec2 uScreen;
  uniform vec3 uStage;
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
      float reach = uField[i].w;
      float cover = reach < 0.0 && uHasSense > 0.5 ? 0.0 : inCone(to, uField[i].xy, uField[i].z, uPlace[i].z, uEdge, uBand);
      if (reach > 0.0) cover *= 1.0 - smoothstep(reach - uPassage, reach, away);
      float heard = uPlace[i].w;
      if (heard > 0.0) cover = max(cover, 1.0 - smoothstep(heard - min(uRim, heard), heard, away));
      shown = max(shown, cover);
    }
    if (uHasSense > 0.5) {
      vec4 sense = texture2D(uSense, (vPosition * uStage.z + uStage.xy) / uScreen);
      shown = max(shown, max(sense.r, sense.b));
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
const CHANNELS = Object.freeze({ pulse: [1, 0, 0], points: [1, 0, 0], material: [1, 0, 0], radiograph: [1, 0, 0], sweep: [1, 0, 0], lowLight: [0, 1, 0], infrared: [0, 0, 1] });

// Where a picture that tells walls apart says which look it has, in the mask of such pictures: red
// and green. A sweep is what such a picture covers without either.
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

// What the sights draw once more, laid over the finished map: where it is dark, lighting has darkened
// the map, and none of these is a picture of light. What the map keeps under a picture that fades out
// stays as lighting left it. Drawn over the whole view, whatever the map's own place in it.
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
 * The tokens the user notices right now, as far as they have a picture: those drawn as they are, and
 * those drawn with a filter of their own, as an outline for one. A token a blip stands for has none.
 * @returns {Object[]} The tokens
 */
function seenTokens() {
  return canvas.tokens.placeables.filter(token => token.visible && !token.detectionFilter?.alone && token.mesh && !token.mesh.destroyed && token.mesh.texture?.valid);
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
  for (const token of tokens) parts.push(`${shapeStamp(token)}:${token.detectionFilter ? 1 : 0}`);
  return parts.join("|");
}

/**
 * Everything the shape a token is drawn with depends on, as one text.
 * @param {Object} token - The token
 * @returns {String} The stamp
 */
function shapeStamp(token) {
  const mesh = token.mesh;
  return `${token.id}:${mesh.position.x}:${mesh.position.y}:${mesh.scale.x}:${mesh.scale.y}:${mesh.rotation}:${mesh.texture.baseTexture?.uid}`;
}

/**
 * Everything the mask of what the sights draw depends on, as one text: the view and the parts of
 * their pictures.
 * @param {{width: Number, height: Number}} screen - The size of the view
 * @param {{tx: Number, ty: Number, a: Number}} stage - Where the map lies in the view, and its zoom
 * @param {{source: Object, id: String, reach: Number, bodies: String}[]} pictures - The parts, each with its sight source, and where bodies shape a part, what tells their places apart
 * @param {Number} soft - The width of the passage in map pixels
 * @returns {String} The stamp
 */
export function pictureStamp(screen, stage, pictures, soft) {
  const parts = [screen.width, screen.height, stage.tx, stage.ty, stage.a, soft];
  for (const { source, id, reach, bodies } of pictures) parts.push(`${source.sourceId}:${source.updateId}:${id}:${reach}${bodies ? `:${bodies}` : ""}`);
  return parts.join("|");
}

/**
 * Everything the mask of where light falls depends on, as one text: the view, the lights and the
 * tokens whose bodies run cool.
 * @param {{width: Number, height: Number}} screen - The size of the view
 * @param {{tx: Number, ty: Number, a: Number}} stage - Where the map lies in the view, and its zoom
 * @param {Object[]} lights - The light sources
 * @param {Object[]} [cool] - The tokens
 * @returns {String} The stamp
 */
export function lightStamp(screen, stage, lights, cool = []) {
  const parts = [screen.width, screen.height, stage.tx, stage.ty, stage.a];
  for (const light of lights) parts.push(`${light.sourceId}:${light.updateId}:${light.x}:${light.y}:${light.data.bright}:${light.data.dim}`);
  for (const token of cool) parts.push(shapeStamp(token));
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
 * none at the source and all the way on the outline, and whether the sight's reach ends there. The
 * triangles may stop short of the outline, each line after a share of its own.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {{x: Number, y: Number}} centre - Where the source stands
 * @param {Boolean[]} [stopped] - Per point of the outline whether a wall stops the sight there
 * @param {Number[]} [shares] - Per point of the outline how much of the line to it the triangles cover, all of it where none is named
 * @returns {{vertices: Float32Array, rims: Float32Array, indices: Number[]}} The corner points, the two values of each, and three corner points per triangle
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
 * How much of every line from a source to its picture's outline lies before one of the walls the
 * line passes.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {{x: Number, y: Number}} centre - Where the source stands
 * @param {Number[][]} passed - Per point of the outline how far from the source each wall stands that the line to it passes
 * @param {Number} walls - How many walls may lie before the one that counts
 * @returns {Number[]} Per point the share of its line, all of it where the line passes no such wall
 */
export function sharesBefore(points, centre, passed, walls) {
  return passed.map((ways, index) => {
    const at = ways[walls];
    const away = Math.hypot(points[index * 2] - centre.x, points[index * 2 + 1] - centre.y);
    return at === undefined || !(away > 0) ? 1 : Math.min(at / away, 1);
  });
}

/**
 * How far from a light its warmth shows: over a part of how far it shines for a light that stands by
 * itself, a short stretch past the token's rim for a light a token carries.
 * @param {Number} dim - How far the light shines, in pixels from its middle
 * @param {Number|null} own - The radius of the carrying token's own space in pixels, null for a light that stands by itself
 * @param {Number} metre - How many pixels a metre is
 * @returns {Number} The distance from the light's middle, in pixels
 */
export function glowReach(dim, own, metre) {
  return own === null ? dim * SIGHT.glow : own + SIGHT.beam * metre;
}

/**
 * The fields of view of sight sources as the shaders take them. A source whose sight draws a picture
 * in place of plain sight gets less than no far sight.
 * @param {{x: Number, y: Number, facing: Number, half: Number, own: Number, heard: Number, far: Number, drawn: Boolean}[]} fields - Per source where it stands and its field of view
 * @returns {{count: Number, place: Float32Array, field: Float32Array}} How many there are, and four values each for where and for how
 */
export function packFields(fields) {
  const place = new Float32Array(FIELDS * 4);
  const field = new Float32Array(FIELDS * 4);
  fields.slice(0, FIELDS).forEach(({ x, y, facing, half, own, heard, far, drawn }, index) => {
    place.set([x, y, own, heard], index * 4);
    field.set([Math.cos(facing), Math.sin(facing), half, drawn ? -1 : far], index * 4);
  });
  return { count: Math.min(fields.length, FIELDS), place, field };
}

/**
 * Where the sights stand that draw in a look that works in time, a sweep or a pulse, as the map
 * picture reads it: per sight where its source stands and how far it reaches. A sight whose
 * picture has several parts counts once.
 * @param {{look: String, source: {x: Number, y: Number}, reach: Number}[]} pictures - The parts of the sights' pictures
 * @param {String} look - The look
 * @returns {{count: Number, places: Float32Array}} How many such sights there are, and three values for each
 */
export function packTimed(pictures, look) {
  const sights = pictures.filter((picture, index) => picture.look === look && pictures.findIndex(other => other.look === look && other.source === picture.source) === index).slice(0, FIELDS);
  const places = new Float32Array(FIELDS * 3);
  sights.forEach(({ source, reach }, index) => places.set([source.x, source.y, reach], index * 3));
  return { count: sights.length, places };
}

/**
 * Where the sights stand whose pictures go by a range, as the map picture reads it to tell where a
 * picture is past its sight's range: per sight where its source stands and how far its picture is
 * sharp. None at all unless one of them goes on past its range. Plain sight without light tells
 * clear from far by itself and is left out.
 * @param {{plain: Boolean, part: Number, source: {x: Number, y: Number}, reach: Number, sharp: Number}[]} pictures - The parts of the sights' pictures
 * @returns {{count: Number, places: Float32Array}} How many such sights there are, and three values for each
 */
export function packSharp(pictures) {
  const sights = pictures.filter(picture => !picture.plain && picture.part === 0).slice(0, FIELDS);
  const places = new Float32Array(FIELDS * 3);
  if (!sights.some(picture => picture.sharp < picture.reach)) return { count: 0, places };
  sights.forEach(({ source, sharp }, index) => places.set([source.x, source.y, sharp], index * 3));
  return { count: sights.length, places };
}

/**
 * Writes what the rays of a scan with points of light find into the bytes the map picture reads
 * them from: four per ray, two for how far it gets as a part of the scan's reach, one for what
 * stops it, and one that is always full.
 * @param {Uint8Array} bytes - The bytes of all scans, a row per scan
 * @param {Number} row - Which scan
 * @param {{reach: Number, ends: Float32Array, hits: Uint8Array}} scan - The scan's reach in pixels, and per ray how far it gets and what stops it: 0 for nothing, 1 for a wall, 2 for a body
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
 * out before its end. Drawn for what lies behind a number of walls at most, the part ends at the next
 * wall and tells how bright the picture is up to there.
 * @param {Object} mesh - The mesh drawn for the part
 * @param {{source: Object, part: Number, id: String, look: String, plain: Boolean, shape: Object, reach: Number, fade: Number, stopped: Boolean[], passed: Number[][]}} picture - The part with its sight source and its place in that source's picture
 * @param {{walls: Number, front: Number}} [layer] - How many walls may lie between, and how bright the picture is behind them
 * @returns {void}
 */
function shapePicture(mesh, picture, layer = null) {
  const { source, part, id, look, plain, shape, reach, fade, stopped, passed, bodies } = picture;
  // Behind the last number of walls told apart lies all the rest of the part.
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

// The shaders a mesh is drawn with, by what it is drawn for.
const SHADERS = Object.freeze({ sight: [SIGHT_VERTEX, SIGHT_FRAGMENT], picture: [PICTURE_VERTEX, PICTURE_FRAGMENT], light: [SIGHT_VERTEX, LIGHT_FRAGMENT] });

/**
 * A mesh for one source's clear sight, for one part of what a sight draws, or for one light. Where
 * two overlap, the fuller one counts.
 * @param {String} [kind] - "sight", "picture" or "light"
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
 * Fills a container with the shapes of tokens: one black picture per token, lying as the token's own
 * picture lies.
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

  tokenShapes(view.tokens, tokens, token => (token.detectionFilter ? 0.5 : 1));

  while (view.sights.children.length < sources.length) view.sights.addChild(sightMesh());
  view.sights.children.forEach((mesh, index) => {
    if (sources[index] && seesPlainly(sources[index].object)) shapeSight(mesh, sources[index], soft);
    else mesh.visible = false;
  });
  shapeWalls(view.walls, sources, stage.a);

  canvas.app.renderer.render(view.layer, { renderTexture: view.mask, clear: true, transform: stage });
}

/**
 * Draws the mask of what the sights draw again, and with it the mask of the pictures that tell what
 * lies behind walls: each part of such a picture once per number of walls it tells apart, as far as
 * no more than that many lie between, the nearer one counting where two overlap.
 * @param {Object[]} pictures - The parts of their pictures, each with its sight source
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
 * Draws the mask of where light falls again: the tokens whose bodies run cool as their own shapes,
 * then every light as far as it shines, full in its bright light and less and less through its dim
 * light, with its warmth over the first stretch of that.
 * @param {Object[]} lights - The light sources
 * @param {Object[]} cool - The tokens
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
  const sources = sightSources();
  view.filter.enabled = sources.length > 0;
  if (!sources.length) {
    view.overlay.visible = false;
    softenByPictures(false);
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
  const looking = packFields(shownFields() ?? []);
  uniforms.uCount = looking.count;
  uniforms.uPlace = looking.place;
  uniforms.uField = looking.field;
  uniforms.uEdge = SIGHT.edge * Math.PI / 180;
  uniforms.uBand = SIGHT.band * canvas.dimensions.distancePixels;
  // Foundry blurs the rim of what is seen, which carries it past the rim of what the sights draw.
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
  // Sight without light is flooded where light falls, and a heat picture shows the warmth of lights
  // and which bodies run cool.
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
 * Hands the map picture what the scans with points of light find: where each starts and how far it
 * reaches, and what its rays find, written anew only when a scan has changed.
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
 * Tells the softening of what is seen whether the sights' pictures are there to go by, and where the
 * map lies in them. Foundry's mask is drawn again when they have changed.
 * @param {Boolean} on - Whether the pictures are drawn
 * @param {Boolean} [anew] - Whether they were drawn again just now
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
 * towards the end of far sight and of every sight's picture, and towards the rim of what is heard.
 * Laid over the mask as its last part, it leaves of every place as much as the fields of view and the
 * pictures show of it.
 * @returns {void}
 */
function softenSeen() {
  const mask = canvas.masks?.vision;
  if (!mask || mask.destroyed) return;
  if (!softener || softener.destroyed) {
    const { x, y, width, height } = canvas.dimensions.rect;
    const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", new Float32Array([x, y, x + width, y, x + width, y + height, x, y + height]), 2).addIndex(new Uint16Array([0, 1, 2, 0, 2, 3]));
    const shader = PIXI.Shader.from(SIGHT_VERTEX, SOFT_FRAGMENT, {
      uSense: PIXI.Texture.EMPTY, uHasSense: 0, uScreen: [1, 1], uStage: [0, 0, 1],
      uCount: 0, uEdge: 0, uBand: 0, uRim: 0, uPassage: 1, uPlace: new Float32Array(FIELDS * 4), uField: new Float32Array(FIELDS * 4)
    });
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
  view.lit.destroy({ children: true });
  view.light.destroy(true);
  view.scan.destroy(true);
  view.fronts.destroy({ children: true });
  view.depth.destroy(true);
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
  const filter = new PIXI.Filter(undefined, FILTER_FRAGMENT, {
    uMask: mask, uFog: PIXI.Texture.WHITE, uVision: PIXI.Texture.EMPTY, uSense: sense, uLight: light, uScreen: [1, 1], uStage: [0, 0, 1], uFogRect: [0, 0, 1, 1],
    uHasFog: 0, uSoft: 1, uFeed: 1, uHasSense: 0, uHasVision: 0, uDay: 0, uFringe: 1.5,
    uCount: 0, uEdge: 0, uBand: 0, uPlace: new Float32Array(FIELDS * 4), uField: new Float32Array(FIELDS * 4),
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
  view = { group, filter, mask, layer, tokens, sights, walls, stamp: "", sense, pictures, senseStamp: "", light, lit, cool, lights, lightStamp: "", scan, scanStamp: "", depth, fronts, overlay: senseOverlay(sense) };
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
