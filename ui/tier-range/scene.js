// One small texture holds every cutout and class glyph. The registered WebPs have
// a flat RGB background. Key it once at upload size and keep the same mask for picking.
async function loadArt(file) {
  const atlas = document.createElement('canvas');
  const cols = 6, cw = 324, ch = 228;
  const groups = Object.values(catalog);
  const deck = groups.flatMap(group => group.views.map(name => ({name, group, tier: group.tier})));
  atlas.width = cols * cw;
  const iconsY = Math.ceil(deck.length / cols) * ch;
  atlas.height = iconsY + 68;
  const ctx = atlas.getContext('2d', {willReadFrequently: true});

  async function image(name) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = file(name);
    await img.decode();
    return img;
  }

  function cutout(img, index) {
    const x = index % cols * cw + 2, y = Math.floor(index / cols) * ch + 2;
    const w = 315, h = 224;
    ctx.drawImage(img, x, y, w, h);
    const pixels = ctx.getImageData(x, y, w, h), rgba = pixels.data;
    const mask = new Uint8Array(w * h);
    const [r, g, b] = rgba;
    let left = w, top = h, right = 0, bottom = 0;
    for (let i = 0; i < mask.length; ++i) {
      const p = i * 4;
      if ((rgba[p]-r)**2 + (rgba[p+1]-g)**2 + (rgba[p+2]-b)**2 < 135) continue;
      mask[i] = 1;
      const u = i % w, v = Math.floor(i / w);
      left = Math.min(left, u);
      right = Math.max(right, u);
      top = Math.min(top, v);
      bottom = Math.max(bottom, v);
    }
    // A narrow light edge keeps dark clothing legible against the dark room.
    for (let i = 0; i < mask.length; ++i) {
      if (mask[i]) continue;
      const p = i * 4;
      if ((i%w && mask[i-1]) || (i%w < w-1 && mask[i+1]) ||
          (i >= w && mask[i-w]) || (i+w < mask.length && mask[i+w])) {
        rgba[p] = 187; rgba[p+1] = 198; rgba[p+2] = 142; rgba[p+3] = 176;
      } else rgba[p+3] = 0;
    }
    ctx.putImageData(pixels, x, y);
    left = Math.max(0, left-1);
    top = Math.max(0, top-1);
    const width = Math.min(w, right+2) - left, height = Math.min(h, bottom+2) - top;
    return {
      rect: [x + left, y + top, width, height],
      hit: (u, v) => mask[(top + Math.floor(v*height))*w + left + Math.floor(u*width)]
    };
  }

  const sheets = new Map();
  groups.forEach(({icon}) => {
    if (!sheets.has(icon)) sheets.set(icon, image(icon));
  });
  await Promise.all(groups.map(async (group, i) => {
    const sheet = await sheets.get(group.icon);
    const [x,y,w,h] = group.rect;
    group.glyph = [i * 68 + 2, iconsY + 2, 64, 64];
    ctx.drawImage(sheet, x, y, w, h, ...group.glyph);
  }));
  // Limit concurrent decoding of the 1080 × 768 originals.
  let next = 0;
  async function load() {
    while (next < deck.length) {
      const i = next++, card = deck[i];
      Object.assign(card, cutout(await image(card.name), i));
    }
  }
  await Promise.all([load(), load(), load(), load()]);
  return {atlas, deck};
}

const eye = 2.1;
// x centre, near face, width, depth, height. The last two blocks cover the middle row.
const blocks = [
  [-5, 9.6, 2.5, 3, 2.1], [0, 10.6, 4.6, 2.8, 2.38], [5, 9.6, 2.5, 3, 2.1],
  [-2, 6.3, 1.85, .8, .65], [2, 6.3, 1.85, .8, .65]
];
const slots = [
  ...blocks.slice(0, 3).map(([x,z,,,h]) => [x,h,z+.95]),
  [-7.3,0,10.25], [7.3,0,10.25], [-2.42,0,7.6], [2.42,0,7.6], [0,0,7.9],
  [-3.1,0,5.65], [3.1,0,5.65], [-.91,0,5.65], [.91,0,5.65]
];

function renderer(canvas, gl, atlas) {
  const program = gl.createProgram();
  function shader(type, source) {
    const stage = gl.createShader(type);
    gl.shaderSource(stage, source);
    gl.compileShader(stage);
    if (!gl.getShaderParameter(stage, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(stage));
    gl.attachShader(program, stage);
    gl.deleteShader(stage);
  }
  shader(gl.VERTEX_SHADER, `#version 300 es
    layout(location=0) in vec3 position;
    layout(location=1) in vec2 texcoord;
    layout(location=2) in vec3 tint;
    layout(location=3) in float kind;
    uniform vec4 camera;
    uniform vec3 lens;
    out vec2 uv;
    out vec3 color;
    flat out float material;
    void main() {
      float forwardZ = dot(position.xz, camera.xy);
      float up = position.y - lens.z;
      float z = forwardZ*camera.w + up*camera.z;
      vec2 xy = vec2(position.x*camera.y-position.z*camera.x, up*camera.w-forwardZ*camera.z);
      gl_Position = vec4(xy*lens.xy, z*1.005-0.2, z);
      uv = texcoord;
      color = tint;
      material = kind;
    }`);
  shader(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    uniform sampler2D art;
    in vec2 uv;
    in vec3 color;
    flat in float material;
    out vec4 pixel;
    void main() {
      if (material > 1.5) {
        vec4 texel = texture(art, uv);
        if (texel.a < .16) discard;
        pixel = vec4(texel.rgb*color + vec3(1.-color.g,0.,0.), texel.a);
      } else if (material > .0) {
        // Faint registration marks in uneven patches on the simulation walls.
        vec2 cell = abs(fract(uv-.5)-.5) / max(fwidth(uv), vec2(.0001));
        float line = 1.-smoothstep(.05,.98,min(cell.x,cell.y));
        float tick = (1.-smoothstep(.3,1.2,min(cell.x,cell.y))) *
                     (1.-smoothstep(1.,4.3,max(cell.x,cell.y)));
        vec2 band = abs(fract(uv*vec2(.109,.154) + uv.yx*vec2(.044,-.035) + .13)-.5)*2.;
        float strength = smoothstep(.12,.98,band.x*band.y + .34*band.x);
        vec3 room = color;
        if (material == 1.) room += (1.-smoothstep(2.,7.,uv.y))*vec3(.205,.225,.116);
        pixel = vec4(room + vec3(.62,.85,.31)*strength*material*(line*.18 + tick*.71),1.);
      } else if (material < -.5) {
        // Distance to the nearest edge of a hexagonal floor tile.
        vec2 p = uv*.66, tile = vec2(1.,1.73205);
        vec2 a = mod(p,tile)-.5*tile, b = mod(p+.5*tile,tile)-.5*tile;
        vec2 q = abs(dot(a,a)<dot(b,b) ? a : b);
        float edge = .5-max(q.x,dot(q,vec2(.5,.866025)));
        float width = max(fwidth(p.x),fwidth(p.y));
        float seam = 1.-smoothstep(.003,.003+width,edge);
        pixel = vec4(color + seam*vec3(.064,.105,.036),1.);
      } else {
        pixel = vec4(color, 1.);
      }
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const camera = gl.getUniformLocation(program, 'camera'), lens = gl.getUniformLocation(program, 'lens');
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const dark = [.092,.105,.055];
  gl.clearColor(...dark,1);

  // Both batches use the same interleaved format and program.
  const stride = 9, order = [0,1,2,0,2,3];
  function batch(data, usage) {
    const vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    [3,2,3,1].forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride*4, [0,3,5,8][i]*4);
    });
    return {vao, buffer};
  }
  const room = [];
  function panel(a, b, c, d, color, grid = 0, upper = color) {
    for (const i of order) {
      const p = [a,b,c,d][i];
      room.push(...p, a[0] === b[0] ? p[2] : p[0], a[1] === c[1] ? p[2] : p[1], ...(i<2 ? color : upper), grid);
    }
  }
  const wall = [.132,.153,.076], face = [.167,.19,.095];
  const edge = [.21,.54,.13], top = [.207,.245,.128];
  const front = (x,y,z,w,h,c,g,t) => panel([x,y,z],[x+w,y,z],[x+w,y+h,z],[x,y+h,z],c,g,t);
  const flat = (x,y,z,w,d,c,g) => panel([x,y,z],[x+w,y,z],[x+w,y,z+d],[x,y,z+d],c,g);
  const side = (x,y,z,d,h,c,g,t) => panel([x,y,z],[x,y,z+d],[x,y+h,z+d],[x,y+h,z],c,g,t);
  flat(-8.5,0,-3,17,18,[.132,.149,.083],-1);
  flat(-8.5,7,-3,17,18,dark);
  front(-8.5,0,15,17,7,wall,1);
  for (const sign of [-1,1]) side(sign*8.5,0,-3,18,7,dark,1);
  for (const [x,z,w,d,h] of blocks) {
    const l = x-w/2, band = .07;
    function upright(plane, left, length) {
      plane(left,0,z,length,h-band,dark,h>1 ? .42 : 0,face);
      plane(left,h-band,z,length,band,face,0,edge);
    }
    upright(front,l,w);
    upright(side,l,d);
    upright(side,l+w,d);
    flat(l,h,z,w,d,top);
  }
  const walls = batch(new Float32Array(room), gl.STATIC_DRAW);
  const vertices = new Float32Array(8 * 2 * 6 * stride);
  const cards = batch(vertices.byteLength, gl.DYNAMIC_DRAW);
  let yaw, pitch, sx, sy, width, count;
  function reset() { yaw = 0; pitch = -.055; }
  reset();

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const box = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width*dpr)), h = Math.max(1, Math.round(box.height*dpr));
    if (width === box.width && canvas.width === w && canvas.height === h) return false;
    width = box.width;
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, canvas.width, canvas.height);
    // 宽屏或较矮的视口保留近排脚部与高台图标，投影和拾取共用同一比例。
    sx = Math.min(1.19, 2.35*h/w);
    sy = sx * canvas.width / canvas.height;
    gl.uniform3f(lens, sx, sy, eye);
    return true;
  }
  function turn(dx, dy, gain) {
    yaw = Math.max(-.74, Math.min(.74, yaw+dx*gain));
    pitch = Math.max(-.45, Math.min(.36, pitch-dy*gain));
  }

  function quad(x,y,z, rx,rz, w,h, angle, rect, flash) {
    const [u,v,tw,th] = rect;
    const back = Math.sin(angle)*h, up = Math.cos(angle)*h;
    for (const i of order) {
      const right = +(i === 1 || i === 2), high = +(i >= 2), offset = (right-.5)*w;
      vertices[count++] = x + rz*offset + rx*back*high;
      vertices[count++] = y + up*high;
      vertices[count++] = z - rx*offset + rz*back*high;
      vertices[count++] = (u + right*tw)/atlas.width;
      vertices[count++] = (v + (1-high)*th)/atlas.height;
      vertices[count++] = 1.16;
      vertices[count++] = 1-flash;
      vertices[count++] = 1-flash;
      vertices[count++] = 2;
    }
  }

  function draw(targets, now, hideIcons) {
    const ay = Math.sin(yaw), by = Math.cos(yaw), ap = Math.sin(pitch), bp = Math.cos(pitch);
    gl.uniform4f(camera, ay, by, ap, bp);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindVertexArray(walls.vao);
    gl.drawArrays(gl.TRIANGLES, 0, room.length/stride);
    count = 0;
    for (const target of targets) {
      const {slot, card, down, born, error} = target;
      const [x,y,z] = slot, distance = Math.hypot(x,z), rx = x/distance, rz = z/distance;
      const fall = down == null ? 0 : Math.min(1,(now-down)/165);
      if (fall >= 1) continue;
      const flash = .75*Math.max(0,1-(now-error)/180);
      const height = Math.min(1.9, .172*z*card.rect[3]/card.rect[2]);
      const w = height*card.rect[2]/card.rect[3];
      const h = height*(1-Math.max(0,1-(now-born)/135)**3);
      target.w = w;
      target.h = h;
      quad(x,y,z,rx,rz,w,h,fall*fall*Math.PI/2,card.rect,flash);
      if (down == null && !hideIcons) {
        const size = z * Math.max(.038, Math.min(.085, 38/width));
        quad(x,y+h+.04,z,rx,rz,size,size,0,card.group.glyph,flash);
      }
    }
    gl.bindVertexArray(cards.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, cards.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices, 0, count);
    gl.drawArrays(gl.TRIANGLES, 0, count/stride);
  }

  // Invert the same projection. Test the nearest visible, still upright pixel,
  // clipping the ray against the solid blocks before considering silhouettes.
  function pick(targets, nx, ny) {
    const ax = nx/sx, up = ny/sy, forward = Math.cos(pitch)-up*Math.sin(pitch);
    const dx = ax*Math.cos(yaw)+forward*Math.sin(yaw);
    const dy = up*Math.cos(pitch)+Math.sin(pitch);
    const dz = forward*Math.cos(yaw)-ax*Math.sin(yaw);
    let nearest = Infinity, found = null;
    for (const [x,z,w,d,h] of blocks) {
      const l = (x-w/2)/(dx || 1e-8), r = (x+w/2)/(dx || 1e-8);
      const t = Math.max(z/dz,Math.min(l,r), eye > h && dy < 0 ? (h-eye)/dy : 0);
      if (t <= Math.min((z+d)/dz,Math.max(l,r)) && eye+t*dy <= h+.0001) nearest = Math.min(nearest,t);
    }
    for (const target of targets) {
      if (target.down != null || !target.h) continue;
      const [x,y,z] = target.slot, t = (x*x+z*z)/(dx*x+dz*z);
      if (t <= 0 || t >= nearest) continue;
      const u = .5 + t*(dx*z-dz*x)/(Math.hypot(x,z)*target.w);
      const v = 1-(eye+t*dy-y)/target.h;
      if (u >= 0 && u < 1 && v >= 0 && v < 1 && target.card.hit(u,v)) {
        nearest = t;
        found = target;
      }
    }
    return found;
  }
  return {draw, pick, resize, turn, reset};
}
