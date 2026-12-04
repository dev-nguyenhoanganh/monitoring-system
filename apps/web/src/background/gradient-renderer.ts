import { type BackgroundPalette, hexToRgb01 } from './palette';

/**
 * Renderer WebGL cho nền gradient động, lấy cảm hứng từ ShaderGradient (ruucm/shadergradient):
 * nhiều lớp màu trôi chậm theo noise, có dải sáng mềm và grain nhẹ.
 *
 * ShaderGradient gốc là component React + three.js (mesh 3D có ánh sáng). Ở đây chỉ cần một
 * fragment shader vẽ lên một hình chữ nhật phủ màn hình: không thêm dependency, 1 WebGL context,
 * vài KB code, và đủ chạy mượt trên máy yếu.
 */

const VERTEX_SHADER = /* glsl */ `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// cspell:disable -- GLSL: swizzle (xzyw...) và tên hàm built-in không phải từ tiếng Anh.
// Simplex noise 3D: Ian McEwan, Ashima Arts (MIT) — https://github.com/ashima/webgl-noise
// highp khi GPU hỗ trợ: mod289/permute của simplex noise tạo giá trị hàng chục nghìn, mediump (fp16
// trên nhiều GPU di động) sẽ làm noise vỡ hạt. Chỉ máy rất cũ mới rơi về mediump.
const FRAGMENT_SHADER = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 u_res;
uniform float u_time;
uniform vec3 u_base;
uniform vec3 u_steel;
uniform vec3 u_teal;
uniform vec3 u_amber;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  // Giữ tỉ lệ khung hình để các mảng màu không bị kéo dẹt trên màn hình rộng.
  vec2 p = vec2(uv.x * u_res.x / u_res.y, uv.y);
  float t = u_time * 0.05;

  // Domain warping: noise sau lấy noise trước làm độ lệch → mảng màu uốn lượn như mặt nước.
  float n1 = snoise(vec3(p * 0.9, t));
  float n2 = snoise(vec3(p * 1.4 + n1 * 0.55, t * 1.25 + 7.0));
  float n3 = snoise(vec3(p * 0.7 - n2 * 0.45, t * 0.8 + 19.0));

  vec3 col = mix(u_base, u_steel, smoothstep(-0.55, 0.65, n1));
  col = mix(col, u_teal, smoothstep(0.05, 0.85, n2) * 0.7);
  col = mix(col, u_amber, smoothstep(0.3, 0.95, n3) * 0.6);

  // Dải sáng mềm chạy chéo, giống ánh sáng phản chiếu trên mesh của ShaderGradient.
  float band = sin((p.x * 0.6 + p.y + n2 * 0.3) * 5.0 - t * 4.0) * 0.5 + 0.5;
  col += pow(band, 10.0) * 0.07;

  // Grain nhẹ chống banding của gradient trên màn hình 8-bit.
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  col += (grain - 0.5) * 0.02;

  gl_FragColor = vec4(col, 1.0);
}
`;
// cspell:enable

export interface GradientRenderer {
  /** Vẽ một khung hình tại thời điểm `timeSec` (giây). */
  draw(timeSec: number): void;
  /** Đặt kích thước buffer theo kích thước CSS × `scale`. */
  resize(cssWidth: number, cssHeight: number, scale: number): void;
  destroy(): void;
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('[background] shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/** Trả `null` khi trình duyệt không có WebGL hoặc shader lỗi → caller dùng nền CSS tĩnh. */
export function createGradientRenderer(canvas: HTMLCanvasElement, palette: BackgroundPalette): GradientRenderer | null {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;

  // Lỗi giữa chừng: dọn những gì đã tạo và trả context ngay (giới hạn số WebGL context mỗi trang).
  const fail = (...objects: Array<WebGLShader | WebGLProgram | null>) => {
    for (const o of objects) {
      if (o instanceof WebGLProgram) gl.deleteProgram(o);
      else if (o) gl.deleteShader(o);
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  };

  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  if (!vs || !fs) return fail(vs, fs);
  const program = gl.createProgram();
  if (!program) return fail(vs, fs);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[background] program link error:', gl.getProgramInfoLog(program));
    return fail(program, vs, fs);
  }
  gl.useProgram(program);

  // Hai tam giác phủ toàn bộ clip space.
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'a_pos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(program, 'u_res');
  const uTime = gl.getUniformLocation(program, 'u_time');
  gl.uniform3fv(gl.getUniformLocation(program, 'u_base'), hexToRgb01(palette.base));
  gl.uniform3fv(gl.getUniformLocation(program, 'u_steel'), hexToRgb01(palette.steel));
  gl.uniform3fv(gl.getUniformLocation(program, 'u_teal'), hexToRgb01(palette.teal));
  gl.uniform3fv(gl.getUniformLocation(program, 'u_amber'), hexToRgb01(palette.amber));

  return {
    draw(timeSec) {
      gl.uniform1f(uTime, timeSec);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
    resize(cssWidth, cssHeight, scale) {
      const w = Math.max(1, Math.round(cssWidth * scale));
      const h = Math.max(1, Math.round(cssHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uRes, w, h);
    },
    destroy() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      // Trả context cho trình duyệt ngay (giới hạn số WebGL context mỗi trang).
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
