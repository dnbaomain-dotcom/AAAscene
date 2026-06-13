import './style.css';
import * as THREE from 'three';
import vertexShader from './shaders/desert.vert';
import fragmentShader from './shaders/desert.frag';
import skyVertexShader from './shaders/sky.vert';
import skyFragmentShader from './shaders/sky.frag';
import dustVertexShader from './shaders/dust.vert';
import dustFragmentShader from './shaders/dust.frag';

class Application {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock: THREE.Clock;
  private material!: THREE.RawShaderMaterial;
  private mesh!: THREE.Mesh;
  private raycaster = new THREE.Raycaster();
  private mousePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  
  // Přidáno pro Parallax
  private cursor = { x: 0, y: 0 };

  constructor() {
    this.canvas = document.querySelector('.webgl') as HTMLCanvasElement;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#040508'); 
    this.clock = new THREE.Clock();

    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1000);
    this.camera.position.set(0, 5, 10);
    this.camera.lookAt(0, 2, 0);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance"
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.initScene();
    this.addListeners();
    this.tick();
  }

  private initScene() {
    // 1. NEJDŘÍV VYTVOŘIT TERÉN A MATERIÁL
    const geometry = new THREE.PlaneGeometry(200, 200, 512, 512);
    geometry.rotateX(-Math.PI * 0.5);

    const pixelRatio = Math.min(window.devicePixelRatio, 2);

    this.material = new THREE.RawShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        // TADY JE TA ZMĚNA: Násobíme fyzickým poměrem pixelů
        uResolution: { value: new THREE.Vector2(window.innerWidth * pixelRatio, window.innerHeight * pixelRatio) },
        uCameraPosition: { value: this.camera.position },
        uMouseWorld: { value: new THREE.Vector3(0, -1000, 0) }
      },
      glslVersion: THREE.GLSL3
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.scene.add(this.mesh);

    // 2. POTOM SKY DOME
    const skyGeo = new THREE.SphereGeometry(300, 32, 32);
    const skyMat = new THREE.RawShaderMaterial({
      vertexShader: skyVertexShader,
      fragmentShader: skyFragmentShader,
      uniforms: this.material.uniforms, 
      side: THREE.BackSide, 
      glslVersion: THREE.GLSL3
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(skyMesh);

    // 3. AŽ NAKONEC ČÁSTICE (můžou si vzít this.material.uniforms.uTime, protože už existuje)
    const particleCount = 4000;
    const particleGeometry = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    const particleSizes = new Float32Array(particleCount);
    const particleTypes = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
        particlePositions[i * 3] = (Math.random() - 0.5) * 100;
        particlePositions[i * 3 + 1] = (Math.random() - 0.2) * 30;
        particlePositions[i * 3 + 2] = (Math.random() - 0.5) * 100;
        particleSizes[i] = Math.random() * 2.0 + 0.5;
        particleTypes[i] = Math.random() > 0.95 ? 1.0 : 0.0;
    }

    particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
    particleGeometry.setAttribute('aSize', new THREE.BufferAttribute(particleSizes, 1));
    particleGeometry.setAttribute('aType', new THREE.BufferAttribute(particleTypes, 1));

    const particleMaterial = new THREE.RawShaderMaterial({
        vertexShader: dustVertexShader,
        fragmentShader: dustFragmentShader,
        uniforms: {
            uTime: this.material.uniforms.uTime 
        },
        transparent: true,
        depthWrite: false, 
        blending: THREE.AdditiveBlending, 
        glslVersion: THREE.GLSL3
    });

    const particles = new THREE.Points(particleGeometry, particleMaterial);
    this.scene.add(particles);
  }

  private addListeners() {
   window.addEventListener('resize', () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      const pixelRatio = Math.min(window.devicePixelRatio, 2);

      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();

      this.renderer.setSize(width, height);
      this.renderer.setPixelRatio(pixelRatio);
      
      // TADY JE ZMĚNA: Aktualizace s pixel ratiem
      this.material.uniforms.uResolution.value.set(width * pixelRatio, height * pixelRatio);
    });

    window.addEventListener('mousemove', (event) => {
      this.cursor.x = (event.clientX / window.innerWidth) * 2 - 1;
      this.cursor.y = -(event.clientY / window.innerHeight) * 2 + 1;

      // NOVÉ: Vystřelení paprsku a nalezení 3D bodu pod myší
      this.raycaster.setFromCamera(new THREE.Vector2(this.cursor.x, this.cursor.y), this.camera);
      const intersect = this.raycaster.ray.intersectPlane(this.mousePlane, this.material.uniforms.uMouseWorld.value);
      
      // Pokud myš míří mimo plošinu (do nebe), schováme interakci hluboko pod zem
      if (!intersect) {
          this.material.uniforms.uMouseWorld.value.set(0, -1000, 0);
      }
    });
  }

  private tick = () => {
    const elapsedTime = this.clock.getElapsedTime();

    // PŘIDÁNO: Plynulý pohyb kamery (LERP)
    const targetX = this.cursor.x * 3.0; // Rozsah pohybu doleva/doprava
    const targetY = 5.0 + this.cursor.y * 1.5; // Zvýšení a snížení kamery
    
    // Aktuální pozice se plynule přibližuje k cílové pozici (to tvoří tu filmovou setrvačnost)
    this.camera.position.x += (targetX - this.camera.position.x) * 0.02;
    this.camera.position.y += (targetY - this.camera.position.y) * 0.02;
    this.camera.lookAt(0, 2, 0); // Kamera stále míří na střed scény

    this.material.uniforms.uTime.value = elapsedTime;
    this.material.uniforms.uCameraPosition.value.copy(this.camera.position);

    this.renderer.render(this.scene, this.camera);
    window.requestAnimationFrame(this.tick);
  };
}

new Application();