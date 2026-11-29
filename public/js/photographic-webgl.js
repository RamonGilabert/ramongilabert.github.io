import { developmentAt } from './fotografia-motion.js?v=45';

// Upload the photograph once. Every browser uses the original exposure curve,
// in sRGB, with premultiplied output so translucent highlights stay on paper.

const vertexSource = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    uv = (position + 1.0) * 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;
const fragmentSource = `
  precision mediump float;
  varying vec2 uv;
  uniform sampler2D photograph;
  uniform float intercept;
  uniform float saturation;
  uniform float tint;
  uniform float opacity;
  void main() {
    vec4 source = texture2D(photograph, uv);
    float luminance = dot(source.rgb, vec3(0.2126, 0.7152, 0.0722));
    float emulsion = clamp(3.0 * (1.0 - luminance) + intercept, 0.0, 1.0);
    float gray = dot(source.rgb, vec3(0.213, 0.715, 0.072));
    vec3 color = mix(vec3(gray), source.rgb, saturation);
    color.r += 0.16 * tint;
    color.g *= 1.0 - 0.78 * tint;
    color.b *= 1.0 - 0.90 * tint;
    float alpha = source.a * emulsion * opacity;
    gl_FragColor = vec4(clamp(color, 0.0, 1.0) * alpha, alpha);
  }
`;

let activeContexts = 0;
const contextLimit = 6;

export function createPhotoExposure(image) {
  if (!image.complete || !image.naturalWidth || !image.parentElement || activeContexts >= contextLimit) return null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', {
    alpha: true, premultipliedAlpha: true, antialias: false,
    depth: false, stencil: false, powerPreference: 'low-power'
  });
  if (!gl) return null;
  gl.drawingBufferColorSpace = 'srgb';
  gl.unpackColorSpace = 'srgb';
  activeContexts++;
  let removed = false;
  let lost = false;
  let fallbackOpacity = 0;
  const shaders = [];
  let program, buffer, texture;
  function remove() {
    if (removed) return;
    removed = true;
    canvas.remove();
    if (texture) gl.deleteTexture(texture);
    if (buffer) gl.deleteBuffer(buffer);
    if (program) gl.deleteProgram(program);
    shaders.forEach(shader => gl.deleteShader(shader));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    activeContexts--;
  }
  function shader(type, source) {
    const value = gl.createShader(type);
    shaders.push(value);
    gl.shaderSource(value, source);
    gl.compileShader(value);
    if (!gl.getShaderParameter(value, gl.COMPILE_STATUS)) throw new Error('Photograph shader unavailable.');
    return value;
  }
  try {
    program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Photograph shader unavailable.');
    gl.useProgram(program);

    const density = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.min(image.naturalWidth, Math.round(image.clientWidth * density)));
    canvas.width = width;
    canvas.height = Math.max(1, Math.round(width * image.naturalHeight / image.naturalWidth));
    canvas.className = 'photographic-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    gl.viewport(0, 0, canvas.width, canvas.height);

    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.uniform1i(gl.getUniformLocation(program, 'photograph'), 0);
    const uniforms = Object.fromEntries(['intercept', 'saturation', 'tint', 'opacity'].map(name => [name, gl.getUniformLocation(program, name)]));

    canvas.addEventListener('webglcontextlost', function() {
      if (removed) return;
      lost = true;
      image.style.opacity = fallbackOpacity;
      canvas.hidden = true;
    });
    image.parentElement.append(canvas);
    return {
      filter: 'none',
      update(progress, redEnabled) {
        const state = developmentAt(progress);
        fallbackOpacity = state.ink;
        if (lost || gl.isContextLost()) { canvas.hidden = true; return state.ink; }
        gl.uniform1f(uniforms.intercept, state.intercept);
        gl.uniform1f(uniforms.saturation, state.saturation);
        gl.uniform1f(uniforms.tint, Number(redEnabled) * state.tint);
        gl.uniform1f(uniforms.opacity, state.opacity);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        // Once every pixel is opaque, paint the decoded image underneath and
        // fade the canvas away. Removing a canvas must never uncover an image
        // that the browser has not yet composited (visible as a Safari flash).
        const handoff = Math.max(0, Math.min(1, (progress - .92) / .08));
        canvas.style.opacity = 1 - handoff * handoff * (3 - 2 * handoff);
        return progress >= .92 ? 1 : 0;
      },
      remove
    };
  } catch (_) {
    remove();
    return null;
  }
}
