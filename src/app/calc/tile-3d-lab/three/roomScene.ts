// ──────────────────────────────────────────────
// 욕실 타일 3D 시험판 — 3D 그림판(three.js 직접 사용). 이 파일만 three 를 불러온다(동적 import 전용).
//
// 가볍게 그리는 방법:
//   - 다섯 면의 바탕(줄눈 색)·온장·조각을 모두 "네모 하나를 여러 번 찍기"(인스턴싱)로 한 번에 그린다.
//   - 조명 없이 면마다 정해 둔 밝기만 곱한다.
//   - 카메라 쪽으로 등진 벽은 뒷면이라 저절로 안 그려진다 → 시야를 막는 벽이 사라진다.
//     남는 면끼리는 화면에서 겹치지 않아 깊이 계산도 필요 없다.
//   - 움직일 때만 한 장씩 그린다. 화면 밖이거나 가려지면 그리지 않는다.
//
// 줄눈: 실제 mm 그대로 비워 둔다. 멀리서 1화소보다 가늘어질 때만 1화소로 보이게 타일을 조금 줄여 그린다
//   (가까이 가면 실제 폭으로 돌아온다). 계산 값은 바뀌지 않는다.
//
// 작성일: 2026년 12월 27일
// ──────────────────────────────────────────────

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FACES, type FaceId, type FaceLayout, type Rect } from '@/lib/tile3d/layout';
import { ACCENT, DOOR, GROUT, LEVEL_COLOR, cutColor } from '../colors';

/** 장면에 넘기는 자료 */
export interface RoomData {
  faces: Record<FaceId, FaceLayout>;
  joint: number;
  tub: boolean;
  /** 테두리를 두를 면(PC에서 지금 고른 면) */
  selected: FaceId | null;
}

/** 면 → 3D 자리: 왼쪽 아래 모서리 o, 오른쪽 u, 위 v (mm, 방 바닥 안쪽 왼쪽 모서리가 원점) */
function frame(id: FaceId, W: number, D: number): { o: Vector3; u: Vector3; v: Vector3; n: Vector3; shade: number } {
  const Y = new Vector3(0, 1, 0);
  const f = {
    back: { o: new Vector3(0, 0, 0), u: new Vector3(1, 0, 0), v: Y, shade: 1 },
    right: { o: new Vector3(W, 0, 0), u: new Vector3(0, 0, 1), v: Y, shade: 0.93 },
    front: { o: new Vector3(W, 0, D), u: new Vector3(-1, 0, 0), v: Y, shade: 0.97 },
    left: { o: new Vector3(0, 0, D), u: new Vector3(0, 0, -1), v: Y, shade: 0.95 },
    floor: { o: new Vector3(0, 0, D), u: new Vector3(1, 0, 0), v: new Vector3(0, 0, -1), shade: 0.96 },
  }[id];
  return { ...f, n: f.u.clone().cross(f.v) };
}

const VERT = /* glsl */ `
  attribute vec4 aRect;   // 면 안의 x, y, 폭, 높이(mm)
  attribute vec4 aColor;  // 색, 빗금 여부
  attribute vec2 aKind;   // 면 번호, 줄눈 틈 처리 여부
  uniform vec3 uO[5];
  uniform vec3 uU[5];
  uniform vec3 uV[5];
  uniform float uJoint;
  uniform float uPx;      // 거리 1mm 에서 한 화소가 몇 mm 인지
  varying vec2 vMm;
  varying vec4 vColor;
  void main() {
    int f = int(aKind.x + 0.5);
    vec3 o = uO[f]; vec3 u = uU[f]; vec3 v = uV[f];
    vec3 c = o + u * (aRect.x + aRect.z * 0.5) + v * (aRect.y + aRect.w * 0.5);
    float dist = length((modelViewMatrix * vec4(c, 1.0)).xyz);
    // 줄눈이 한 화소보다 가늘면 모자란 만큼 타일을 줄여 그린다(타일의 1/4 까지만)
    float lack = max(0.0, dist * uPx - uJoint) * aKind.y;
    vec2 size = aRect.zw - min(vec2(lack), aRect.zw * 0.25);
    vMm = aRect.xy + aRect.zw * 0.5 + position.xy * size;
    vColor = aColor;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(o + u * vMm.x + v * vMm.y, 1.0);
  }
`;
const FRAG = /* glsl */ `
  varying vec2 vMm;
  varying vec4 vColor;
  void main() {
    // 빨강 조각은 햇빛에서도 구분되게 흰 빗금(48mm 간격)
    float s = vColor.a > 0.5 && mod(vMm.x + vMm.y, 48.0) < 20.0 ? 0.72 : 0.0;
    gl_FragColor = vec4(mix(vColor.rgb, vec3(1.0), s), 1.0);
  }
`;

export class RoomScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(38, 1, 50, 60000);
  private controls: OrbitControls;
  private mat: ShaderMaterial;
  private tiles: Mesh<InstancedBufferGeometry, ShaderMaterial> | null = null;
  private capacity = 0;
  private edges: LineSegments<BufferGeometry, LineBasicMaterial>;
  private tub = new Group();
  private tubKey = '';
  private frames = FACES.map((id) => frame(id, 1, 1));
  private data: RoomData | null = null;
  private size = { W: 0, D: 0, H: 0 };
  private raf = 0;
  private visible = true;
  private moved = false;
  private io: IntersectionObserver;
  private ro: ResizeObserver;
  private down: { x: number; y: number; id: number; ok: boolean } | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private onPick: (id: FaceId) => void,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.mat = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uO: { value: this.frames.map((f) => f.o) },
        uU: { value: this.frames.map((f) => f.u) },
        uV: { value: this.frames.map((f) => f.v) },
        uJoint: { value: 2 },
        uPx: { value: 0 },
      },
    });
    this.edges = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: 0xb8a996 }));
    this.edges.renderOrder = -1;
    this.tub.renderOrder = 2;
    this.scene.add(this.edges, this.tub);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = false; // 손을 떼면 바로 멈춘다 → 계속 도는 고리가 필요 없다
    this.controls.enablePan = false; // 두 손가락은 확대만 — 욕실이 화면 밖으로 사라지지 않게
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.addEventListener('change', () => {
      this.moved = true;
      this.request();
    });

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onCancel);
    canvas.addEventListener('webglcontextrestored', this.request);
    this.io = new IntersectionObserver((es) => {
      this.visible = es[es.length - 1].isIntersecting;
      this.request();
    });
    this.io.observe(canvas);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
  }

  /** 배치가 바뀌면 부른다. 버퍼는 자리가 모자랄 때만 새로 만든다 */
  setData(data: RoomData) {
    this.data = data;
    const W = data.faces.back.w;
    const D = data.faces.left.w;
    const H = data.faces.back.h;
    const resized = W !== this.size.W || D !== this.size.D || H !== this.size.H;
    if (resized) {
      this.size = { W, D, H };
      this.frames = FACES.map((id) => frame(id, W, D));
      this.mat.uniforms.uO.value = this.frames.map((f) => f.o);
      this.mat.uniforms.uU.value = this.frames.map((f) => f.u);
      this.mat.uniforms.uV.value = this.frames.map((f) => f.v);
      this.setEdges();
    }
    this.mat.uniforms.uJoint.value = data.joint;
    this.setTiles(data);
    this.setTub(data);
    if (resized && !this.moved) this.home();
    this.request();
  }

  /** 네모 목록을 한 덩어리 버퍼로 */
  private setTiles(data: RoomData) {
    let n = 0;
    for (const id of FACES) {
      n += 4 + 4; // 바탕 최대 3조각 + 문 + 고른 면 테두리 4줄
      for (const c of data.faces[id].cells) n += c.parts.length;
    }
    if (!this.tiles || n > this.capacity) {
      this.capacity = Math.ceil(n * 1.3);
      const g = new InstancedBufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      g.setAttribute('aRect', new InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4));
      g.setAttribute('aColor', new InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4));
      g.setAttribute('aKind', new InstancedBufferAttribute(new Float32Array(this.capacity * 2), 2));
      if (this.tiles) {
        this.tiles.geometry.dispose();
        this.tiles.geometry = g;
      } else {
        this.tiles = new Mesh(g, this.mat);
        this.tiles.frustumCulled = false;
        this.scene.add(this.tiles);
      }
    }
    const g = this.tiles.geometry;
    const aRect = g.getAttribute('aRect');
    const aColor = g.getAttribute('aColor');
    const aKind = g.getAttribute('aKind');
    let i = 0;
    const put = (face: number, r: Rect, rgb: number[], hatch: boolean, gap: boolean) => {
      aRect.setXYZW(i, r.x, r.y, r.w, r.h);
      aColor.setXYZW(i, rgb[0], rgb[1], rgb[2], hatch ? 1 : 0);
      aKind.setXY(i, face, gap ? 1 : 0);
      i++;
    };
    FACES.forEach((id, k) => {
      const f = data.faces[id];
      const shade = this.frames[k].shade;
      const rgb = (hex: string, s = shade) => {
        const v = parseInt(hex.slice(1), 16);
        return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255].map((c) => c * s);
      };
      // 바탕(줄눈 색) — 문 자리는 비운다
      const h = f.hole;
      const base: Rect[] = h
        ? [
            { x: 0, y: 0, w: h.x, h: f.h },
            { x: h.x + h.w, y: 0, w: f.w - h.x - h.w, h: f.h },
            { x: h.x, y: h.h, w: h.w, h: f.h - h.h },
          ]
        : [{ x: 0, y: 0, w: f.w, h: f.h }];
      const grout = rgb(GROUT);
      for (const r of base) if (r.w > 0 && r.h > 0) put(k, r, grout, false, false);
      if (h) put(k, h, rgb(DOOR), false, false);
      // 타일 — 온장은 고른 색, 자른 장은 조금 짙게, 얇은 조각은 노랑·빨강
      const full = rgb(f.tile.color);
      const cut = rgb(cutColor(f.tile.color));
      const lv = [cut, rgb(LEVEL_COLOR[1]), rgb(LEVEL_COLOR[2]), rgb(LEVEL_COLOR[3])];
      for (const c of f.cells) for (const p of c.parts) put(k, p, c.full ? full : lv[c.level], c.level >= 2, true);
      if (data.selected === id) {
        const t = 26;
        const a = rgb(ACCENT, 1);
        put(k, { x: 0, y: 0, w: f.w, h: t }, a, false, false);
        put(k, { x: 0, y: f.h - t, w: f.w, h: t }, a, false, false);
        put(k, { x: 0, y: 0, w: t, h: f.h }, a, false, false);
        put(k, { x: f.w - t, y: 0, w: t, h: f.h }, a, false, false);
      }
    });
    g.instanceCount = i;
    aRect.needsUpdate = aColor.needsUpdate = aKind.needsUpdate = true;
  }

  /** 방 모서리 선 12개 — 사라진 벽의 자리를 알려 준다 */
  private setEdges() {
    const { W, D, H } = this.size;
    const p: number[] = [];
    for (const y of [0, H]) p.push(0, y, 0, W, y, 0, W, y, 0, W, y, D, W, y, D, 0, y, D, 0, y, D, 0, y, 0);
    for (const [x, z] of [[0, 0], [W, 0], [W, D], [0, D]]) p.push(x, 0, z, x, H, z);
    this.edges.geometry.dispose();
    this.edges.geometry = new BufferGeometry();
    this.edges.geometry.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  }

  /** 욕조 — 오른쪽 벽을 따라 놓는 그림. 뒤 타일이 비치게 살짝 투명하고, 타일은 빼지 않는다 */
  private setTub(data: RoomData) {
    const { W, D } = this.size;
    const key = data.tub ? `${W}_${D}` : '';
    if (key === this.tubKey) return;
    this.tubKey = key;
    for (const m of [...this.tub.children] as Mesh<BoxGeometry, MeshBasicMaterial>[]) {
      m.geometry.dispose();
      m.material.dispose();
      this.tub.remove(m);
    }
    if (!data.tub) return;
    const [w, l, h, t] = [Math.min(750, W * 0.6), Math.min(1600, D), 560, 70];
    const x0 = W - w;
    const add = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string) => {
      const m = new Mesh(new BoxGeometry(sx, sy, sz), new MeshBasicMaterial({ color: new Color(color), transparent: true, opacity: 0.86 }));
      m.position.set(x + sx / 2, y + sy / 2, z + sz / 2);
      m.renderOrder = 2;
      this.tub.add(m);
    };
    add(x0, 0, 0, t, h, l, '#DDE3E6');
    add(W - t, 0, 0, t, h, l, '#EEF2F4');
    add(x0 + t, 0, 0, w - 2 * t, h, t, '#E6EBEE');
    add(x0 + t, 0, l - t, w - 2 * t, h, t, '#D3DADE');
    add(x0 + t, 0, t, w - 2 * t, 140, l - 2 * t, '#F6F9FA');
  }

  /** 처음 시점 — 문 쪽 왼쪽 위에서 안쪽을 본다. 방 전체가 들어오게 거리를 맞춘다 */
  home() {
    const { W, D, H } = this.size;
    if (!W) return;
    const r = Math.hypot(W, D, H) / 2;
    const half = (this.camera.fov * Math.PI) / 360;
    const fit = r / Math.sin(Math.min(half, Math.atan(Math.tan(half) * this.camera.aspect)));
    const dir = new Vector3(-0.55, 0.62, 1).normalize();
    this.controls.target.set(W / 2, H * 0.45, D / 2);
    this.camera.position.copy(this.controls.target).addScaledVector(dir, fit * 0.96);
    this.controls.minDistance = 300;
    this.controls.maxDistance = fit * 1.8;
    this.controls.update();
    this.moved = false;
    this.request();
  }

  /** 보이는 크기에 맞춘다(숨겨져 크기가 0이면 넘어간다) */
  private resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.visible = true;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.mat.uniforms.uPx.value = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / h;
    if (!this.moved) this.home();
    // 크기를 바꾸면 그림이 지워지므로 깜빡이지 않게 바로 그린다
    this.draw();
  }

  /** 다음 화면에 한 번만 그리기 */
  private request = () => {
    if (this.raf || !this.visible) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.draw();
    });
  };

  private draw() {
    if (!this.data || !this.visible) return;
    this.renderer.render(this.scene, this.camera);
    // 시험에서 실제로 그린 횟수를 세는 표식
    this.canvas.dataset.frames = String(Number(this.canvas.dataset.frames ?? 0) + 1);
  }

  private onDown = (e: PointerEvent) => {
    // 두 번째 손가락이 닿으면 확대 동작이므로 누르기로 치지 않는다
    if (this.down) this.down.ok = false;
    else this.down = { x: e.clientX, y: e.clientY, id: e.pointerId, ok: true };
  };
  private onUp = (e: PointerEvent) => {
    const d = this.down;
    if (!d || d.id !== e.pointerId) return;
    this.down = null;
    if (!d.ok || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return;
    const id = this.pick(e.clientX, e.clientY);
    if (id) this.onPick(id);
  };

  /** 전화가 오거나 창이 바뀌어 손가락 추적이 끊긴 경우 */
  private onCancel = () => {
    this.down = null;
  };

  /** 누른 자리의 면 — 카메라를 향한 면만 고른다 */
  private pick(cx: number, cy: number): FaceId | null {
    const b = this.canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((cx - b.left) / b.width) * 2 - 1, 1 - ((cy - b.top) / b.height) * 2), this.camera);
    const { origin, direction } = ray.ray;
    for (let k = 0; k < FACES.length; k++) {
      const f = this.frames[k];
      const dn = direction.dot(f.n);
      if (dn >= -1e-6) continue; // 뒷면
      const t = f.o.clone().sub(origin).dot(f.n) / dn;
      if (t <= 0) continue;
      const p = origin.clone().addScaledVector(direction, t).sub(f.o);
      const x = p.dot(f.u);
      const y = p.dot(f.v);
      const face = this.data?.faces[FACES[k]];
      if (face && x >= 0 && y >= 0 && x <= face.w && y <= face.h) return FACES[k];
    }
    return null;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.raf = -1; // 더 그리지 않게 막는다
    this.io.disconnect();
    this.ro.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onCancel);
    this.canvas.removeEventListener('webglcontextrestored', this.request);
    this.controls.dispose();
    this.tiles?.geometry.dispose();
    this.mat.dispose();
    this.edges.geometry.dispose();
    this.edges.material.dispose();
    this.data = null;
    this.renderer.dispose();
  }
}
