import * as THREE from 'three';

const STREAK_COUNT = 9000;
const SPLASH_COUNT = 500;
const BOX_WIDTH = 50;
const BOX_HEIGHT = 25;
const BOX_DEPTH = 50;
const SPLASH_LIFETIME = 0.35;
const RAIN_OPACITY = 0.35;
const WEATHER_TRANSITION_DURATION = 10;
const WEATHER_MIN_INTERVAL = 40;
const WEATHER_MAX_INTERVAL = 90;
const DRY = 0;
const DRIZZLE = 0.35;
const SHOWER = 1;

const RAIN_VERTEX_SHADER = `
  uniform float uTime;
  uniform vec3 uCameraPosition;
  attribute float aSpeed;
  attribute float aSeed;
  attribute float aTip;

  varying float vAlpha;

  const vec3 BOX_SIZE = vec3( 50.0, 25.0, 50.0 );
  const vec3 HALF_BOX = vec3( 25.0, 12.5, 25.0 );
  const vec2 WIND = vec2( -0.65, 0.12 );

  vec3 wrapToCamera( vec3 p ) {
    vec3 cell = floor( ( uCameraPosition - p + HALF_BOX ) / BOX_SIZE );
    return p + cell * BOX_SIZE;
  }

  void main() {
    vec3 p = position;
    p.x = mod( p.x + uTime * WIND.x, BOX_SIZE.x );
    p.y = mod( p.y - uTime * aSpeed, BOX_SIZE.y );
    p.z = mod( p.z + uTime * WIND.y, BOX_SIZE.z );

    // Select the world-space copy nearest the camera. Between wrap events the
    // drop stays at the same world position when the camera moves.
    vec3 head = wrapToCamera( p );
    vec3 velocity = vec3( WIND.x, -aSpeed, WIND.y );
    vec3 tail = -velocity * ( ( 0.45 + aSeed * 0.35 ) / aSpeed );
    vec3 world = head + tail * aTip;

    vec3 relative = head - uCameraPosition;
    vec3 edge = abs( relative ) / HALF_BOX;
    float edgeFade = 1.0 - smoothstep( 0.78, 1.0, max( edge.x, max( edge.y, edge.z ) ) );
    float nearFade = smoothstep( 0.8, 1.0, length( relative ) );
    vAlpha = nearFade * edgeFade * ( 0.75 + aSeed * 0.25 );

    gl_Position = projectionMatrix * modelViewMatrix * vec4( world, 1.0 );
  }
`;

const RAIN_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;

  void main() {
    gl_FragColor = vec4( uColor, vAlpha * uOpacity );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SPLASH_VERTEX_SHADER = `
  uniform float uTime;
  uniform vec3 uCameraPosition;
  uniform vec3 uGround;
  attribute float aSeed;
  attribute float aPhase;
  attribute vec2 aBirthCamera;

  varying float vAlpha;

  const float LIFETIME = 0.35;
  const float BOX_SIZE = 36.0;
  const vec2 HALF_BOX = vec2( 18.0 );
  const float MAX_RADIUS = 0.12;

  float hash( vec2 p ) {
    p = fract( p * vec2( 123.34, 456.21 ) );
    p += dot( p, p + 45.32 );
    return fract( p.x * p.y );
  }

  vec2 wrapToCamera( vec2 p, vec2 camera ) {
    vec2 cell = floor( ( camera - p + HALF_BOX ) / BOX_SIZE );
    return p + cell * BOX_SIZE;
  }

  void main() {
    float clock = uTime + aPhase;
    float cycle = floor( clock / LIFETIME );
    float age = fract( clock / LIFETIME );

    // Hash a world-space point for this cycle, then choose its copy nearest
    // the camera at birth. aBirthCamera stays fixed until the next cycle.
    vec2 base = vec2(
      hash( vec2( aSeed, cycle ) ),
      hash( vec2( aSeed + 17.0, cycle + 3.0 ) )
    ) * BOX_SIZE;
    vec2 center = wrapToCamera( base, aBirthCamera );

    float ringRadius = mix( 0.008, MAX_RADIUS, age );
    vec3 world = vec3( center.x,
      0.1 + uGround.x + dot( center - uCameraPosition.xz, uGround.yz ),
      center.y ) + vec3( position.x, 0.0, position.z ) * ringRadius;
    float distanceFromCamera = length( center - uCameraPosition.xz );
    float distanceFade = 1.0 - smoothstep( 14.0, 18.0, distanceFromCamera );
    vAlpha = ( 1.0 - smoothstep( 0.45, 1.0, age ) ) * distanceFade;

    gl_Position = projectionMatrix * modelViewMatrix * vec4( world, 1.0 );
  }
`;

const SPLASH_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;

  void main() {
    gl_FragColor = vec4( uColor, vAlpha * uOpacity );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function createStreakGeometry(random) {
  const positions = new Float32Array(STREAK_COUNT * 2 * 3);
  const speeds = new Float32Array(STREAK_COUNT * 2);
  const seeds = new Float32Array(STREAK_COUNT * 2);
  const tips = new Float32Array(STREAK_COUNT * 2);

  for (let i = 0; i < STREAK_COUNT; i++) {
    const x = random() * BOX_WIDTH;
    const y = random() * BOX_HEIGHT;
    const z = random() * BOX_DEPTH;
    const speed = 9 + random() * 3;
    const seed = random();

    for (let end = 0; end < 2; end++) {
      const vertex = i * 2 + end;
      const offset = vertex * 3;
      positions[offset] = x;
      positions[offset + 1] = y;
      positions[offset + 2] = z;
      speeds[vertex] = speed;
      seeds[vertex] = seed;
      tips[vertex] = end;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSpeed', new THREE.Float32BufferAttribute(speeds, 1));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geometry.setAttribute('aTip', new THREE.Float32BufferAttribute(tips, 1));
  return geometry;
}

function createSplashGeometry(random) {
  const geometry = new THREE.RingGeometry(0.82, 1, 24, 1);
  geometry.rotateX(-Math.PI / 2);

  const seeds = new Float32Array(SPLASH_COUNT);
  const phases = new Float32Array(SPLASH_COUNT);
  const birthCameras = new Float32Array(SPLASH_COUNT * 2);
  for (let i = 0; i < SPLASH_COUNT; i++) {
    seeds[i] = random() * 1000;
    phases[i] = random() * SPLASH_LIFETIME;
  }
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  geometry.setAttribute('aBirthCamera', new THREE.InstancedBufferAttribute(birthCameras, 2));
  return geometry;
}

export function createRain(scene) {
  const random = randomGenerator(0x9e3779b9);
  const cameraUniform = new THREE.Vector3();
  const groundUniform = new THREE.Vector3();

  const rainGeometry = createStreakGeometry(random);
  const rainMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCameraPosition: { value: cameraUniform },
      uColor: { value: new THREE.Color(0xb8c2c8) },
      uOpacity: { value: RAIN_OPACITY }
    },
    vertexShader: RAIN_VERTEX_SHADER,
    fragmentShader: RAIN_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    fog: false
  });
  const rainLines = new THREE.LineSegments(rainGeometry, rainMaterial);
  rainLines.name = 'rain';
  rainLines.frustumCulled = false;
  rainLines.renderOrder = 2;
  scene.add(rainLines);

  const splashGeometry = createSplashGeometry(random);
  const splashMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCameraPosition: { value: cameraUniform },
      uGround: { value: groundUniform },
      uColor: { value: new THREE.Color(0xaab4b8) },
      uOpacity: { value: 0.3 }
    },
    vertexShader: SPLASH_VERTEX_SHADER,
    fragmentShader: SPLASH_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide
  });
  const splashes = new THREE.InstancedMesh(splashGeometry, splashMaterial, SPLASH_COUNT);
  const identity = new THREE.Matrix4();
  for (let i = 0; i < SPLASH_COUNT; i++) splashes.setMatrixAt(i, identity);
  splashes.instanceMatrix.needsUpdate = true;
  splashes.name = 'rain-splashes';
  splashes.frustumCulled = false;
  splashes.renderOrder = 1;
  scene.add(splashes);

  const splashPhases = splashGeometry.getAttribute('aPhase').array;
  const splashBirthCameras = splashGeometry.getAttribute('aBirthCamera');
  const splashCycles = new Int32Array(SPLASH_COUNT);
  splashCycles.fill(-1);

  function updateSplashBirthCameras(cameraPosition) {
    const time = splashMaterial.uniforms.uTime.value;
    let changed = false;
    for (let i = 0; i < SPLASH_COUNT; i++) {
      const cycle = Math.floor((time + splashPhases[i]) / SPLASH_LIFETIME);
      if (splashCycles[i] === cycle) continue;
      splashBirthCameras.setXY(i, cameraPosition.x, cameraPosition.z);
      splashCycles[i] = cycle;
      changed = true;
    }
    if (changed) splashBirthCameras.needsUpdate = true;
  }

  let intensity = 0.5;
  let weatherTime = 0;
  let nextChangeTime = WEATHER_MIN_INTERVAL +
    random() * (WEATHER_MAX_INTERVAL - WEATHER_MIN_INTERVAL);
  let transitioning = false;
  let transitionStart = 0;
  let transitionFrom = intensity;
  let transitionTo = intensity;

  function chooseWeather() {
    const roll = random();
    let next = roll < 1 / 3 ? DRY : roll < 2 / 3 ? DRIZZLE : SHOWER;
    if (next === intensity) next = next === DRY ? DRIZZLE : next === DRIZZLE ? SHOWER : DRY;
    return next;
  }

  function updateWeather(delta) {
    weatherTime += delta;

    // Catch up if a frame or a test supplies a larger delta. Each completed
    // transition schedules the next change 40 to 90 seconds after this one.
    while (true) {
      if (!transitioning) {
        if (weatherTime < nextChangeTime) break;
        transitioning = true;
        transitionStart = nextChangeTime;
        transitionFrom = intensity;
        transitionTo = chooseWeather();
      }

      const progress = Math.min(1, Math.max(0,
        (weatherTime - transitionStart) / WEATHER_TRANSITION_DURATION));
      intensity = transitionFrom + (transitionTo - transitionFrom) * progress;
      if (progress < 1) break;

      intensity = transitionTo;
      transitioning = false;
      nextChangeTime = transitionStart + WEATHER_MIN_INTERVAL +
        random() * (WEATHER_MAX_INTERVAL - WEATHER_MIN_INTERVAL);
    }
  }

  rainGeometry.setDrawRange(0, Math.floor(STREAK_COUNT * intensity) * 2);
  splashes.count = Math.floor(SPLASH_COUNT * intensity);

  function update(dt, cameraPosition, groundAt, playerGround = 0) {
    const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    updateWeather(delta);
    rainMaterial.uniforms.uTime.value += delta;
    splashMaterial.uniforms.uTime.value += delta;

    const validCamera = cameraPosition != null &&
      Number.isFinite(cameraPosition.x) && Number.isFinite(cameraPosition.y) &&
      Number.isFinite(cameraPosition.z);
    if (validCamera) {
      cameraUniform.set(cameraPosition.x, cameraPosition.y, cameraPosition.z);
      if (typeof groundAt === 'function') {
        const x = cameraPosition.x;
        const z = cameraPosition.z;
        const h = groundAt(x, z);
        const east = Math.max(-0.15, Math.min(0.15,
          (groundAt(x + 4, z) - groundAt(x - 4, z)) / 8));
        const south = Math.max(-0.15, Math.min(0.15,
          (groundAt(x, z + 4) - groundAt(x, z - 4)) / 8));
        groundUniform.set(h, east, south);
      } else {
        groundUniform.set(0, 0, 0);
      }
      updateSplashBirthCameras(cameraPosition);
    }

    const streakCount = Math.floor(STREAK_COUNT * intensity);
    rainGeometry.setDrawRange(0, streakCount * 2);
    rainLines.visible = validCamera && streakCount > 0;

    splashes.count = Math.floor(SPLASH_COUNT * intensity);
    splashes.visible = validCamera && playerGround >= -0.3 &&
      cameraPosition.y - groundUniform.x <= 30 && splashes.count > 0;
  }

  return {
    update,
    get intensity() {
      return intensity;
    }
  };
}
