// One instanced quad per dot. The atlas is the same transparent sheet that the
// Canvas 2D fallback draws from. The lens, leader and model stay on the overlay.
const vertex = `#version 300 es
layout(location = 0) in vec4 dotData; // centre (CSS px), width, tile index
uniform vec2 viewport;
uniform vec2 sheet;
out vec2 uv;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 tile = vec2(mod(dotData.w, sheet.x), floor(dotData.w / sheet.x));
  uv = (tile + corner) / sheet;
  vec2 p = (dotData.xy + (corner - 0.5) * dotData.z) / viewport;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D atlas;
in vec2 uv;
out vec4 ink;
void main() {
  ink = texture(atlas, uv);
}`;

/** Returns null if unavailable. The caller also falls back on context loss. */
export function createDotBatch(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return null;
  const program = gl.createProgram();
  if (!program) return null;
  const attach = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  };
  attach(gl.VERTEX_SHADER, vertex);
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  const destroy = () => {
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
  };
  if (!buffer || !texture) {
    destroy();
    return null;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(0, 1);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let data = new Float32Array(0);
  let used = 0;
  let empty = true;
  return {
    resize(width: number, height: number, dpr: number, capacity: number, atlas: HTMLCanvasElement, tile: number) {
      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(gl.getUniformLocation(program, 'viewport'), width, height);
      gl.uniform2f(gl.getUniformLocation(program, 'sheet'), atlas.width / tile, atlas.height / tile);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
      data = new Float32Array(capacity * 4);
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
      empty = true;
      used = 0;
      return gl.drawingBufferWidth === canvas.width && gl.drawingBufferHeight === canvas.height &&
        gl.getError() === gl.NO_ERROR;
    },
    add(x: number, y: number, size: number, index: number) {
      data[used++] = x;
      data[used++] = y;
      data[used++] = size;
      data[used++] = index;
    },
    draw() {
      if (!used && empty) return;
      gl.clear(gl.COLOR_BUFFER_BIT);
      empty = !used;
      if (used) {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, used);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, used / 4);
        used = 0;
      }
    },
    destroy,
  };
}
