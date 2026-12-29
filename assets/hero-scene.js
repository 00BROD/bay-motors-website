/* Bay Motors — hero-scene.js (2026-08-28)
   Phone hero: a still shop photo that pushes into the scene as you scroll.
   Depth-map parallax (2.5D). The depth map comes from Depth Anything V2
   (DepthAnything/Depth-Anything-V2); the camera move is a cheap version of
   DepthFlow's dolly (BrokenSource/DepthFlow): near pixels magnify faster than
   far ones around a focus point, with one refinement step to soften halos.

   Runs only when ALL are true: phone width, no reduced-motion, no Save-Data,
   WebGL available, the hero carries data-scene-image + data-scene-depth.
   Otherwise the hero keeps its CSS background photo and nothing else changes.
   Desktop never runs this. The GL context is created only after both images
   have loaded, renders only on scroll (plus a short settle on load), and if the
   GPU ever drops the context the canvas is removed and the still photo shows. */
(function () {
  "use strict";
  var hero = document.querySelector(".hero[data-scene-image]");
  if (!hero) return;
  var phone = window.matchMedia && window.matchMedia("(max-width: 640px)").matches;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!phone || reduce) return;
  var conn = navigator.connection || {};
  if (conn.saveData) return;

  var VS = "attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*0.5+0.5,0.5-a.y*0.5);gl_Position=vec4(a,0.0,1.0);}";
  var FS = [
    "precision mediump float;",
    "uniform sampler2D uImg;uniform sampler2D uDep;uniform vec2 uRes;uniform vec2 uImgRes;uniform float uP;",
    "varying vec2 v;",
    "void main(){",
    // cover-fit the photo in the canvas
    "  float ca=uRes.x/uRes.y, ia=uImgRes.x/uImgRes.y;",
    "  vec2 s=(ca>ia)?vec2(1.0,ia/ca):vec2(ca/ia,1.0);",
    "  vec2 uv=(v-0.5)*s+0.5;",
    // dolly: magnify around a focus point; near (bright depth) pixels magnify more
    "  vec2 c=vec2(0.5,0.46-0.05*uP);",
    "  float focus=0.35;",
    "  float d=texture2D(uDep,uv).r;",
    "  float sc=1.0+0.18*uP+0.24*uP*(d-focus);",
    "  vec2 src=c+(uv-c)/sc;",
    "  float d2=texture2D(uDep,src).r;",
    "  sc=1.0+0.18*uP+0.24*uP*(d2-focus);",
    "  src=clamp(c+(uv-c)/sc,0.002,0.998);",
    "  gl_FragColor=texture2D(uImg,src);",
    "}"
  ].join("\n");

  function load(src) {
    return new Promise(function (res, rej) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = rej; i.src = src; });
  }

  Promise.all([load(hero.getAttribute("data-scene-image")), load(hero.getAttribute("data-scene-depth"))]).then(function (imgs) {
    var canvas = document.createElement("canvas");
    canvas.className = "hero-scene";
    canvas.setAttribute("aria-hidden", "true");
    // alpha:false lost the context outright in WebKit (iOS Safari); keep the defaults.
    var gl = canvas.getContext("webgl", { antialias: false, powerPreference: "low-power" });
    if (!gl || gl.isContextLost()) return;

    function shader(type, src) {
      var sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    }
    var prog = gl.createProgram();
    try {
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) { return; }
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var aLoc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(aLoc);
    gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
    var uRes = gl.getUniformLocation(prog, "uRes"), uImgRes = gl.getUniformLocation(prog, "uImgRes"), uP = gl.getUniformLocation(prog, "uP");
    gl.uniform1i(gl.getUniformLocation(prog, "uImg"), 0);
    gl.uniform1i(gl.getUniformLocation(prog, "uDep"), 1);

    function texture(unit, img) {
      var t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      return t;
    }
    var imgW = imgs[0].naturalWidth, imgH = imgs[0].naturalHeight;
    texture(0, imgs[0]); texture(1, imgs[1]);

    var progress = 0.12, target = 0, raf = 0, ready = true;
    function teardown() {
      ready = false;
      hero.classList.remove("has-scene");
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    }
    function size() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = hero.clientWidth, h = hero.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      gl.uniform2f(uRes, canvas.width, canvas.height);
    }
    function draw() {
      raf = 0;
      if (!ready) return;
      if (gl.isContextLost()) { teardown(); return; }
      size();
      gl.uniform2f(uImgRes, imgW, imgH);
      gl.uniform1f(uP, progress);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    function tick() {
      // ease toward the scroll target so a flick does not snap
      progress += (target - progress) * 0.18;
      if (Math.abs(target - progress) < 0.002) progress = target;
      draw();
      if (progress !== target) raf = requestAnimationFrame(tick);
    }
    function schedule() { if (!raf) raf = requestAnimationFrame(tick); }
    function onScroll() {
      var h = hero.clientHeight || 1;
      target = Math.max(0, Math.min(1, window.scrollY / (h * 0.9)));
      schedule();
    }
    function onResize() { size(); schedule(); }
    // If the GPU ever drops the context, fall back to the CSS photo instead of a blank.
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); teardown(); });

    // Prove the first frame before showing anything: draw once, read a pixel back.
    // A dead or silently failing context gives black or no error state; either
    // way the still photo stays and the canvas never enters the page.
    try {
      size();
      gl.uniform2f(uImgRes, imgW, imgH);
      gl.uniform1f(uP, progress);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      var px = new Uint8Array(4);
      gl.readPixels(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (gl.getError() !== gl.NO_ERROR || gl.isContextLost() || (px[0] + px[1] + px[2]) === 0) return;
    } catch (e) { return; }
    hero.insertBefore(canvas, hero.firstChild);
    hero.classList.add("has-scene");
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    onScroll();  // settle-in: starts slightly pushed in and eases to the scroll state
  }).catch(function () { /* keep the CSS photo */ });
})();
