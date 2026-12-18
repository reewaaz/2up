import { memo, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface TapOrbProps {
  /** Increments on every local tap — each bump squashes the orb. */
  pulse: number;
  /** -1 (P2 leading) .. 0 (even) .. 1 (P1 leading). */
  lean: number;
}

/**
 * Glossy 3D sphere for Tap Battle. Rendered with plain three.js so the
 * React tree can re-render at 20 Hz for tap counts without touching the scene.
 */
export const TapOrb = memo(function TapOrb({ pulse, lean }: TapOrbProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const leanRef = useRef(lean);
  leanRef.current = lean;
  const pulseRef = useRef(0);
  const lastPulseProp = useRef(pulse);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (pulse === lastPulseProp.current) return;
    lastPulseProp.current = pulse;
    pulseRef.current = Math.min(1.3, pulseRef.current + 1);
  }, [pulse]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.style.display = 'block';
    wrap.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    camera.position.set(0, 0, 7.4);

    scene.add(new THREE.AmbientLight(0xffffff, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 2.7);
    key.position.set(3, 4, 6);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xfff1dd, 0.9);
    fill.position.set(-4, -2, 3);
    scene.add(fill);
    const warm = new THREE.PointLight(0xff8a1f, 40, 24, 2);
    warm.position.set(-3, 2, 4);
    scene.add(warm);
    const cool = new THREE.PointLight(0x18c9ff, 40, 24, 2);
    cool.position.set(3, -2, 4);
    scene.add(cool);

    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x7c4dff,
      roughness: 0.16,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      sheen: 0.3,
      sheenColor: new THREE.Color(0xffffff),
    });
    const sphereGeo = new THREE.SphereGeometry(1.36, 64, 64);
    const sphere = new THREE.Mesh(sphereGeo, mat);

    const ringGeo = new THREE.TorusGeometry(1.78, 0.09, 24, 100);
    const ringMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff4e6,
      roughness: 0.28,
      metalness: 0.05,
      clearcoat: 0.9,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.set(1.12, 0.18, 0);

    const group = new THREE.Group();
    group.add(ring, sphere);
    scene.add(group);

    const satGeo1 = new THREE.SphereGeometry(0.15, 24, 24);
    const satMat1 = new THREE.MeshPhysicalMaterial({ color: 0xffe14d, roughness: 0.22, clearcoat: 1 });
    const sat1 = new THREE.Mesh(satGeo1, satMat1);
    const satGeo2 = new THREE.TorusGeometry(0.15, 0.06, 16, 40);
    const satMat2 = new THREE.MeshPhysicalMaterial({ color: 0xc8ff3d, roughness: 0.22, clearcoat: 1 });
    const sat2 = new THREE.Mesh(satGeo2, satMat2);
    group.add(sat1, sat2);

    const MID = new THREE.Color(0x7c4dff);
    const CORAL = new THREE.Color(0xff4d3d);
    const CYAN = new THREE.Color(0x18c9ff);
    const target = new THREE.Color();

    const resize = () => {
      const w = Math.max(1, wrap.clientWidth);
      const h = Math.max(1, wrap.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let raf = 0;
    let last = performance.now();
    let t = 0;
    let running = true;

    const frame = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;

      pulseRef.current *= Math.exp(-dt * 8.5);
      if (pulseRef.current < 0.002) pulseRef.current = 0;
      const p = Math.min(1.15, pulseRef.current);
      const l = Math.max(-1, Math.min(1, leanRef.current));

      const wobble = Math.sin(t * 1.8) * 0.025;
      sphere.scale.set(1 + 0.2 * p, 1 - 0.29 * p + wobble, 1 + 0.2 * p);
      group.position.y = Math.sin(t * 1.7) * 0.08 - 0.05 * p;
      group.rotation.z = -l * 0.3 + p * 0.06 * Math.sin(t * 24);
      group.rotation.y = Math.sin(t * 0.65) * 0.3 + l * 0.18;
      ring.rotation.z = t * 0.3;

      sat1.position.set(Math.cos(t * 1.25) * 1.86, Math.sin(t * 1.25) * 0.62, 0.3);
      sat2.position.set(Math.cos(t * 1.25 + Math.PI) * 1.86, Math.sin(t * 1.25 + Math.PI) * 0.62, 0.2);
      sat2.rotation.x += dt * 1.4;
      sat2.rotation.y += dt * 1.1;

      if (l >= 0) target.copy(MID).lerp(CORAL, l);
      else target.copy(MID).lerp(CYAN, -l);
      mat.color.lerp(target, 1 - Math.exp(-dt * 7));

      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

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

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      scene.remove(group);
      [sphereGeo, ringGeo, satGeo1, satGeo2].forEach((g) => g.dispose());
      [mat, ringMat, satMat1, satMat2].forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentElement === wrap) wrap.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="tap-orb" ref={wrapRef} aria-hidden="true">
      {failed && <div className="tap-orb-fallback" />}
    </div>
  );
});
