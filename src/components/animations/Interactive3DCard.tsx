import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import QRCode from 'qrcode';
import { RotateCw, RotateCcw, Wifi, CheckCircle2, Smartphone } from 'lucide-react';
import { useReducedMotionPreference } from '../../animations/accessibility';
import { clampCardTilt, INITIAL_CARD_3D_POSE } from '../../animations/card3DAnimations';

export interface Interactive3DCardProps {
  fullName: string;
  businessName: string;
  jobTitle: string;
  email: string;
  phone: string;
  location: string;
  slug: string;
  accentColor?: string;
  compact?: boolean;
  onSimulateTapComplete?: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createFrontTexture(
  props: Interactive3DCardProps,
  maxAniso: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 800;
  const ctx = canvas.getContext('2d')!;
  const accent = props.accentColor || '#4F46E5';

  // Deep brushed titanium-obsidian base gradient
  const grad = ctx.createLinearGradient(0, 0, 1280, 800);
  grad.addColorStop(0, '#0B0B0E');
  grad.addColorStop(0.45, '#17171D');
  grad.addColorStop(0.75, '#101014');
  grad.addColorStop(1, '#09090B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 800);

  // Subtle ambient orange spotlight top-right
  const glow = ctx.createRadialGradient(1080, 120, 20, 1080, 120, 520);
  glow.addColorStop(0, 'rgba(79, 70, 229, 0.22)');
  glow.addColorStop(0.55, 'rgba(79, 70, 229, 0.05)');
  glow.addColorStop(1, 'rgba(79, 70, 229, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1280, 800);

  // Fine brushed metallic micro-lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 800; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1280, y);
    ctx.stroke();
  }

  // Diagonal architectural light beam
  const beam = ctx.createLinearGradient(200, 0, 900, 800);
  beam.addColorStop(0, 'rgba(255,255,255,0)');
  beam.addColorStop(0.5, 'rgba(255,255,255,0.035)');
  beam.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(320, 0);
  ctx.lineTo(640, 0);
  ctx.lineTo(960, 800);
  ctx.lineTo(640, 800);
  ctx.closePath();
  ctx.fill();

  // Inner metallic perimeter frame
  drawRoundedRect(ctx, 26, 26, 1228, 748, 38);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top anodized accent inlay inside the perimeter
  drawRoundedRect(ctx, 64, 54, 108, 7, 3.5);
  ctx.fillStyle = accent;
  ctx.fill();

  // Brand emblem + Wordmark top-left
  drawRoundedRect(ctx, 64, 84, 54, 54, 14);
  ctx.fillStyle = '#18181D';
  ctx.fill();
  ctx.strokeStyle = 'rgba(79, 70, 229, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Vector N + signal inside emblem
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(78, 123);
  ctx.lineTo(78, 99);
  ctx.lineTo(93, 119);
  ctx.lineTo(93, 99);
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.beginPath();
  ctx.arc(98, 111, 10, -Math.PI * 0.35, Math.PI * 0.35);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('NESORX', 136, 116);

  ctx.fillStyle = accent;
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText('METAL NFC EDITION', 136, 140);

  // NFC Contactless Waves top-right
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(1152, 112, 16 + i * 16, -Math.PI * 0.36, Math.PI * 0.36);
    ctx.stroke();
  }
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('TAP · SCAN · SAVE', 1216, 186);
  ctx.textAlign = 'left';

  // Engraved metallic EMV/NFC Smart Chip (left mid-upper, aligned cleanly)
  const chipX = 72;
  const chipY = 236;
  const chipW = 128;
  const chipH = 96;
  const chipGrad = ctx.createLinearGradient(chipX, chipY, chipX + chipW, chipY + chipH);
  chipGrad.addColorStop(0, '#F3D47C');
  chipGrad.addColorStop(0.5, '#D4AF37');
  chipGrad.addColorStop(1, '#9E7D20');
  drawRoundedRect(ctx, chipX, chipY, chipW, chipH, 16);
  ctx.fillStyle = chipGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Contact pad lines on chip
  ctx.strokeStyle = 'rgba(40, 28, 4, 0.45)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(chipX + 42, chipY);
  ctx.lineTo(chipX + 42, chipY + chipH);
  ctx.moveTo(chipX + 86, chipY);
  ctx.lineTo(chipX + 86, chipY + chipH);
  ctx.moveTo(chipX, chipY + 32);
  ctx.lineTo(chipX + chipW, chipY + 32);
  ctx.moveTo(chipX, chipY + 64);
  ctx.lineTo(chipX + chipW, chipY + 64);
  ctx.stroke();

  // Identity Title & Role
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 50px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(props.fullName.slice(0, 34), 64, 466);

  ctx.fillStyle = '#D4D4D8';
  ctx.font = '500 27px "DM Sans", system-ui, sans-serif';
  ctx.fillText(`${props.jobTitle} · ${props.businessName}`.slice(0, 52), 64, 514);

  // Subtle horizontal divider
  const lineGrad = ctx.createLinearGradient(64, 588, 1216, 588);
  lineGrad.addColorStop(0, accent);
  lineGrad.addColorStop(0.25, 'rgba(255,255,255,0.18)');
  lineGrad.addColorStop(1, 'rgba(255,255,255,0.04)');
  ctx.fillStyle = lineGrad;
  ctx.fillRect(64, 588, 1152, 2);

  // Footer Identity Strip
  ctx.fillStyle = accent;
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(`nesorx.ai/card/${props.slug}`, 64, 650);

  ctx.fillStyle = '#E4E4E7';
  ctx.font = '500 23px "DM Sans", system-ui, sans-serif';
  ctx.fillText(props.email, 64, 696);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 23px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(props.phone, 1216, 650);
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText(props.location.slice(0, 38), 1216, 696);
  ctx.textAlign = 'left';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function createBackTexture(
  props: Interactive3DCardProps,
  maxAniso: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 800;
  const ctx = canvas.getContext('2d')!;
  const accent = props.accentColor || '#4F46E5';

  const grad = ctx.createLinearGradient(0, 0, 1280, 800);
  grad.addColorStop(0, '#09090B');
  grad.addColorStop(0.5, '#131318');
  grad.addColorStop(1, '#0C0C0F');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 800);

  // Subtle top magnetic/anodized stripe
  ctx.fillStyle = '#18181F';
  ctx.fillRect(0, 68, 1280, 72);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 140, 1280, 3);

  // Inner metallic perimeter frame
  drawRoundedRect(ctx, 26, 26, 1228, 748, 38);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left Info Column
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 42px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(props.businessName, 72, 246);

  ctx.fillStyle = accent;
  ctx.font = '600 21px "JetBrains Mono", monospace';
  ctx.fillText('SCAN QR CODE OR TAP NFC', 72, 296);

  ctx.fillStyle = '#E4E4E7';
  ctx.font = '500 26px "DM Sans", system-ui, sans-serif';
  ctx.fillText(`WhatsApp: ${props.phone}`, 72, 412);
  ctx.fillText(`Email: ${props.email}`, 72, 466);
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '400 24px "DM Sans", system-ui, sans-serif';
  ctx.fillText(props.location.slice(0, 44), 72, 520);

  ctx.fillStyle = '#71717A';
  ctx.font = '600 21px "JetBrains Mono", monospace';
  ctx.fillText(`https://nesorx.ai/card/${props.slug}`, 72, 684);

  // Right Rounded QR Container
  drawRoundedRect(ctx, 824, 210, 376, 376, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.stroke();

  try {
    const qr = QRCode.create(`https://nesorx.ai/card/${props.slug}`, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const cell = 324 / count;
    ctx.fillStyle = '#0C0C0D';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.modules.get(r, c)) {
          ctx.fillRect(850 + c * cell, 236 + r * cell, Math.ceil(cell), Math.ceil(cell));
        }
      }
    }
  } catch {
    ctx.fillStyle = '#0C0C0D';
    ctx.fillRect(880, 260, 260, 260);
  }

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('NESORX VERIFIED IDENTITY', 1012, 636);
  ctx.textAlign = 'left';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

export function Interactive3DCard(props: Interactive3DCardProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotionPreference();
  const [flipped, setFlipped] = useState(false);
  const [nfcSimulating, setNfcSimulating] = useState(false);
  const [nfcConnected, setNfcConnected] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const targetPoseRef = useRef({
    rotX: INITIAL_CARD_3D_POSE.rotateX,
    rotY: INITIAL_CARD_3D_POSE.rotateY,
    flipAngle: 0,
    nfcPulse: 0,
  });

  const dragRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    baseRotX: INITIAL_CARD_3D_POSE.rotateX,
    baseRotY: INITIAL_CARD_3D_POSE.rotateY,
  });

  const requestRenderRef = useRef<() => void>(() => {});
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    targetPoseRef.current.flipAngle = flipped ? Math.PI : 0;
    requestRenderRef.current();
  }, [flipped]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = container.clientWidth || 540;
    const height = container.clientHeight || 380;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0, 0.12, 6.1);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // 3-Point Studio Lighting Rig
    const keyLight = new THREE.DirectionalLight(0xfff4e8, 2.4);
    keyLight.position.set(3.5, 4.5, 4.8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const hemiFill = new THREE.HemisphereLight(0xe0e7ff, 0x18181b, 0.95);
    scene.add(hemiFill);

    const rimLight = new THREE.DirectionalLight(0xff4d00, 1.5);
    rimLight.position.set(-4, -1.5, -3.5);
    scene.add(rimLight);

    // Composite Card Group
    const cardGroup = new THREE.Group();
    scene.add(cardGroup);

    const cardWidth = 3.45;
    const cardHeight = 2.15;
    const cardDepth = 0.055;
    const cornerRadius = 0.17;

    // 1. Chamfered Brushed Metal Core
    const bodyShape = createRoundedRectShape(cardWidth, cardHeight, cornerRadius);
    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: cardDepth,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.016,
      bevelSegments: 4,
      curveSegments: 20,
    });
    bodyGeo.center();
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x18181c,
      metalness: 0.88,
      roughness: 0.24,
      clearcoat: 0.9,
      clearcoatRoughness: 0.14,
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    cardGroup.add(bodyMesh);

    // 2. Anodized Orange Perimeter Bezel Edge (cleanly wraps outer beveled contour with zero z-fighting)
    const rimShape = createRoundedRectShape(cardWidth + 0.068, cardHeight + 0.068, cornerRadius + 0.032);
    const rimHole = createRoundedRectShape(cardWidth + 0.014, cardHeight + 0.014, cornerRadius + 0.007);
    rimShape.holes.push(rimHole);
    const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
      depth: cardDepth * 0.62,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
      curveSegments: 24,
    });
    rimGeo.center();
    const rimMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(propsRef.current.accentColor || '#4F46E5'),
      metalness: 0.78,
      roughness: 0.22,
      emissive: new THREE.Color(propsRef.current.accentColor || '#4F46E5'),
      emissiveIntensity: 0.16,
    });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    cardGroup.add(rimMesh);

    // 3. Rounded Face Decal Planes (clipped to rounded card shape)
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const faceShape = createRoundedRectShape(cardWidth - 0.04, cardHeight - 0.04, cornerRadius - 0.01);
    const faceGeo = new THREE.ShapeGeometry(faceShape, 20);
    // Normalize UVs on ShapeGeometry to [0, 1]
    const posAttr = faceGeo.attributes.position;
    const uvs = new Float32Array(posAttr.count * 2);
    const fw = cardWidth - 0.04;
    const fh = cardHeight - 0.04;
    for (let i = 0; i < posAttr.count; i++) {
      const px = posAttr.getX(i);
      const py = posAttr.getY(i);
      uvs[i * 2] = (px + fw / 2) / fw;
      uvs[i * 2 + 1] = (py + fh / 2) / fh;
    }
    faceGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    const frontTex = createFrontTexture(propsRef.current, maxAniso);
    const frontMat = new THREE.MeshStandardMaterial({
      map: frontTex,
      roughness: 0.32,
      metalness: 0.18,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const frontMesh = new THREE.Mesh(faceGeo, frontMat);
    frontMesh.position.z = cardDepth / 2 + 0.019;
    cardGroup.add(frontMesh);

    const backTex = createBackTexture(propsRef.current, maxAniso);
    const backMat = new THREE.MeshStandardMaterial({
      map: backTex,
      roughness: 0.32,
      metalness: 0.18,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const backMesh = new THREE.Mesh(faceGeo, backMat);
    backMesh.rotation.y = Math.PI;
    backMesh.position.z = -(cardDepth / 2 + 0.019);
    cardGroup.add(backMesh);

    // 4. NFC Wave Rings (hidden until NFC tap simulation)
    const ringGeo = new THREE.RingGeometry(0.55, 0.62, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff4d00,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const nfcRing = new THREE.Mesh(ringGeo, ringMat);
    nfcRing.position.z = 0.25;
    cardGroup.add(nfcRing);

    // 5. Soft Grounding Contact Shadow
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sCtx = shadowCanvas.getContext('2d')!;
    const rad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 122);
    rad.addColorStop(0, 'rgba(0,0,0,0.52)');
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    sCtx.fillStyle = rad;
    sCtx.fillRect(0, 0, 256, 256);
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowGeo = new THREE.PlaneGeometry(4.3, 1.5);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -1.42, 0);
    scene.add(shadowPlane);

    let currentRotX = INITIAL_CARD_3D_POSE.rotateX;
    let currentRotY = INITIAL_CARD_3D_POSE.rotateY;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();
    let destroyed = false;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 24);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (destroyed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 24);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (destroyed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (destroyed) return;
        renderDirty = false;
        const dt = Math.min(isSoftwareGl ? 0.1 : 0.05, (now - lastTime) / 1000);
        lastTime = now;

        const targetX = targetPoseRef.current.rotX;
        const targetY = targetPoseRef.current.rotY + targetPoseRef.current.flipAngle;
        const dampRate = reducedMotion ? 28 : isSoftwareGl ? 14 : 9;
        currentRotX = THREE.MathUtils.damp(currentRotX, targetX, dampRate, dt || 0.032);
        currentRotY = THREE.MathUtils.damp(currentRotY, targetY, dampRate, dt || 0.032);

        cardGroup.rotation.x = currentRotX;
        cardGroup.rotation.y = currentRotY;

        if (!reducedMotion && !dragRef.current.active && !isSoftwareGl) {
          cardGroup.position.y = Math.sin(now * 0.0018) * 0.04;
        }

        if (targetPoseRef.current.nfcPulse > 0) {
          targetPoseRef.current.nfcPulse = Math.max(0, targetPoseRef.current.nfcPulse - dt * 0.9);
          const p = 1 - targetPoseRef.current.nfcPulse;
          const s = 1 + p * 2.2;
          nfcRing.scale.set(s, s, 1);
          ringMat.opacity = Math.sin(p * Math.PI) * 0.85;
        } else {
          ringMat.opacity = 0;
        }

        renderer.render(scene, camera);

        const stillMoving =
          Math.abs(currentRotX - targetX) > 0.004 ||
          Math.abs(currentRotY - targetY) > 0.004 ||
          targetPoseRef.current.nfcPulse > 0;

        const done = () => {
          renderBusy = false;
          if (renderDirty || stillMoving) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    requestRenderRef.current = requestRender;
    requestRender();

    const onResize = () => {
      if (!container || destroyed) return;
      const w = container.clientWidth || 540;
      const h = container.clientHeight || 380;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };

    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    return () => {
      destroyed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      bodyGeo.dispose();
      bodyMat.dispose();
      rimGeo.dispose();
      rimMat.dispose();
      faceGeo.dispose();
      frontMat.dispose();
      backMat.dispose();
      frontTex.dispose();
      backTex.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, [
    props.fullName,
    props.businessName,
    props.jobTitle,
    props.email,
    props.phone,
    props.location,
    props.slug,
    props.accentColor,
    reducedMotion,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      baseRotX: targetPoseRef.current.rotX,
      baseRotY: targetPoseRef.current.rotY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.active) {
      const dx = (e.clientX - dragRef.current.startX) * 0.008;
      const dy = (e.clientY - dragRef.current.startY) * 0.006;
      targetPoseRef.current.rotY = dragRef.current.baseRotY + dx;
      targetPoseRef.current.rotX = clampCardTilt(dragRef.current.baseRotX + dy, 0.55);
      requestRenderRef.current();
    } else if (e.pointerType === 'mouse' && !reducedMotion && mountRef.current) {
      const rect = mountRef.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      targetPoseRef.current.rotY = INITIAL_CARD_3D_POSE.rotateY + nx * 0.35;
      targetPoseRef.current.rotX = INITIAL_CARD_3D_POSE.rotateX + ny * 0.22;
      requestRenderRef.current();
    }
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleReset = () => {
    setFlipped(false);
    targetPoseRef.current.rotX = INITIAL_CARD_3D_POSE.rotateX;
    targetPoseRef.current.rotY = INITIAL_CARD_3D_POSE.rotateY;
    targetPoseRef.current.flipAngle = 0;
    requestRenderRef.current();
  };

  const handleSimulateNfc = () => {
    setNfcSimulating(true);
    setNfcConnected(false);
    targetPoseRef.current.nfcPulse = 1;
    requestRenderRef.current();
    window.setTimeout(() => {
      setNfcSimulating(false);
      setNfcConnected(true);
      props.onSimulateTapComplete?.();
    }, 650);
  };

  return (
    <div className="relative flex flex-col gap-3">
      <div
        className={`relative w-full overflow-hidden rounded-2xl border border-black/10 bg-gradient-to-br from-[#16161B] via-[#101014] to-[#09090C] shadow-2xl dark:border-white/10 ${
          props.compact ? 'h-[260px] sm:h-[300px]' : 'h-[310px] sm:h-[390px]'
        }`}
      >
        {/* Ambient Studio Radial Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 55% 45%, rgba(79, 70, 229,0.16) 0%, rgba(255,255,255,0.03) 38%, rgba(0,0,0,0) 70%)',
          }}
        />

        {webglUnavailable ? (
          <div className="relative z-10 flex h-full w-full flex-col justify-between p-6 text-white">
            <div className="flex items-center justify-between">
              <span className="font-mono-data text-xs tracking-wider text-[#4F46E5] dark:text-[#818CF8]">
                NESORX CONNECT CARD
              </span>
              <Wifi className="h-5 w-5 text-[#4F46E5] dark:text-[#818CF8]" />
            </div>
            <div>
              <p className="text-xl font-bold">{props.fullName}</p>
              <p className="text-sm text-zinc-400">
                {props.jobTitle} · {props.businessName}
              </p>
            </div>
            <div className="flex items-center justify-between border-t border-white/10 pt-3 text-xs text-zinc-400">
              <span>/card/{props.slug}</span>
              <span>{props.phone}</span>
            </div>
          </div>
        ) : (
          <div
            ref={mountRef}
            data-testid="interactive-3d-card-canvas"
            data-flipped={flipped ? 'back' : 'front'}
            data-nfc-connected={nfcConnected ? 'true' : 'false'}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="relative z-10 h-full w-full cursor-grab touch-none active:cursor-grabbing"
            role="img"
            aria-label={`Interactive 3D digital business card for ${props.fullName} at ${props.businessName}. Drag to rotate or use the controls below to flip and simulate an NFC tap.`}
          />
        )}

        {nfcSimulating && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div className="h-24 w-24 rounded-full border-2 border-[#4F46E5] animate-nx-nfc-ripple" />
          </div>
        )}

        {nfcConnected && (
          <div
            role="status"
            className="absolute left-3 right-3 top-3 z-20 flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#090B12]/95 px-3.5 py-2.5 text-xs text-white shadow-lg"
          >
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span className="truncate font-medium">
                Tap preview connected: {props.businessName} ({props.fullName})
              </span>
            </div>
            <span className="shrink-0 font-mono-data text-[11px] text-[#4F46E5] dark:text-[#818CF8]">
              Visual Simulation
            </span>
          </div>
        )}
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-black/10 bg-white px-3 py-2 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111524] dark:text-white dark:hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <RotateCw className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
            {flipped ? 'Show Front' : 'Flip Card'}
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-black/10 bg-white px-3 py-2 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111524] dark:text-white dark:hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset View
          </button>
        </div>

        <button
          type="button"
          onClick={handleSimulateNfc}
          disabled={nfcSimulating}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4338CA] disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <Smartphone className="h-3.5 w-3.5" />
          {nfcSimulating ? 'Connecting…' : 'Simulate NFC Tap'}
        </button>
      </div>
    </div>
  );
}
