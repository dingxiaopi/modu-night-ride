// Facade shading: recessed windows with ray-traced rooms behind the glass, stone joints,
// floodlighting and shopfronts. Styles: 0 old, 1 mid, 2 glass, 3 bund, 4 gold, 5 tower,
// 6 bund stonework, 7 plain masonry, 9 roof, 11 exhibition hall. 12-15 are glass towers (2)
// with an architectural lighting scheme: fins, washed piers, floor bands, lit edges.
/** Light scattered by the river air around the Lujiazui towers, along a ray of length t. Used by the
 *  sky and the facades alike, so towers further back sink into the same glow that rises behind them. */
export const CITY_GLOW = /* glsl */ `
float cityGlow(vec3 ro, vec3 rd, float t){
  vec3 S = vec3(1., 1.5, 1.) / 430., p = (ro - vec3(420., 20., 130.)) * S, q = rd * S; float a = length(q); q /= a;
  float tc = -dot(p, q); vec3 m = p + q * tc;
  return exp(-dot(m, m)) * .5 * (tanh(clamp(1.2 * (t * a - tc), -9., 9.)) - tanh(clamp(-1.2 * tc, -9., 9.))); }
const vec3 GLOW = vec3(.078, .043, .05);`;

export const FACADE_PARS = /* glsl */ `
uniform vec2 stalls[24]; uniform float time, show; uniform sampler2D tPlaster, tBrick, tSign, tScreen, tFolk;
varying vec2 vF, vE; varying vec3 vI; varying vec3 vWp; varying vec3 vWn;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float box(vec2 f, vec2 lo, vec2 hi, vec2 w){ vec2 s = smoothstep(lo - w, lo + w, f) * (1. - smoothstep(hi - w, hi + w, f)); return s.x * s.y; }
float bar(float x, float c, float hw, float w){ return 1. - smoothstep(hw - w, hw + w, abs(x - c)); }
// Pixel coverage of a line of half-width hw metres repeated every p metres; fades to its average.
float rule(float x, float p, float hw){ float w = max(fwidth(x), 1e-3), d = abs(fract(x / p + .5) - .5) * p;
  return mix(clamp((min(d + w * .5, hw) - max(d - w * .5, -hw)) / w, 0., 1.), 2. * hw / p, smoothstep(.35, .8, w / p)); }
vec3 towerTone(float seed){ float t = fract(seed * 13.7); return t < .42 ? vec3(.8, .9, 1.) : t < .8 ? vec3(1., .72, .38) : t < .93 ? vec3(.34, .62, 1.) : vec3(1., .86, .66); } // pink and violet are left to the Pearl
// Pools a row of downlights leaves on a wall: u along it, h below the ceiling.
float scallop(float u, float h, float gap){ float d = (fract(u / gap) - .5) * gap, w = .16 + .34 * h; return exp(-d * d / (w * w)) / (.55 + .5 * h) * smoothstep(0., .25, h); }
// People and goods seen through windows, from the sheet baked by scripts/folk.html.
float folkLod = 0.; // set once per pixel: the lookups sit inside loops, where the card cannot work it out
vec4 folk(vec2 uv){ vec4 c = textureLod(tFolk, vec2(uv.x, 1. - uv.y), folkLod); c.a = smoothstep(.3, .6, c.a); return c; }
// q: metres from the axis and above the floor. Rows: 0 facing us, 1 turned away, 2 seated in profile, looking left.
vec4 person(vec2 q, float row, float id){ if (abs(q.x) > .465 || q.y < .01 || q.y > (row > 1.5 ? 1.52 : 1.88)) return vec4(0.);
  return folk(vec2((floor(fract(id * 7.13) * 8.) + .5 + q.x / .95) / 8., (row + 1. - q.y / 1.9) / 4.)); }
vec4 rail(vec2 q, float id){ if (q.y < 0. || q.y > 1.) return vec4(0.); return folk(vec2((clamp(fract(q.x / 2.), .01, .99) + (id > .62 ? 1. : 0.)) * .5, .75 + (1. - q.y) * .123)); } // 2 x 1 m of clothes or folded things
vec4 shelf(vec2 q, float id){ return folk(vec2((clamp(fract(q.x / 1.74), .005, .995) + step(.5, id)) * .5, .876 + (1. - fract(q.y)) * .123)); } // groceries, one board per unit of y
const int NJ_SHOPS[16] = int[16](0, 4, 9, 10, 11, 16, 17, 18, 20, 23, 25, 29, 37, 39, 45, 47); // the trades fit for Nanjing Road, as places in SHOPS
// Street shop behind its window: groceries, a noodle house or a boutique.
vec3 shop(vec2 o, vec3 v, vec3 size, float si, float seed, vec3 tone, uint n){
  v += vec3(1e-4); v.z = max(v.z, .02);
  vec3 t3 = (vec3(v.x > 0. ? size.x : 0., v.y > 0. ? size.y : 0., size.z) - vec3(o, 0.)) / v; float t = min(t3.x, min(t3.y, t3.z)); vec3 p = vec3(o, 0.) + v * t, c;
  bool books = n == 11u || n == 39u, flora = n == 20u || n == 44u, fine = n == 17u || n == 23u || n == 25u || n == 37u || n == 40u || n == 45u || n == 47u; float blur = smoothstep(.6, 2.6, folkLod);
  float hue = h21(vec2(si, seed + 6.)); bool food = n < 32u ? ((0xB864063Fu >> n) & 1u) == 1u : ((0x0843u >> (n - 32u)) & 1u) == 1u, grocer = n < 32u ? ((0x69C0u >> n) & 1u) == 1u : ((0x0090u >> (n - 32u)) & 1u) == 1u; if (books) grocer = false; // the trade on the sign: bits index SHOPS in city.ts
  vec3 wall = grocer ? vec3(.52, .53, .52) : food ? mix(vec3(.34, .2, .11), vec3(.42, .34, .24), step(.5, hue)) : mix(vec3(.42, .39, .36), vec3(.2, .22, .23), step(.5, hue));
  if (t == t3.y && v.y > 0.) { vec2 q = fract(p.xz / 1.5) - .5; c = grocer ? vec3(.34) + 2.2 * step(abs(q.x), .06) * step(abs(q.y), .42) : wall * .3 + 3. * smoothstep(.09, .05, length(q)); }
  else if (t == t3.y) { vec2 q = (fract(p.xz / 1.5) - .5) * 1.5; c = (grocer ? vec3(.4) : food ? vec3(.22, .15, .1) : vec3(.3, .27, .24)) * (.45 + .6 * exp(-dot(q, q) * 3.)) * (.8 + .2 * step(.03, min(fract(p.x * 1.6), fract(p.z * 1.6)))); }
  else { bool back = t == t3.z; float u = back ? p.x : p.z, h = size.y - p.y; vec3 base = wall;
    if (books) { // spines from floor to head height
      float tier = floor(p.y / .36), y = fract(p.y / .36), w = u / .055, r = h21(vec2(floor(w), tier + si)), tall = .6 + .3 * h21(vec2(floor(w), tier + 9.)); vec3 spine = mix(vec3(.5, .42, .3), .5 + .32 * cos(6.283 * (r + vec3(0., .3, .6))), .45) * (.5 + .7 * h21(vec2(floor(w), tier + 3.)));
      vec3 near_ = mix(vec3(.05, .035, .025), spine * (.75 + .25 * smoothstep(0., .2, fract(w))), step(y, tall) * step(.08, y)); base = p.y < 2.52 ? mix(near_, mix(vec3(.05, .035, .025), vec3(.3, .25, .19), step(y, .72) * step(.08, y)), blur) : vec3(.26, .17, .1); if (abs(fract(u / 1.1) - .5) > .475 && p.y < 2.52) base = vec3(.2, .12, .07); }
    else if (flora) { // buckets of cut flowers on stepped stands
      float tier = floor(p.y / .55), y = fract(p.y / .55); vec2 g = vec2(u / .16, y * 3.4), id = floor(g), e = fract(g) - .5; float r = h21(id + tier * 7. + si), bunch = h21(vec2(floor(u / .5), tier + si)); vec3 petal = bunch < .3 ? vec3(.95, .3, .42) : bunch < .5 ? vec3(1., .8, .3) : bunch < .72 ? vec3(.95, .9, .86) : vec3(.72, .42, .85);
      vec3 leafy = vec3(.06, .16, .06) * (.6 + .8 * r); base = p.y > 2.2 ? vec3(.3, .34, .28) : y < .32 ? vec3(.42, .44, .43) * (.6 + .4 * sin(u * 12.57)) : mix(mix(leafy, petal * (.6 + .5 * r), smoothstep(.5, .3, length(e)) * step(.3, r)), mix(leafy, petal, .55), blur); }
    else if (n == 23u) { // a photographer's: framed portraits from waist height up
      vec2 g = vec2(u / .7, (p.y - .75) / .86), id = floor(g), e = fract(g) - .5; float r = h21(id + si * 3.), a = max(abs(e.x) / .4, abs(e.y) / .43), low = step(.75, p.y) * step(p.y, 2.47);
      vec3 back_ = mix(vec3(.62, .5, .4), vec3(.36, .5, .6), r) * (1. - .7 * dot(e, e) * 2.), cloth = .3 + .28 * cos(6.283 * (r * 3. + vec3(0., .3, .62))); vec2 h = e - vec2(0., .1);
      vec3 pic = mix(back_, cloth, step(length((e + vec2(0., .4)) * vec2(1., .8)), .27)); pic = mix(pic, vec3(.72, .5, .38), step(length(h * vec2(1.15, 1.)), .1)); pic = mix(pic, vec3(.06, .045, .04), step(length((h - vec2(0., .035)) * vec2(1.05, 1.1)), .115) * step(.02 + .02 * sin(e.x * 30. + r * 6.), h.y));
      base = mix(wall * .8, a < .84 ? mix(pic, back_ * .75, blur) : r < .5 ? vec3(.08, .06, .05) : vec3(.62, .48, .24), low * step(a, 1.)); }
    else if (n == 17u) { // an optician's: rows of spectacles on lit boards
      vec2 g = vec2(u / .24, (p.y - .95) / .22), id = floor(g), e = (fract(g) - .5) * vec2(.24, .22); float r = h21(id + si), bay = abs(fract(u / 1.92) - .5), ln = length(vec2(abs(e.x) - .038, e.y) * vec2(1., 1.15)), on = step(.95, p.y) * step(p.y, 2.49) * step(bay, .46);
      vec3 board = vec3(.78, .8, .8) * (.62 + .38 * smoothstep(-.1, .1, e.y)), rim = r < .5 ? vec3(.03) : r < .75 ? vec3(.35, .16, .06) : vec3(.6, .5, .3), glassy_ = r > .8 ? vec3(.08, .09, .1) : board * .82;
      vec3 one = mix(board, glassy_, step(ln, .03)); one = mix(one, rim, max(step(abs(ln - .031), .006), step(abs(e.x), .012) * step(abs(e.y - .012), .005))); one = mix(one, vec3(.5), step(e.y, -.095)); base = on > .5 ? mix(one, board * .8, blur) : vec3(.2, .22, .24); }
    else if (fine) { // lit glass shelves with small bright things, set in dark panels
      float tier = floor((p.y - .9) / .42), y = fract((p.y - .9) / .42), bay = abs(fract(u / 1.8) - .5); vec2 g = vec2(u / .2, y); float r = h21(vec2(floor(g.x), tier + si)), x = abs(fract(g.x) - .5); vec3 panel = mix(vec3(.13, .1, .085), vec3(.3, .31, .33), step(.5, hue));
      vec3 back_ = mix(vec3(.75, .68, .58), vec3(.6, .7, .8), step(.5, hue)) * (.45 + .55 * y), thing = mix(mix(vec3(.9, .72, .38), vec3(.85, .88, .92), step(.4, r)), mix(vec3(.1), vec3(.6, .14, .2), step(.8, r)), step(.6, r)); float has = step(.22, r) * step(x, .16 + .16 * fract(r * 7.)) * step(y, .2 + .32 * fract(r * 13.)) * step(.05, y);
      base = bay < .43 && p.y > .9 && p.y < 2.58 ? mix(mix(back_, thing * .8, has), back_ * .8, blur * .6) * mix(.6, 1., step(.05, y)) : panel; }
    else if (grocer) { if (p.y < 2.2) { float tier = floor(p.y / .44); vec4 f = shelf(vec2(u + tier * .61 + si, p.y / .44), h21(vec2(tier + si, floor((u + tier * .61 + si) / 1.74)))); base = mix(vec3(.13, .135, .14), f.rgb * .85, f.a); } }
    else if (food) base = back && p.y > 1.7 && p.y < 2.5 && abs(p.x - size.x * .5) < 2.1 ? folk(vec2((floor(h21(vec2(si, seed + 1.)) * 4.) + clamp(.5 - (p.x - size.x * .5) / 4.2, .01, .99)) * .25, .5 + (2.5 - p.y) / .8 * .0475)).rgb * 1.5 : base * (.8 + .2 * step(.06, fract(u * 2.5))) * (p.y < 1. ? .6 : 1.); // menu boards over panelling
    else { vec4 f = rail(vec2(u, p.y - .75), h21(vec2(floor(u / 2.) + si, seed))); base = mix(base * (.9 + .1 * smoothstep(.0, .1, abs(p.y - .72))), f.rgb * .85, f.a); } // clothes rails and shelves
    c = base * (.34 + 1.05 * scallop(u, h, 1.5)); }
  c *= 1. - .05 * p.z;
  float far = v.z * t; // things standing in the room, back to front
  for (int i = 2; i >= 0; i--) { float z = 1.1 + 1.5 * float(i); if (z > far) continue; vec3 d = vec3(o, 0.) + v * (z / v.z); if (d.x < .1 || d.x > size.x - .1 || d.y < 0.) continue;
    float cell = floor(d.x / 1.5), q = (fract(d.x / 1.5) - .5) * 1.5, id = h21(vec2(cell + si * 9., float(i) + seed * 7.)); vec4 f; float lit = .95 - .07 * float(i);
    if (food) { float seat = step(.45, id), pd = length(vec2(q, d.y - 2.25) * vec2(1., 1.3));
      float sq = abs(abs(q) - .56), has = q > 0. ? seat : step(.62, id); c = mix(c, vec3(.16, .09, .05) * (.6 + step(.42, d.y)), has * max(step(sq, .15) * step(abs(d.y - .43), .03), step(abs(sq - .11), .014) * step(d.y, .42)));
      f = person(vec2(q - .36, d.y), 2., id); c = mix(c, f.rgb * lit, f.a * seat); f = person(vec2(-q - .36, d.y), 2., id + .37); c = mix(c, f.rgb * lit, f.a * step(.62, id)); c = mix(c, mix(vec3(.05, .035, .025), vec3(.5, .33, .2), step(.7, d.y)), step(abs(q), .5) * step(d.y, .77) * max(step(.7, d.y), step(abs(q), .04)));
      c = mix(c, vec3(.9, .85, .78), step(abs(q - .1), .09) * step(.77, d.y) * step(d.y, .85)); c = mix(c, vec3(2.4, 1.5, .7), step(pd, .15) * step(2.22, d.y)); c += vec3(.5, .28, .1) * exp(-pd * 4.) * .5;
    } else if (grocer) { if (i > 0) { float on = step(d.y, 1.35) * step(.7, d.x) * step(d.x, 4.4), tier = floor(d.y / .45); f = shelf(vec2(d.x + tier * .5 + z, d.y / .45), h21(vec2(tier + z, si))); c = mix(c, mix(vec3(.12, .125, .13), f.rgb * .8, f.a), on); } f = person(vec2(q, d.y), step(.86, id), id * 3.7); c = mix(c, f.rgb * lit, f.a * step(.72, id)); }
    else { f = person(vec2(q, d.y), step(.86, id), id * 3.7); c = mix(c, f.rgb * lit, f.a * step(.72, id));
      if (id < .55 && fine) { float on = step(abs(q), .66); c = mix(c, vec3(.16, .12, .1) * (.8 + .4 * hue), on * step(d.y, .78)); vec2 g = vec2((q + .7) / .12, 0.); float jr = h21(floor(g) + id * 9.); c = mix(c, mix(vec3(.75, .72, .66), mix(vec3(1., .8, .4), vec3(.95), jr) * 1.3, step(abs(fract(g.x) - .5), .2) * step(d.y, .82 + .08 * jr)), on * step(.78, d.y) * step(d.y, 1.0) * .8); c += on * vec3(1.1, .95, .75) * step(abs(d.y - 1.), .012); }
      else if (id < .45 && flora) { float r = length(vec2(q, (d.y - .95) * 1.1)), a = h21(floor(vec2(q, d.y) * 14.) + id * 30.); c = mix(c, vec3(.45, .46, .44) * (.6 + .5 * step(q, 0.)), step(abs(q), .16 + d.y * .06) * step(d.y, .6)); c = mix(c, mix(vec3(.07, .2, .07), id < .15 ? vec3(.95, .35, .45) : id < .3 ? vec3(1., .85, .4) : vec3(.9), step(.5, a)), smoothstep(.46, .4, r) * step(.55, d.y)); }
      else if (id < .5 && books) { float on = step(abs(q), .62); c = mix(c, vec3(.2, .125, .07), on * step(d.y, .78)); float r = h21(vec2(floor(q / .17), id * 50.)); c = mix(c, .35 + .35 * cos(6.283 * (r + vec3(0., .33, .6))), on * step(.78, d.y) * step(d.y, .82 + .14 * r)); }
      else if (id < .3 && !fine && !flora && !books) { c = mix(c, vec3(.36, .27, .19) * (.55 + .8 * step(.8, d.y)) * (1. - .5 * step(abs(d.y - .4), .008)), step(abs(q), .6) * step(d.y, .85)); f = rail(vec2(q + .6 + floor(id * 10.) * .3, (d.y - .85) / .9 + .0586), 1.); c = mix(c, f.rgb * .9, f.a * step(abs(q), .56) * step(.85, d.y) * step(d.y, 1.22)); } }
  }
  return c * tone;
}
// Colour seen inside a w x h x d room, entering at o (metres) along v (z = into the room).
vec3 room(vec2 o, vec3 v, vec3 size, vec2 id, float seed, vec3 lamp){
  v = v + vec3(1e-4); v.z = max(v.z, .02);
  vec3 t3 = (vec3(v.x > 0. ? size.x : 0., v.y > 0. ? size.y : 0., size.z) - vec3(o, 0.)) / v;
  float t = min(t3.x, min(t3.y, t3.z)); vec3 p = vec3(o, 0.) + v * t;
  float r = h21(id + seed * 53.);
  if (size.z > 8.) { // open-plan office: ceiling battens, partitions, desks and screens
    vec3 c = mix(vec3(.4, .39, .37), vec3(.34, .37, .4), r) * (1. - .055 * p.z);
    if (t == t3.y && v.y > 0.) { vec2 q = fract(p.xz / vec2(2.7, 2.4)); c = vec3(.3) + 1.35 * step(abs(q.x - .5), .3) * step(abs(q.y - .5), .07); }
    else if (t == t3.y) c = vec3(.1, .1, .115);
    else if (t == t3.z) { c = mix(c, vec3(.2, .13, .08), step(.55, h21(vec2(floor(p.x / 3.6), id.y + seed)))); c *= .6 + .4 * step(.04, abs(fract(p.x / 1.8) - .5)); }
    vec3 d = vec3(o, 0.) + v * (2.6 / v.z); // desk row part-way in
    if (d.x > 0. && d.x < size.x && d.y > 0. && v.z * t > 2.6) {
      float sx = fract(d.x / 1.6), sid = h21(vec2(floor(d.x / 1.6), id.y + id.x * 7.));
      c = mix(c, vec3(.13, .12, .12), step(d.y, .95));
      c = mix(c, sid > .5 ? vec3(.25, .5, .8) : vec3(.03), step(abs(sx - .5), .2) * step(abs(d.y - 1.17), .17) * step(.25, sid));
      vec4 f = person(vec2((sx - .5) * 1.6, d.y + .36), sid > .9 ? 0. : 1., sid * 5.3); c = mix(c, f.rgb * .7, f.a * step(.78, sid) * step(.95, d.y)); // someone working late
    }
    return c * lamp;
  }
  vec3 wall = mix(vec3(.62, .55, .46), vec3(.5, .56, .6), step(.6, r)) * (.75 + .5 * h21(id + 19.));
  vec3 c = wall * (1. - .1 * p.z);
  if (t == t3.z) { // back wall: door, picture or shelving
    float art = step(abs(p.x - size.x * (.25 + .5 * r)), .5) * step(abs(p.y - size.y * .52), .42);
    c = mix(c, vec3(.2 + .16 * r, .17, .13 + .1 * h21(id + 5.)), art);
    c *= mix(1., .45, step(p.y, .9) * step(.3, h21(vec2(floor(p.x * 1.1), id.y) + seed)));
  } else if (t == t3.y) {
    if (v.y > 0.) { float lampM = step(abs(p.x - size.x * .5), .55) * step(abs(p.z - size.z * .45), .5); c = c * 1.1 + lampM * 1.5; }
    else c = vec3(.2, .15, .11) * (.8 + .4 * h21(floor(p.xz * 2.)));
  }
  return c * lamp;
}`;

export const FACADE_COLOR = /* glsl */ `
float st = floor(vI.x + .5), seed = vI.y, H = vI.z, look = st - 12.;
folkLod = max(0., log2(max(length(fwidth(vF)), 1e-4) * 190.));
if (look > -.5) st = 2.;
vec3 glow = vec3(0.); float glassy = 0.;
vec3 Nw = normalize(vWn), V = normalize(vWp - cameraPosition);
vec3 T = normalize(vec3(-Nw.z, 0., Nw.x) + vec3(1e-5, 0., 0.));
vec3 vt = vec3(dot(V, T), V.y, max(-dot(V, Nw), .02));
float plaster = texture2D(tPlaster, vF / 5.).g / .36, fine = texture2D(tPlaster, vF / 1.3).g / .36;
if (st == 8.) { // media wall: four slides with a wipe, visible LED rows close up
  float slot = time / 9. + seed * 1.5, k0 = mod(floor(slot), 4.), wipe = smoothstep(.0, .09, fract(slot)); vec2 p = vec2(1. - vF.x, vF.y);
  float k1 = p.y < wipe ? k0 : mod(k0 + 3., 4.); vec2 gx = vec2(dFdx(vF.x), dFdx(vF.y)) * .5, gy = vec2(dFdy(vF.x), dFdy(vF.y)) * .5;
  vec3 s = textureGrad(tScreen, vec2((mod(k1, 2.) + clamp(p.x, .005, .995)) * .5, 1. - (floor(k1 / 2.) + 1. - clamp(p.y, .005, .995)) * .5), gx, gy).rgb;
  float row = fract(vWp.y / .9), rw = fwidth(vWp.y / .9);
  diffuseColor.rgb = vec3(.01); glow = s * 1.25 * mix(.6 + .55 * step(.35, row), 1., smoothstep(.2, .7, rw));
} else if (st == 10.) { // illuminated crown
  float up = clamp((H - vF.y) / 26., 0., 1.), fx = fract(vF.x / 2.2), fw = fwidth(vF.x / 2.2);
  vec3 c = towerTone(seed);
  float fin = mix(.3 + .9 * step(.62, fx), .64, smoothstep(.3, .9, fw)); diffuseColor.rgb = vec3(.08, .09, .1);
  glow = c * fin * (.18 + .75 * exp(-up * 3.)) * mix(.35, 1., fract(seed * 29.));
} else if (st == 11.) { // exhibition hall: full-height glass, slim mullions, coloured light on the back wall
  vec2 g = vec2(vF.x / 1.8, vF.y), fw = fwidth(g); float mu = max(bar(fract(g.x), 0., .03, fw.x), max(bar(fract(g.x), 1., .03, fw.x), max(bar(vF.y, 3.1, .05, fw.y), step(H - .7, vF.y))));
  mu = max(mu, step(vF.y, .3)); vec2 b = vec2(vF.x, vF.y) + vt.xy / vt.z * 3.5; float col = step(.86, fract(b.x / 7.2)), id = h21(vec2(floor(b.x / 7.2), 3.)), fig = h21(vec2(floor(b.x / .9), 7.));
  vec3 back = mix(mix(vec3(1., .62, .34), vec3(1., .28, .5), step(.62, id)), vec3(.5, .34, 1.), step(.84, id)) * (.35 + .5 * exp(-abs(b.y - 5.) * .5)) * (.75 + .25 * step(.06, fract(b.x / 1.44)));
  back = mix(back, vec3(.9, .8, .68) * .8, col); vec2 man = vec2(fract((vF.x + vt.x / vt.z * 1.6) / .9) - .5, vF.y + vt.y / vt.z * 1.6);
  back = mix(back, vec3(.03, .02, .03), step(.8, fig) * max(step(length(man * vec2(1., 1.1) - vec2(0., 1.76)), .12), step(abs(man.x), .2) * step(man.y, 1.5)));
  back += vec3(1.6, 1.4, 1.1) * step(.93, fract(b.x / 2.4)) * step(H - 1.3, b.y); diffuseColor.rgb = mix(vec3(.02), vec3(.42, .4, .42), mu); glow = back * (1. - mu) * .8; glassy = 1. - mu;
} else if (st > 8.5) { // roofs: paving slabs or membrane, drains, planted beds, skylights
  float grit = texture2D(tPlaster, vF / 7.).g / .36, low = 1. - smoothstep(60., 90., H); vec2 sl = abs(fract(vF / 1.5) - .5), fw = fwidth(vF); float px = max(fw.x, fw.y);
  diffuseColor.rgb = mix(vec3(.13, .13, .14), vec3(.2, .19, .18), step(.5, fract(seed * 7.))) * grit * (.8 + .3 * h21(floor(vF / 1.5))) * mix(1., .6, smoothstep(.47, .485, max(sl.x, sl.y)) * (1. - smoothstep(.2, .8, px)));
  vec2 c9 = floor(vF / 11.), q9 = (fract(vF / 11.) - .5) * 11.; float pick = h21(c9 + floor(seed * 90.)), in9 = step(max(abs(q9.x), abs(q9.y)), 4.6);
  if (low > 0.) {
    if (pick < .26) { float bush = texture2D(tPlaster, vF / 1.1).g; diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.022, .036, .018), vec3(.06, .085, .035), clamp(bush * bush * 5., 0., 1.)), in9 * low); glow += in9 * vec3(1., .75, .4) * .12 * exp(-abs(max(abs(q9.x), abs(q9.y)) - 4.4) * 3.); }
    else if (pick > .9) { vec2 pn2 = abs(q9); float sk = step(pn2.x, 3.) * step(pn2.y, 1.6), fr = step(.93, fract(q9.x / 1.)) + step(1.5, pn2.y); glow += sk * (1. - min(fr, 1.)) * vec3(1., .82, .58) * .55; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3), sk); }
  }
  diffuseColor.rgb *= .62; glow += diffuseColor.rgb * vec3(.34, .24, .22); // skyglow; roofs are never pitch black downtown
} else {
  bool curtain = st == 2. || st == 5., bund = st == 3. || st == 6., stoneOnly = st > 5.5, front = bund && fract(vI.x) > .2; // front: ground floors turned into shops, on Nanjing Road
  if (front && st == 6. && vWp.y < 1.) discard; // no plinth across the shop windows
  bool mall = st == 2. && look < -.5 && H < 52. && fract(seed * 97.) < .5; // shopping centres: wide bays, every floor trading
  vec2 cell = curtain ? vec2(mall ? 5.4 : 2.7, 4.1) : (st == 3. ? vec2(3.6, 4.6) : (st == 4. ? vec2(2.4, 3.9) : vec2(3.3, 3.5)));
  vec2 g = vF / cell, id = floor(g), f = fract(g), dg = fwidth(g);
  float px = max(dg.x, dg.y), sharp = 1. - smoothstep(.3, 1., px);
  float kind = fract(seed * 53.); // curtain walls: strip windows, piers or full glass
  vec2 lo = curtain ? (st == 5. ? vec2(.03, .2) : kind < .35 ? vec2(.0, .36) : kind < .7 ? vec2(.16, .14) : vec2(.03, .2)) : (st == 3. ? vec2(.29, .2) : vec2(.24, .25)), hi = curtain ? (st == 5. ? vec2(.97, .97) : kind < .35 ? vec2(1., .92) : kind < .7 ? vec2(.84, .97) : vec2(.97, .97)) : (st == 3. ? vec2(.71, .8) : vec2(.76, .82));
  float r = h21(id + seed * 91.7), fl = h21(vec2(id.y, seed * 37.));

  // --- wall
  vec3 wall;
  if (bund) wall = mix(mix(vec3(.52, .43, .32), vec3(.42, .43, .44), fract(seed * 7.)), vec3(.4, .29, .22), step(.82, fract(seed * 3.7))) * (.72 + .28 * plaster) * (.8 + .2 * fine);
  else if (curtain) wall = (kind < .35 ? vec3(.2, .21, .23) : kind < .7 ? mix(vec3(.26, .22, .17), vec3(.17, .2, .24), step(.5, fract(seed * 61.))) : vec3(.1, .12, .15)) * (.8 + .2 * plaster);
  else if (st == 4.) wall = vec3(.42, .38, .31);
  else if (st == 0. && fract(seed * 17.) > .45) {
    vec3 br = texture2D(tBrick, vF / vec2(1.45, 1.05)).rgb;
    wall = br * mix(vec3(.62, .3, .22), vec3(.42, .42, .43), step(.6, fract(seed * 29.)));
  } else wall = mix(vec3(.4, .37, .33), vec3(.36, .38, .4), fract(seed * 5.)) * (.6 + .4 * plaster) * (.8 + .2 * fine);
  if (look > -.5) wall *= .5; // darker metal, so the lighting reads
  // rain streaks and soot under sills and near the ground
  float streak = texture2D(tPlaster, vec2(vF.x / 1.7, vF.y / 23.)).g / .36;
  if (!curtain) wall *= mix(1., clamp(streak, .5, 1.15), .4) * mix(.7, 1., smoothstep(0., 3., vF.y));
  float joint = 0.;
  if (bund) { // coursed ashlar with staggered joints, deeper at the rusticated base
    float ch = vF.y < 5. ? .66 : .56; float row = floor(vF.y / ch);
    bool trim = vE.y < 0.; // mouldings are run in long lengths: no coursing, just the shadow under each fillet
    vec2 jd = vec2(abs(fract(vF.x / 1.2 + .5 * mod(row, 2.)) - .5) * 1.2, abs(fract(vF.y / ch) - .5) * ch);
    float jw = vF.y < 5. ? .014 : .005; vec2 fw = fwidth(vF);
    joint = max(1. - smoothstep(jw, jw + fw.x * 1.5, .6 - jd.x), 1. - smoothstep(jw, jw + fw.y * 1.5, ch * .5 - jd.y)) * (1. - smoothstep(.1, .5, max(fw.x, fw.y)));
    if (trim) joint = 0.;
    // the chamfer below a joint catches the light from the fittings, the one above it is in shade
    float cy = (fract(vF.y / ch + .5) - .5) * ch, cs = (vF.y < 5. ? 1. : .4) * (1. - smoothstep(.02, .12, fw.y)) * (trim ? 0. : 1.);
    wall *= 1. + cs * (.16 * smoothstep(.05, .02, abs(cy + .035)) - .22 * smoothstep(.06, .02, abs(cy - .04)));
    wall *= 1. - (vF.y < 5. ? .55 : .32) * joint; if (!trim) wall *= .93 + .14 * h21(vec2(row, floor(vF.x / 1.2 + .5 * mod(row, 2.))));
  }

  // --- floodlights: one fitting per bay, washing up the stone
  vec3 flood = vec3(0.);
  if (st == 3. && fract(seed * 11.) > .35 && vF.y > 5.3 && vF.y < H - 5.4) { // giant-order pilasters between the bays
    float e = min(f.x, 1. - f.x), pl = 1. - smoothstep(.1, .1 + dg.x, e);
    wall *= mix(.88, 1.12, pl) * (1. - .4 * bar(e, .11, .012, dg.x) * sharp) * (1. - .16 * pl * sharp * step(.5, fract(e * 50.)));
  }
  if (bund) {
    float y = st == 6. ? 6. : vF.y, beam = .45 + .55 * pow(abs(f.x - .5) * 2., 1.5);
    if (st == 3.) { // a narrow fitting at the foot of every pier, on the pavement and again on the string course
      float e = min(f.x, 1. - f.x) * cell.x, h = y < 5.25 ? y : y - 5.25, w = .3 + .17 * h;
      beam = mix(beam, .3 + 1.25 * exp(-e * e / (w * w)) / (1. + .06 * h) * smoothstep(-.1, .5, h), .8); }
    // ground fittings, a second row on the upper string course, and a cove under the cornice
    float crest = max(y - (H - 5.2), 0.), up = .1 + 1.15 * exp(-max(y - 1., 0.) / 5.) + .3 * exp(-abs(y - H * .5) / 5.) + step(H - 5.2, y) * 1.15 * exp(-crest / 3.2) + .5 * exp(-max(H - 1.2 - y, 0.) / 1.1);
    flood = mix(vec3(1., .45, .1), vec3(1., .58, .22), fract(seed * 5.3)) * mix(1.3, 1.9, smoothstep(150., 700., length(vWp - cameraPosition))) * (.7 + .6 * fract(seed * 19.)) * up * mix(beam, .72, 1. - sharp) * (st == 6. ? .62 : 1.);
  }
  if (st == 4.) flood = vec3(1., .72, .36) * (.2 + .55 * pow(abs(f.x - .5) * 2., 4.) * sharp);

  // --- windows
  float dist = length(vWp - cameraPosition), win = 0.;
  if (!stoneOnly && H - vF.y > .4 && !(front && vF.y < 4.62)) {
    float inset = curtain ? .06 : .24;
    vec2 w2 = dg * .7, f2 = f + vt.xy / vt.z * inset / cell;
    win = box(f, lo, hi, w2);
    float glass = box(f2, lo, hi, w2);
    if (st == 3. && (id.y < 1. || (fract(seed * 23.) > .6 && vF.y > H - 10. && vF.y < H - 4.))) { // round-headed openings
      float ra = (hi.x - lo.x) * .5 * cell.x; vec2 ac = vec2(.5, hi.y - ra / cell.y);
      vec2 a1 = (f - ac) * cell, a2 = (f2 - ac) * cell; float aw = max(w2.x * cell.x, 1e-3);
      if (a1.y > 0.) win *= 1. - smoothstep(-aw, aw, length(a1) - ra);
      if (a2.y > 0.) glass *= 1. - smoothstep(-aw, aw, length(a2) - ra);
    }
    glass *= win;
    // no window is cut in two by a corner, or stands in the way of the entrance
    float L = abs(vE.y), x0 = vE.x - f.x * cell.x, x1 = x0 + cell.x; bool door = st == 3. && H > 9. && L > 13.;
    if (!curtain && L > 9. && (x0 + lo.x * cell.x < .1 || x0 + hi.x * cell.x > L - .1)) win = glass = 0.;
    if (door && vF.y < 4.7 && x1 > L * .5 - 2.5 && x0 < L * .5 + 2.5) win = glass = 0.;
    if (bund) { // dressed stone surround with a keystone
      vec2 o = vec2(.17, .15) / cell; float round_ = id.y < 1. ? 1. : 0.;
      float rim = box(f, lo - vec2(o.x, 0.), hi + o, w2) * (1. - win) * (1. - round_), key = box(f, vec2(.5 - .05, hi.y - .01), vec2(.5 + .05, hi.y + .075), w2);
      float on = step(.1, x0 + lo.x * cell.x) * step(x0 + hi.x * cell.x, L - .1) * sharp;
      if (L > 9.) { wall *= 1. + .2 * rim * on; wall *= 1. - .3 * on * (1. - round_) * (1. - win) * bar(f.x, hi.x + o.x, .014, w2.x) * step(lo.y, f.y) * step(f.y, hi.y + o.y); wall *= 1. + .28 * key * on * (1. - win); }
    }
    // offices light up by floor and by tenancy, not window by window
    float occ = mall ? .8 : mix(H < 60. ? .34 : .18, .62, fract(seed * 41.)), bayN = 4. + floor(h21(vec2(id.y, seed * 9.)) * 7.);
    float zone = h21(vec2(floor(id.x / bayN + fl * 3.), id.y) + seed * 31.);
    float litC = fl > .93 ? step(.08, r) : fl < .16 ? step(.97, r) : step(1. - occ, zone) * step(.12, r) + step(.95, r) * step(zone, 1. - occ);
    float lit = curtain ? litC : step(.6, r);
    float dim = curtain ? .34 + .42 * zone + .14 * r : .4 + .8 * h21(id + 7.);
    vec3 warm = mix(vec3(1., .66, .34), vec3(1., .82, .58), h21(id + 11.)), cool = vec3(.72, .86, 1.);
    vec3 lamp = (curtain ? mix(mix(warm, vec3(1., .86, .66), .6), cool, step(look > -.5 ? .72 : .45, fract(seed * 7.3 + step(.85, zone) * .3))) : mix(warm, cool, step(.84, h21(id + 3.)))) * dim;
    vec3 inside = vec3(.012, .014, .02);
    if (lit > .5) {
      float rm = mod(id.x, 4.);
      inside = curtain ? room(vec2((rm + f2.x) * cell.x, f2.y * cell.y), vt, vec3(cell.x * 4., cell.y, 9.), vec2(floor(id.x / 4.), id.y), seed, lamp * 1.35) : room(f2 * cell, vt, vec3(cell.x, cell.y, 4.2), id, seed, lamp * 1.15);
    }
    if (curtain) { // roller blinds at different heights
      float bl = h21(id + 63.), vv = (f2.y - lo.y) / (hi.y - lo.y), dn = step(.62, bl) * step(1. - (bl - .62) * 2., vv);
      inside = mix(inside, vec3(.5, .48, .44) * (lit * lamp * .55 + .012), dn * .9);
    }
    if (!curtain) { // drapes and blinds
      float dr = h21(id + 31.), cw = .1 + .2 * dr, u = (f2.x - lo.x) / (hi.x - lo.x), vv = (f2.y - lo.y) / (hi.y - lo.y);
      float drape = max(step(u, cw) + step(1. - cw, u), step(.72, dr) * step(1. - dr * .9, vv));
      vec3 cloth = mix(vec3(.75, .62, .45), vec3(.5, .56, .6), step(.5, fract(dr * 7.))) * (.7 + .3 * sin(u * 70.));
      inside = mix(inside, cloth * (lit * lamp * .55 + .015), drape * .92);
    }
    // frames
    vec2 q = (f2 - lo) / (hi - lo), wq = dg / (hi - lo) * .8;
    float frame = curtain ? max(bar(f.x, 0., .022, w2.x), bar(f.x, 1., .022, w2.x)) : max(max(bar(q.x, .5, .03, wq.x), bar(q.y, .68, .02, wq.y)), 1. - box(q, vec2(.045, .03), vec2(.955, .97), wq));
    frame *= sharp;
    vec3 avg = lamp * lit * .3;
    glow += mix(avg * box(f, lo, hi, w2), inside * glass * (1. - frame), sharp) * (curtain ? 1.15 : 1.);
    if (sharp < .02) glow = mix(warm, cool, curtain ? step(.4, fract(seed * 7.3)) : 0.) * (curtain ? occ * .5 * h21(vec2(floor(vF.y / 13.), floor(vF.x / 26.)) + seed) : .05);
    if (curtain) glow += mix(vec3(.030, .026, .034), vec3(.010, .014, .030), smoothstep(0., 260., vF.y)) * (.5 + pow(1. - abs(dot(V, Nw)), 3.) * 1.6) * (1. - lit * sharp);
    if (curtain) { // cladding: panel joints, brushed sheen and a fin on every module
      vec2 pj = vec2(abs(f.x - .5) * 2., f.y); float jn = max(1. - smoothstep(0., .012 + dg.x * 1.5, 1. - pj.x), bar(f.y, lo.y * .5, .006, dg.y));
      wall *= (1. - .55 * jn * sharp) * (.88 + .24 * h21(id + seed)) * mix(1., .9 + .2 * fine, sharp);
      wall += wall * 1.2 * bar(f.x, .035, .012, dg.x) * sharp;
    }
    vec3 reveal = wall * .45;
    wall = mix(wall, reveal, win * (1. - glass) * sharp);
    wall = mix(wall, vec3(.02, .024, .03), glass * (1. - frame));
    wall = mix(wall, curtain ? vec3(.2, .22, .25) : (bund ? vec3(.1, .13, .11) : vec3(.3)), glass * frame);
    glassy = glass * (1. - frame) * mix(.6, 1., sharp);
    flood *= 1. - win * .85;
    // projecting sill, and split AC units on ordinary blocks
    if (!curtain) {
      float sill = box(f, vec2(lo.x - .04, lo.y - .05), vec2(hi.x + .04, lo.y), w2); wall = mix(wall, wall * 1.5, sill * sharp);
      float under = box(f, vec2(lo.x - .04, lo.y - .13), vec2(hi.x + .04, lo.y - .05), w2); wall *= 1. - .45 * under * sharp;
    }
  }
  if (front && st == 3. && vF.y < 4.62) { // plate glass between the stone piers, two bays to a shop, a lit fascia over both
    float u0 = vE.x - vF.x, L = abs(vE.y); bool door = H > 9. && L > 13.;
    #define BAY(c) ((c) * 3.6 + u0 > -.12 && (c) * 3.6 + u0 + 3.6 < L + .12 && !(door && (c) * 3.6 + u0 + 3.6 > L * .5 - 3.2 && (c) * 3.6 + u0 < L * .5 + 3.2))
    float pair = floor(id.x / 2.), half2 = mod(id.x, 2.), other = pair * 2. + 1. - half2; wall *= mix(vec3(1.), vec3(.62, .58, .55), step(vF.y, .4)); // granite footing
    if (BAY(id.x)) {
      vec2 m = vec2(f.x * 3.6, vF.y), fw = max(fwidth(vF) * .7, vec2(1e-3)), m2 = m + vt.xy / vt.z * .22; int trade = NJ_SHOPS[(int(pair) * 5 + int(h21(vec2(floor(vE.y), seed * 13.)) * 15.99)) & 15];
      vec3 tone = mix(vec3(1., .82, .6), vec3(.9, .96, 1.), step(.62, h21(vec2(pair, seed + 3.)))) * (.95 + .25 * h21(vec2(pair, 5.)));
      float open = box(m, vec2(.3, .4), vec2(3.3, 3.42), fw), glass = box(m2, vec2(.32, .42), vec2(3.28, 3.4), fw) * open;
      vec3 in5 = shop(vec2(half2 * 3.6 + m2.x, max(m2.y - .12, .01)), vt, vec3(7.2, 3.75, 5.5), pair, seed, tone, uint(trade));
      float leaf = half2 > .5 ? bar(m2.x, 1.8, .035, fw.x) * step(m2.y, 2.62) : 0., post = max(max(bar(m2.x, .34, .05, fw.x), bar(m2.x, 3.26, .05, fw.x)), max(max(bar(m2.y, 2.66, .035, fw.y), bar(m2.y, .46, .06, fw.y)), leaf));
      if (half2 > .5) post = max(post, max(bar(abs(m2.x - 1.8), .82, .03, fw.x) * step(m2.y, 2.62), bar(abs(m2.x - 1.8), .12, .016, fw.x) * step(abs(m2.y - 1.35), .32)));
      vec3 bronze = vec3(.11, .075, .045) * (.8 + .3 * fine); wall = mix(wall, bronze, open); flood *= 1. - open;
      glow = mix(glow, in5 * 1.05, glass * (1. - post)); glow += open * (1. - glass) * tone * .3; glassy = glass * (1. - post);
      glow += tone * 1.6 * bar(m.y, 3.36, .022, fw.y) * open; // strip light along the head of the window
      bool both = BAY(other); float fx0 = half2 * 3.6 + m.x, band = both ? box(vec2(fx0, m.y), vec2(.3, 3.52), vec2(6.9, 4.3), fw) : box(m, vec2(.3, 3.52), vec2(3.3, 4.3), fw), wide = both ? 4.7 : 2.9, free_ = 1., mid_ = both ? 3.6 : 1.8, at = (mid_ + wide * .5 - (both ? fx0 : m.x)) / wide;
      float hgt = both ? .72 : .456; vec2 su = vec2(at, (m.y - 3.91) / hgt + .5), sc = vec2(-.5 / wide, .041667 / hgt); float inb = step(0., su.x) * step(su.x, 1.) * step(0., su.y) * step(su.y, 1.), nn = float(trade);
      vec3 sign = textureGrad(tSign, vec2((mod(nn, 2.) + clamp(su.x, .004, .996)) * .5, 1. - (floor(nn / 2.) + 1. - clamp(su.y, .02, .98)) * .041667), dFdx(vF) * sc, dFdy(vF) * sc).rgb;
      vec3 along = normalize(cross(vec3(0., 1., 0.), vWn)); vec2 centre = vWp.xz + along.xz * ((both ? fx0 : m.x) - mid_) * -1., alt = vWp.xz + along.xz * ((both ? fx0 : m.x) - mid_); if (length(dFdx(centre)) + length(dFdy(centre)) > length(dFdx(alt)) + length(dFdy(alt))) centre = alt; for (int s = 0; s < 24; s++) if (distance(stalls[s], centre) < (both ? 5.4 : 4.)) free_ = 0.; band *= free_; // a stall stands in front: plain stone
      vec3 board = textureLod(tSign, vec2((mod(nn, 2.) + .012) * .5, 1. - (floor(nn / 2.) + .1) * .041667), 2.).rgb;
      wall = mix(wall, mix(board, sign, inb) * .5 + .012, band); flood *= 1. - band; glow = mix(glow, board * .5 + sign * inb * 1.25, band); glow += band * tone * .5 * max(bar(m.y, 3.54, .018, fw.y), bar(m.y, 4.28, .018, fw.y));
      glow += wall * tone * (1. - open) * (1. - band) * .35 * smoothstep(4.6, 1., m.y); // the piers catch the light of the windows
    }
  }
  bool triple = st == 6. && H > 5.25 && H < 5.35; // under the porticoes of the Custom House and the old bank: three arches abreast
  if (st == 6. && vE.y < -13. && vF.y < 1.2 && abs(vE.x + vE.y * .5) < 1.8) discard; // the plinth stops at the doorstep
  if (((st == 3. && H > 9.) || triple) && vE.y > 13. && vF.y < 4.75) { // the entrance, in the middle of every long front
    float dx = vE.x - vE.y * .5; if (triple) dx -= 5.1 * clamp(floor(dx / 5.1 + .5), -1., 1.);
    vec2 d = vec2(dx, vF.y), fw = max(fwidth(d) * .8, vec2(1e-3)), d2 = d + vt.xy / vt.z * .45; float aw = max(fw.x, fw.y);
    if (abs(d.x) < 3.1) {
      float ax = abs(d.x), R = 1.45, sy = 2.75;
      #define ARCH(q, r) (1. - smoothstep(-aw, aw, (q).y > sy ? length((q) - vec2(0., sy)) - (r) : abs((q).x) - (r)))
      float hole = ARCH(d, R), leaf = ARCH(d2, R - .05) * hole, band = ARCH(d, R + .32) * (1. - hole);
      float col = (1. - smoothstep(.2, .2 + fw.x, abs(ax - 2.2))) * step(d.y, 4.32), cap2 = (1. - smoothstep(.3, .3 + fw.x, abs(ax - 2.2))) * max(step(4.1, d.y) * step(d.y, 4.32), step(d.y, .5));
      float ent = step(4.32, d.y) * step(ax, 2.62);
      wall *= 1. + .22 * band + .3 * max(max(col, cap2), ent); wall *= 1. - .3 * col * step(.5, fract((ax - 2.) * 9.)) * step(.5, d.y) * step(d.y, 4.1) * (1. - smoothstep(.01, .05, fw.x));
      wall *= 1. - .45 * bar(ax, 2.42, .03, fw.x) * step(d.y, 4.3) - .4 * bar(d.y, 4.3, .025, fw.y) * step(ax, 2.62) - .3 * bar(length(d - vec2(0., sy)), R + .33, .015, aw) * step(sy, d.y);
      flood *= 1. - .9 * hole;
      // vestibule behind bronze doors and a fanlight
      vec3 tone = vec3(1., .74, .42), in4 = room(vec2(d2.x + 3., d2.y), vt, vec3(6., 4.6, 5.), vec2(3., seed), seed, tone * 1.5);
      float a = atan(d2.y - sy, d2.x), rr = length(d2 - vec2(0., sy)), above = step(sy - .12, d2.y), bx = abs(d2.x);
      float fan = max(max(bar(fract(a / 3.1416 * 6.), 0., .04, .02), bar(fract(a / 3.1416 * 6.), 1., .04, .02)), max(bar(rr, .5, .03, aw), bar(rr, 1.36, .05, aw)));
      vec2 pn = vec2(abs(bx - .7) , d2.y); float pane = (1. - smoothstep(.42, .42 + fw.x, pn.x)) * smoothstep(1. - fw.y, 1., d2.y) * (1. - smoothstep(2.4, 2.4 + fw.y, d2.y));
      float grille = max(bar(fract(d2.x / .21), .5, .06, fw.x / .21), bar(fract(d2.y / .35), .5, .04, fw.y / .35));
      float metal = above > .5 ? max(fan, bar(d2.y, sy, .1, fw.y)) : 1. - pane * (1. - grille * .9);
      vec3 bronze = vec3(.2, .13, .065) * (.8 + .4 * fine) * (1. + .8 * bar(bx, .1, .012, fw.x) * step(.9, d2.y) * step(d2.y, 1.5)) * (1. - .7 * bar(d2.x, 0., .012, fw.x));
      wall = mix(wall, wall * .4, hole * (1. - leaf)); wall = mix(wall, mix(vec3(.02), bronze, metal), leaf);
      glow = mix(glow, in4 * (1. - metal) * .9 + bronze * tone * .35 * metal, leaf); glow *= 1. - hole * (1. - leaf);
      glow += tone * wall * .9 * hole * (1. - leaf); glassy = leaf * (1. - metal);
      // lanterns on the piers either side
      vec2 l = vec2(ax - 2.2, d.y - 2.75); float bulb = box(l, vec2(-.11, -.2), vec2(.11, .2), fw), cage = max(bar(abs(l.x), .11, .015, fw.x) * step(abs(l.y), .24), box(vec2(l.x, abs(l.y)), vec2(-.15, .2), vec2(.15, .25), fw));
      glow += wall * tone * 2.2 * exp(-dot(l, l) * 1.6) * (1. - hole); glow = mix(glow, tone * 2.4, bulb); wall = mix(wall, vec3(.02), cage); glow *= 1. - cage;
    }
  }
  // --- shopfronts on ordinary streets
  bool pl = st == 2.; // Lujiazui podiums: tall glazed lobbies and shops
  if (st < 2.5 && vF.y < (pl ? 5.4 : 4.3)) {
    float bay = pl ? 8. : 6., len = abs(vE.y), fits = floor(len / bay), sx = pl ? vF.x / bay : (vE.x - (len - fits * bay) * .5) / bay, si = floor(sx); bool whole = si > -.5 && si < fits - .5; // each wall centres its own row, so no shop folds round a corner
    if (!pl) si += floor(len * 3.); float k = h21(vec2(si, seed * 11.)); vec2 m = vec2(fract(sx) * bay, vF.y), fw = fwidth(vF) * .7;
    if (pl && H > 5.6) {
      k = .5 + .5 * k; bool lobby = k < .62; wall = mix(vec3(.16, .15, .14), vec3(.07, .075, .085), step(.5, fract(seed * 47.))) * (.7 + .3 * plaster); wall *= 1. - .5 * max(bar(m.y, 4.15, .02, fw.y), bar(m.x, 0., .03, fw.x)); glassy = 0.; glow = vec3(0.);
      float open = box(m, vec2(.18, .12), vec2(7.82, lobby ? 4.9 : 4.05), fw); vec2 m2 = m + vt.xy / vt.z * .12;
      vec3 tone = lobby ? vec3(1., .78, .52) : mix(vec3(1., .86, .68), vec3(.88, .95, 1.), step(.6, h21(vec2(si, 3.))));
      vec3 sz = vec3(8., 5., 7.), v3 = vt + vec3(1e-4), t3 = (vec3(v3.x > 0. ? sz.x : 0., v3.y > 0. ? sz.y : 0., sz.z) - vec3(m2, 0.)) / v3; float t = min(t3.x, min(t3.y, t3.z)); vec3 p = vec3(m2, 0.) + v3 * t, c;
      if (t == t3.y && v3.y > 0.) { vec2 q = fract(p.xz / 1.6) - .5; c = vec3(.3) + 3.2 * smoothstep(.13, .09, length(q)); } // downlights
      else if (t == t3.y) c = vec3(.3, .27, .23) * (.5 + .5 * smoothstep(.6, .1, length(fract(p.xz / 1.6) - .5))) * (.75 + .25 * step(.03, min(fract(p.x), fract(p.z))));
      else if (t == t3.z) { c = lobby ? vec3(.42, .3, .19) * (.7 + .5 * step(.06, fract(p.x / .8))) : vec3(.5, .47, .43); c *= .3 + 1.1 * scallop(p.x, 5. - p.y, 1.6); if (!lobby) c = mix(c, mix(vec3(.16, .13, .1), vec3(.62, .55, .46), h21(floor(p.xy * vec2(4.8, 1.4)))) * mix(vec3(1.), vec3(h21(vec2(si, 7.)), h21(vec2(si, 8.)), h21(vec2(si, 9.))), .3), step(.15, fract(p.x * 1.6)) * step(.3, fract(p.y * 1.4)) * step(p.y, 2.9)); }
      else c = vec3(.4, .36, .31) * (.3 + 1.1 * scallop(p.z, 5. - p.y, 1.6));
      if (!lobby) c = shop(m2, vt, vec3(8., 4.1, 7.), si, seed, vec3(1.15), 32u + uint(floor(h21(vec2(si, seed + 2.)) * 16.)));
      vec3 ds = vec3(m2, 0.) + v3 * (2.2 / v3.z); // reception desk, or display tables
      if (lobby && v3.z * t > 2.2 && ds.x > 0. && ds.x < 8. && ds.y > 0.) { float a = lobby ? step(abs(ds.x - 4.), 1.5) * step(ds.y, 1.1) : step(.3, fract(ds.x / 2.)) * step(ds.y, .85); c = mix(c, lobby ? vec3(.5, .38, .25) * (.4 + 1.2 * step(.95, ds.y)) : vec3(.3, .28, .26), a);
        vec2 gi = floor(vec2(ds.x * 4., 0.)); c = mix(c, (.2 + .5 * h21(gi + si)) * mix(vec3(1., .9, .78), vec3(h21(gi + 4.), .6, h21(gi + 9.)), .35), (lobby ? 0. : 1.) * step(.3, fract(ds.x / 2.)) * step(.85, ds.y) * step(ds.y, .95 + .35 * h21(gi + 2.)) * step(.2, fract(ds.x * 4.))); }
      float post = max(max(max(bar(m.x, 2., .025, fw.x), bar(m.x, 6., .025, fw.x)), bar(m.x, 4., .03, fw.x)), bar(m.y, 2.6, .025, fw.y));
      glow += c * tone * open * (1. - post) * .85; glassy = open * (1. - post); wall = mix(wall, vec3(.02), open * (1. - post)); wall = mix(wall, vec3(.3, .31, .33), open * post);
      if (!lobby) { float fas = box(m, vec2(1.7, 4.22), vec2(6.3, 4.94), fw), n = 32. + floor(h21(vec2(si, seed + 2.)) * 16.);
        vec2 su = vec2((6.3 - m.x) / 4.6, (m.y - 4.22) / .72), sc = vec2(-.5 / 4.6, .041667 / .72);
        vec3 sign = textureGrad(tSign, vec2((mod(n, 2.) + clamp(su.x, .004, .996)) * .5, 1. - (floor(n / 2.) + 1. - clamp(su.y, .02, .98)) * .041667), dFdx(vF) * sc, dFdy(vF) * sc).rgb;
        glow += fas * smoothstep(.25, .6, max(sign.r, max(sign.g, sign.b))) * sign * 1.6; }
      glow += vec3(1., .8, .55) * .5 * bar(m.y, 5.2, .05, fw.y); // cove light under the canopy
    } else if (!pl && k > .3 && H > 7. && whole) {
      if (fract(vI.x) > .2 && fract(vI.x) < .4) k = .5 + .5 * k; // Nanjing Road keeps late hours
      wall = vec3(.09, .085, .08) * (.7 + .3 * plaster); glassy = 0.; glow = vec3(0.);
      float open = box(m, vec2(.25, .35), vec2(5.75, 2.95), fw); vec2 m2 = m + vt.xy / vt.z * .15;
      vec3 tone = mix(vec3(1., .78, .52), vec3(.85, .95, 1.), step(.65, h21(vec2(si, 3.))));
      vec3 in3 = k > .5 ? shop(m2, vt, vec3(bay, 3.2, 6.), si, seed, tone, uint(floor(h21(vec2(si, seed + 2.)) * 32.))) : vec3(0.);
      float post = max(max(bar(m.x, 2.1, .04, fw.x), bar(m.x, 3.9, .04, fw.x)), bar(m.y, 2.45, .03, fw.y));
      glow += in3 * open * (1. - post) * .8; glassy = open * (1. - post);
      if (k < .5) { float sh = step(.5, fract(m.y * 9.)); wall = mix(wall, vec3(.22, .23, .24) * (.7 + .3 * sh), open); glow *= 0.; glassy = 0.; } // roller shutter
      // backlit fascia; u runs right-to-left as seen from the street, hence the flip
      float fas = box(m, vec2(.2, 3.1), vec2(5.8, 3.98), fw), n = floor(h21(vec2(si, seed + 2.)) * 32.);
      vec2 su = vec2((5.8 - m.x) / 5.6, (m.y - 3.1) / .88), sc = vec2(-.5 / 5.6, .041667 / .88);
      vec3 sign = textureGrad(tSign, vec2((mod(n, 2.) + clamp(su.x, .004, .996)) * .5, 1. - (floor(n / 2.) + 1. - clamp(su.y, .02, .98)) * .041667), dFdx(vF) * sc, dFdy(vF) * sc).rgb;
      wall = mix(wall, sign * .5, fas);
      glow += fas * (k > .5 ? 1.15 : .12) * sign;
    }
  }
  if (st == 2.) { vec3 led = towerTone(seed); glow += led * smoothstep(H - 1.4, H - .9, vF.y) * step(.45, fract(seed * 23.)) * mix(.32, 1.2, smoothstep(60., 400., length(vWp - cameraPosition))); }
  if (st == 2. && look < -.5 && H > 105. && fract(seed * 31.) > .72) { // LED media facades
    float u = vF.x / 9., wave = .5 + .5 * sin(vF.y * .035 - time * .7 + seed * 40. + sin(u + time * .3));
    vec3 a = .5 + .5 * cos(6.283 * (fract(seed * 7.7) + vec3(0., .33, .67))), b2 = .5 + .5 * cos(6.283 * (fract(seed * 7.7) + .3 + vec3(0., .33, .67)));
    float fin = mix(.25, 1. - smoothstep(.05, .12, min(f.x, 1. - f.x)), sharp);
    glow += mix(mix(a, b2, wave), vec3(.7, .72, .8), .45) * fin * (.25 + .75 * wave) * .55;
  }
  if (st == 2. && look < -.5 && H < 70. && vWp.x > -620. && vWp.x < 800.) { // podiums and club houses: warm light washing up the walls
    vec3 tone = mix(vec3(1., .68, .36), vec3(1., .84, .62), fract(seed * 5.7));
    glow += tone * (1. - glassy * .85) * smoothstep(5.4, 5.8, vF.y) * (.13 * exp(-(vF.y - 5.) / 8.) + .07 * exp(-(H - vF.y) / 5.)) * mix(.35, 2., smoothstep(80., 600., dist));
  }
  if (st == 5.) { // Shanghai Tower: a pale outer skin lit from each sky lobby, under a glowing crown
    float zy = mod(vF.y, 58.), top = smoothstep(H - 66., H - 30., vF.y);
    float far = mix(.5, 1.7, smoothstep(120., 800., dist)); // the tallest tower has to lead from across the river
    glow *= mix(.8, 0., top);
    glow += vec3(.62, .8, 1.) * far * (.9 * rule(vF.y, 58., 1.1) + .2 * exp(-zy / 13.) + .1 * exp(-(58. - zy) / 7.) + .34 * rule(vF.y, 4.1, .16) * (1. - top));
    glow += vec3(.7, .86, 1.) * far * top * (.28 + .5 * smoothstep(H - 50., H, vF.y)) * (.55 + 1.1 * rule(vF.y, 4.1, .8)) * (.8 + .4 * rule(vF.x, 2.7, .5));
  }
  if (look > -.5) { // tower lighting schemes; H is the top of the current tier
    vec3 tone = towerTone(seed); float up = clamp(vF.y / H, 0., 1.), rise = .3 + .7 * smoothstep(.3, 1., up), body = smoothstep(6., 14., vF.y) * mix(1., 1.75, smoothstep(250., 900., dist)); // carry across the river
    if (look < .5) glow += tone * rule(vF.x, 5.4, .17) * 1.25 * rise * body;
    else if (look < 1.5) { float w = abs(fract(vF.x / 8.1) - .5) * 2.; glow += tone * (.025 + .42 * mix(pow(w, 5.), .17, smoothstep(.25, .7, fwidth(vF.x / 8.1)))) * (.3 + 1.1 * exp(-(H - vF.y) / 24.) + .8 * exp(-max(vF.y - 6., 0.) / 26.)) * body; }
    else if (look < 2.5) glow += tone * rule(vF.y, 12.3, .24) * 1.25 * rise * body;
    else glow += tone * (.02 + .2 * exp(-(H - vF.y) / 24.)) * body;
    if (look > 2.5 && vE.y > 7.) { float ed = min(vE.x, vE.y - vE.x), ew = max(fwidth(vE.x), 1e-3), near = smoothstep(420., 100., dist); // a slim tube with a halo up close, a bold outline from across the river
      glow += tone * .22 * near * exp(-ed * 1.6) * body; glow += tone * mix(1.7, .85, near) * clamp((mix(.38, .11, near) + ew * .5 - ed) / ew, 0., 1.) * min(1., .76 / ew + .25) * body; }
    // the lit city mirrored in the dark panes
    vec3 rf = reflect(V, Nw); float city = texture2D(tPlaster, vec2(atan(rf.z, rf.x) * 1.7, rf.y * .6), 5.).g;
    glow += mix(vec3(.5, .34, .4), tone, .25) * exp(-abs(rf.y) * 4.) * city * glassy * .16;
  }
  if (st == 4.) glow += vec3(1., .7, .34) * .8 * smoothstep(H - 6., H - 1., vF.y);
  if (show > 0. && (look > -.5 || st == 5. || st == 4.) && vWp.x > -620. && vWp.x < 900.) { // light show: every tower plays the same score
    float act = mod(time / 14., 3.), t2 = time * 1.7;
    float climb = pow(.5 + .5 * sin(vWp.y * .03 - t2), 3.), sweep = pow(.5 + .5 * sin(vWp.z * .008 + vWp.x * .003 - t2 * .8), 3.), breath = .5 + .5 * sin(t2 * .9);
    float a1 = smoothstep(.9, 1., act) - smoothstep(1.9, 2., act), a2 = smoothstep(1.9, 2., act) - smoothstep(2.9, 3., act), wave = mix(mix(climb, sweep, a1), breath * climb + .3 * breath, a2);
    vec3 pal = mix(mix(vec3(.2, .5, 1.), vec3(1., .66, .26), a1), vec3(.66, .88, 1.), a2);
    glow = mix(glow, pal * dot(glow, vec3(.35, .5, .15)) * 1.15, .55 * show) * mix(1., .55 + 1.1 * wave, show);
    glow += pal * wave * show * (.05 + .4 * rule(vF.x, 2.7, .28)) * smoothstep(10., 30., vWp.y) * mix(.7, 1.5, smoothstep(200., 900., dist));
  }
  if (st == 2. && look < -.5 && H > 88. && fract(seed * 19.) > .62 && vE.y > 7.) { // light strips on the corners
    float ed = min(vE.x, vE.y - vE.x), ew = max(.3, fwidth(vE.x) * .7);
    glow += (fract(seed * 71.) > .5 ? vec3(.7, .85, 1.) : vec3(1., .75, .42)) * (1. - smoothstep(ew * .6, ew, ed)) * min(1., .9 / ew);
  }
  diffuseColor.rgb = wall;
  if (front) { flood *= mix(1., .5, smoothstep(4.4, 5.6, vF.y)); flood *= mix(1., .55 + .75 * exp(-max(vF.y - 5.3, 0.) / 3.), smoothstep(5., 5.5, vF.y)); } // Nanjing Road leaves the light to its signs and windows
  glow += wall * flood * 1.65;
}`;
