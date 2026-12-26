(() => {
  "use strict";

  const sceneCanvas = document.getElementById("scene");
  const sceneCtx = sceneCanvas.getContext("2d");
  const particleCanvas = document.getElementById("particles");
  const fxCanvas = document.getElementById("motion");
  const fxCtx = fxCanvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const params = new URLSearchParams(window.location.search);
  const stage = document.querySelector(".stage");
  const sideTitle = document.querySelector(".side-title");

  const TAU = Math.PI * 2;
  const TREE_GROW_SECONDS = 14;
  const STRIDE = 20;
  const STRIDE_BYTES = STRIDE * 4;
  const GL_OPTIONS = {
    alpha: true,
    antialias: true,
    depth: false,
    premultipliedAlpha: true,
    powerPreference: "high-performance"
  };

  let gl = particleCanvas.getContext("webgl", GL_OPTIONS);
  let glState = gl ? safeInitWebGL(gl) : null;

  const debugProgress = parseFloat(params.get("progress"));
  const fixedProgress = Number.isFinite(debugProgress) ? clamp(debugProgress) : null;
  const forceEaster = params.get("easter") === "1";
  const measureFps = params.get("fps") === "1";

  const state = {
    width: 1,
    height: 1,
    dpr: 1,
    stars: [],
    tree: {
      centerX: 0,
      top: 0,
      height: 1,
      radius: 1
    },
    particleData: new Float32Array(0),
    particleCount: 0,
    bufferParticles: 0,
    giftCount: 0,
    textParticles: [],
    progress: fixedProgress == null ? 0 : fixedProgress,
    tapBoost: 0,
    comboCount: 0,
    lastPointerAt: 0,
    easterHold: 0,
    easterBlend: 0,
    sideTitleVisible: false,
    treeYaw: 0.2,
    startTime: 0,
    lastFrameTime: 0,
    raf: 0,
    qualityLevel: 1,
    perfWarmup: 0,
    perfSampleTime: 0,
    perfSampleFrames: 0,
    fpsFrames: 0,
    fpsWindowStart: 0,
    particles: [],
    ripples: []
  };

  const sparkPalette = [
    [61, 172, 118],
    [223, 167, 83],
    [208, 74, 111],
    [82, 164, 223],
    [246, 255, 249]
  ];

  function clamp(value, min = 0, max = 1) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(start, end, amount) {
    return start + (end - start) * amount;
  }

  function smoothStep(value) {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  }

  function easeOutCubic(value) {
    return 1 - Math.pow(1 - clamp(value), 3);
  }

  function easeOutBack(value) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(value - 1, 3) + c1 * Math.pow(value - 1, 2);
  }

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function seededRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function mixColor(a, b, amount) {
    const t = clamp(amount);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  }

  function coneEnvelope(h) {
    const t = clamp(h);
    return Math.pow(1 - t, 0.79) * (0.95 + 0.065 * Math.sin(t * Math.PI));
  }

  function isLowPowerDevice() {
    const memory = Number(navigator.deviceMemory) || 8;
    const cores = Number(navigator.hardwareConcurrency) || 8;
    return memory <= 2 || cores <= 2;
  }

  function chooseParticleCount() {
    const forced = parseInt(params.get("points") || "", 10);
    if (Number.isFinite(forced)) return clamp(forced, 2000, 30000);

    const lowPower = isLowPowerDevice();
    let count;
    if (state.width <= 360) count = lowPower ? 13000 : 20000;
    else if (state.width <= 430) count = lowPower ? 16000 : 24000;
    else if (state.width <= 820) count = lowPower ? 18000 : 28000;
    else count = lowPower ? 22000 : 34000;
    const qualityScale = [0.68, 0.84, 1][state.qualityLevel + 1] || 1;
    return Math.round(count * qualityScale);
  }

  function compileShader(context, type, source) {
    const shader = context.createShader(type);
    context.shaderSource(shader, source);
    context.compileShader(shader);
    if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
      const error = context.getShaderInfoLog(shader) || "Unknown shader error";
      context.deleteShader(shader);
      throw new Error(error);
    }
    return shader;
  }

  function createProgram(context, vertexSource, fragmentSource) {
    const vertex = compileShader(context, context.VERTEX_SHADER, vertexSource);
    const fragment = compileShader(context, context.FRAGMENT_SHADER, fragmentSource);
    const program = context.createProgram();
    context.attachShader(program, vertex);
    context.attachShader(program, fragment);
    context.linkProgram(program);
    context.deleteShader(vertex);
    context.deleteShader(fragment);
    if (!context.getProgramParameter(program, context.LINK_STATUS)) {
      const error = context.getProgramInfoLog(program) || "Unknown program error";
      context.deleteProgram(program);
      throw new Error(error);
    }
    return program;
  }

  function initWebGL(context) {
    const vertexSource = `
      precision highp float;

      attribute vec3 aTarget;
      attribute vec3 aScatter;
      attribute vec3 aEaster;
      attribute vec3 aColor;
      attribute vec4 aInfo;
      attribute vec4 aAnim;

      uniform vec2 uResolution;
      uniform float uDpr;
      uniform float uTime;
      uniform float uProgress;
      uniform float uBoost;
      uniform float uEaster;
      uniform float uYaw;
      uniform float uSizeScale;
      uniform vec4 uTreeRect;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      varying float vPhase;

      const float TAU = 6.28318530718;

      mat2 rotate2d(float angle) {
        float c = cos(angle);
        float s = sin(angle);
        return mat2(c, s, -s, c);
      }

      void main() {
        float baseSize = aInfo.x;
        float baseAlpha = aInfo.y;
        float kind = aInfo.z;
        float phase = aInfo.w;

        float hNorm = aAnim.x;
        float scatterSpeed = aAnim.y;
        float bend = aAnim.z;
        float seed = aAnim.w;

        float wave = clamp((uProgress - 0.205) / 0.39, 0.0, 1.0) * 1.34;
        float reveal = 1.0 - hNorm;
        float local = smoothstep(
          0.0,
          0.24,
          wave - reveal * 0.90 - phase * 0.075
        );

        vec3 scatter = aScatter;
        float introT = clamp(uProgress / 0.205, 0.0, 1.0);
        float flowDelay = fract(seed * 4.7) * 0.14;
        float flowT = smoothstep(
          0.0,
          1.0,
          clamp((introT - flowDelay) / 0.86, 0.0, 1.0)
        );
        float scatterRadius = length(aScatter.xz);
        float leap = sin(flowT * 3.14159265);
        float armSlot = floor(phase * 3.0);
        float armLocal = fract(phase * 3.0);
        float scatterAngle =
          armSlot * (TAU / 3.0) +
          (armLocal - 0.5) * 0.34 +
          scatterRadius * 2.15 +
          flowT * TAU * 1.10 +
          uTime * scatterSpeed * 0.10;
        float radiusScale = 0.78 + leap * 0.22 + flowT * 0.10;
        scatter.xz = vec2(cos(scatterAngle), sin(scatterAngle)) *
          scatterRadius *
          radiusScale;
        float startY =
          -0.018 + pow(fract(seed * 6.1), 1.25) * 0.34;
        scatter.y = mix(startY, aScatter.y, flowT);
        scatter.y += leap * 0.042 * (0.45 + seed * 0.55);
        scatter.y += sin(
          uTime * (0.55 + seed * 0.4) + phase * TAU
        ) * 0.014;

        vec3 target = aTarget;
        float sway = sin(
          uTime * (0.85 + seed * 0.35) + hNorm * 8.5 + phase * TAU
        ) * 0.007 * bend * (0.28 + hNorm);
        target.x += cos(phase * TAU) * sway;
        target.z += sin(phase * TAU) * sway;
        target.y += sin(uTime * 1.05 + phase * TAU) * 0.0035 * bend;

        float catchup = 1.0 - local;
        float swirlAngle =
          catchup * (1.15 + bend * 1.7) +
          catchup * uTime * (0.22 + scatterSpeed * 0.28);
        vec3 formedTarget = target;
        formedTarget.xz = rotate2d(swirlAngle) * formedTarget.xz;
        formedTarget.y += sin(local * 3.14159265) * (0.06 + bend * 0.08);

        vec3 p = mix(scatter, formedTarget, local);
        p.xz = rotate2d(uYaw) * p.xz;

        float easterEase = smoothstep(0.0, 1.0, uEaster);
        vec3 easter = aEaster;
        easter.xz = rotate2d(uTime * 0.26 + uYaw * 0.35) * easter.xz;
        p = mix(p, easter, easterEase);

        float perspective = 1.0 / (
          1.0 - clamp(p.z, -1.45, 1.45) * 0.115
        );
        vec2 treeMid = vec2(
          uTreeRect.x,
          uTreeRect.y + uTreeRect.z * 0.5
        );
        vec2 pixel = treeMid + vec2(
          p.x * uTreeRect.w * perspective,
          (0.5 - p.y) * uTreeRect.z * perspective
        );
        vec2 clip = (pixel / uResolution) * 2.0 - 1.0;
        clip.y = -clip.y;
        gl_Position = vec4(clip, 0.0, 1.0);

        float front = clamp(0.78 + 0.34 * (p.z * 0.5 + 0.5), 0.72, 1.14);
        float twinkle = 0.78 + 0.22 * sin(
          uTime * (1.6 + seed * 3.2) + phase * TAU
        );
        float flarePulse = pow(
          max(0.0, sin(
            uTime * (1.9 + fract(seed * 7.1) * 2.8) + phase * TAU
          )),
          5.0
        );

        float size = baseSize;
        if (kind > 0.5 && kind < 1.5) {
          size *= 0.72 + 0.45 * (0.46 + 0.74 * flarePulse);
        } else if (kind > 1.5 && kind < 2.5) {
          size *= 1.0 + uBoost * 0.22;
        }
        size *= uDpr * uSizeScale * front;
        size *= mix(1.0, 0.88, easterEase);
        if (kind < 0.5) {
          size *= 0.93 + 0.13 * twinkle;
        }
        gl_PointSize = clamp(size, 1.0 * uDpr, 34.0 * uDpr);

        float localAlpha = mix(0.58, 1.0, local);
        float frontAlpha = mix(0.42, 1.0, front);
        float alpha =
          baseAlpha *
          twinkle *
          localAlpha *
          frontAlpha *
          (1.0 + uBoost * 0.16);
        if (kind > 0.5 && kind < 1.5) {
          alpha *= 0.72 + 0.56 * flarePulse;
        }

        vColor = mix(aColor, vec3(0.82, 0.96, 0.89), easterEase * 0.25);
        vAlpha = clamp(alpha, 0.0, 1.0);
        vKind = kind;
        vPhase = phase;
      }
    `;

    const fragmentSource = `
      precision mediump float;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      varying float vPhase;

      void main() {
        vec2 point = gl_PointCoord * 2.0 - 1.0;
        float distSq = dot(point, point);
        if (distSq > 1.0 || vAlpha <= 0.002) {
          discard;
        }

        float core = 0.0;
        float halo = 0.0;
        vec3 color = vColor;

        if (vKind < 0.5) {
          float dist = sqrt(distSq);
          core = smoothstep(0.66, 0.08, dist);
          halo = smoothstep(1.0, 0.26, dist) * 0.22;
          color = mix(vColor, vec3(1.0), core * 0.30);
        } else if (vKind < 1.5) {
          float ax = abs(point.x);
          float ay = abs(point.y);
          float xSpike = exp(-ax * 25.0) * exp(-ay * 4.2);
          float ySpike = exp(-ay * 25.0) * exp(-ax * 4.2);
          float diagonal = (
            exp(-abs(point.x - point.y) * 18.0) *
            exp(-abs(point.x + point.y) * 10.0)
          ) * 0.22;
          float center = exp(-distSq * 24.0);
          core = clamp(
            xSpike * 0.92 + ySpike * 0.92 + diagonal + center * 1.08,
            0.0,
            1.38
          );
          color = mix(vColor, vec3(1.0), 0.70);
        } else if (vKind < 2.5) {
          float dist = sqrt(distSq);
          core = smoothstep(0.47, 0.08, dist);
          halo = smoothstep(1.0, 0.25, dist) * 0.46;
          float shine = smoothstep(
            0.20,
            0.02,
            length(point - vec2(-0.22, -0.22))
          );
          color = mix(vColor, vec3(1.0), core * 0.40 + shine * 0.44);
        } else if (vKind < 3.5) {
          float dist = sqrt(distSq);
          core = smoothstep(0.68, 0.12, dist);
          halo = smoothstep(1.0, 0.32, dist) * 0.18;
          color = mix(vColor, vec3(1.0), core * 0.34);
        } else {
          float square = max(abs(point.x), abs(point.y));
          core = smoothstep(0.80, 0.56, square);
          color = mix(vColor, vec3(1.0), core * 0.14);
        }

        float alpha = clamp((core * 0.94 + halo) * vAlpha, 0.0, 1.0);
        gl_FragColor = vec4(color * alpha, alpha);
      }
    `;

    const program = createProgram(context, vertexSource, fragmentSource);
    const buffer = context.createBuffer();
    const attributes = {
      target: context.getAttribLocation(program, "aTarget"),
      scatter: context.getAttribLocation(program, "aScatter"),
      easter: context.getAttribLocation(program, "aEaster"),
      color: context.getAttribLocation(program, "aColor"),
      info: context.getAttribLocation(program, "aInfo"),
      anim: context.getAttribLocation(program, "aAnim")
    };
    const uniforms = {
      resolution: context.getUniformLocation(program, "uResolution"),
      dpr: context.getUniformLocation(program, "uDpr"),
      time: context.getUniformLocation(program, "uTime"),
      progress: context.getUniformLocation(program, "uProgress"),
      boost: context.getUniformLocation(program, "uBoost"),
      easter: context.getUniformLocation(program, "uEaster"),
      yaw: context.getUniformLocation(program, "uYaw"),
      sizeScale: context.getUniformLocation(program, "uSizeScale"),
      treeRect: context.getUniformLocation(program, "uTreeRect")
    };
    return { program, buffer, attributes, uniforms };
  }

  function safeInitWebGL(context) {
    try {
      return initWebGL(context);
    } catch (error) {
      console.warn("Particle tree WebGL unavailable, using Canvas 2D fallback.", error);
      return null;
    }
  }

  function addParticle(store, random, spec) {
    const scatterAngle = random() * TAU;
    const coreRadius = 0.10 + Math.pow(random(), 0.80) * 0.92;
    const haloRadius =
      random() < 0.24 ? Math.pow(random(), 1.35) * 0.42 : 0;
    const scatterRadius = coreRadius + haloRadius;
    const scatter =
      spec.scatter || [
        Math.cos(scatterAngle) * scatterRadius,
        0.27 + random() * 0.50 + (random() - 0.5) * 0.10,
        Math.sin(scatterAngle) * scatterRadius
      ];
    const color = spec.color;
    const target = spec.target;

    store.push(
      target[0],
      target[1],
      target[2],
      scatter[0],
      scatter[1],
      scatter[2],
      0,
      0.5,
      0,
      color[0],
      color[1],
      color[2],
      spec.size,
      spec.alpha,
      spec.kind || 0,
      random(),
      spec.h == null ? target[1] : spec.h,
      spec.scatterSpeed == null ? 0.30 + random() * 0.72 : spec.scatterSpeed,
      spec.bend == null ? random() : spec.bend,
      random()
    );
  }

  function buildParticleData(count, tree) {
    const random = seededRandom(20261226);
    const store = [];
    const yScale = tree.radius / tree.height;

    const palette = {
      pine: [0.008, 0.075, 0.044],
      deep: [0.012, 0.155, 0.090],
      emerald: [0.020, 0.31, 0.165],
      fresh: [0.050, 0.45, 0.245],
      mint: [0.28, 0.73, 0.52],
      frost: [0.82, 0.98, 0.90],
      gold: [0.82, 0.40, 0.025],
      champagne: [1.0, 0.72, 0.19],
      ruby: [0.66, 0.045, 0.15],
      coral: [0.89, 0.20, 0.29],
      blue: [0.15, 0.58, 0.95],
      sky: [0.58, 0.87, 1.0],
      copper: [0.58, 0.29, 0.12],
      trunkDark: [0.31, 0.14, 0.07],
      trunkWarm: [0.84, 0.53, 0.22]
    };

    const starBudget = Math.round(count * 0.040);
    const baseBudget = Math.round(count * 0.038);
    const garlandBudget = Math.round(count * 0.068);
    const ribbonBudget = Math.round(count * 0.150);
    const ornamentBudget = Math.round(count * 0.040);
    const bulbBudget = Math.max(64, Math.round(count * 0.010));
    const giftBudget = Math.round(count * 0.032);
    const trunkBudget = Math.max(260, Math.round(count * 0.032));
    const coreBudget = Math.round(count * 0.190);
    const branchBudget =
      count -
      starBudget -
      baseBudget -
      garlandBudget -
      ribbonBudget -
      ornamentBudget -
      bulbBudget -
      giftBudget -
      trunkBudget -
      coreBudget;

    const branches = [];
    const branchCount = Math.max(76, Math.min(118, Math.round(count / 115)));
    let totalBranchWeight = 0;

    for (let index = 0; index < branchCount; index += 1) {
      const baseU = (index + 0.15 + random() * 0.7) / branchCount;
      const h = Math.pow(baseU, 1.08);
      const theta = index * 2.3999632 + (random() - 0.5) * 0.44;
      const roll = random();
      let lengthMultiplier;
      if (roll < 0.27) {
        lengthMultiplier = lerp(1.04, 1.18, random());
      } else if (roll < 0.70) {
        lengthMultiplier = lerp(0.84, 1.03, random());
      } else {
        lengthMultiplier = lerp(0.62, 0.83, random());
      }

      const maxRadius = coneEnvelope(h) * lengthMultiplier;
      const droop = lerp(0.085, 0.035, h) * (0.72 + random() * 0.48);
      const arch = lerp(0.025, 0.008, h) * (0.65 + random() * 0.55);
      const sweep = (0.14 + random() * 0.20) * (1 - h * 0.28);
      const subTwigs = [];
      const subCount = h < 0.76 ? 4 : 3;

      for (let sub = 0; sub < subCount; sub += 1) {
        const startU =
          lerp(0.23, 0.76, sub / (subCount - 0.45)) +
          (random() - 0.5) * 0.08;
        const side = sub % 2 === 0 ? 1 : -1;
        subTwigs.push({
          startU: clamp(startU, 0.15, 0.84),
          angleOffset: side * lerp(0.22, 0.46, random()),
          lengthFrac: lerp(0.26, 0.49, random()) * (1 - startU * 0.30),
          droopExtra: lerp(0.025, 0.072, random())
        });
      }

      const weight = Math.pow(maxRadius, 1.12) * (0.86 + 0.3 * lengthMultiplier);
      totalBranchWeight += weight;
      branches.push({
        h,
        theta,
        maxRadius,
        droop,
        arch,
        sweep,
        lengthMultiplier,
        subTwigs,
        weight
      });
    }

    function branchPoint(branch, primary) {
      if (primary) {
        const u = Math.pow(random(), 0.57);
        const taper = (1 - 0.55 * u) * lerp(0.060, 0.022, branch.h);
        const sideSpread =
          (random() + random() - 1) *
          (0.085 + 0.075 * Math.sin(u * Math.PI));
        const theta = branch.theta + u * u * branch.sweep + sideSpread;
        const radius =
          branch.maxRadius * (0.08 + 0.92 * u) + (random() - 0.5) * 0.055;
        const upper =
          Math.sin(u * Math.PI * 0.72) * branch.arch -
          Math.pow(u, 1.62) * branch.droop;
        const vertical = (random() + random() - 1) * taper;
        const y = clamp(branch.h + upper + vertical, -0.008, 1.015);
        const upperBias = clamp(
          0.52 + (vertical / (taper + 0.001)) * 0.72,
          0,
          1
        );
        return {
          x: Math.cos(theta) * radius,
          y,
          z: Math.sin(theta) * radius,
          tip: u,
          upper: upperBias,
          theta
        };
      }

      const twig =
        branch.subTwigs[Math.floor(random() * branch.subTwigs.length)];
      const v = Math.pow(random(), 0.62);
      const baseU = twig.startU;
      const baseRadius = branch.maxRadius * (0.08 + 0.92 * baseU);
      const baseTheta = branch.theta + baseU * baseU * branch.sweep;
      const baseY =
        branch.h +
        Math.sin(baseU * Math.PI * 0.72) * branch.arch -
        Math.pow(baseU, 1.62) * branch.droop;
      const subLength = branch.maxRadius * twig.lengthFrac * v;
      const subDirection =
        baseTheta +
        twig.angleOffset +
        v * branch.sweep * 0.5;
      const px =
        Math.cos(baseTheta) * baseRadius +
        Math.cos(subDirection) * subLength;
      const pz =
        Math.sin(baseTheta) * baseRadius +
        Math.sin(subDirection) * subLength;
      const thickness =
        lerp(0.050, 0.020, branch.h) * (1 - 0.48 * v);
      const vertical = (random() + random() - 1) * thickness;
      const y = clamp(
        baseY - v * v * twig.droopExtra + vertical,
        -0.008,
        1.015
      );
      const upperBias = clamp(
        0.54 + (vertical / (thickness + 0.001)) * 0.72,
        0,
        1
      );
      return {
        x: px,
        y,
        z: pz,
        tip: Math.min(1, baseU + v * (1 - baseU)),
        upper: upperBias,
        theta: Math.atan2(pz, px)
      };
    }

    let branchIndex = 0;
    for (let b = 0; b < branches.length; b += 1) {
      const branch = branches[b];
      const allocation =
        b === branches.length - 1
          ? branchBudget - branchIndex
          : Math.min(
              branchBudget - branchIndex,
              Math.floor((branchBudget * branch.weight) / totalBranchWeight)
            );

      for (let n = 0; n < allocation; n += 1) {
        const point = branchPoint(branch, random() < 0.57);
        const heroLift = branch.lengthMultiplier > 1.07 ? 0.12 : 0;
        const tone = clamp(
          0.10 +
            Math.pow(point.tip, 1.22) * 0.52 +
            point.upper * 0.29 +
            heroLift +
            (random() - 0.5) * 0.15
        );

        let color;
        if (tone < 0.32) {
          color = mixColor(palette.pine, palette.deep, tone / 0.32);
        } else if (tone < 0.63) {
          color = mixColor(
            palette.deep,
            palette.emerald,
            (tone - 0.32) / 0.31
          );
        } else if (tone < 0.86) {
          color = mixColor(
            palette.emerald,
            palette.mint,
            (tone - 0.63) / 0.23
          );
        } else {
          color = mixColor(
            palette.mint,
            palette.frost,
            (tone - 0.86) / 0.14
          );
        }

        const isStar =
          point.tip > 0.57 &&
          point.upper > 0.43 &&
          random() < 0.073;
        if (isStar && random() < 0.28) {
          color = mixColor(color, palette.champagne, 0.64);
        }

        const heightScale = lerp(1.05, 0.83, point.y);
        addParticle(store, random, {
          target: [point.x, point.y, point.z],
          color,
          size: isStar
            ? lerp(6.2, 10.8, Math.pow(random(), 1.35)) * heightScale
            : lerp(1.45, 3.0, Math.pow(random(), 1.34)) * heightScale,
          alpha: isStar
            ? lerp(0.85, 1.0, random())
            : lerp(0.80, 1.0, tone),
          kind: isStar ? 1 : 0,
          h: point.y,
          bend: clamp(point.tip * 0.72 + point.upper * 0.28)
        });
        branchIndex += 1;
      }
    }

    // Interior volume gives the particle tree a soft evergreen core.
    for (let index = 0; index < coreBudget; index += 1) {
      const h = 1 - Math.sqrt(1 - random() * 0.985);
      const theta = random() * TAU;
      const radiusFraction = lerp(0.10, 0.78, Math.pow(random(), 0.58));
      const radius = coneEnvelope(h) * radiusFraction;
      const y = clamp(
        h - 0.045 * radiusFraction * radiusFraction,
        0.01,
        0.98
      );
      const color = mixColor(
        palette.pine,
        palette.emerald,
        0.22 + random() * 0.42
      );
      addParticle(store, random, {
        target: [Math.cos(theta) * radius, y, Math.sin(theta) * radius],
        color,
        size: lerp(3.5, 5.9, random()),
        alpha: lerp(0.48, 0.74, random()),
        kind: 3,
        h: y,
        bend: 0.35 + random() * 0.4
      });
    }

    // Fine spiral ribbons add the silky particle-stream texture from the reference.
    const ribbonStreams = 5;
    for (let index = 0; index < ribbonBudget; index += 1) {
      const stream = index % ribbonStreams;
      const t = Math.pow(random(), 0.88) * 0.97 + 0.015;
      const helix =
        t * TAU * (4.75 + stream * 0.11) +
        stream * 1.2566 +
        Math.sin(t * 18 + stream) * 0.10;
      const radius =
        coneEnvelope(t) *
        (0.76 + stream * 0.015 + (random() - 0.5) * 0.075);
      const theta = helix + (random() - 0.5) * 0.072;
      const y = clamp(t + (random() - 0.5) * 0.016, 0.015, 0.992);
      const tone = random();
      let color;
      if (tone < 0.52) {
        color = mixColor(palette.deep, palette.emerald, 0.35 + random() * 0.55);
      } else if (tone < 0.88) {
        color = mixColor(palette.mint, palette.frost, random() * 0.78);
      } else {
        color = mixColor(palette.gold, palette.champagne, random() * 0.72);
      }
      const isStar = random() < 0.012 && y > 0.15;
      addParticle(store, random, {
        target: [Math.cos(theta) * radius, y, Math.sin(theta) * radius],
        color,
        size: isStar ? lerp(4.5, 6.8, random()) : lerp(1.42, 2.45, random()),
        alpha: isStar ? 0.95 : lerp(0.74, 0.98, random()),
        kind: isStar ? 1 : 0,
        h: y,
        bend: 0.72 + random() * 0.4
      });
    }

    // Double champagne garland weaves through the pine branches.
    for (let index = 0; index < garlandBudget; index += 1) {
      const strand = index % 2;
      const t = Math.pow(random(), 0.90) * 0.94 + 0.025;
      const theta =
        t * TAU * (4.35 + strand * 0.19) +
        strand * Math.PI +
        Math.sin(t * 22 + strand * 2.1) * 0.12;
      const radius =
        coneEnvelope(t) *
        (0.89 + (random() - 0.5) * 0.034);
      const y = clamp(t + (random() - 0.5) * 0.009, 0.02, 0.985);
      const color =
        random() < 0.22
          ? palette.champagne
          : mixColor(palette.gold, palette.champagne, random() * 0.62);
      const isStar = random() < 0.04;
      const isBead = !isStar && random() < 0.24;
      addParticle(store, random, {
        target: [Math.cos(theta) * radius, y, Math.sin(theta) * radius],
        color,
        size: isStar
          ? lerp(4.8, 6.8, random())
          : isBead
            ? lerp(2.35, 3.2, random())
            : lerp(1.75, 2.85, random()),
        alpha: isStar ? 0.96 : lerp(0.84, 1.0, random()),
        kind: isStar ? 1 : isBead ? 2 : 0,
        h: y,
        bend: 0.82 + random() * 0.3
      });
    }

    // Luminous red ornaments and a few blue fairy bulbs.
    const ornamentCount = Math.max(
      22,
      Math.round(ornamentBudget / 22)
    );
    const ornaments = [];
    for (let index = 0; index < ornamentCount; index += 1) {
      const branch = branches[Math.floor(random() * branches.length)];
      const u = lerp(0.53, 0.88, random());
      const theta = branch.theta + u * u * branch.sweep;
      const radius = branch.maxRadius * (0.08 + 0.92 * u);
      const y =
        branch.h +
        Math.sin(u * Math.PI * 0.72) * branch.arch -
        Math.pow(u, 1.62) * branch.droop;
      ornaments.push({
        x: Math.cos(theta) * radius,
        y: clamp(y, 0.08, 0.92),
        z: Math.sin(theta) * radius,
        radius: lerp(0.062, 0.084, random())
      });
    }

    for (let index = 0; index < ornamentBudget; index += 1) {
      const ornament = ornaments[index % ornaments.length];
      const phi = Math.acos(1 - 2 * random());
      const theta = random() * TAU;
      const spherical =
        Math.sin(phi) *
        (random() < 0.52 ? 1 : 0.32 + Math.pow(random(), 0.45) * 0.62);
      const dx = Math.cos(theta) * spherical * ornament.radius;
      const dz = Math.sin(theta) * spherical * ornament.radius;
      const dyWorld = Math.cos(phi) * ornament.radius;
      const color =
        random() < 0.28
          ? mixColor(palette.coral, palette.frost, random() * 0.46)
          : mixColor(palette.ruby, palette.coral, random() * 0.42);
      addParticle(store, random, {
        target: [
          ornament.x + dx,
          ornament.y + dyWorld * yScale,
          ornament.z + dz
        ],
        color,
        size: lerp(3.25, 4.65, random()),
        alpha: lerp(0.90, 1.0, random()),
        kind: 2,
        h: ornament.y,
        bend: 0.86 + random() * 0.24
      });
    }

    for (let index = 0; index < bulbBudget; index += 1) {
      const branch = branches[Math.floor(random() * branches.length)];
      const point = branchPoint(branch, true);
      const color =
        random() < 0.34
          ? palette.sky
          : mixColor(palette.blue, palette.sky, random() * 0.55);
      addParticle(store, random, {
        target: [point.x * 1.02, point.y, point.z * 1.02],
        color,
        size: lerp(3.8, 5.4, random()),
        alpha: lerp(0.92, 1.0, random()),
        kind: 2,
        h: point.y,
        bend: 0.9 + random() * 0.2
      });
    }

    const preferredGiftCount =
      state.width <= 430 ? 8 : state.width <= 820 ? 11 : 14;
    const giftCount = Math.min(
      preferredGiftCount,
      Math.max(4, Math.floor(giftBudget / 40))
    );
    state.giftCount = giftCount;
    const giftPalettes = [
      {
        box: [0.78, 0.055, 0.13],
        ribbon: [1.0, 0.72, 0.16],
        bow: [1.0, 0.88, 0.52]
      },
      {
        box: [0.055, 0.25, 0.74],
        ribbon: [1.0, 0.78, 0.24],
        bow: [1.0, 0.92, 0.64]
      },
      {
        box: [0.52, 0.075, 0.46],
        ribbon: [1.0, 0.74, 0.26],
        bow: [1.0, 0.90, 0.55]
      },
      {
        box: [0.88, 0.34, 0.035],
        ribbon: [0.80, 0.06, 0.16],
        bow: [1.0, 0.86, 0.50]
      }
    ];
    const gifts = [];
    for (let index = 0; index < giftCount; index += 1) {
      const h = lerp(0.24, 0.76, (index + 0.45) / giftCount);
      const theta = index * 2.3999632 + 0.58;
      const radius = coneEnvelope(h) * lerp(0.78, 0.91, random());
      const boxWidth = lerp(0.118, 0.150, random());
      const giftPalette = giftPalettes[(index * 3 + 1) % giftPalettes.length];
      gifts.push({
        x: Math.cos(theta) * radius,
        y: h,
        z: Math.sin(theta) * radius,
        width: boxWidth,
        height: boxWidth * lerp(0.78, 0.90, random()),
        depth: boxWidth * lerp(0.84, 0.98, random()),
        box: giftPalette.box,
        ribbon: giftPalette.ribbon,
        bow: giftPalette.bow
      });
    }

    const bowShape = [
      { u: 0, v: 0.69, size: 4.55, kind: 1 },
      { u: -0.17, v: 0.75, size: 3.55, kind: 2 },
      { u: 0.17, v: 0.75, size: 3.55, kind: 2 },
      { u: -0.31, v: 0.68, size: 3.15, kind: 2 },
      { u: 0.31, v: 0.68, size: 3.15, kind: 2 },
      { u: -0.23, v: 0.83, size: 2.95, kind: 2 },
      { u: 0.23, v: 0.83, size: 2.95, kind: 2 }
    ];
    const giftsPerBase = Math.floor(giftBudget / giftCount);
    const extraGifts = giftBudget % giftCount;
    for (let giftIndex = 0; giftIndex < giftCount; giftIndex += 1) {
      const gift = gifts[giftIndex];
      const share = giftsPerBase + (giftIndex < extraGifts ? 1 : 0);
      const bowPerPanel = share >= 84 ? 7 : share >= 56 ? 5 : 3;
      const bowCount = bowPerPanel * 2;
      const panelBudget = Math.floor((share - 2 - bowCount) / 2);
      const stringCount = share - bowCount - panelBudget * 2;

      const emitGift = (panel, lu, lv, color, size, alpha, kind) => {
        const x = panel === 0 ? gift.x + lu * gift.width : gift.x;
        const z = panel === 0 ? gift.z : gift.z + lu * gift.depth;
        const y = clamp(
          gift.y + lv * gift.height * yScale,
          0.075,
          0.86
        );
        addParticle(store, random, {
          target: [x, y, z],
          color,
          size,
          alpha,
          kind,
          h: y,
          bend: 0.82 + random() * 0.20
        });
      };

      for (let slot = 0; slot < stringCount; slot += 1) {
        const panel = slot % 2;
        const step = slot / Math.max(1, stringCount - 1);
        emitGift(
          panel,
          (random() - 0.5) * 0.045,
          lerp(0.88, 1.18, step),
          mixColor(gift.ribbon, palette.champagne, 0.26),
          lerp(2.55, 3.05, random()),
          lerp(0.9, 1.0, random()),
          2
        );
      }

      for (let slot = 0; slot < bowCount; slot += 1) {
        const panel = slot % 2;
        const shape = bowShape[Math.floor(slot / 2)];
        emitGift(
          panel,
          shape.u + (random() - 0.5) * 0.028,
          shape.v + (random() - 0.5) * 0.026,
          mixColor(gift.bow, palette.frost, random() * 0.10),
          shape.size * lerp(0.94, 1.04, random()),
          lerp(0.95, 1.0, random()),
          shape.kind
        );
      }

      const columns =
        panelBudget >= 28
          ? 7
          : panelBudget >= 15
            ? 5
            : panelBudget >= 8
              ? 4
              : 2;
      const rows = Math.max(1, Math.floor(panelBudget / columns));
      const gridCount = columns * rows;
      const ribbonColumn = Math.floor(columns / 2);
      const ribbonRow = Math.floor(rows / 2);
      for (let panel = 0; panel < 2; panel += 1) {
        for (let row = 0; row < rows; row += 1) {
          for (let column = 0; column < columns; column += 1) {
            const lu =
              column / (columns - 1) -
              0.5 +
              (random() - 0.5) * (0.035 / (columns - 1));
            const lv =
              row / (rows - 1) -
              0.5 +
              (random() - 0.5) * (0.035 / (rows - 1));
            const onRibbon =
              column === ribbonColumn || row === ribbonRow;
            if (onRibbon) {
              emitGift(
                panel,
                lu,
                lv,
                mixColor(gift.ribbon, palette.frost, random() * 0.13),
                lerp(3.45, 3.85, random()),
                lerp(0.97, 1.0, random()),
                4
              );
            } else {
              const topLight = 1 - row / Math.max(1, rows - 1);
              const boxShade =
                panel === 0
                  ? mixColor(gift.box, palette.deep, 0.07)
                  : mixColor(gift.box, palette.deep, 0.14);
              emitGift(
                panel,
                lu,
                lv,
                mixColor(
                  boxShade,
                  palette.frost,
                  0.025 + topLight * 0.07 + random() * 0.025
                ),
                lerp(3.1, 3.55, random()),
                lerp(0.96, 1.0, random()),
                4
              );
            }
          }
        }

        for (
          let extra = gridCount;
          extra < panelBudget;
          extra += 1
        ) {
          const vertical = extra % 2 === 0;
          const lu = vertical
            ? (random() - 0.5) * (0.055 / (columns - 1))
            : random() - 0.5;
          const lv = vertical
            ? random() - 0.5
            : (random() - 0.5) * (0.055 / (rows - 1));
          emitGift(
            panel,
            lu,
            lv,
            mixColor(gift.bow, palette.frost, random() * 0.08),
            lerp(2.45, 3.1, random()),
            lerp(0.93, 1.0, random()),
            2
          );
        }
      }
    }

    // Sparkling ring and soft snow haze under the base, without a solid plate.
    for (let index = 0; index < baseBudget; index += 1) {
      const theta = random() * TAU;
      const radius = 0.20 + Math.pow(random(), 0.72) * 0.96;
      const band = index % 3 === 0;
      const ringRadius = band
        ? lerp(0.66, 0.94, random())
        : radius;
      const color =
        random() < 0.42
          ? mixColor(palette.frost, palette.mint, random() * 0.72)
          : random() < 0.76
            ? mixColor(palette.mint, palette.gold, random() * 0.42)
            : mixColor(palette.coral, palette.frost, random() * 0.68);
      addParticle(store, random, {
        target: [
          Math.cos(theta) * ringRadius,
          -0.01 + random() * 0.032,
          Math.sin(theta) * ringRadius
        ],
        color,
        size: lerp(1.15, 2.4, random()),
        alpha: lerp(0.42, 0.76, random()),
        kind: random() < 0.12 ? 1 : 3,
        h: 0.01,
        bend: 0.5 + random() * 0.7
      });
    }

    // A compact copper trunk with five short roots tucked under the lowest boughs.
    const rootAngles = [0.14, 1.35, 2.62, 3.92, 5.18];
    const bodyBudget = Math.round(trunkBudget * 0.72);
    const rootBudget = trunkBudget - bodyBudget;
    for (let index = 0; index < bodyBudget; index += 1) {
      const t = (index + random()) / bodyBudget;
      const theta =
        index * 2.3999632 + (random() - 0.5) * 0.34;
      const radius =
        lerp(0.094, 0.040, t) *
        (0.62 + Math.pow(random(), 0.45) * 0.38);
      const x = Math.cos(theta) * radius;
      const z = Math.sin(theta) * radius;
      const y = lerp(-0.122, 0.15, t) + (random() - 0.5) * 0.012;
      const tone = random();
      const color =
        tone < 0.28
          ? palette.trunkWarm
          : tone < 0.68
            ? palette.copper
            : palette.trunkDark;
      addParticle(store, random, {
        target: [x, y, z],
        color,
        size: lerp(2.15, 3.3, random()),
        alpha: lerp(0.86, 1.0, random()),
        kind: 0,
        h: y,
        bend: 0.12 + random() * 0.16,
        scatterSpeed: 0.22 + random() * 0.30
      });
    }
    for (let index = 0; index < rootBudget; index += 1) {
      const rootIndex = index % rootAngles.length;
      const rootAngle = rootAngles[rootIndex];
      const sequence = Math.floor(index / rootAngles.length);
      const sequenceCount = Math.max(
        1,
        Math.ceil(rootBudget / rootAngles.length)
      );
      const step = Math.pow(
        (sequence + random()) / sequenceCount,
        0.82
      );
      const reach = lerp(0.018, 0.265 + (rootIndex % 2) * 0.025, step);
      const width =
        lerp(0.038, 0.008, step) * (random() - 0.5) * 2;
      const x =
        Math.cos(rootAngle) * reach -
        Math.sin(rootAngle) * width;
      const z =
        Math.sin(rootAngle) * reach +
        Math.cos(rootAngle) * width;
      const y =
        lerp(-0.118, -0.158, step) +
        (random() - 0.5) * 0.012;
      const color =
        random() < 0.36
          ? palette.trunkWarm
          : random() < 0.72
            ? palette.copper
            : palette.trunkDark;
      addParticle(store, random, {
        target: [x, y, z],
        color,
        size: lerp(1.85, 2.75, random()),
        alpha: lerp(0.78, 0.96, random()),
        kind: 0,
        h: y,
        bend: 0.08 + random() * 0.12,
        scatterSpeed: 0.24 + random() * 0.30
      });
    }

    // Particle star topper: luminous stencil plus a light dust fill.
    const starCenterY = 1.064;
    const starOuter = 0.205;
    const starInner = 0.086;
    const starVertices = [];
    for (let vertex = 0; vertex < 10; vertex += 1) {
      const radius = vertex % 2 === 0 ? starOuter : starInner;
      const angle = -Math.PI / 2 + (vertex * Math.PI) / 5;
      starVertices.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
    }
    for (let index = 0; index < starBudget; index += 1) {
      let sx;
      let sy;
      const onOutline = index < Math.round(starBudget * 0.78);
      if (onOutline) {
        const edge = index % 10;
        const next = (edge + 1) % 10;
        const amount = random();
        sx = lerp(starVertices[edge][0], starVertices[next][0], amount);
        sy = lerp(starVertices[edge][1], starVertices[next][1], amount);
        sx += (random() - 0.5) * 0.012;
        sy += (random() - 0.5) * 0.012;
      } else {
        const angle = random() * TAU;
        const radius =
          Math.pow(random(), 0.72) * starInner * 0.92;
        sx = Math.cos(angle) * radius;
        sy = Math.sin(angle) * radius;
      }
      const isStar = random() < 0.30;
      const color =
        onOutline
          ? mixColor(palette.gold, palette.champagne, random() * 0.46)
          : random() < 0.42
            ? palette.frost
            : mixColor(palette.gold, palette.champagne, random() * 0.72);
      addParticle(store, random, {
        target: [
          sx,
          starCenterY + sy * yScale,
          (random() - 0.5) * 0.035
        ],
        color,
        size: isStar
          ? lerp(5.2, 8.8, random())
          : onOutline
            ? lerp(2.15, 3.35, random())
            : lerp(1.15, 2.25, random()),
        alpha: isStar ? lerp(0.92, 1.0, random()) : lerp(0.82, 1.0, random()),
        kind: isStar ? 1 : onOutline ? 2 : 0,
        h: 1.045,
        bend: 0.45 + random() * 0.3,
        scatterSpeed: 0.18 + random() * 0.32
      });
    }

    const data = new Float32Array(store);
    const total = data.length / STRIDE;
    const groupCount =
      state.width <= 430 ? 54 : state.width <= 820 ? 68 : 84;
    const groupCenters = [];
    for (let group = 0; group < groupCount; group += 1) {
      const sphereY = 1 - (2 * (group + 0.5)) / groupCount;
      const ringRadius = Math.sqrt(Math.max(0, 1 - sphereY * sphereY));
      const angle = group * 2.3999632;
      groupCenters.push([
        Math.cos(angle) * ringRadius * 0.88,
        sphereY * 0.88,
        Math.sin(angle) * ringRadius * 0.88
      ]);
    }

    for (let index = 0; index < total; index += 1) {
      const offset = index * STRIDE;
      const group = Math.floor((index * groupCount) / total);
      const center = groupCenters[group];
      const localHeight = random();
      const localRadius =
        Math.pow(1 - localHeight, 0.82) *
        (0.125 + random() * 0.030);
      const localAngle = random() * TAU;
      const localX = Math.cos(localAngle) * localRadius;
      const localZ = Math.sin(localAngle) * localRadius;
      const localY = (localHeight - 0.48) * 0.36;
      data[offset + 6] = center[0] + localX;
      data[offset + 7] =
        0.5 + (center[1] + localY) * yScale;
      data[offset + 8] = center[2] + localZ;
    }

    return data;
  }

  function drawBackground(target) {
    const width = state.width;
    const height = state.height;
    const tree = state.tree;

    const paper = target.createLinearGradient(0, 0, 0, height);
    paper.addColorStop(0, "#fdfcf9");
    paper.addColorStop(0.52, "#f8f7f3");
    paper.addColorStop(1, "#eeece6");
    target.fillStyle = paper;
    target.fillRect(0, 0, width, height);

    const centerGlow = target.createRadialGradient(
      width * 0.5,
      height * 0.36,
      0,
      width * 0.5,
      height * 0.36,
      Math.max(width, height) * 0.62
    );
    centerGlow.addColorStop(0, "rgba(255, 255, 255, 0.78)");
    centerGlow.addColorStop(0.44, "rgba(255, 255, 255, 0.30)");
    centerGlow.addColorStop(1, "rgba(255, 255, 255, 0)");
    target.fillStyle = centerGlow;
    target.fillRect(0, 0, width, height);

    const treeMidY = tree.top + tree.height * 0.50;
    const softHalo = target.createRadialGradient(
      tree.centerX,
      treeMidY,
      0,
      tree.centerX,
      treeMidY,
      tree.radius * 2.05
    );
    softHalo.addColorStop(0, "rgba(51, 112, 89, 0.105)");
    softHalo.addColorStop(0.52, "rgba(71, 121, 103, 0.050)");
    softHalo.addColorStop(1, "rgba(71, 121, 103, 0)");
    target.save();
    target.translate(tree.centerX, treeMidY);
    target.scale(1, 1.42);
    target.translate(-tree.centerX, -treeMidY);
    target.fillStyle = softHalo;
    target.fillRect(0, 0, width, height);
    target.restore();

    for (const star of state.stars) {
      const pulse = 0.36 + 0.16 * Math.sin(star.phase);
      target.beginPath();
      target.arc(star.x, star.y, star.radius, 0, TAU);
      target.fillStyle = star.warm
        ? "rgba(157, 118, 89, " + Math.max(0.04, pulse * 0.56).toFixed(3) + ")"
        : "rgba(112, 96, 94, " + Math.max(0.03, pulse * 0.38).toFixed(3) + ")";
      target.fill();
    }

    const baseY = tree.top + tree.height + tree.radius * 0.02;
    target.save();
    target.translate(tree.centerX, baseY);
    target.scale(1, 0.20);
    const snow = target.createRadialGradient(
      0,
      0,
      0,
      0,
      0,
      tree.radius * 1.18
    );
    snow.addColorStop(0, "rgba(255, 255, 255, 0.82)");
    snow.addColorStop(0.48, "rgba(210, 237, 223, 0.34)");
    snow.addColorStop(0.82, "rgba(223, 204, 190, 0.08)");
    snow.addColorStop(1, "rgba(255, 255, 255, 0)");
    target.fillStyle = snow;
    target.beginPath();
    target.arc(0, 0, tree.radius * 1.18, 0, TAU);
    target.fill();
    target.restore();
  }

  function paintStaticLayer() {
    sceneCtx.setTransform(1, 0, 0, 1, 0, 0);
    sceneCtx.clearRect(0, 0, sceneCanvas.width, sceneCanvas.height);
    sceneCtx.scale(state.dpr, state.dpr);
    drawBackground(sceneCtx);
  }

  function buildParticleTitle() {
    let fontSize =
      state.width < 520
        ? clamp(state.width * 0.045, 16, 19)
        : clamp(state.width * 0.020, 22, 27);
    const titleText = "MERRY CHRISTMAS";
    const scale = 2;
    const logicalWidth = state.width * 0.92;
    const measureCanvas = document.createElement("canvas");
    const measureCtx = measureCanvas.getContext("2d");
    measureCtx.font =
      `500 ${fontSize}px "Gill Sans", "Trebuchet MS", sans-serif`;
    if ("letterSpacing" in measureCtx) {
      measureCtx.letterSpacing = `${fontSize * 0.13}px`;
    }
    const measuredWidth = measureCtx.measureText(titleText).width;
    if (measuredWidth > logicalWidth * 0.94) {
      fontSize *= (logicalWidth * 0.94) / measuredWidth;
    }
    const logicalHeight = fontSize * 1.65;
    const mask = document.createElement("canvas");
    mask.width = Math.ceil(logicalWidth * scale);
    mask.height = Math.ceil(logicalHeight * scale);
    const maskCtx = mask.getContext("2d", { willReadFrequently: true });
    maskCtx.scale(scale, scale);
    maskCtx.font = `500 ${fontSize}px "Gill Sans", "Trebuchet MS", sans-serif`;
    if ("letterSpacing" in maskCtx) {
      maskCtx.letterSpacing = `${fontSize * 0.13}px`;
    }
    maskCtx.textAlign = "center";
    maskCtx.textBaseline = "middle";
    maskCtx.fillStyle = "#ffffff";
    maskCtx.fillText(
      titleText,
      logicalWidth / 2,
      logicalHeight / 2 + fontSize * 0.025
    );

    const pixels = maskCtx.getImageData(
      0,
      0,
      mask.width,
      mask.height
    ).data;
    const random = seededRandom(20261227);
    const raw = [];
    let minX = Infinity;
    let maxX = -Infinity;
    const titleCenterY = Math.max(
      fontSize * 1.1 + 8,
      state.height * 0.062
    );
    const originX = state.tree.centerX - logicalWidth / 2;
    const originY = titleCenterY - logicalHeight / 2;

    for (let py = 0; py < mask.height; py += 3) {
      for (let px = 0; px < mask.width; px += 3) {
        if (pixels[(py * mask.width + px) * 4 + 3] < 132) continue;
        const x =
          originX +
          (px + (random() - 0.5) * 0.36) / scale;
        const y =
          originY +
          (py + (random() - 0.5) * 0.36) / scale;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        raw.push({ x, y });
      }
    }

    const widthSpan = Math.max(1, maxX - minX);
    const sizeScale = clamp(fontSize / 20, 0.9, 1.35);
    state.textParticles = raw.map((point) => {
      const tone = random();
      return {
        x: point.x,
        y: point.y,
        order: clamp((point.x - minX) / widthSpan + (random() - 0.5) * 0.035),
        size: lerp(1.22, 1.78, random()) * sizeScale,
        alpha: lerp(0.90, 1.0, random()),
        colorIndex: tone < 0.68 ? 0 : tone < 0.88 ? 1 : 2,
        phase: random(),
        twinkle: 1.35 + random() * 1.8,
        sparkle: false
      };
    });
    document.documentElement.dataset.textParticles = String(
      state.textParticles.length
    );
  }

  function uploadParticleData() {
    if (!gl || !glState) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, glState.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, state.particleData, gl.STATIC_DRAW);
    state.bufferParticles = state.particleCount;
  }

  function rebuild() {
    const rect = sceneCanvas.getBoundingClientRect();
    state.width = Math.max(1, rect.width);
    state.height = Math.max(1, rect.height);
    const lowPower = isLowPowerDevice();
    const preferredDpr =
      state.width < 520
        ? lowPower
          ? 1.5
          : 2
        : state.width <= 820
          ? lowPower
            ? 1.5
            : 1.75
          : 1.5;
    const maxPixelDpr = Math.sqrt(
      3600000 / Math.max(1, state.width * state.height)
    );
    state.dpr = Math.max(
      1,
      Math.min(
        window.devicePixelRatio || 1,
        preferredDpr,
        maxPixelDpr
      )
    );

    for (const target of [sceneCanvas, particleCanvas, fxCanvas]) {
      target.width = Math.round(state.width * state.dpr);
      target.height = Math.round(state.height * state.dpr);
    }

    sceneCtx.setTransform(1, 0, 0, 1, 0, 0);
    sceneCtx.scale(state.dpr, state.dpr);
    fxCtx.setTransform(1, 0, 0, 1, 0, 0);
    fxCtx.scale(state.dpr, state.dpr);

    state.tree = {
      centerX: state.width / 2,
      top: state.height * 0.165,
      height: state.height * 0.56,
      radius: Math.min(state.width * 0.33, state.height * 0.205)
    };

    const random = seededRandom(1225);
    const starCount = state.width < 520 ? 58 : 92;
    state.stars = Array.from({ length: starCount }, () => ({
      x: random() * state.width,
      y: random() * state.height,
      radius: 0.35 + random() * 1.05,
      phase: random() * TAU,
      warm: random() > 0.78
    }));

    buildParticleTitle();

    const desiredCount = chooseParticleCount();
    state.particleData = buildParticleData(desiredCount, state.tree);
    state.particleCount = state.particleData.length / STRIDE;
    uploadParticleData();
    paintStaticLayer();

    document.documentElement.dataset.treePoints = String(state.particleCount);
    document.documentElement.dataset.treeQuality = String(state.qualityLevel);
    document.documentElement.dataset.treeGifts = String(state.giftCount);
    document.documentElement.dataset.treeRenderer = glState ? "webgl" : "canvas2d";
  }

  function bindAttribute(location, size, offsetFloats) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(
      location,
      size,
      gl.FLOAT,
      false,
      STRIDE_BYTES,
      offsetFloats * 4
    );
  }

  function renderTreeWebGL(time, progress, boost, easter, yaw) {
    const context = gl;
    const resources = glState;
    if (!context || !resources || state.particleCount <= 0) return;

    context.viewport(0, 0, particleCanvas.width, particleCanvas.height);
    context.clearColor(0, 0, 0, 0);
    context.clear(context.COLOR_BUFFER_BIT);
    context.disable(context.DEPTH_TEST);
    context.disable(context.CULL_FACE);
    context.enable(context.BLEND);
    context.blendFunc(context.ONE, context.ONE_MINUS_SRC_ALPHA);
    context.useProgram(resources.program);
    context.bindBuffer(context.ARRAY_BUFFER, resources.buffer);

    bindAttribute(resources.attributes.target, 3, 0);
    bindAttribute(resources.attributes.scatter, 3, 3);
    bindAttribute(resources.attributes.easter, 3, 6);
    bindAttribute(resources.attributes.color, 3, 9);
    bindAttribute(resources.attributes.info, 4, 12);
    bindAttribute(resources.attributes.anim, 4, 16);

    const tree = state.tree;
    context.uniform2f(resources.uniforms.resolution, state.width, state.height);
    context.uniform1f(resources.uniforms.dpr, state.dpr);
    context.uniform1f(resources.uniforms.time, time);
    context.uniform1f(resources.uniforms.progress, progress);
    context.uniform1f(resources.uniforms.boost, boost);
    context.uniform1f(resources.uniforms.easter, easter);
    context.uniform1f(resources.uniforms.yaw, yaw);
    context.uniform1f(
      resources.uniforms.sizeScale,
      clamp(tree.radius / 105, 0.95, 1.56)
    );
    context.uniform4f(
      resources.uniforms.treeRect,
      tree.centerX,
      tree.top,
      tree.height,
      tree.radius
    );
    context.drawArrays(context.POINTS, 0, state.particleCount);
  }

  function renderTreeFallback(time, progress, boost, easter, yaw) {
    const data = state.particleData;
    const total = state.particleCount;
    if (!total) return;
    const step = Math.max(1, Math.floor(total / 1250));
    const tree = state.tree;
    const yScale = tree.radius / tree.height;
    const wave = clamp((progress - 0.205) / 0.39) * 1.34;
    const globalYaw = yaw;
    const easterEase = smoothStep(easter);
    const cosYaw = Math.cos(globalYaw);
    const sinYaw = Math.sin(globalYaw);

    fxCtx.save();
    fxCtx.globalCompositeOperation = "source-over";
    for (let index = 0; index < total; index += step) {
      const offset = index * STRIDE;
      const tx = data[offset];
      const ty = data[offset + 1];
      const tz = data[offset + 2];
      const sx = data[offset + 3];
      const sy = data[offset + 4];
      const sz = data[offset + 5];
      const ex = data[offset + 6];
      const ey = data[offset + 7];
      const ez = data[offset + 8];
      const r = data[offset + 9];
      const g = data[offset + 10];
      const b = data[offset + 11];
      const size = data[offset + 12];
      const baseAlpha = data[offset + 13];
      const kind = data[offset + 14];
      const phase = data[offset + 15];
      const hNorm = data[offset + 16];
      const scatterSpeed = data[offset + 17];
      const bend = data[offset + 18];

      let local = smoothStep(
        (wave - (1 - hNorm) * 0.90 - phase * 0.075) / 0.24
      );

      const introT = clamp(progress / 0.205);
      const flowDelay = (phase * 4.7 - Math.floor(phase * 4.7)) * 0.14;
      const flowT = smoothStep(
        clamp((introT - flowDelay) / 0.86)
      );
      const scatterRadius = Math.hypot(sx, sz);
      const leap = Math.sin(flowT * Math.PI);
      const armSlot = Math.floor(phase * 3);
      const armLocal = phase * 3 - armSlot;
      const scatterAngle =
        armSlot * (TAU / 3) +
        (armLocal - 0.5) * 0.34 +
        scatterRadius * 2.15 +
        flowT * TAU * 1.10 +
        time * scatterSpeed * 0.10;
      const scatterCos = Math.cos(scatterAngle);
      const scatterSin = Math.sin(scatterAngle);
      const scatterScale =
        0.78 + leap * 0.22 + flowT * 0.10;
      const rotatedScatterX =
        scatterCos * scatterRadius * scatterScale;
      const rotatedScatterZ =
        scatterSin * scatterRadius * scatterScale;
      const swirl =
        (1 - local) * (1.15 + bend * 1.7) +
        (1 - local) * time * (0.22 + scatterSpeed * 0.28);
      const swirlCos = Math.cos(swirl);
      const swirlSin = Math.sin(swirl);
      const targetX = tx * swirlCos - tz * swirlSin;
      const targetZ = tx * swirlSin + tz * swirlCos;
      const startY =
        -0.018 +
        Math.pow(
          bend * 6.1 - Math.floor(bend * 6.1),
          1.25
        ) * 0.34;
      const scatterY =
        lerp(startY, sy, flowT) +
        leap * 0.042 * (0.45 + (bend % 1) * 0.55);
      let px = lerp(rotatedScatterX, targetX, local);
      const py = lerp(scatterY, ty, local) + Math.sin(local * Math.PI) * 0.05;
      let pz = lerp(rotatedScatterZ, targetZ, local);
      const yawedX = px * cosYaw - pz * sinYaw;
      const yawedZ = px * sinYaw + pz * cosYaw;
      px = yawedX;
      pz = yawedZ;

      if (easterEase > 0) {
        const easterAngle = time * 0.26 + globalYaw * 0.35;
        const eCos = Math.cos(easterAngle);
        const eSin = Math.sin(easterAngle);
        const easterX = ex * eCos - ez * eSin;
        const easterZ = ex * eSin + ez * eCos;
        px = lerp(px, easterX, easterEase);
        pz = lerp(pz, easterZ, easterEase);
      }

      const perspective = 1 / (1 - clamp(pz, -1.45, 1.45) * 0.115);
      const screenX =
        tree.centerX + px * tree.radius * perspective;
      const screenY =
        tree.top +
        tree.height * 0.5 +
        lerp(0.5 - py, 0.5 - ey, easterEase) *
          tree.height *
          perspective;
      const twinkle =
        0.78 +
        0.22 *
          Math.sin(time * (1.6 + phase * 3.2) + phase * TAU);
      const alpha = baseAlpha * twinkle * lerp(0.58, 1, local);
      const radius =
        (kind > 1.5 && kind < 2.5 ? size : Math.max(0.62, size * 0.56)) *
        clamp(tree.radius / 105, 0.95, 1.52) *
        (1 + boost * 0.16);
      const rr = Math.round(lerp(r, 0.82, easterEase * 0.58) * 255);
      const gg = Math.round(lerp(g, 0.96, easterEase * 0.58) * 255);
      const bb = Math.round(lerp(b, 0.89, easterEase * 0.58) * 255);
      fxCtx.fillStyle = `rgba(${rr}, ${gg}, ${bb}, ${clamp(alpha)})`;
      fxCtx.beginPath();
      fxCtx.arc(screenX, screenY, radius, 0, TAU);
      fxCtx.fill();
      if (kind > 0.5 && kind < 1.5) {
        fxCtx.strokeStyle = `rgba(255, 251, 224, ${clamp(alpha * 0.72)})`;
        fxCtx.lineWidth = 0.7;
        fxCtx.beginPath();
        fxCtx.moveTo(screenX - radius * 2.1, screenY);
        fxCtx.lineTo(screenX + radius * 2.1, screenY);
        fxCtx.moveTo(screenX, screenY - radius * 2.1);
        fxCtx.lineTo(screenX, screenY + radius * 2.1);
        fxCtx.stroke();
      }
    }
    fxCtx.restore();
    void yScale;
  }

  function spawnRipple(x, y, delay = 0, scale = 1) {
    state.ripples.push({
      x,
      y,
      age: delay,
      duration: randomBetween(0.56, 0.82),
      maxRadius: randomBetween(46, 82) * scale,
      rgb: sparkPalette[Math.floor(Math.random() * 3)]
    });
    if (state.ripples.length > 14) state.ripples.splice(0, state.ripples.length - 14);
  }

  function spawnTapBurst(x, y, count = 12, strength = 1) {
    spawnRipple(x, y, 0, strength);
    spawnRipple(x, y, -0.065, 0.7 * strength);

    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * TAU;
      const speed = randomBetween(28, 112) * strength;
      const life = randomBetween(0.55, 1.08);
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - randomBetween(3, 24),
        gravity: randomBetween(42, 82),
        drag: randomBetween(0.86, 0.94),
        life,
        maxLife: life,
        size: randomBetween(1.1, 2.7) * strength,
        kind: Math.random() > 0.76 ? "star" : "dot",
        rgb: sparkPalette[Math.floor(Math.random() * sparkPalette.length)]
      });
    }
    if (state.particles.length > 180) {
      state.particles.splice(0, state.particles.length - 180);
    }
    state.tapBoost = Math.min(2.0, state.tapBoost + 0.48 * strength);
  }

  function drawTapEffects(target, deltaTime, boost) {
    for (let index = state.ripples.length - 1; index >= 0; index -= 1) {
      const ripple = state.ripples[index];
      ripple.age += deltaTime;
      if (ripple.age < 0) continue;
      const progress = ripple.age / ripple.duration;
      if (progress >= 1) {
        state.ripples.splice(index, 1);
        continue;
      }
      const [r, g, b] = ripple.rgb;
      target.beginPath();
      target.arc(
        ripple.x,
        ripple.y,
        Math.max(0.1, easeOutCubic(progress) * ripple.maxRadius),
        0,
        TAU
      );
      target.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(1 - progress) * (1 - progress) * 0.52})`;
      target.lineWidth = 1.65 - progress * 0.82;
      target.stroke();
    }

    for (let index = state.particles.length - 1; index >= 0; index -= 1) {
      const particle = state.particles[index];
      particle.life -= deltaTime;
      if (particle.life <= 0) {
        state.particles.splice(index, 1);
        continue;
      }
      const damping = Math.pow(particle.drag, deltaTime * 60);
      particle.vx *= damping;
      particle.vy = particle.vy * damping + particle.gravity * deltaTime;
      particle.x += particle.vx * deltaTime;
      particle.y += particle.vy * deltaTime;

      const alpha = Math.min(1, particle.life / 0.32);
      const [r, g, b] = particle.rgb;
      target.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha * 0.22})`;
      target.beginPath();
      target.arc(
        particle.x,
        particle.y,
        particle.size * (particle.kind === "star" ? 2.55 : 2.05),
        0,
        TAU
      );
      target.fill();

      target.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
      if (particle.kind === "star") {
        const outer = particle.size * 1.72;
        const inner = outer * 0.38;
        target.beginPath();
        for (let point = 0; point < 8; point += 1) {
          const radius = point % 2 === 0 ? outer : inner;
          const angle = (point * Math.PI) / 4;
          const x = particle.x + Math.cos(angle) * radius;
          const y = particle.y + Math.sin(angle) * radius;
          if (point === 0) target.moveTo(x, y);
          else target.lineTo(x, y);
        }
        target.closePath();
        target.fill();
      } else {
        target.beginPath();
        target.arc(particle.x, particle.y, particle.size, 0, TAU);
        target.fill();
      }
    }

    if (boost > 0.025) {
      const tree = state.tree;
      const radius = Math.max(24, Math.min(84, boost * 38));
      const glow = target.createRadialGradient(
        tree.centerX,
        tree.top,
        0,
        tree.centerX,
        tree.top,
        radius
      );
      glow.addColorStop(0, `rgba(255, 246, 205, ${Math.min(0.62, boost * 0.32)})`);
      glow.addColorStop(0.32, `rgba(117, 214, 166, ${Math.min(0.28, boost * 0.16)})`);
      glow.addColorStop(1, "rgba(255, 255, 255, 0)");
      target.fillStyle = glow;
      target.beginPath();
      target.arc(tree.centerX, tree.top, radius, 0, TAU);
      target.fill();
    }
  }

  function drawStarAccent(target, progress, time, boost, easter) {
    const appear = smoothStep((progress - 0.215) / 0.10);
    const alpha =
      appear *
      (1 - smoothStep(easter * 1.35)) *
      (0.9 + 0.08 * Math.sin(time * 2.15));
    if (alpha <= 0.004) return;

    const tree = state.tree;
    const outer =
      tree.radius *
      0.205 *
      (0.90 + 0.10 * easeOutCubic(appear)) *
      (1 + boost * 0.08);
    const inner = outer * 0.42;
    const centerY = tree.top + (1 - 1.064) * tree.height;

    target.save();
    target.translate(tree.centerX, centerY);
    target.globalAlpha = alpha;

    const halo = target.createRadialGradient(0, 0, 0, 0, 0, outer * 2.25);
    halo.addColorStop(0, "rgba(255, 226, 132, 0.58)");
    halo.addColorStop(0.34, "rgba(245, 174, 54, 0.24)");
    halo.addColorStop(1, "rgba(245, 174, 54, 0)");
    target.fillStyle = halo;
    target.beginPath();
    target.arc(0, 0, outer * 2.25, 0, TAU);
    target.fill();

    target.beginPath();
    for (let point = 0; point < 10; point += 1) {
      const radius = point % 2 === 0 ? outer : inner;
      const angle = -Math.PI / 2 + (point * Math.PI) / 5;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (point === 0) target.moveTo(x, y);
      else target.lineTo(x, y);
    }
    target.closePath();
    const fill = target.createRadialGradient(
      -outer * 0.18,
      -outer * 0.22,
      0,
      0,
      0,
      outer
    );
    fill.addColorStop(0, "rgba(255, 248, 205, 0.72)");
    fill.addColorStop(0.46, "rgba(255, 210, 100, 0.48)");
    fill.addColorStop(1, "rgba(224, 139, 24, 0.30)");
    target.fillStyle = fill;
    target.fill();
    target.strokeStyle = "rgba(255, 239, 177, 0.82)";
    target.lineWidth = Math.max(1.2, outer * 0.048);
    target.stroke();

    target.restore();
  }

  function drawParticleTitle(target, progress, time, easter) {
    const write = clamp((progress - 0.62) / 0.30);
    if (write <= 0 || state.textParticles.length === 0) return;
    const fade = 1 - smoothStep(easter * 1.45);
    if (fade <= 0.004) return;
    const palette = [
      "rgb(82, 42, 55)",
      "rgb(30, 91, 65)",
      "rgb(147, 91, 38)"
    ];

    target.save();
    target.globalCompositeOperation = "source-over";
    for (const particle of state.textParticles) {
      const local = smoothStep(
        (write - particle.order * 0.72) / 0.28
      );
      if (local <= 0.004) continue;
      const x =
        particle.x +
        Math.sin(time * 0.82 + particle.phase * TAU) * 0.24;
      const y =
        particle.y +
        (1 - local) * 4.0 +
        Math.cos(time * 0.74 + particle.phase * TAU) * 0.26;
      const twinkle =
        0.86 +
        0.14 *
          Math.sin(time * particle.twinkle + particle.phase * TAU);
      const alpha =
        particle.alpha * local * twinkle * fade;
      const size = particle.size * (0.72 + 0.28 * local);
      target.globalAlpha = alpha;
      target.fillStyle = palette[particle.colorIndex];
      target.fillRect(x - size / 2, y - size / 2, size, size);
      if (particle.sparkle && local > 0.72) {
        const arm = size * 2.1;
        target.fillRect(x - arm, y - size * 0.28, arm * 2, size * 0.56);
        target.fillRect(x - size * 0.28, y - arm, size * 0.56, arm * 2);
      }
    }
    target.restore();
  }

  function updateEaster(deltaTime) {
    if (forceEaster) {
      state.easterBlend = 1;
      return;
    }
    if (state.easterHold > 0) {
      state.easterHold = Math.max(0, state.easterHold - deltaTime);
    }
    const target = state.easterHold > 0 ? 1 : 0;
    const speed = target ? 4.8 : 3.1;
    state.easterBlend +=
      (target - state.easterBlend) * Math.min(1, deltaTime * speed);
    if (state.easterBlend < 0.002 && target === 0) state.easterBlend = 0;
  }

  function drawFrame(time, deltaTime) {
    if (fixedProgress == null) {
      state.progress = Math.min(
        1,
        state.progress +
          (deltaTime * (1 + state.tapBoost * 0.22)) / TREE_GROW_SECONDS
      );
    } else {
      state.progress = fixedProgress;
    }

    state.tapBoost *= Math.exp(-deltaTime * 1.75);
    if (state.tapBoost < 0.005) state.tapBoost = 0;
    updateEaster(deltaTime);
    state.treeYaw += deltaTime * (0.17 + state.tapBoost * 1.25);

    const progress = reduceMotion ? 1 : state.progress;
    const showSideTitle = progress >= 0.62;
    if (showSideTitle !== state.sideTitleVisible) {
      state.sideTitleVisible = showSideTitle;
      sideTitle.classList.toggle("is-visible", showSideTitle);
    }
    const timeValue = reduceMotion ? 0 : time;
    const easterValue = reduceMotion ? 0 : state.easterBlend;
    const boostValue = reduceMotion ? 0 : state.tapBoost;
    const yawValue = reduceMotion ? 0.32 : state.treeYaw;

    if (gl && glState) {
      renderTreeWebGL(
        timeValue,
        progress,
        boostValue,
        easterValue,
        yawValue
      );
      fxCtx.setTransform(1, 0, 0, 1, 0, 0);
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      fxCtx.scale(state.dpr, state.dpr);
      drawStarAccent(fxCtx, progress, timeValue, boostValue, easterValue);
      drawParticleTitle(
        fxCtx,
        progress,
        timeValue,
        easterValue
      );
    } else {
      fxCtx.setTransform(1, 0, 0, 1, 0, 0);
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      fxCtx.scale(state.dpr, state.dpr);
      renderTreeFallback(
        timeValue,
        progress,
        boostValue,
        easterValue,
        yawValue
      );
      drawStarAccent(fxCtx, progress, timeValue, boostValue, easterValue);
      drawParticleTitle(
        fxCtx,
        progress,
        timeValue,
        easterValue
      );
    }

    if (!reduceMotion) drawTapEffects(fxCtx, deltaTime, boostValue);
  }

  function monitorPerformance(rawDelta) {
    if (rawDelta > 0.15) {
      state.perfSampleTime = 0;
      state.perfSampleFrames = 0;
      return;
    }
    if (state.perfWarmup < 1.4) {
      state.perfWarmup += rawDelta;
      return;
    }
    state.perfSampleTime += rawDelta;
    state.perfSampleFrames += 1;
    if (state.perfSampleTime < 1.5) return;

    const averageFrameTime =
      state.perfSampleTime / Math.max(1, state.perfSampleFrames);
    state.perfSampleTime = 0;
    state.perfSampleFrames = 0;
    if (averageFrameTime > 0.028 && state.qualityLevel > -1) {
      state.qualityLevel -= 1;
      rebuild();
    }
  }

  function render(now) {
    if (!state.startTime) state.startTime = now;
    const elapsed = (now - state.startTime) / 1000;
    const rawDelta = state.lastFrameTime
      ? Math.max(0.001, (now - state.lastFrameTime) / 1000)
      : 1 / 60;
    const deltaTime = Math.min(0.05, rawDelta);
    state.lastFrameTime = now;

    drawFrame(elapsed, reduceMotion ? 0 : deltaTime);
    if (!reduceMotion && fixedProgress == null) {
      monitorPerformance(rawDelta);
    }

    if (measureFps) {
      if (!state.fpsWindowStart) state.fpsWindowStart = now;
      state.fpsFrames += 1;
      if (now - state.fpsWindowStart >= 1000) {
        const fps = Math.round(
          (state.fpsFrames * 1000) / (now - state.fpsWindowStart)
        );
        document.documentElement.dataset.fps = String(fps);
        state.fpsFrames = 0;
        state.fpsWindowStart = now;
      }
    }

    if (!reduceMotion) state.raf = window.requestAnimationFrame(render);
  }

  function startRendering() {
    window.cancelAnimationFrame(state.raf);
    state.qualityLevel = 1;
    state.perfWarmup = 0;
    state.perfSampleTime = 0;
    state.perfSampleFrames = 0;
    rebuild();
    state.startTime = 0;
    state.lastFrameTime = 0;
    state.progress = fixedProgress == null ? 0 : fixedProgress;
    state.tapBoost = 0;
    state.comboCount = 0;
    state.lastPointerAt = 0;
    state.easterHold = 0;
    state.easterBlend = forceEaster ? 1 : 0;
    state.sideTitleVisible = false;
    sideTitle.classList.remove("is-visible");
    state.treeYaw = 0.22;
    state.particles.length = 0;
    state.ripples.length = 0;
    state.fpsFrames = 0;
    state.fpsWindowStart = 0;
    delete document.documentElement.dataset.fps;

    if (reduceMotion) {
      drawFrame(0, 0);
    } else {
      state.raf = window.requestAnimationFrame(render);
    }
  }

  stage.addEventListener(
    "pointerdown",
    (event) => {
      if (
        (event.pointerType === "mouse" && event.button !== 0) ||
        reduceMotion
      ) {
        return;
      }
      const rect = fxCanvas.getBoundingClientRect();
      const x = clamp(event.clientX - rect.left, 0, state.width);
      const y = clamp(event.clientY - rect.top, 0, state.height);
      const now = performance.now();
      state.comboCount =
        now - state.lastPointerAt < 920 ? state.comboCount + 1 : 1;
      state.lastPointerAt = now;

      const count = 11 + Math.min(state.comboCount - 1, 4) * 2;
      spawnTapBurst(x, y, count, 0.95);

      if (state.comboCount > 0 && state.comboCount % 5 === 0) {
        state.easterHold = 3.2;
        state.tapBoost = Math.min(2.35, state.tapBoost + 0.50);
        const tree = state.tree;
        for (let index = 0; index < 3; index += 1) {
          spawnTapBurst(
            tree.centerX + randomBetween(-1, 1) * tree.radius * 0.82,
            tree.top + randomBetween(0.10, 0.82) * tree.height,
            9,
            0.84
          );
        }
      }
    },
    { passive: true }
  );

  particleCanvas.addEventListener(
    "webglcontextlost",
    (event) => {
      event.preventDefault();
      glState = null;
      document.documentElement.dataset.treeRenderer = "canvas2d";
    },
    false
  );

  particleCanvas.addEventListener(
    "webglcontextrestored",
    () => {
      gl = particleCanvas.getContext("webgl", GL_OPTIONS);
      glState = gl ? safeInitWebGL(gl) : null;
      if (glState) uploadParticleData();
      document.documentElement.dataset.treeRenderer = glState
        ? "webgl"
        : "canvas2d";
    },
    false
  );

  window.addEventListener("resize", startRendering, { passive: true });
  window.addEventListener("orientationchange", startRendering, {
    passive: true
  });

  startRendering();
})();
