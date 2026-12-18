/*
 * Szene3D: WebGL2-Darstellung von Brett und Figuren.
 *
 * Die Kamera kommt aus der Grafik (dieselbe Projektion wie dort), hier
 * entstehen daraus Matrizen. Gezeichnet wird physikalisch angelehnt:
 * GGX-Glanz mit Klarlack, eine prozedurale Studio-Umgebung für Spiegelungen,
 * weiche Schatten aus einer Schattenkarte, Spiegelbilder der Figuren auf dem
 * Brett und ACES-Tonwerte. Die Bretttextur wird einmal je Thema auf der GPU
 * gebacken (Holzmaserung, Neonlinien, Eis, Lavarisse, eingelegte Koordinaten).
 *
 * Markierungen und Bodeneffekte sind Abziehbilder (SDF-Formen) direkt auf dem
 * Brett. Funken, Rauch und Texte bleiben auf der 2D-Ebene darüber.
 */
(function (root) {
  'use strict';

  var FS = root.FS = root.FS || {};
  var PI = Math.PI;

  var B = 4.62, DICKE = 0.32, FASE = 0.035;
  var MAX_FIG = 40;

  var gl = null, cv = null, ok = false, verlustFn = null;
  var anisoExt = null, maxAniso = 1;
  var P = {};                      // Programme
  var netze = {};                  // Figurennetze je Typ
  var brettNetz = null, quadNetz = null;
  var schatten = { fbo: null, tex: null, groesse: 2048 };
  var brettTex = { tex: null, schluessel: '', groesse: 2048 };
  var schriftAn = true;
  var bildCache = {}, urlCache = {};
  var splitterCache = {};
  var breite = 1, hoehe = 1;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function glatt(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  // ------------------------------------------------------------ Farben

  var farbCache = {};
  // CSS-Farbe → [r, g, b, a] in 0..1 (sRGB)
  function farbe(css) {
    if (!css) { return [0, 0, 0, 0]; }
    var c = farbCache[css];
    if (c) { return c; }
    var m;
    if (css.charAt(0) === '#') {
      var h = css.slice(1);
      if (h.length === 3) { h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2); }
      var v = parseInt(h, 16);
      c = [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, 1];
    } else if ((m = /rgba?\(([^)]+)\)/.exec(css))) {
      var t = m[1].split(',').map(function (s) { return parseFloat(s); });
      c = [t[0] / 255, t[1] / 255, t[2] / 255, t.length > 3 ? t[3] : 1];
    } else { c = [1, 1, 1, 1]; }
    farbCache[css] = c;
    return c;
  }
  function linear(css, faktor) {
    var c = farbe(css), f = faktor === undefined ? 1 : faktor;
    return [Math.pow(c[0], 2.2) * f, Math.pow(c[1], 2.2) * f, Math.pow(c[2], 2.2) * f];
  }

  // ------------------------------------------------------------ Matrizen (spaltenweise)

  function m4() { var m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; }
  function mul4(a, b, o) {
    var t = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        t[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    o.set(t);
    return o;
  }
  function ortho(l, r, u, o, n, f, m) {
    m.fill(0);
    m[0] = 2 / (r - l); m[5] = 2 / (o - u); m[10] = -2 / (f - n);
    m[12] = -(r + l) / (r - l); m[13] = -(o + u) / (o - u); m[14] = -(f + n) / (f - n); m[15] = 1;
    return m;
  }
  function blickAuf(auge, ziel, oben, m) {
    var fx = ziel[0] - auge[0], fy = ziel[1] - auge[1], fz = ziel[2] - auge[2];
    var fl = Math.sqrt(fx * fx + fy * fy + fz * fz); fx /= fl; fy /= fl; fz /= fl;
    var rx = fy * oben[2] - fz * oben[1], ry = fz * oben[0] - fx * oben[2], rz = fx * oben[1] - fy * oben[0];
    var rl = Math.sqrt(rx * rx + ry * ry + rz * rz); rx /= rl; ry /= rl; rz /= rl;
    var ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    m[0] = rx; m[4] = ry; m[8] = rz; m[12] = -(rx * auge[0] + ry * auge[1] + rz * auge[2]);
    m[1] = ux; m[5] = uy; m[9] = uz; m[13] = -(ux * auge[0] + uy * auge[1] + uz * auge[2]);
    m[2] = -fx; m[6] = -fy; m[10] = -fz; m[14] = fx * auge[0] + fy * auge[1] + fz * auge[2];
    m[3] = 0; m[7] = 0; m[11] = 0; m[15] = 1;
    return m;
  }

  // 3×3 (spaltenweise)
  function m3mul(a, b) {
    var o = new Float32Array(9);
    for (var c = 0; c < 3; c++) {
      for (var r = 0; r < 3; r++) { o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2]; }
    }
    return o;
  }
  function rotY(w) { var c = Math.cos(w), s = Math.sin(w); return new Float32Array([c, 0, -s, 0, 1, 0, s, 0, c]); }
  function rotAchse(ax, ay, az, w) {
    var c = Math.cos(w), s = Math.sin(w), t = 1 - c;
    return new Float32Array([
      t * ax * ax + c, t * ax * ay + s * az, t * ax * az - s * ay,
      t * ax * ay - s * az, t * ay * ay + c, t * ay * az + s * ax,
      t * ax * az + s * ay, t * ay * az - s * ax, t * az * az + c
    ]);
  }
  function skal(x, y, z) { return new Float32Array([x, 0, 0, 0, y, 0, 0, 0, z]); }
  function mat4Aus(l, tx, ty, tz, m) {
    m[0] = l[0]; m[1] = l[1]; m[2] = l[2]; m[3] = 0;
    m[4] = l[3]; m[5] = l[4]; m[6] = l[5]; m[7] = 0;
    m[8] = l[6]; m[9] = l[7]; m[10] = l[8]; m[11] = 0;
    m[12] = tx; m[13] = ty; m[14] = tz; m[15] = 1;
    return m;
  }
  function spiegelY3(l) { var o = new Float32Array(l); o[1] = -o[1]; o[4] = -o[4]; o[7] = -o[7]; return o; }

  // ------------------------------------------------------------ GLSL

  var KOPF = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DShadow;\n';

  var RAUSCHEN = [
    'float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
    'vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }',
    'float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }',
    'float rauschen(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y); }',
    'float rauschen3(vec3 p) { vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);',
    '  float a = hash13(i), b = hash13(i + vec3(1.0, 0.0, 0.0)), c = hash13(i + vec3(0.0, 1.0, 0.0)), d = hash13(i + vec3(1.0, 1.0, 0.0));',
    '  float e = hash13(i + vec3(0.0, 0.0, 1.0)), g = hash13(i + vec3(1.0, 0.0, 1.0)), h = hash13(i + vec3(0.0, 1.0, 1.0)), k = hash13(i + vec3(1.0));',
    '  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z); }',
    'float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * rauschen(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; } return s; }',
    'float fbm3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * rauschen3(p); p = p * 2.03 + vec3(17.1, 9.3, 4.7); a *= 0.5; } return s; }'
  ].join('\n');

  // Licht, Umgebung, Schatten, Tonwerte
  var LICHT = [
    'uniform vec3 uL;',
    'uniform vec3 uLichtFarbe;',
    'uniform vec3 uHimmel;',
    'uniform vec3 uBodenFarbe;',
    'uniform vec3 uEnvZenit;',
    'uniform vec3 uEnvHorizont;',
    'uniform vec3 uEnvBoden;',
    'uniform vec3 uEnvKey;',
    'uniform vec3 uEnvAkzent;',
    'uniform vec3 uAkzentRichtung;',
    'uniform float uBelichtung;',
    'uniform mat4 uLichtVP;',
    'uniform sampler2DShadow uSchatten;',
    'uniform float uSchattenAn;',
    'uniform vec2 uSchattenTexel;',
    'const vec2 POISSON[8] = vec2[](vec2(-0.613, 0.617), vec2(0.170, -0.940), vec2(0.820, 0.340), vec2(-0.860, -0.380),',
    '  vec2(0.350, 0.560), vec2(-0.250, -0.150), vec2(0.600, -0.420), vec2(-0.200, 0.900));',
    'float schattenWert(vec3 P, vec3 N) {',
    '  if (uSchattenAn < 0.5) { return 1.0; }',
    '  float NoL = clamp(dot(N, uL), 0.0, 1.0);',
    '  vec4 lp = uLichtVP * vec4(P + N * 0.012, 1.0);',
    '  vec3 p = lp.xyz / lp.w * 0.5 + 0.5;',
    '  if (p.x <= 0.001 || p.x >= 0.999 || p.y <= 0.001 || p.y >= 0.999 || p.z >= 1.0) { return 1.0; }',
    '  float bias = 0.0004 + 0.0012 * (1.0 - NoL);',
    '  float s = 0.0;',
    '  for (int i = 0; i < 8; i++) { s += texture(uSchatten, vec3(p.xy + POISSON[i] * uSchattenTexel * 2.4, p.z - bias)); }',
    '  return s / 8.0;',
    '}',
    'float softbox(vec3 r, vec3 d, vec2 g, float rau) {',
    '  float t = dot(r, d);',
    '  if (t <= 0.02) { return 0.0; }',
    '  vec3 hilf = abs(d.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);',
    '  vec3 u = normalize(cross(hilf, d)), v = cross(d, u);',
    '  vec2 p = vec2(dot(r, u), dot(r, v)) / t;',
    '  vec2 q = abs(p) - g;',
    '  float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);',
    '  float weich = 0.02 + rau * rau * 2.2;',
    '  return (1.0 - smoothstep(-weich, weich, dist)) / (1.0 + rau * rau * 7.0);',
    '}',
    'vec3 umgebung(vec3 r, float rau, float sch) {',
    '  vec3 c = mix(uEnvBoden, uEnvHorizont, smoothstep(-0.35, 0.03, r.y));',
    '  c = mix(c, uEnvZenit, smoothstep(0.08, 0.9, r.y));',
    '  c += uEnvKey * softbox(r, uL, vec2(0.62, 0.34), rau) * mix(0.2, 1.0, sch);',
    '  c += uEnvAkzent * softbox(r, uAkzentRichtung, vec2(0.22, 0.7), rau);',
    '  return c;',
    '}',
    'vec2 envBRDF(float NoV, float rau) {',
    '  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);',
    '  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);',
    '  vec4 r = rau * c0 + c1;',
    '  float a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;',
    '  return vec2(-1.04, 1.04) * a004 + r.zw;',
    '}',
    'float ggx(float NoH, float a) { float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d + 1e-7); }',
    'float sichtG(float NoV, float NoL, float a) { float k = a * 0.5; return 0.25 / ((NoV * (1.0 - k) + k) * (NoL * (1.0 - k) + k)); }',
    'vec3 beleuchte(vec3 N, vec3 V, vec3 albedo, float rau, float metall, float lack, float sch, float ao) {',
    '  vec3 H = normalize(uL + V);',
    '  float NoL = max(dot(N, uL), 0.0), NoV = max(dot(N, V), 0.001), NoH = max(dot(N, H), 0.0), VoH = max(dot(V, H), 0.0);',
    '  float a = max(rau * rau, 0.003);',
    '  vec3 f0 = mix(vec3(0.04), albedo, metall);',
    '  vec3 F = f0 + (1.0 - f0) * pow(1.0 - VoH, 5.0);',
    '  vec3 spec = ggx(NoH, a) * sichtG(NoV, NoL, a) * F * 3.14159;',
    '  vec3 diff = albedo * (1.0 - metall) * (1.0 - F);',
    '  vec3 c = (diff + spec) * uLichtFarbe * NoL * sch;',
    '  vec3 hemi = mix(uBodenFarbe, uHimmel, N.y * 0.5 + 0.5);',
    '  vec2 ab = envBRDF(NoV, rau);',
    '  vec3 R = reflect(-V, N);',
    '  c += albedo * (1.0 - metall) * hemi * ao;',
    '  c += umgebung(R, rau, sch) * (f0 * ab.x + ab.y) * mix(ao, 1.0, 0.6);',
    '  if (lack > 0.0) {',
    '    float Fc = 0.04 + 0.96 * pow(1.0 - NoV, 5.0);',
    '    float sc = ggx(NoH, 0.012) * sichtG(NoV, NoL, 0.012) * (0.04 + 0.96 * pow(1.0 - VoH, 5.0)) * 3.14159;',
    '    c = c * (1.0 - Fc * lack) + (sc * uLichtFarbe * NoL * sch + umgebung(R, 0.07, sch) * Fc * mix(ao, 1.0, 0.7)) * lack;',
    '  }',
    '  return c;',
    '}',
    'vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
    'vec3 tonwert(vec3 c) { return pow(aces(c * uBelichtung), vec3(1.0 / 2.2)); }'
  ].join('\n');

  var FIGUR_VS = KOPF + [
    'layout(location = 0) in vec3 aPos;',
    'layout(location = 1) in vec3 aNor;',
    'layout(location = 2) in float aAO;',
    'uniform mat4 uVP;',
    'uniform mat4 uModell;',
    'uniform mat3 uNormalM;',
    'out vec3 vWelt;',
    'out vec3 vNor;',
    'out vec3 vLokal;',
    'out float vAO;',
    'void main() {',
    '  vec4 w = uModell * vec4(aPos, 1.0);',
    '  vWelt = w.xyz;',
    '  vLokal = aPos;',
    '  vAO = aAO;',
    '  vNor = uNormalM * aNor;',
    '  gl_Position = uVP * w;',
    '}'
  ].join('\n');

  var FIGUR_FS = KOPF + RAUSCHEN + '\n' + LICHT + '\n' + [
    'in vec3 vWelt;',
    'in vec3 vNor;',
    'in vec3 vLokal;',
    'in float vAO;',
    'uniform vec3 uKamera;',
    'uniform vec3 uAlbedo;',
    'uniform vec4 uMat;',
    'uniform vec4 uRand;',
    'uniform vec4 uGlut;',
    'uniform vec4 uHervor;',
    'uniform vec4 uInnen;',
    'uniform float uBlitz;',
    'uniform float uAlpha;',
    'uniform float uSpiegel;',
    'uniform float uBrettRand;',
    'uniform float uZeit;',
    'uniform float uSaat;',
    'uniform float uTyp;',
    'uniform float uAO;',
    'out vec4 ausgabe;',
    'void main() {',
    '  vec3 P = vWelt, N = normalize(vNor), C = uKamera;',
    '  float refl = 0.0;',
    '  if (uSpiegel > 0.0) {',
    '    float t = C.y / max(C.y - P.y, 1e-4);',
    '    vec2 q = C.xz + t * (P.xz - C.xz);',
    '    if (abs(q.x) > uBrettRand || abs(q.y) > uBrettRand) { discard; }',
    '    P.y = -P.y; N.y = -N.y; C.y = -C.y;',
    '    refl = uSpiegel * exp(-P.y * 2.4);',
    '  }',
    '  vec3 albedo = uAlbedo;',
    '  float rau = uMat.x, metall = uMat.y, lack = uMat.z;',
    '  vec3 glut = vec3(0.0);',
    '  if (!gl_FrontFacing) {',
    '    N = -N; albedo = uInnen.rgb; rau = 0.75; metall = 0.0; lack = 0.0;',
    '    glut += uInnen.rgb * uInnen.a;',
    '  } else {',
    '    vec3 q = vLokal + vec3(uSaat * 7.0, 0.0, uSaat * 3.0);',
    '    if (uMat.w > 0.0) {',
    '      float rr = length(q.xz + vec2(0.62, 0.41)) * 30.0 + fbm3(q * vec3(2.6, 0.55, 2.6)) * 3.0;',
    '      float f = fract(rr);',
    '      float ring = smoothstep(0.62, 0.95, f) * (1.0 - smoothstep(0.95, 1.0, f));',
    '      float poren = rauschen3(q * vec3(140.0, 9.0, 140.0));',
    '      albedo *= 1.0 - uMat.w * (0.26 * ring + 0.1 * poren);',
    '      rau += uMat.w * ring * 0.08;',
    '    }',
    '    if (uGlut.a > 0.0) {',
    '      float v = abs(fbm3(vLokal * 6.5 + uSaat * 11.0) - 0.5);',
    '      float ader = 1.0 - smoothstep(0.012, 0.045, v);',
    '      float puls = 0.75 + 0.25 * sin(uZeit * 2.2 + vLokal.y * 7.0 + uSaat * 6.0);',
    '      glut += uGlut.rgb * uGlut.a * ader * puls;',
    '      albedo *= 1.0 - ader * 0.6;',
    '    }',
    '  }',
    '  vec3 V = normalize(C - P);',
    '  float sch = schattenWert(P, N);',
    '  float ao = mix(1.0, mix(0.62, 1.0, smoothstep(0.0, 0.16, vLokal.y)), uAO) * vAO;',
    '  vec3 c = beleuchte(N, V, albedo, clamp(rau, 0.03, 1.0), metall, lack, sch, ao);',
    '  float NoV = max(dot(N, V), 0.0);',
    '  float rand = pow(1.0 - NoV, 3.0);',
    '  c += uRand.rgb * uRand.a * rand;',
    '  c += glut;',
    '  c += uHervor.rgb * uHervor.a * (0.22 + 1.8 * rand);',
    '  vec3 aus = tonwert(c);',
    '  aus = mix(aus, vec3(1.0), clamp(uBlitz, 0.0, 1.0) * 0.85);',
    '  if (uSpiegel > 0.0) { float a = refl * uAlpha; ausgabe = vec4(aus * a, a); }',
    '  else { ausgabe = vec4(aus * uAlpha, uAlpha); }',
    '}'
  ].join('\n');

  var SCHATTEN_VS = KOPF + [
    'layout(location = 0) in vec3 aPos;',
    'uniform mat4 uLichtVP;',
    'uniform mat4 uModell;',
    'void main() { gl_Position = uLichtVP * uModell * vec4(aPos, 1.0); }'
  ].join('\n');
  var SCHATTEN_FS = KOPF + 'out vec4 a;\nvoid main() { a = vec4(1.0); }';

  var BRETT_VS = KOPF + [
    'layout(location = 0) in vec3 aPos;',
    'layout(location = 1) in vec3 aNor;',
    'layout(location = 2) in vec2 aUV;',
    'uniform mat4 uVP;',
    'out vec3 vWelt;',
    'out vec3 vNor;',
    'out vec2 vUV;',
    'void main() { vWelt = aPos; vNor = aNor; vUV = aUV; gl_Position = uVP * vec4(aPos, 1.0); }'
  ].join('\n');

  var BRETT_FS = KOPF + LICHT + '\n' + [
    'in vec3 vWelt;',
    'in vec3 vNor;',
    'in vec2 vUV;',
    'uniform sampler2D uTextur;',
    'uniform vec3 uKamera;',
    'uniform vec4 uBrettMat;',
    'uniform vec4 uFiguren[' + MAX_FIG + '];',
    'uniform float uZeit;',
    'out vec4 ausgabe;',
    'void main() {',
    '  vec4 tx = texture(uTextur, vUV);',
    '  vec3 basis = pow(tx.rgb, vec3(2.2));',
    '  vec3 N = normalize(vNor);',
    '  vec3 V = normalize(uKamera - vWelt);',
    '  float sch = schattenWert(vWelt, N);',
    '  float ao = 1.0;',
    '  if (N.y > 0.5) {',
    '    for (int i = 0; i < ' + MAX_FIG + '; i++) {',
    '      vec4 f = uFiguren[i];',
    '      if (f.w <= 0.0) { break; }',
    '      float d = length(vWelt.xz - f.xy);',
    '      ao *= 1.0 - f.w * (1.0 - smoothstep(f.z * 0.7, f.z * 1.55, d));',
    '    }',
    '  } else { ao = 0.8; }',
    '  float seite = 1.0 - step(0.5, N.y);',
    '  vec3 c = beleuchte(N, V, basis * (1.0 - 0.25 * seite), uBrettMat.x, 0.0, uBrettMat.y, sch, ao);',
    '  float puls = 1.0 + uBrettMat.w * sin(uZeit * 1.6 + vWelt.x * 0.8 + vWelt.z * 0.55);',
    '  c += basis * tx.a * uBrettMat.z * puls * (1.0 - 0.5 * seite);',
    '  ausgabe = vec4(tonwert(c), 1.0);',
    '}'
  ].join('\n');

  // weicher Schlagschatten unter dem Brett
  var BODEN_VS = KOPF + [
    'layout(location = 0) in vec2 aQ;',
    'uniform mat4 uVP;',
    'uniform float uGroesse;',
    'uniform float uY;',
    'out vec2 vP;',
    'void main() { vP = aQ * uGroesse; gl_Position = uVP * vec4(vP.x, uY, vP.y, 1.0); }'
  ].join('\n');
  var BODEN_FS = KOPF + [
    'in vec2 vP;',
    'uniform float uB;',
    'uniform vec2 uVersatz;',
    'uniform float uStaerke;',
    'out vec4 ausgabe;',
    'void main() {',
    '  vec2 q = abs(vP - uVersatz) - vec2(uB - 0.3);',
    '  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.3;',
    '  float a = uStaerke * (1.0 - smoothstep(-0.4, 1.5, d));',
    '  ausgabe = vec4(0.0, 0.0, 0.0, a);',
    '}'
  ].join('\n');

  // Abziehbilder auf dem Brett
  var MARKE_VS = KOPF + [
    'layout(location = 0) in vec2 aQ;',
    'uniform mat4 uVP;',
    'uniform vec2 uMitte;',
    'uniform vec2 uAchse;',
    'uniform vec2 uHalb;',
    'uniform float uHoehe;',
    'out vec2 vL;',
    'void main() {',
    '  vec2 l = aQ * uHalb;',
    '  vec2 quer = vec2(-uAchse.y, uAchse.x);',
    '  vec2 w = uMitte + uAchse * l.x + quer * l.y;',
    '  vL = l;',
    '  gl_Position = uVP * vec4(w.x, uHoehe, w.y, 1.0);',
    '}'
  ].join('\n');
  var MARKE_FS = KOPF + RAUSCHEN + '\n' + [
    'in vec2 vL;',
    'uniform int uArt;',
    'uniform vec4 uFarbe;',
    'uniform vec4 uP;',
    'uniform float uZeit;',
    'out vec4 ausgabe;',
    'float kante(float d) { float w = fwidth(d) * 0.75 + 1e-4; return 1.0 - smoothstep(-w, w, d); }',
    'float box(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }',
    'void main() {',
    '  float a = 0.0;',
    '  vec3 c = uFarbe.rgb;',
    '  if (uArt == 0) {',
    '    float d = box(vL, vec2(0.5 - uP.x - uP.y)) - uP.y;',
    '    a = kante(d);',
    '  } else if (uArt == 1) {',
    '    float d = box(vL, vec2(0.5 - uP.x - 0.07)) - 0.07;',
    '    float fuell = kante(d) * uP.y;',
    '    float linie = kante(abs(d + 0.032) - 0.024);',
    '    float hof = (1.0 - smoothstep(0.0, 0.14, abs(d + 0.032))) * 0.35;',
    '    a = max(fuell, max(linie, hof) * uP.z);',
    '  } else if (uArt == 2) {',
    '    float r = length(vL);',
    '    float kern = kante(r - uP.x);',
    '    float hof = (1.0 - smoothstep(uP.x, uP.x * 2.0, r)) * 0.3;',
    '    a = max(kern * 0.92, hof);',
    '  } else if (uArt == 3) {',
    '    float r = length(vL);',
    '    float d = abs(r - uP.x) - uP.y;',
    '    a = max(kante(d), (1.0 - smoothstep(0.0, 0.1, d)) * 0.3);',
    '  } else if (uArt == 4) {',
    '    float r = length(vL) / uP.x;',
    '    a = pow(max(1.0 - r, 0.0), 1.5);',
    '  } else if (uArt == 5) {',
    '    float d = box(vL, vec2(0.5 - uP.x));',
    '    float linie = kante(abs(d) - 0.022);',
    '    float s = abs(vL.x) > abs(vL.y) ? vL.y * sign(vL.x) : -vL.x * sign(vL.y);',
    '    float strich = step(0.45, fract(s * 3.5 - uZeit * 0.9));',
    '    a = linie * strich;',
    '  } else if (uArt == 6) {',
    '    float L = uP.x, x = vL.x + L * 0.5, y = abs(vL.y);',
    '    float kopf = 0.42;',
    '    float dS = max(max(-x, x - (L - kopf) - 0.01), y - 0.085);',
    '    float t = clamp((x - (L - kopf)) / kopf, 0.0, 1.0);',
    '    float dK = max(max(-(x - (L - kopf)), x - L), y - 0.27 * (1.0 - t));',
    '    a = kante(min(dS, dK));',
    '  } else if (uArt == 7) {',
    '    float r = length(vL);',
    '    float d = (r - uP.x) / max(uP.y, 0.005);',
    '    a = exp(-d * d);',
    '    c = mix(c, vec3(1.0), exp(-d * d * 6.0) * 0.6);',
    '  } else if (uArt == 8) {',
    '    float k = max(1.0 - length(vL) / uP.x, 0.0);',
    '    a = k * k;',
    '    c = mix(c, vec3(1.0), smoothstep(0.55, 1.0, k) * 0.7);',
    '  } else if (uArt == 9) {',
    '    float r = length(vL * vec2(1.0, 1.2)) / uP.x;',
    '    float n = rauschen(vL * 7.0 + uP.y) * 0.45;',
    '    a = 1.0 - smoothstep(0.3, 1.0, r + n - 0.15);',
    '  }',
    '  a *= uFarbe.a;',
    '  ausgabe = vec4(c * a, a);',
    '}'
  ].join('\n');

  // Bretttextur backen
  var BACKEN_VS = KOPF + 'layout(location = 0) in vec2 aQ;\nvoid main() { gl_Position = vec4(aQ, 0.0, 1.0); }';
  var BACKEN_FS = KOPF + RAUSCHEN + '\n' + [
    'uniform vec2 uGroesse;',
    'uniform float uB;',
    'uniform int uMuster;',
    'uniform vec3 uHell;',
    'uniform vec3 uDunkel;',
    'uniform vec3 uRahmen;',
    'uniform vec3 uKante;',
    'uniform vec3 uKante2;',
    'uniform vec4 uLinie;',
    'uniform vec3 uSchriftFarbe;',
    'uniform float uSchriftGlut;',
    'uniform sampler2D uSchrift;',
    'out vec4 ausgabe;',
    'float voronoiKante(vec2 p) {',
    '  vec2 n = floor(p), f = fract(p), mg = vec2(0.0), mr = vec2(0.0);',
    '  float md = 8.0;',
    '  for (int j = -1; j <= 1; j++) { for (int i = -1; i <= 1; i++) {',
    '    vec2 g = vec2(float(i), float(j)); vec2 r = g + hash22(n + g) - f; float d = dot(r, r);',
    '    if (d < md) { md = d; mr = r; mg = g; } } }',
    '  md = 8.0;',
    '  for (int j = -2; j <= 2; j++) { for (int i = -2; i <= 2; i++) {',
    '    vec2 g = mg + vec2(float(i), float(j)); vec2 r = g + hash22(n + g) - f;',
    '    if (dot(mr - r, mr - r) > 1e-5) { md = min(md, dot(0.5 * (mr + r), normalize(r - mr))); } } }',
    '  return md;',
    '}',
    'vec3 maserung(vec2 p, vec3 hell, vec3 dunkel, float saat, float dichte) {',
    '  vec2 q = p + vec2(saat * 13.7, saat * 7.1);',
    '  float verzug = fbm(q * vec2(1.1, 0.16)) * 2.4 + fbm(q * vec2(3.2, 0.45)) * 0.45;',
    '  float f = fract(q.x * dichte + verzug);',
    '  float spaet = smoothstep(0.5, 0.92, f) * (1.0 - smoothstep(0.93, 1.0, f));',
    '  float poren = rauschen(vec2(q.x * 260.0, q.y * 7.0));',
    '  float flecken = fbm(q * vec2(0.9, 0.22) + 4.0);',
    '  vec3 c = mix(hell, dunkel, clamp(spaet * 0.6 + (flecken - 0.45) * 0.5, 0.0, 1.0));',
    '  return c * (0.94 + 0.09 * poren);',
    '}',
    'void main() {',
    '  vec2 uv = gl_FragCoord.xy / uGroesse;',
    '  vec2 w = -vec2(uB) + uv * 2.0 * uB;',
    '  vec2 aw = abs(w);',
    '  float m = max(aw.x, aw.y);',
    '  float schrift = texture(uSchrift, uv).a;',
    '  bool feld = m < 4.0;',
    '  vec2 fi = floor(vec2(w.x + 4.0, 4.0 - w.y));',
    '  vec2 lokal = fract(vec2(w.x + 4.0, 4.0 - w.y));',
    '  float hell = mod(fi.x + fi.y, 2.0);',
    '  float saat = hash12(fi + 3.7);',
    '  vec2 gl2 = abs(lokal - 0.5);',
    '  float gitter = feld ? 0.5 - max(gl2.x, gl2.y) : 1.0;',
    '  vec3 col = vec3(0.0);',
    '  float glut = 0.0;',
    '  if (uMuster == 0) {',
    '    if (feld) {',
    '      vec3 a = hell > 0.5 ? uHell : uDunkel;',
    '      float tint = 0.94 + 0.12 * saat;',
    '      col = maserung(w, a * tint, a * (hell > 0.5 ? 0.8 : 0.58) * tint, saat * 10.0, hell > 0.5 ? 8.0 : 6.0);',
    '      col *= 0.86 + 0.14 * smoothstep(0.0, 0.01, gitter);',
    '    } else {',
    '      bool quer = aw.y > aw.x;',
    '      vec2 p = quer ? vec2(w.y, w.x) : w;',
    '      col = maserung(p, uRahmen * 1.2, uRahmen * 0.62, quer ? 3.3 : 5.9, 4.5);',
    '      col *= 0.8 + 0.2 * smoothstep(0.0, 0.012, abs(aw.x - aw.y));',
    '    }',
    '    float s1 = abs(m - 4.045) - 0.016;',
    '    col = mix(col, vec3(0.92, 0.84, 0.66), 1.0 - smoothstep(0.0, 0.004, s1));',
    '    float s0 = abs(m - 4.012) - 0.007;',
    '    col = mix(col, vec3(0.12, 0.07, 0.04), (1.0 - smoothstep(0.0, 0.003, s0)) * 0.8);',
    '    float s2 = abs(m - (uB - 0.11)) - 0.011;',
    '    col = mix(col, vec3(0.88, 0.78, 0.58), (1.0 - smoothstep(0.0, 0.004, s2)) * 0.8);',
    '    col = mix(col, uSchriftFarbe, schrift * 0.92);',
    '  } else if (uMuster == 1) {',
    '    if (feld) {',
    '      vec3 a = hell > 0.5 ? uHell : uDunkel;',
    '      float mitte = 1.0 - length(lokal - 0.5) * 1.15;',
    '      col = a * (0.72 + 0.42 * mitte) + vec3(0.02, 0.03, 0.06) * fbm(w * 3.0);',
    '      float linie = 1.0 - smoothstep(0.006, 0.02, gitter);',
    '      float hof = exp(-gitter * 24.0) * 0.32;',
    '      float g = max(linie, hof);',
    '      col = mix(col, uKante, g); glut = g;',
    '    } else {',
    '      col = uRahmen * (0.75 + 0.5 * fbm(w * 1.4)) + vec3(0.015, 0.02, 0.04);',
    '    }',
    '    float d1 = abs(m - 4.08), d2 = abs(m - (uB - 0.13));',
    '    float g1 = max(1.0 - smoothstep(0.01, 0.026, d1), exp(-d1 * 16.0) * 0.38);',
    '    float g2 = max(1.0 - smoothstep(0.008, 0.022, d2), exp(-d2 * 18.0) * 0.32);',
    '    col = mix(col, uKante, g1); col = mix(col, uKante2, g2);',
    '    glut = max(glut, max(g1, g2));',
    '    col = mix(col, uSchriftFarbe, schrift); glut = max(glut, schrift * uSchriftGlut);',
    '  } else if (uMuster == 2) {',
    '    vec3 a = feld ? (hell > 0.5 ? uHell : uDunkel) : uRahmen;',
    '    float frost = fbm(w * 4.0 + saat * 9.0);',
    '    col = a * (0.82 + 0.3 * frost);',
    '    float k = voronoiKante(w * 2.3 + saat * 3.0);',
    '    col = mix(col, vec3(1.0), (1.0 - smoothstep(0.0, 0.022, k)) * 0.4 * smoothstep(0.3, 0.7, fbm(w * 1.3)));',
    '    if (feld) { col = mix(col, uLinie.rgb, (1.0 - smoothstep(0.004, 0.014, gitter)) * uLinie.a); }',
    '    float d1 = abs(m - 4.06), d2 = abs(m - (uB - 0.12));',
    '    col = mix(col, uKante, (1.0 - smoothstep(0.008, 0.02, d1)) * 0.9);',
    '    col = mix(col, uKante2, (1.0 - smoothstep(0.006, 0.016, d2)) * 0.8);',
    '    float glitzer = step(0.9965, hash12(floor(uv * uGroesse * 0.5)));',
    '    col = mix(col, vec3(1.0), glitzer); glut = glitzer * 0.5;',
    '    col = mix(col, uSchriftFarbe, schrift * 0.95);',
    '  } else {',
    '    vec3 a = feld ? (hell > 0.5 ? uHell : uDunkel) : uRahmen;',
    '    float n = fbm(w * 2.6 + saat * 5.0);',
    '    col = a * (0.62 + 0.62 * n);',
    '    float k = voronoiKante(w * 1.5 + 7.0);',
    '    float riss = (1.0 - smoothstep(0.0, 0.022 + 0.03 * fbm(w * 6.0), k)) * smoothstep(0.42, 0.62, fbm(w * 0.8 + 3.0));',
    '    float rinne = feld ? 1.0 - smoothstep(0.006, 0.03 + 0.025 * rauschen(w * 9.0), gitter) : 0.0;',
    '    float d1 = abs(m - 4.07);',
    '    float rand = 1.0 - smoothstep(0.01, 0.04, d1);',
    '    float g = max(max(riss, rinne), rand);',
    '    float hof = max(exp(-min(k, gitter) * 26.0) * 0.25 * max(riss, rinne), exp(-d1 * 14.0) * 0.3);',
    '    vec3 heiss = mix(uKante2, uKante, smoothstep(0.4, 1.0, g));',
    '    col = mix(col, heiss, max(g, hof)); glut = max(g, hof);',
    '    col = mix(col, uSchriftFarbe, schrift); glut = max(glut, schrift * uSchriftGlut);',
    '  }',
    '  ausgabe = vec4(clamp(col, 0.0, 1.0), clamp(glut, 0.0, 1.0));',
    '}'
  ].join('\n');

  // ------------------------------------------------------------ Programme

  function shader(art, quelle) {
    var s = gl.createShader(art);
    gl.shaderSource(s, quelle);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      var log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error('Shader: ' + log);
    }
    return s;
  }

  function programm(vs, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) { throw new Error('Programm: ' + gl.getProgramInfoLog(p)); }
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) {
      var info = gl.getActiveUniform(p, i), name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, info.name);
    }
    return { p: p, u: u };
  }

  // ------------------------------------------------------------ Netze

  function netzHochladen(daten, mitUV) {
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    function attr(ort, arr, n) {
      var b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(ort);
      gl.vertexAttribPointer(ort, n, gl.FLOAT, false, 0, 0);
    }
    attr(0, daten.pos, 3);
    attr(1, daten.nor, 3);
    if (mitUV) { attr(2, daten.uv, 2); } else if (daten.ao) { attr(2, daten.ao, 1); }
    var ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, daten.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao: vao, anzahl: daten.idx.length };
  }

  function figurNetz(typ) {
    if (!netze[typ]) {
      var d = FS.modelle.figur(typ);
      netze[typ] = netzHochladen(d, false);
      netze[typ].hoehe = d.hoehe; netze[typ].radius = d.radius;
    }
    return netze[typ];
  }

  function quadErzeugen() {
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return { vao: vao };
  }

  function zeichneQuad() { gl.bindVertexArray(quadNetz.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

  // ------------------------------------------------------------ Schattenkarte

  function schattenErzeugen(groesse) {
    schatten.groesse = groesse;
    schatten.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, schatten.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, groesse, groesse);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    schatten.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, schatten.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, schatten.tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    var status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) { throw new Error('Schattenkarte unvollständig'); }
  }

  // ------------------------------------------------------------ Material je Thema

  var STIL = {
    neon: {
      licht: '#e8f1ff', lichtStaerke: 2.6, himmel: '#3a3f7a', boden: '#0b0716', ambient: 0.55,
      zenit: '#2a2860', horizont: '#15204a', envBoden: '#05060f', key: '#ffffff', keyStaerke: 5, akzent: '#e879f9', akzentStaerke: 2.2,
      belichtung: 1.05,
      brett: { rau: 0.2, lack: 0.85, glut: 3.2, puls: 0.12, spiegel: 0.34, muster: 1, schriftGlut: 0.85 },
      weiss: { albedo: '#d8f3ff', rau: 0.26, metall: 0, lack: 0.8, maserung: 0, rand: '#22d3ee', randStaerke: 1.5, innen: '#7df9ff', innenGlut: 2.2 },
      schwarz: { albedo: '#2c0f3f', rau: 0.22, metall: 0, lack: 0.9, maserung: 0, rand: '#e879f9', randStaerke: 1.7, innen: '#ff4fd8', innenGlut: 2.4 }
    },
    holz: {
      licht: '#fff0d8', lichtStaerke: 3.0, himmel: '#d8d2c8', boden: '#3a2416', ambient: 0.5,
      zenit: '#f3e6d2', horizont: '#9c7b5c', envBoden: '#22150c', key: '#fff3e0', keyStaerke: 4, akzent: '#ffd9a8', akzentStaerke: 0.8,
      belichtung: 1.0,
      // Felder für die 3D-Ansicht etwas satter als im 2D-Thema: goldener Ahorn, dunkler Nussbaum
      brett: { rau: 0.42, lack: 0.5, glut: 0, puls: 0, spiegel: 0.13, muster: 0, schriftGlut: 0, hell: '#d8ab70', dunkel: '#7e4a29' },
      weiss: { albedo: '#efd6a6', rau: 0.4, metall: 0, lack: 0.65, maserung: 0.55, rand: null, randStaerke: 0, innen: '#f3dfb6', innenGlut: 0 },
      schwarz: { albedo: '#2e1b11', rau: 0.32, metall: 0, lack: 0.8, maserung: 0.4, rand: null, randStaerke: 0, innen: '#8a5a36', innenGlut: 0 }
    },
    eis: {
      licht: '#f4fbff', lichtStaerke: 2.8, himmel: '#cfe6ff', boden: '#1d3550', ambient: 0.6,
      zenit: '#eaf6ff', horizont: '#8ab8e0', envBoden: '#15304c', key: '#ffffff', keyStaerke: 5, akzent: '#a7f3d0', akzentStaerke: 1.2,
      belichtung: 0.95,
      // hellere Felder leicht bläulich, damit die weißen Figuren sich abheben
      brett: { rau: 0.18, lack: 0.9, glut: 1.5, puls: 0, spiegel: 0.36, muster: 2, schriftGlut: 0, hell: '#9dbfe3', dunkel: '#4a7bb3' },
      weiss: { albedo: '#e9f6ff', rau: 0.12, metall: 0, lack: 1, maserung: 0, rand: '#bfe9ff', randStaerke: 0.75, innen: '#ffffff', innenGlut: 0.8 },
      schwarz: { albedo: '#1f4c80', rau: 0.12, metall: 0, lack: 1, maserung: 0, rand: '#7cc4ff', randStaerke: 0.85, innen: '#9fd4ff', innenGlut: 0.9 }
    },
    lava: {
      licht: '#ffe2c4', lichtStaerke: 2.6, himmel: '#6b3a2a', boden: '#ff5a1f', ambient: 0.4,
      zenit: '#2e1009', horizont: '#5c1d0a', envBoden: '#ff6a1a', key: '#ffe7cf', keyStaerke: 4, akzent: '#ff7a1a', akzentStaerke: 2.4,
      belichtung: 1.05,
      brett: { rau: 0.3, lack: 0.55, glut: 3.4, puls: 0.18, spiegel: 0.2, muster: 3, schriftGlut: 0.9 },
      weiss: { albedo: '#f0b549', rau: 0.3, metall: 1, lack: 0.3, maserung: 0, rand: null, randStaerke: 0, innen: '#ffb020', innenGlut: 2.5 },
      schwarz: { albedo: '#1d1715', rau: 0.17, metall: 0, lack: 0.6, maserung: 0, rand: '#ff5a1f', randStaerke: 0.22, glut: '#ff4a12', glutStaerke: 1.15, innen: '#ff6a00', innenGlut: 3 }
    }
  };

  var aktStil = null, aktStilId = '';
  function stil(themaId) {
    if (aktStilId === themaId && aktStil) { return aktStil; }
    var s = STIL[themaId] || STIL.holz;
    function mat(m) {
      return {
        albedo: linear(m.albedo), mat: [m.rau, m.metall, m.lack, m.maserung],
        rand: m.rand ? linear(m.rand, 1).concat([m.randStaerke]) : [0, 0, 0, 0],
        glut: m.glut ? linear(m.glut, 1).concat([m.glutStaerke]) : [0, 0, 0, 0],
        innen: linear(m.innen).concat([m.innenGlut])
      };
    }
    aktStil = {
      id: themaId,
      licht: linear(s.licht, s.lichtStaerke),
      himmel: linear(s.himmel, s.ambient), boden: linear(s.boden, s.ambient * 0.6),
      zenit: linear(s.zenit, 0.9), horizont: linear(s.horizont, 0.7), envBoden: linear(s.envBoden, 0.5),
      key: linear(s.key, s.keyStaerke), akzent: linear(s.akzent, s.akzentStaerke),
      belichtung: s.belichtung,
      brett: s.brett,
      farben: [mat(s.weiss), mat(s.schwarz)]
    };
    aktStilId = themaId;
    return aktStil;
  }

  // ------------------------------------------------------------ Bretttextur

  function schriftLeinwand(T, groesse) {
    var c = document.createElement('canvas');
    c.width = c.height = groesse;
    var g = c.getContext('2d');
    if (!schriftAn) { return c; }
    var proE = groesse / (2 * B);
    function px(w) { return (w + B) * proE; }
    var kante = 4 + (B - 4) * 0.5;
    var holz = T.brett.muster === 'holz';
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = (holz ? '600 ' : '700 ') + Math.round(0.27 * proE) + 'px ' + (holz ? 'Georgia, "Times New Roman", serif' : '"Segoe UI", system-ui, sans-serif');
    function text(t, x, z, umgedreht) {
      g.save();
      g.translate(px(x), px(z));
      if (umgedreht) { g.rotate(PI); }
      g.fillText(t, 0, umgedreht ? -0.02 * proE : 0.02 * proE);
      g.restore();
    }
    for (var i = 0; i < 8; i++) {
      var buchstabe = 'abcdefgh'.charAt(i), zahl = String(i + 1);
      text(buchstabe, i - 3.5, kante, false);
      text(buchstabe, i - 3.5, -kante, true);
      text(zahl, -kante, 3.5 - i, false);
      text(zahl, kante, 3.5 - i, true);
    }
    return c;
  }

  function sichereBrettTextur(themaId, T) {
    var schluessel = themaId + '|' + schriftAn + '|' + brettTex.groesse;
    if (brettTex.schluessel === schluessel && brettTex.tex) { return; }
    var s = stil(themaId), gr = brettTex.groesse, br = T.brett;
    if (!brettTex.tex) {
      brettTex.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, brettTex.tex);
      var stufen = Math.floor(Math.log2(gr)) + 1;
      gl.texStorage2D(gl.TEXTURE_2D, stufen, gl.RGBA8, gr, gr);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (anisoExt) { gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso)); }
    }
    // Schriftmaske
    var schrift = schriftLeinwand(T, gr >= 2048 ? 2048 : 1024);
    var stex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, stex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, schrift);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    var fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, brettTex.tex, 0);
    gl.viewport(0, 0, gr, gr);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    var p = P.backen;
    gl.useProgram(p.p);
    gl.uniform2f(p.u.uGroesse, gr, gr);
    gl.uniform1f(p.u.uB, B);
    gl.uniform1i(p.u.uMuster, s.brett.muster);
    function f3(name, css) { var c = farbe(css); gl.uniform3f(p.u[name], c[0], c[1], c[2]); }
    f3('uHell', s.brett.hell || br.hell); f3('uDunkel', s.brett.dunkel || br.dunkel); f3('uRahmen', br.rahmen);
    f3('uKante', br.kante); f3('uKante2', br.kante2); f3('uSchriftFarbe', br.koordinaten);
    var li = farbe(br.linie);
    gl.uniform4f(p.u.uLinie, li[0], li[1], li[2], li[3]);
    gl.uniform1f(p.u.uSchriftGlut, s.brett.schriftGlut);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, stex);
    gl.uniform1i(p.u.uSchrift, 2);
    zeichneQuad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(stex);
    gl.bindTexture(gl.TEXTURE_2D, brettTex.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    brettTex.schluessel = schluessel;
  }

  // ------------------------------------------------------------ Gemeinsame Uniforms

  var licht = { L: [0, 1, 0], VP: m4(), akzent: [0, 0, 1] };

  function setzeLicht(p, s) {
    var u = p.u;
    gl.uniform3fv(u.uL, licht.L);
    gl.uniform3fv(u.uLichtFarbe, s.licht);
    gl.uniform3fv(u.uHimmel, s.himmel);
    gl.uniform3fv(u.uBodenFarbe, s.boden);
    gl.uniform3fv(u.uEnvZenit, s.zenit);
    gl.uniform3fv(u.uEnvHorizont, s.horizont);
    gl.uniform3fv(u.uEnvBoden, s.envBoden);
    gl.uniform3fv(u.uEnvKey, s.key);
    gl.uniform3fv(u.uEnvAkzent, s.akzent);
    gl.uniform3fv(u.uAkzentRichtung, licht.akzent);
    gl.uniform1f(u.uBelichtung, s.belichtung);
    gl.uniformMatrix4fv(u.uLichtVP, false, licht.VP);
    gl.uniform1i(u.uSchatten, 1);
    gl.uniform1f(u.uSchattenAn, licht.an === false ? 0 : 1);
    gl.uniform2f(u.uSchattenTexel, 1 / schatten.groesse, 1 / schatten.groesse);
  }

  // ------------------------------------------------------------ Figuren-Instanzen

  function hashId(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  // Grunddrehung: Springer schauen schräg zum eigenen Spieler, der Läuferschlitz ebenso
  function grundDrehung(f) {
    if (f.typ === 2) { return (f.farbe === 0 ? 0 : PI) + 25 * PI / 180; }
    if (f.typ === 3) { return f.farbe === 0 ? -30 * PI / 180 : 150 * PI / 180; }
    return hashId(f.id) * PI * 2;
  }

  var inst = [];
  function instanzen(z) {
    inst.length = 0;
    var K = z.K, fx = K.Fx, fz = K.Fz, fl = Math.sqrt(fx * fx + fz * fz) || 1;
    fx /= fl; fz /= fl;
    var rx = -fz, rz = fx;
    var flachY = Math.max(0.035, 1 - z.flach);
    z.figuren.forEach(function (f) {
      if (f.alpha <= 0.003) { return; }
      var masse = FS.modelle.MASSE[f.typ] || [1, 0.3];
      var sy = (1 + (f.sy - 1) * 0.5) * flachY, sx = 1 + (f.sx - 1) * 0.5;
      var phi = f.rot || 0;
      if (f.kipp) { phi *= 1.71 / 1.45; }
      var tilt = phi ? rotAchse(fx, 0, fz, phi) : null;
      var dreh = rotY(grundDrehung(f));
      var lin = m3mul(dreh, skal(sx, sy, sx));
      var nor = m3mul(dreh, skal(1 / sx, 1 / sy, 1 / sx));
      var tx = f.x, ty = f.y, tz = f.z;
      if (tilt) {
        lin = m3mul(tilt, lin);
        nor = m3mul(tilt, nor);
        if (f.kipp) {
          // Drehpunkt am Fußrand auf der Fallseite
          var r = masse[1] * 0.96 * (phi > 0 ? 1 : -1);
          var px = f.x + rx * r, pz = f.z + rz * r;
          var dx = f.x - px, dz = f.z - pz;
          tx = px + tilt[0] * dx + tilt[6] * dz;
          ty = f.y + tilt[1] * dx + tilt[7] * dz;
          tz = pz + tilt[2] * dx + tilt[8] * dz;
        }
      }
      var m = mat4Aus(lin, tx, ty, tz, new Float32Array(16));
      inst.push({
        f: f, m: m, n: nor, lin: lin, t: [tx, ty, tz], masse: masse,
        alpha: f.alpha, transparent: f.alpha < 0.995, saat: hashId(f.id + 17)
      });
    });
    return inst;
  }

  // ------------------------------------------------------------ Splitter

  function splitterTeile(typ) {
    var schl = String(typ);
    if (!splitterCache[schl]) {
      var d = FS.modelle.figur(typ), z = zufallsFolge(typ * 7919 + 17);
      var teile = FS.modelle.zerlege(d, typ === 1 ? 6 : 8, z, d.hoehe, d.radius);
      splitterCache[schl] = teile.map(function (t) {
        var n = ok ? netzHochladen(t, false) : null, r = 0;
        for (var k = 0; k < t.pos.length; k += 3) {
          r = Math.max(r, Math.sqrt(t.pos[k] * t.pos[k] + t.pos[k + 1] * t.pos[k + 1] + t.pos[k + 2] * t.pos[k + 2]));
        }
        return { netz: n, mitte: t.mitte, radius: r };
      });
    }
    return splitterCache[schl];
  }
  function zufallsFolge(saat) {
    var s = saat | 0 || 1;
    return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
  }

  function splitterMatrix(s) {
    var dreh = m3mul(rotAchse(s.achse[0], s.achse[1], s.achse[2], s.winkel), rotY(s.drehung));
    var lin = m3mul(dreh, skal(s.skala, s.skala, s.skala));
    return { m: mat4Aus(lin, s.x, s.y, s.z, new Float32Array(16)), n: m3mul(dreh, skal(1 / s.skala, 1 / s.skala, 1 / s.skala)), lin: lin };
  }

  // ------------------------------------------------------------ Zeichnen

  var V = m4(), PR = m4(), SH = m4(), VP = m4(), VPs = m4(), tmp = m4();
  var kamPos = [0, 0, 0];
  var figurenAO = new Float32Array(MAX_FIG * 4);

  function kameraMatrizen(z) {
    var K = z.K, W = z.W, H = z.H;
    kamPos[0] = K.Cx; kamPos[1] = K.Cy; kamPos[2] = K.Cz;
    var rc = K.Rx * K.Cx + K.Rz * K.Cz;
    var uc = K.Ux * K.Cx + K.Uy * K.Cy + K.Uz * K.Cz;
    var fc = K.Fx * K.Cx + K.Fy * K.Cy + K.Fz * K.Cz;
    V[0] = K.Rx; V[4] = 0; V[8] = K.Rz; V[12] = -rc;
    V[1] = K.Ux; V[5] = K.Uy; V[9] = K.Uz; V[13] = -uc;
    V[2] = -K.Fx; V[6] = -K.Fy; V[10] = -K.Fz; V[14] = fc;
    V[3] = 0; V[7] = 0; V[11] = 0; V[15] = 1;
    // Abstand der Kamera zur Brettmitte bestimmt Nah- und Fernebene
    var dist = Math.sqrt(K.Cx * K.Cx + K.Cy * K.Cy + K.Cz * K.Cz);
    var n = Math.max(0.3, dist - 14), f = dist + 16;
    PR.fill(0);
    PR[0] = 2 * K.focal / W; PR[5] = 2 * K.focal / H;
    PR[8] = -(2 * K.cx / W - 1); PR[9] = -(1 - 2 * K.cy / H);
    PR[10] = -(f + n) / (f - n); PR[11] = -1; PR[14] = -2 * f * n / (f - n);
    var w = z.wackel || { x: 0, y: 0, rot: 0 };
    var c = Math.cos(w.rot), s = Math.sin(w.rot);
    SH.fill(0);
    SH[0] = c; SH[1] = -(W / H) * s; SH[4] = (H / W) * s; SH[5] = c; SH[10] = 1; SH[15] = 1;
    SH[12] = 2 * w.x / W; SH[13] = -2 * w.y / H;
    mul4(PR, V, tmp);
    mul4(SH, tmp, VP);
  }

  function lichtMatrizen(K) {
    // Licht von links oben vorn, dreht mit der Blickrichtung (wie auf einem Drehteller)
    var lx = -0.52, ly = 1.0, lz = 0.46;
    var c = Math.cos(K.yaw || 0), s = Math.sin(K.yaw || 0);
    var wx = c * lx + s * lz, wz = -s * lx + c * lz;
    var l = Math.sqrt(wx * wx + ly * ly + wz * wz);
    licht.L = [wx / l, ly / l, wz / l];
    // Akzent-Softbox von hinten rechts
    var ax = 0.7, ay = 0.45, az = -0.55;
    var bx = c * ax + s * az, bz = -s * ax + c * az, al = Math.sqrt(bx * bx + ay * ay + bz * bz);
    licht.akzent = [bx / al, ay / al, bz / al];
    var ziel = [0, 0.5, 0], d = 26;
    var auge = [ziel[0] + licht.L[0] * d, ziel[1] + licht.L[1] * d, ziel[2] + licht.L[2] * d];
    var lv = blickAuf(auge, ziel, [0, 1, 0], m4());
    var R = 6.9;
    var lp = ortho(-R, R, -R, R, d - 14, d + 10, m4());
    mul4(lp, lv, licht.VP);
  }

  function schattenPass(liste, teile) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, schatten.fbo);
    gl.viewport(0, 0, schatten.groesse, schatten.groesse);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 3.0);
    var p = P.schatten;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uLichtVP, false, licht.VP);
    liste.forEach(function (i) {
      if (i.alpha < 0.35) { return; }
      var n = figurNetz(i.f.typ);
      gl.uniformMatrix4fv(p.u.uModell, false, i.m);
      gl.bindVertexArray(n.vao);
      gl.drawElements(gl.TRIANGLES, n.anzahl, gl.UNSIGNED_INT, 0);
    });
    teile.forEach(function (t) {
      gl.uniformMatrix4fv(p.u.uModell, false, t.m);
      gl.bindVertexArray(t.netz.vao);
      gl.drawElements(gl.TRIANGLES, t.netz.anzahl, gl.UNSIGNED_INT, 0);
    });
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  var _m3 = new Float32Array(9);
  function m3Aus(n) { _m3.set(n); return _m3; }

  function figurUniforms(p, s, i, z, spiegel) {
    var f = i.f, mat = s.farben[f.farbe] || s.farben[0];
    var m = i.m, n = i.n;
    if (spiegel) {
      m = new Float32Array(m); m[1] = -m[1]; m[5] = -m[5]; m[9] = -m[9]; m[13] = -m[13];
      n = spiegelY3(n);
    }
    gl.uniformMatrix4fv(p.u.uModell, false, m);
    gl.uniformMatrix3fv(p.u.uNormalM, false, m3Aus(n));
    gl.uniform3fv(p.u.uAlbedo, mat.albedo);
    gl.uniform4fv(p.u.uMat, mat.mat);
    gl.uniform4fv(p.u.uRand, mat.rand);
    gl.uniform4fv(p.u.uGlut, mat.glut);
    gl.uniform4fv(p.u.uInnen, mat.innen);
    var hervor = 0;
    if (f.hebeZiel > 0) { hervor = 0.55 + 0.2 * Math.sin(z.zeit * 5); }
    if (f.schein > hervor) { hervor = f.schein; }
    var hf = farbe(z.T.mark.auswahl);
    gl.uniform4f(p.u.uHervor, Math.pow(hf[0], 2.2), Math.pow(hf[1], 2.2), Math.pow(hf[2], 2.2), hervor);
    gl.uniform1f(p.u.uBlitz, f.blitz || 0);
    gl.uniform1f(p.u.uAlpha, i.alpha);
    gl.uniform1f(p.u.uSaat, i.saat);
    gl.uniform1f(p.u.uTyp, f.typ);
    gl.uniform1f(p.u.uAO, 1);
  }

  function figurZeichnen(i) {
    var n = figurNetz(i.f.typ);
    gl.bindVertexArray(n.vao);
    gl.drawElements(gl.TRIANGLES, n.anzahl, gl.UNSIGNED_INT, 0);
  }

  // Abziehbild: art, Mitte (x, z), Halbmaße, Achse, Farbe [r, g, b, a] (sRGB), Parameter
  var MARKE = { flaeche: 0, auswahl: 1, punkt: 2, ring: 3, glimmen: 4, strich: 5, pfeil: 6, welle: 7, licht: 8, brand: 9 };
  function marke(art, x, z, hx, hz, farbeRGBA, p0, p1, p2, achseX, achseZ) {
    var p = P.marke;
    gl.uniform1i(p.u.uArt, MARKE[art]);
    gl.uniform2f(p.u.uMitte, x, z);
    gl.uniform2f(p.u.uHalb, hx, hz);
    gl.uniform2f(p.u.uAchse, achseX === undefined ? 1 : achseX, achseZ || 0);
    gl.uniform4f(p.u.uFarbe, farbeRGBA[0], farbeRGBA[1], farbeRGBA[2], farbeRGBA[3]);
    gl.uniform4f(p.u.uP, p0 || 0, p1 || 0, p2 || 0, 0);
    zeichneQuad();
  }
  function mitAlpha(css, a) { var c = farbe(css); return [c[0], c[1], c[2], c[3] * a]; }

  function feldX(sq) { return (sq & 7) - 3.5; }
  function feldZ(sq) { return 3.5 - (sq >> 4); }

  function zeichneMarken(z) {
    var mark = z.mark, m = z.T.mark, t = z.zeit;
    var p = P.marke;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, VP);
    gl.uniform1f(p.u.uHoehe, 0.002);
    gl.uniform1f(p.u.uZeit, t);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    // Bodeneffekte: Brandflecken (normal), danach Leuchtendes (additiv)
    var boden = z.boden || [];
    boden.forEach(function (b) {
      if (b.art !== 'brand') { return; }
      var k = b.t / b.dauer, a = k < 0.7 ? 0.6 : 0.6 * (1 - (k - 0.7) / 0.3);
      marke('brand', b.x, b.z, b.r * 1.3, b.r * 1.3, [0.04, 0.025, 0.015, a], b.r, b.w * 3, 0, Math.cos(b.w), Math.sin(b.w));
    });
    if (mark.letzter) {
      var lf = farbe(m.letzter);
      mark.letzter.forEach(function (sq) { marke('flaeche', feldX(sq), feldZ(sq), 0.5, 0.5, [lf[0], lf[1], lf[2], lf[3] * 0.95], 0.0, 0.0); });
    }
    if (mark.hover >= 0) { marke('flaeche', feldX(mark.hover), feldZ(mark.hover), 0.5, 0.5, mitAlpha(m.ziel, 0.26), 0.02, 0.04); }
    if (mark.auswahl >= 0) {
      marke('auswahl', feldX(mark.auswahl), feldZ(mark.auswahl), 0.5, 0.5, mitAlpha(m.auswahl, 1), 0.015, 0.24, 0.8 + 0.2 * Math.sin(t * 5));
    }
    mark.ziele.forEach(function (zz, k) {
      var puls = 0.5 + 0.5 * Math.sin(t * 4 - k * 0.6);
      if (zz.schlag) { marke('ring', feldX(zz.sq), feldZ(zz.sq), 0.5, 0.5, mitAlpha(m.schlagZiel, 0.7 + 0.3 * puls), 0.42, 0.03); }
      else { marke('punkt', feldX(zz.sq), feldZ(zz.sq), 0.4, 0.4, mitAlpha(m.ziel, 0.85), 0.13 + 0.025 * puls); }
    });
    if (mark.cursor >= 0) { marke('strich', feldX(mark.cursor), feldZ(mark.cursor), 0.5, 0.5, mitAlpha(m.cursor, 1), 0.045); }
    [mark.pfeil, mark.pfeil2].forEach(function (pf, k) {
      if (!pf) { return; }
      var x0 = feldX(pf.von), z0 = feldZ(pf.von), x1 = feldX(pf.nach), z1 = feldZ(pf.nach);
      var dx = x1 - x0, dz = z1 - z0, l = Math.sqrt(dx * dx + dz * dz);
      if (l < 0.01) { return; }
      dx /= l; dz /= l;
      var sx = x0 + dx * 0.25, sz = z0 + dz * 0.25, ex = x1 - dx * 0.12, ez = z1 - dz * 0.12;
      var L = Math.sqrt((ex - sx) * (ex - sx) + (ez - sz) * (ez - sz));
      var a = (k ? 0.6 : 0.85) * (0.82 + 0.18 * Math.sin(t * 5));
      marke('pfeil', (sx + ex) / 2, (sz + ez) / 2, L / 2 + 0.05, 0.32, mitAlpha(pf.farbe || m.hinweis, a), L, 0, 0, dx, dz);
    });
    // leuchtende Effekte additiv
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    if (mark.schach >= 0) {
      var puls2 = 0.65 + 0.35 * Math.sin(t * 7);
      marke('glimmen', feldX(mark.schach), feldZ(mark.schach), 0.8, 0.8, mitAlpha(m.schach, 0.9 * puls2), 0.78);
    }
    boden.forEach(function (b) {
      var k = b.t / b.dauer;
      if (b.art === 'ring') {
        var r = b.r * (1 - Math.pow(1 - k, 2.2)), a = (1 - k);
        var w = Math.max(0.025, 0.07 * (1 - k) * b.dicke);
        marke('welle', b.x, b.z, r + w * 3 + 0.05, r + w * 3 + 0.05, mitAlpha(b.farbe, a * 0.9), r, w);
      } else if (b.art === 'licht') {
        var la = (1 - k) * (1 - k) * b.staerke;
        marke('licht', b.x, b.z, b.r, b.r, mitAlpha(b.farbe, 0.6 * la), b.r);
      } else if (b.art === 'brand' && k < 0.35) {
        var glut = 1 - k / 0.35;
        marke('licht', b.x, b.z, b.r * 0.65, b.r * 0.65, mitAlpha(z.T.partikel.glut, 0.5 * glut), b.r * 0.65);
      }
    });
    gl.disable(gl.BLEND);
  }

  function zeichne(z) {
    if (!ok || gl.isContextLost()) { return; }
    var s = stil(z.themaId);
    sichereBrettTextur(z.themaId, z.T);
    kameraMatrizen(z);
    lichtMatrizen(z.K);
    var liste = instanzen(z);
    var teile = [];
    (z.splitter || []).forEach(function (sp) {
      var satz = splitterTeile(sp.typ), t = satz[sp.teil];
      if (!t || !t.netz) { return; }
      var mm = splitterMatrix(sp);
      teile.push({ netz: t.netz, m: mm.m, n: mm.n, farbe: sp.farbe, alpha: sp.alpha === undefined ? 1 : sp.alpha, id: sp.id || 0 });
    });

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    schattenPass(liste, teile);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, schatten.tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, brettTex.tex);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    var pf = P.figur;
    gl.useProgram(pf.p);
    setzeLicht(pf, s);
    gl.uniformMatrix4fv(pf.u.uVP, false, VP);
    gl.uniform3fv(pf.u.uKamera, kamPos);
    gl.uniform1f(pf.u.uZeit, z.zeit);
    gl.uniform1f(pf.u.uBrettRand, B - 0.02);

    // 1. Spiegelbilder der Figuren (nur dort, wo später das Brett liegt)
    var refl = s.brett.spiegel * glatt(0.25, 0.6, z.auf) * (1 - z.flach);
    if (refl > 0.01) {
      gl.frontFace(gl.CW);
      gl.uniform1f(pf.u.uSpiegel, refl);
      liste.forEach(function (i) {
        if (i.alpha < 0.3 || i.f.kipp) { return; }
        figurUniforms(pf, s, i, z, true);
        figurZeichnen(i);
      });
      gl.frontFace(gl.CCW);
    }
    gl.uniform1f(pf.u.uSpiegel, 0);

    // 2. Brett (mischt sich über die Spiegelbilder)
    var pb = P.brett;
    gl.useProgram(pb.p);
    setzeLicht(pb, s);
    gl.uniformMatrix4fv(pb.u.uVP, false, VP);
    gl.uniform3fv(pb.u.uKamera, kamPos);
    gl.uniform1f(pb.u.uZeit, z.zeit);
    gl.uniform4f(pb.u.uBrettMat, s.brett.rau, s.brett.lack, s.brett.glut, s.brett.puls);
    gl.uniform1i(pb.u.uTextur, 0);
    figurenAO.fill(0);
    var k = 0;
    liste.forEach(function (i) {
      if (k >= MAX_FIG - 1) { return; }
      var f = i.f, staerke = 0.42 * i.alpha * Math.max(0, 1 - f.y * 2.2) * (1 - z.flach * 0.7);
      if (staerke < 0.02 || f.kipp) { return; }
      figurenAO[k * 4] = i.t[0]; figurenAO[k * 4 + 1] = i.t[2]; figurenAO[k * 4 + 2] = i.masse[1]; figurenAO[k * 4 + 3] = staerke;
      k++;
    });
    gl.uniform4fv(pb.u.uFiguren, figurenAO);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE_MINUS_DST_ALPHA, gl.ONE, gl.ONE, gl.ZERO);
    gl.bindVertexArray(brettNetz.vao);
    gl.drawElements(gl.TRIANGLES, brettNetz.anzahl, gl.UNSIGNED_INT, 0);
    gl.disable(gl.BLEND);

    // 3. weicher Schatten unter dem Brett
    var po = P.boden;
    gl.useProgram(po.p);
    gl.uniformMatrix4fv(po.u.uVP, false, VP);
    gl.uniform1f(po.u.uGroesse, B + 2.2);
    gl.uniform1f(po.u.uY, -DICKE - 0.02);
    gl.uniform1f(po.u.uB, B);
    gl.uniform2f(po.u.uVersatz, -licht.L[0] * 0.45, -licht.L[2] * 0.45);
    gl.uniform1f(po.u.uStaerke, 0.62);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    zeichneQuad();

    // 4. Markierungen und Bodeneffekte
    gl.depthFunc(gl.LEQUAL);
    zeichneMarken(z);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);

    // 5. Figuren (deckend)
    gl.enable(gl.CULL_FACE);
    gl.useProgram(pf.p);
    gl.disable(gl.BLEND);
    var durchsichtig = [];
    liste.forEach(function (i) {
      if (i.transparent) { durchsichtig.push(i); return; }
      figurUniforms(pf, s, i, z, false);
      figurZeichnen(i);
    });

    // 6. Splitter (beidseitig, Innenseite in Materialfarbe)
    if (teile.length) {
      gl.disable(gl.CULL_FACE);
      teile.forEach(function (t) {
        var mat = s.farben[t.farbe] || s.farben[0];
        gl.uniformMatrix4fv(pf.u.uModell, false, t.m);
        gl.uniformMatrix3fv(pf.u.uNormalM, false, m3Aus(t.n));
        gl.uniform3fv(pf.u.uAlbedo, mat.albedo);
        gl.uniform4fv(pf.u.uMat, mat.mat);
        gl.uniform4fv(pf.u.uRand, mat.rand);
        gl.uniform4fv(pf.u.uGlut, mat.glut);
        gl.uniform4fv(pf.u.uInnen, mat.innen);
        gl.uniform4f(pf.u.uHervor, 0, 0, 0, 0);
        gl.uniform1f(pf.u.uBlitz, 0);
        gl.uniform1f(pf.u.uAlpha, 1);
        gl.uniform1f(pf.u.uSaat, (t.id % 97) / 97);
        gl.uniform1f(pf.u.uTyp, 0);
        gl.uniform1f(pf.u.uAO, 0);
        if (t.alpha < 0.995) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.uniform1f(pf.u.uAlpha, t.alpha);
        }
        gl.bindVertexArray(t.netz.vao);
        gl.drawElements(gl.TRIANGLES, t.netz.anzahl, gl.UNSIGNED_INT, 0);
        gl.disable(gl.BLEND);
      });
      gl.enable(gl.CULL_FACE);
    }

    // 7. Durchsichtige Figuren von hinten nach vorn, je mit Tiefen-Vorlauf
    if (durchsichtig.length) {
      durchsichtig.forEach(function (i) {
        var dx = i.t[0] - kamPos[0], dy = i.t[1] - kamPos[1], dz = i.t[2] - kamPos[2];
        i.abstand = dx * dx + dy * dy + dz * dz;
      });
      durchsichtig.sort(function (a, b) { return b.abstand - a.abstand; });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      durchsichtig.forEach(function (i) {
        figurUniforms(pf, s, i, z, false);
        gl.colorMask(false, false, false, false);
        figurZeichnen(i);
        gl.colorMask(true, true, true, true);
        gl.depthFunc(gl.LEQUAL);
        figurZeichnen(i);
        gl.depthFunc(gl.LESS);
      });
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  }

  // ------------------------------------------------------------ Figurenbilder für die Oberfläche

  var bildFbo = null;
  function figurBild(typ, farbeIdx, themaId) {
    var schl = themaId + ':' + farbeIdx + ':' + typ;
    if (bildCache[schl]) { return bildCache[schl]; }
    if (!ok || gl.isContextLost()) { return null; }
    var N = 512, aus = 256;
    if (!bildFbo) {
      bildFbo = { fbo: gl.createFramebuffer(), farbe: gl.createRenderbuffer(), tiefe: gl.createRenderbuffer() };
      gl.bindRenderbuffer(gl.RENDERBUFFER, bildFbo.farbe);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, N, N);
      gl.bindRenderbuffer(gl.RENDERBUFFER, bildFbo.tiefe);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, N, N);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bildFbo.fbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, bildFbo.farbe);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, bildFbo.tiefe);
    }
    var s = stil(themaId);
    var T = FS.themen[themaId] || FS.themen.holz;
    gl.bindFramebuffer(gl.FRAMEBUFFER, bildFbo.fbo);
    gl.viewport(0, 0, N, N);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
    gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
    // Kamera: leicht von oben, König füllt das Bild, alle Figuren stehen unten
    var neig = 14 * PI / 180, yaw = 0;
    var mitte = [0, 0.64, 0], d = 20;
    var auge = [Math.sin(yaw) * Math.cos(neig) * d, mitte[1] + Math.sin(neig) * d, Math.cos(yaw) * Math.cos(neig) * d];
    var bv = blickAuf(auge, mitte, [0, 1, 0], m4());
    var h = 0.7;
    var bp = ortho(-h, h, -h, h, 1, 40, m4());
    var bvp = mul4(bp, bv, m4());
    var altL = licht.L, altA = licht.akzent, altVP = licht.VP;
    lichtMatrizen({ yaw: 0.25 });
    licht.an = false;
    var p = P.figur;
    gl.useProgram(p.p);
    setzeLicht(p, s);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, schatten.tex);
    gl.uniformMatrix4fv(p.u.uVP, false, bvp);
    gl.uniform3fv(p.u.uKamera, auge);
    gl.uniform1f(p.u.uSpiegel, 0);
    gl.uniform1f(p.u.uZeit, 0);
    var f = { typ: typ, farbe: farbeIdx, id: 1, x: 0, y: 0, z: 0, sx: 1, sy: 1, rot: 0, alpha: 1, blitz: 0, schein: 0, hebeZiel: 0 };
    var dreh = rotY(typ === 2 ? 25 * PI / 180 : (typ === 3 ? -20 * PI / 180 : 0.4));
    var i = { f: f, m: mat4Aus(dreh, 0, 0, 0, new Float32Array(16)), n: dreh, alpha: 1, saat: 0.3 };
    figurUniforms(p, s, i, { zeit: 0, T: T }, false);
    gl.uniform1f(p.u.uAO, 0.6);
    figurZeichnen(i);
    licht.an = true;
    licht.L = altL; licht.akzent = altA; licht.VP = altVP;
    var px = new Uint8Array(N * N * 4);
    gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    var gross = document.createElement('canvas');
    gross.width = gross.height = N;
    var gg = gross.getContext('2d'), bild = gg.createImageData(N, N), zeile = N * 4;
    for (var y = 0; y < N; y++) { bild.data.set(px.subarray((N - 1 - y) * zeile, (N - y) * zeile), y * zeile); }
    gg.putImageData(bild, 0, 0);
    var c = document.createElement('canvas');
    c.width = c.height = aus;
    var cc = c.getContext('2d');
    cc.imageSmoothingQuality = 'high';
    cc.drawImage(gross, 0, 0, aus, aus);
    bildCache[schl] = c;
    return c;
  }

  function bildUrl(typ, farbeIdx, themaId) {
    var schl = themaId + ':' + farbeIdx + ':' + typ;
    if (urlCache[schl]) { return urlCache[schl]; }
    var b = figurBild(typ, farbeIdx, themaId);
    if (!b) { return null; }
    var c = document.createElement('canvas');
    c.width = c.height = 192;
    var g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(b, 0, 0, 192, 192);
    urlCache[schl] = c.toDataURL('image/png');
    return urlCache[schl];
  }

  // ------------------------------------------------------------ Start

  function init(canvas, beiVerlust) {
    if (!root.WebGL2RenderingContext || !FS.modelle) { return false; }
    cv = canvas;
    verlustFn = beiVerlust || null;
    try {
      gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, depth: true, stencil: false, powerPreference: 'high-performance' });
      if (!gl) { return false; }
      anisoExt = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      if (anisoExt) { maxAniso = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1; }
      var maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
      brettTex.groesse = maxTex >= 4096 ? 2048 : 1024;
      P.figur = programm(FIGUR_VS, FIGUR_FS);
      P.schatten = programm(SCHATTEN_VS, SCHATTEN_FS);
      P.brett = programm(BRETT_VS, BRETT_FS);
      P.boden = programm(BODEN_VS, BODEN_FS);
      P.marke = programm(MARKE_VS, MARKE_FS);
      P.backen = programm(BACKEN_VS, BACKEN_FS);
      schattenErzeugen(maxTex >= 4096 ? 2048 : 1024);
      brettNetz = netzHochladen(FS.modelle.brett(B, DICKE, FASE), true);
      quadNetz = quadErzeugen();
      // Netze ohne eigene Verdeckungswerte lesen an Stelle 2 den Festwert 1
      gl.vertexAttrib1f(2, 1);
      cv.addEventListener('webglcontextlost', function (e) {
        e.preventDefault();
        ok = false;
        if (verlustFn) { verlustFn(); }
      });
      ok = true;
    } catch (e) {
      if (root.console) { root.console.warn('3D-Darstellung nicht verfügbar:', e && e.message); }
      ok = false;
      gl = null;
    }
    return ok;
  }

  // Netze im Leerlauf vorbereiten, damit der erste Zug nicht stockt
  function vorbereiten() {
    if (!ok) { return; }
    var typen = [1, 4, 3, 5, 6, 2], k = 0;
    function weiter() {
      if (!ok || k >= typen.length) { return; }
      figurNetz(typen[k++]);
      (root.requestIdleCallback || function (fn) { return setTimeout(fn, 30); })(weiter);
    }
    weiter();
  }

  FS.szene3d = {
    init: init,
    aktiv: function () { return ok && gl && !gl.isContextLost(); },
    zeichne: zeichne,
    vorbereiten: vorbereiten,
    figurBild: figurBild,
    bildUrl: bildUrl,
    koordinaten: function (an) { schriftAn = !!an; brettTex.schluessel = ''; },
    splitterTeile: function (typ) { return ok ? splitterTeile(typ) : []; },
    groesse: function (bw, bh) {
      if (!cv) { return; }
      if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
      breite = bw; hoehe = bh;
    },
    info: function () {
      if (!gl) { return null; }
      var dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return { renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), breite: breite, hoehe: hoehe };
    },
    B: B, DICKE: DICKE
  };
})(typeof window !== 'undefined' ? window : globalThis);
