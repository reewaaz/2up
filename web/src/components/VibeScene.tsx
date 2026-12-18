import { useEffect, useRef } from 'react';
import * as THREE from 'three';

interface ShapeSpec {
  geometry: () => THREE.BufferGeometry;
  color: number;
  ax: number;
  ay: number;
  scale: number;
  z: number;
  floatAmp: number;
  floatSpeed: number;
  phase: number;
  rotSpeed: [number, number, number];
  baseRot: [number, number, number];
}

const SHAPES: ShapeSpec[] = [
  {
    geometry: () => new THREE.TorusGeometry(0.62, 0.25, 36, 96),
    color: 0xff4d3d,
    ax: -0.86,
    ay: 0.8,
    scale: 1.05,
    z: 0,
    floatAmp: 0.16,
    floatSpeed: 0.7,
    phase: 0.2,
    rotSpeed: [0.18, 0.22, 0.05],
    baseRot: [0.5, 0.2, -0.35],
  },
  {
    geometry: () => new THREE.SphereGeometry(0.6, 48, 48),
    color: 0x18c9ff,
    ax: 0.87,
    ay: 0.62,
    scale: 0.92,
    z: -0.6,
    floatAmp: 0.2,
    floatSpeed: 0.55,
    phase: 1.7,
    rotSpeed: [0.05, 0.15, 0.02],
    baseRot: [0, 0, 0],
  },
  {
    geometry: () => new THREE.CapsuleGeometry(0.34, 0.66, 16, 32),
    color: 0xc8ff3d,
    ax: 0.93,
    ay: -0.02,
    scale: 0.95,
    z: -0.2,
    floatAmp: 0.14,
    floatSpeed: 0.6,
    phase: 3.1,
    rotSpeed: [0.1, 0.25, 0.12],
    baseRot: [0.3, 0, -0.7],
  },
  {
    geometry: () => new THREE.IcosahedronGeometry(0.62, 0),
    color: 0x7c4dff,
    ax: -0.86,
    ay: -0.44,
    scale: 0.88,
    z: -0.4,
    floatAmp: 0.18,
    floatSpeed: 0.5,
    phase: 4.2,
    rotSpeed: [0.22, 0.18, 0.08],
    baseRot: [0.4, 0.6, 0],
  },
  {
    geometry: () => new THREE.TorusKnotGeometry(0.46, 0.17, 140, 24),
    color: 0xff8a1f,
    ax: 0.76,
    ay: -0.82,
    scale: 0.95,
    z: -0.8,
    floatAmp: 0.15,
    floatSpeed: 0.45,
    phase: 5.0,
    rotSpeed: [0.16, 0.2, 0.06],
    baseRot: [0.2, 0.4, 0.3],
  },
  {
    geometry: () => new THREE.SphereGeometry(0.36, 40, 40),
    color: 0xff3ea5,
    ax: -0.97,
    ay: 0.28,
    scale: 0.9,
    z: 0.3,
    floatAmp: 0.24,
    floatSpeed: 0.8,
    phase: 2.4,
    rotSpeed: [0, 0, 0],
    baseRot: [0, 0, 0],
  },
  {
    geometry: () => new THREE.TorusGeometry(0.34, 0.15, 28, 64),
    color: 0xffe14d,
    ax: 0.42,
    ay: 0.97,
    scale: 0.8,
    z: 0.2,
    floatAmp: 0.2,
    floatSpeed: 0.75,
    phase: 0.9,
    rotSpeed: [0.2, 0.3, 0.1],
    baseRot: [0.9, 0.3, 0.2],
  },
];

/**
 * Fixed, full-screen Three.js backdrop of glossy floating shapes.
 * Sits between the CSS color blobs (z 0) and the app UI (z 10).
 * Pauses when the tab is hidden and stays out of the way for reduced-motion users.
 */
export function VibeScene() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.domElement.style.display = 'block';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
    camera.position.set(0, 0, 10);

    scene.add(new THREE.AmbientLight(0xffffff, 1.25));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
    keyLight.position.set(4, 6, 8);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xffe8cf, 1.0);
    fillLight.position.set(-5, -3, 5);
    scene.add(fillLight);
    const pinkLight = new THREE.PointLight(0xff3ea5, 55, 30, 2);
    pinkLight.position.set(-4, 3, 5);
    scene.add(pinkLight);
    const cyanLight = new THREE.PointLight(0x18c9ff, 55, 30, 2);
    cyanLight.position.set(4, -3, 5);
    scene.add(cyanLight);

    const group = new THREE.Group();
    scene.add(group);

    const items = SHAPES.map((spec) => {
      const geometry = spec.geometry();
      const material = new THREE.MeshPhysicalMaterial({
        color: spec.color,
        roughness: 0.22,
        metalness: 0.04,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        sheen: 0.35,
        sheenRoughness: 0.4,
        sheenColor: new THREE.Color(0xffffff),
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.rotation.set(spec.baseRot[0], spec.baseRot[1], spec.baseRot[2]);
      group.add(mesh);
      return { spec, mesh, geometry, material };
    });

    let vw = Math.max(1, window.innerWidth);
    let vh = Math.max(1, window.innerHeight);
    const resize = () => {
      vw = Math.max(1, window.innerWidth);
      vh = Math.max(1, window.innerHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(vw, vh, false);
      camera.aspect = vw / vh;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener('resize', resize);

    let targetX = 0;
    let targetY = 0;
    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      targetX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      targetY = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let burstStart = -1;
    const onBurst = () => {
      burstStart = performance.now();
    };
    window.addEventListener('2up:burst', onBurst);

    const start = performance.now();
    let last = start;
    let raf = 0;
    let running = true;

    const frame = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = (now - start) / 1000;
      const k = Math.min(1, dt * 3.2);
      pointerX += (targetX - pointerX) * k;
      pointerY += (targetY - pointerY) * k;
      camera.position.set(pointerX * 0.42, -pointerY * 0.32, 10);
      camera.lookAt(0, 0, 0);

      let burst = 0;
      if (burstStart >= 0) {
        const bt = (now - burstStart) / 1150;
        if (bt >= 1) burstStart = -1;
        else burst = Math.sin(Math.PI * bt) * (1 - bt * 0.25);
      }

      const aspect = vw / vh;
      const halfH = Math.tan((camera.fov * Math.PI) / 360) * 10;
      const halfW = Math.min(halfH * aspect, 6.8);
      const narrow = aspect < 0.82 ? 1.14 : 1;
      const scaleMul = aspect < 0.82 ? 0.84 : 1;

      for (const { spec, mesh } of items) {
        const dirX = spec.ax;
        const dirY = spec.ay * 1.15;
        const len = Math.hypot(dirX, dirY) || 1;
        const fx = Math.cos(t * spec.floatSpeed + spec.phase) * spec.floatAmp * 0.7;
        const fy = Math.sin(t * spec.floatSpeed * 1.15 + spec.phase) * spec.floatAmp;
        mesh.position.set(
          spec.ax * halfW * narrow + fx + (dirX / len) * burst * 0.95,
          spec.ay * halfH + fy + (dirY / len) * burst * 0.95,
          spec.z,
        );
        mesh.rotation.x = spec.baseRot[0] + t * spec.rotSpeed[0] + burst * 2.4;
        mesh.rotation.y = spec.baseRot[1] + t * spec.rotSpeed[1] + burst * 2.8;
        mesh.rotation.z = spec.baseRot[2] + t * spec.rotSpeed[2] + burst * 0.9;
        mesh.scale.setScalar(spec.scale * scaleMul * (1 + burst * 0.22));
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    raf = requestAnimationFrame(frame);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('2up:burst', onBurst);
      document.removeEventListener('visibilitychange', onVisibility);
      for (const { geometry, material } of items) {
        geometry.dispose();
        material.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div className="vibe-scene" ref={mountRef} aria-hidden="true" />;
}
