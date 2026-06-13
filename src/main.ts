import './style.css';
import * as THREE from 'three';
import vertexShader from './shaders/desert.vert?raw';
import fragmentShader from './shaders/desert.frag?raw';
import skyVertShader from './shaders/sky.vert?raw';
import skyFragShader from './shaders/sky.frag?raw';

// ============================================================
// TYPY & INTERFACES
// ============================================================

interface TerrainUniforms {
  uTime: THREE.IUniform<number>;
  uResolution: THREE.IUniform<THREE.Vector2>;
  uCameraPosition: THREE.IUniform<THREE.Vector3>;
  uTerrainOffset: THREE.IUniform<THREE.Vector2>;
  uSunDirection: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Vector3>;
  uSunIntensity: THREE.IUniform<number>;
}

interface MouseState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
}

// ============================================================
// GRAIN EFEKT – filmový šum na 2D canvas
// ============================================================

class FilmGrain {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private animId: number = 0;

  constructor() {
    this.canvas = document.getElementById('grain-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.resize();
    this.animate();
  }

  private resize(): void {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  private generate(): void {
    const { width, height } = this.canvas;
    const imageData = this.ctx.createImageData(width, height);
    const data = imageData.data;

    for (let i = 0; i < data.length; i += 4) {
      const noise = Math.random() * 255;
      data[i] = noise;
      data[i + 1] = noise;
      data[i + 2] = noise;
      data[i + 3] = 255;
    }

    this.ctx.putImageData(imageData, 0, 0);
  }

  private animate = (): void => {
    this.generate();
    // Grain se obnovuje ~15fps pro autentický filmový efekt
    this.animId = window.setTimeout(() => {
      requestAnimationFrame(this.animate);
    }, 66);
  };

  onResize(): void {
    this.resize();
  }

  destroy(): void {
    clearTimeout(this.animId);
  }
}

// ============================================================
// SCRAMBLE TEXT EFEKT
// ============================================================

class ScrambleText {
  private element: HTMLElement;
  private originalText: string;
  private chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:./\\|_-';
  private interval: number = 0;

  constructor(elementId: string) {
    this.element = document.getElementById(elementId) as HTMLElement;
    this.originalText = this.element.textContent ?? '';
  }

  scramble(duration: number = 2000): void {
    const startTime = Date.now();
    const totalChars = this.originalText.length;

    this.interval = window.setInterval(() => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / duration, 1.0);
      const revealedCount = Math.floor(progress * totalChars);

      let result = '';
      for (let i = 0; i < totalChars; i++) {
        if (i < revealedCount) {
          result += this.originalText[i];
        } else {
          result += this.chars[Math.floor(Math.random() * this.chars.length)];
        }
      }

      this.element.textContent = result;

      if (progress >= 1.0) {
        clearInterval(this.interval);
        this.element.textContent = this.originalText;
      }
    }, 50);
  }
}

// ============================================================
// HLAVNÍ APLIKACE
// ============================================================

class VolcanicDesertApp {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock: THREE.Clock;
  private material!: THREE.RawShaderMaterial;
  private mesh!: THREE.Mesh;
  private skyMaterial!: THREE.RawShaderMaterial;
  private uniforms!: TerrainUniforms;
  private grain: FilmGrain;
  private scramble: ScrambleText;

  // Pohyb kamery
  private mouse: MouseState = { x: 0, y: 0, targetX: 0, targetY: 0 };
  private cameraBasePos = new THREE.Vector3(0, 6, 14);
  private terrainOffset = new THREE.Vector2(0, 0);
  private autoMoveSpeed = 0.008; // Automatický pohyb kupředu (treadmill)

  // Sluneční cyklus
  private sunAngle = -0.3; // Západ slunce (-0.3 rad = nízko u horizontu)
  private sunDirection = new THREE.Vector3();

  // UI animace
  private statUpdateTimer = 0;
  private fakeCoords = { lat: 23.4, lon: 104.7, alt: 1247 };

  constructor() {
    this.canvas = document.querySelector('.webgl') as HTMLCanvasElement;
    this.scene = new THREE.Scene();
    this.clock = new THREE.Clock();

    const width = window.innerWidth;
    const height = window.innerHeight;

    // === KAMERA ===
    this.camera = new THREE.PerspectiveCamera(65, width / height, 0.1, 500);
    this.camera.position.copy(this.cameraBasePos);
    this.camera.lookAt(0, 1.5, 0);

    // === RENDERER s maximálním výkonem ===
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // Tonemapping děláme ručně

    // === UI KOMPONENTY ===
    this.grain = new FilmGrain();
    this.scramble = new ScrambleText('scramble-text');

    this.initScene();
    this.initSun();
    this.addListeners();

    // Spustíme scramble efekt po načtení
    window.setTimeout(() => {
      this.scramble.scramble(2500);
    }, 800);

    this.tick();
  }

  // ============================================================
  // INICIALIZACE SCÉNY
  // ============================================================

  private initScene(): void {
    // Hustá plošina pro jemné detaily terénu
    // 512x512 segmentů = přibližně 260K trojúhelníků (GPU to zvládne)
    const geometry = new THREE.PlaneGeometry(60, 60, 400, 400);
    geometry.rotateX(-Math.PI * 0.5);

    // Výpočet slunečního vektoru
    this.computeSunDirection();

    // Uniformy
    this.uniforms = {
      uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
      uCameraPosition: { value: this.camera.position.clone() },
      uTerrainOffset: { value: new THREE.Vector2(0, 0) },
      uSunDirection: { value: this.sunDirection.clone() },
      uSunColor: { value: new THREE.Vector3(1.0, 0.6, 0.2) }, // Západ – oranžové slunce
      uSunIntensity: { value: 3.5 },
    };

    this.material = new THREE.RawShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: this.uniforms as unknown as { [key: string]: THREE.IUniform },
      glslVersion: THREE.GLSL3,
      side: THREE.FrontSide,
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.scene.add(this.mesh);

    // === SKYBOX ===
    const skyGeometry = new THREE.SphereGeometry(300, 32, 32);
    this.skyMaterial = new THREE.RawShaderMaterial({
      vertexShader: skyVertShader,
      fragmentShader: skyFragShader,
      uniforms: {
        uTime: this.uniforms.uTime,
        uSunDirection: this.uniforms.uSunDirection,
        uSunColor: this.uniforms.uSunColor,
        uSunIntensity: this.uniforms.uSunIntensity,
        uResolution: this.uniforms.uResolution,
      },
      glslVersion: THREE.GLSL3,
      side: THREE.BackSide, // Renderujeme z vnitřku sphere
      depthWrite: false,    // Sky nepíše do depth bufferu
    });
    const skyMesh = new THREE.Mesh(skyGeometry, this.skyMaterial);
    this.scene.add(skyMesh);
  }

  private initSun(): void {
    this.computeSunDirection();
    this.updateSunColor();
  }

  // ============================================================
  // SLUNCE & ATMOSFÉRA
  // ============================================================

  private computeSunDirection(): void {
    // Slunce obíhá po kružnici (horizontální pohyb + výška)
    this.sunDirection.set(
      Math.cos(this.sunAngle) * 0.6,
      Math.sin(this.sunAngle) + 0.3,
      Math.sin(this.sunAngle * 0.5) * 0.4
    ).normalize();
  }

  private updateSunColor(): void {
    // Barva slunce závisí na výšce (západ = oranžovo-červená, nadhlavník = žluto-bílá)
    const elevation = this.sunDirection.y;
    const sunG = THREE.MathUtils.lerp(0.3, 0.85, Math.max(elevation, 0));
    const sunB = THREE.MathUtils.lerp(0.05, 0.7, Math.max(elevation, 0));
    this.uniforms.uSunColor.value.set(1.0, sunG, sunB);

    // Intenzita – západ je dramatičtější
    this.uniforms.uSunIntensity.value = THREE.MathUtils.lerp(5.0, 2.5, Math.max(elevation, 0));
  }

  // ============================================================
  // EVENT LISTENERY
  // ============================================================

  private addListeners(): void {
    // Resize
    window.addEventListener('resize', this.onResize);

    // Pohyb myši – jemná paralaxní kamera
    window.addEventListener('mousemove', this.onMouseMove);

    // Touch support
    window.addEventListener('touchmove', this.onTouchMove, { passive: true });

    // Scroll – mění výšku kamery
    window.addEventListener('wheel', this.onWheel, { passive: true });
  }

  private onResize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.uniforms.uResolution.value.set(width, height);
    this.grain.onResize();
  };

  private onMouseMove = (e: MouseEvent): void => {
    this.mouse.targetX = (e.clientX / window.innerWidth - 0.5) * 2;
    this.mouse.targetY = (e.clientY / window.innerHeight - 0.5) * 2;
  };

  private onTouchMove = (e: TouchEvent): void => {
    const touch = e.touches[0];
    this.mouse.targetX = (touch.clientX / window.innerWidth - 0.5) * 2;
    this.mouse.targetY = (touch.clientY / window.innerHeight - 0.5) * 2;
  };

  private onWheel = (e: WheelEvent): void => {
    this.cameraBasePos.y = THREE.MathUtils.clamp(
      this.cameraBasePos.y + e.deltaY * 0.01,
      2.0,
      20.0
    );
  };

  // ============================================================
  // UI STATS AKTUALIZACE
  // ============================================================

  private updateStats(delta: number): void {
    this.statUpdateTimer += delta;
    if (this.statUpdateTimer < 0.2) return; // Update 5x za sekundu
    this.statUpdateTimer = 0;

    // Simulovaný pohyb koordinátů
    this.fakeCoords.lat += (Math.random() - 0.5) * 0.002;
    this.fakeCoords.lon += this.autoMoveSpeed * 0.1;
    this.fakeCoords.alt = 1247 + Math.sin(this.clock.getElapsedTime() * 0.3) * 15;

    const latEl = document.getElementById('stat-lat');
    const lonEl = document.getElementById('stat-lon');
    const altEl = document.getElementById('stat-alt');

    if (latEl) latEl.textContent = `${this.fakeCoords.lat.toFixed(4)}° N`;
    if (lonEl) lonEl.textContent = `${this.fakeCoords.lon.toFixed(4)}° E`;
    if (altEl) altEl.textContent = `${Math.round(this.fakeCoords.alt)} m`;
  }

  // ============================================================
  // HLAVNÍ RENDER SMYČKA
  // ============================================================

  private tick = (): void => {
    const delta = this.clock.getDelta();
    const elapsed = this.clock.getElapsedTime();

    // === SMOOTH MOUSE INTERPOLACE ===
    this.mouse.x += (this.mouse.targetX - this.mouse.x) * 0.05;
    this.mouse.y += (this.mouse.targetY - this.mouse.y) * 0.05;

    // === KAMERA ANIMACE ===
    // Paralaxní posun podle myši
    const camOffsetX = this.mouse.x * 1.5;
    const camOffsetY = this.mouse.y * -0.8;

    this.camera.position.set(
      this.cameraBasePos.x + camOffsetX,
      this.cameraBasePos.y + camOffsetY,
      this.cameraBasePos.z
    );
    this.camera.lookAt(camOffsetX * 0.3, 1.5 + camOffsetY * 0.3, -2);

    // === TREADMILL – automatický pohyb terénu ===
    this.terrainOffset.y += this.autoMoveSpeed * delta * 60;

    // === POMALÝ SLUNCE POHYB ===
    this.sunAngle += delta * 0.01; // Velmi pomalý cyklus
    this.computeSunDirection();
    this.updateSunColor();

    // === UPDATE UNIFORMŮ ===
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uCameraPosition.value.copy(this.camera.position);
    this.uniforms.uTerrainOffset.value.copy(this.terrainOffset);
    this.uniforms.uSunDirection.value.copy(this.sunDirection);

    // === UI STATS ===
    this.updateStats(delta);

    // === RENDER ===
    this.renderer.render(this.scene, this.camera);

    requestAnimationFrame(this.tick);
  };
}

// ============================================================
// SPUŠTĚNÍ APLIKACE
// ============================================================

// Ujistíme se, že DOM je připraven
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => new VolcanicDesertApp());
} else {
  new VolcanicDesertApp();
}
