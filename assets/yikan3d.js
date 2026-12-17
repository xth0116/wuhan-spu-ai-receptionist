/* ============================================================
   武汉城市一瞰（嵌在「武汉地图」视图内，与旅游海报地图两档切换）
   - 默认仍显示海报地图 + 22 个景点字条热点，本脚本不碰那部分。
   - three.js / Draco 解码器 / GLB 模型全部内嵌在 index.html 里
     （外发单文件时外部 assets/ 不存在，运行时再去拉文件必失败，
     这是之前「3D 组件加载失败」的根因）。查看器逻辑仍只在用户
     第一次点「城市一瞰」时才初始化，模型数据到点击时才解码。
   - 模型为 Blender 修正版 GLB：914,074 面 / 143 块几何，Draco
     压缩，几何零减面（原 900,000 面 + 补的长江/汉江水面
     14,074 面）。颜色已在 Blender 里修好：142 个原材质金属度
     归零、缺色材质按语义补色（江面江蓝、玻璃塔楼蓝灰、中低层
     暖灰、道路深灰），网页端直接显色，不再运行时改色。
   - 解码全程异步分片：base64 按块转字节、Draco 逐块解码并汇报
     进度，主线程不被同步大块解码卡死。
   - 交互：拖动旋转、滚轮/双指缩放、右键/双指平移（OrbitControls）。
   - 验证钩子：window.__yikan = { loaded, triangles, error }。
   ============================================================ */
(function () {
  "use strict";

  var hook = window.__yikan = { loaded: false, triangles: 0, error: null };

  var btnPoster = document.getElementById("btnModePoster");
  var btn3d = document.getElementById("btnMode3d");
  var block = document.getElementById("map2dBlock");
  var stage = document.getElementById("map2dStage");
  var panel = document.getElementById("yikanPanel");
  var ystage = document.getElementById("yikanStage");
  if (!btnPoster || !btn3d || !panel || !ystage) return;

  var note = block ? block.querySelector(".map2d-note") : null;
  var hint = block ? block.querySelector(".map2d-hint") : null;
  var loadingEl = document.getElementById("yikanLoading");
  var loadText = document.getElementById("yikanLoadText");
  var barFill = document.getElementById("yikanBarFill");
  var errorEl = document.getElementById("yikanError");
  var resetBtn = document.getElementById("yikanReset");

  var mode = "poster";
  var initStarted = false;
  var ready = false;
  var renderer = null, scene = null, camera = null, controls = null, model = null;
  var rafId = null;
  var homePos = null, homeTarget = null;
  var modelCenter = null;

  var scriptCache = {};
  function loadScriptOnce(src) {
    if (scriptCache[src]) return scriptCache[src];
    scriptCache[src] = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error("script failed: " + src)); };
      document.head.appendChild(s);
    });
    return scriptCache[src];
  }

  function webglOK() {
    try {
      var c = document.createElement("canvas");
      return !!(window.WebGLRenderingContext &&
        (c.getContext("webgl2") || c.getContext("webgl") || c.getContext("experimental-webgl")));
    } catch (e) {
      return false;
    }
  }

  function setProgress(pct, text) {
    if (loadText && text) loadText.textContent = text;
    if (barFill && pct !== null && pct !== undefined) {
      barFill.style.width = Math.max(0, Math.min(100, pct)) + "%";
    }
  }

  function showError(msg) {
    hook.error = msg;
    if (loadingEl) loadingEl.hidden = true;
    if (resetBtn) resetBtn.hidden = true;
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.hidden = false;
    }
  }

  function setMode(next) {
    if (next === mode) {
      if (next === "3d") startViewer();
      return;
    }
    mode = next;
    var is3d = mode === "3d";
    btnPoster.setAttribute("aria-pressed", is3d ? "false" : "true");
    btn3d.setAttribute("aria-pressed", is3d ? "true" : "false");
    if (stage) stage.hidden = is3d;
    if (note) note.hidden = is3d;
    if (hint) hint.style.visibility = is3d ? "hidden" : "";
    panel.hidden = !is3d;
    if (is3d) startViewer();
    else stopLoop();
  }

  btnPoster.addEventListener("click", function () { setMode("poster"); });
  btn3d.addEventListener("click", function () { setMode("3d"); });
  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      if (!camera || !controls || !homePos || !homeTarget) return;
      camera.position.copy(homePos);
      controls.target.copy(homeTarget);
      controls.update();
    });
  }

  function startViewer() {
    if (!initStarted) {
      initStarted = true;
      init();
      return;
    }
    if (ready) {
      resize();
      startLoop();
    }
  }

  function init() {
    if (!webglOK()) {
      showError("本机浏览器不支持 WebGL，无法显示城市一瞰，请换用较新的浏览器再试。");
      return;
    }
    setProgress(0, "正在加载 3D 组件…");
    /* 内嵌版 three.js 已随页面执行完就直接用；没有内嵌时（旧版
       文件）才退回按文件懒加载。 */
    var threeReady = (window.THREE && THREE.GLTFLoader && THREE.OrbitControls)
      ? Promise.resolve()
      : loadScriptOnce("assets/vendor/three.min.js").then(function () {
          if (!window.THREE || !THREE.GLTFLoader || !THREE.OrbitControls) {
            throw new Error("three build incomplete");
          }
        });
    threeReady
      .then(function () {
        /* 模型用 KHR_draco_mesh_compression 压缩，Draco 解码器
           （wasm wrapper + wasm 字节 + 主线程解码器）同样已内嵌；
           没有内嵌时才退回按文件加载。 */
        if (window.YikanDRACOLoader) return null;
        return loadScriptOnce("assets/vendor/draco-loader-main.js");
      })
      .then(function () {
        if (!window.YikanDRACOLoader) {
          throw new Error("draco loader missing");
        }
        buildScene();
        loadModel();
      })
      .catch(function () {
        showError("3D 组件加载失败，请刷新页面重试；也可以先切回「旅游地图」继续看景点。");
      });
  }

  function buildScene() {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    ystage.insertBefore(renderer.domElement, ystage.firstChild);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b2536); // 江墨

    camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);

    /* 日落暖调打光（对照 3D66 参考图）：修正版材质金属度已全归零、
       颜色齐全，不需要环境贴图也能显色。暖色高角度方向光作主光，
       淡蓝半球光补天空与地面反光，淡蓝环境光兜住暗部。
       阴影保持关闭：Blender 渲染已证实低角度太阳会在模型上投出
       大黑块，网页端不要复现。 */
    scene.add(new THREE.HemisphereLight(0xcfe2f2, 0x77613f, 0.95));
    scene.add(new THREE.AmbientLight(0xbccfde, 0.35));
    var sun = new THREE.DirectionalLight(0xffbe78, 2.1);
    sun.position.set(0.55, 1.5, 0.4);
    scene.add(sun);
    var fill = new THREE.DirectionalLight(0xa8c6de, 0.45);
    fill.position.set(-0.8, 0.6, -0.7);
    scene.add(fill);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    resize();
  }

  /* base64 分块异步解码：每块解完让出主线程并汇报进度，
     避免十几 MB 的 base64 一次性同步解码卡死页面。 */
  function base64ToBufferAsync(b64, onProgress) {
    return new Promise(function (resolve, reject) {
      var CHUNK = 2097152; /* 2M 字符，须为 4 的倍数（base64 量子） */
      var total = b64.length;
      var parts = [];
      var pos = 0;
      function step() {
        var end = Math.min(pos + CHUNK, total);
        try {
          var bin = atob(b64.slice(pos, end));
          var bytes = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          parts.push(bytes);
        } catch (e) { reject(e); return; }
        pos = end;
        if (onProgress) onProgress(pos / total);
        if (pos < total) { setTimeout(step, 0); return; }
        var len = 0;
        parts.forEach(function (p) { len += p.length; });
        var out = new Uint8Array(len);
        var off = 0;
        parts.forEach(function (p) { out.set(p, off); off += p.length; });
        resolve(out.buffer);
      }
      step();
    });
  }

  /* 从 GLB 头部的 JSON 块数几何块数，供 Draco 解码进度显示。 */
  function countPrimitives(buf) {
    try {
      var dv = new DataView(buf);
      var jsonLen = dv.getUint32(12, true);
      var jsonText = new TextDecoder("utf-8").decode(new Uint8Array(buf, 20, jsonLen));
      var j = JSON.parse(jsonText);
      var n = 0;
      (j.meshes || []).forEach(function (m) { n += (m.primitives || []).length; });
      return n;
    } catch (e) {
      return 0;
    }
  }

  function loadModel() {
    var loader = new THREE.GLTFLoader();
    if (window.YikanDRACOLoader && loader.setDRACOLoader) {
      loader.setDRACOLoader(new window.YikanDRACOLoader());
    }

    /* 内嵌版模型（window.__WUHAN_GLB_B64）优先：单文件里没有
       assets/wuhan-city.glb 可拉，直接解析内嵌字节。 */
    if (typeof window.__WUHAN_GLB_B64 === "string" && window.__WUHAN_GLB_B64) {
      setProgress(2, "正在解码模型数据… 0%");
      base64ToBufferAsync(window.__WUHAN_GLB_B64, function (frac) {
        var pct = 2 + Math.round(frac * 36);
        setProgress(pct, "正在解码模型数据… " + Math.round(frac * 100) + "%");
      }).then(function (buf) {
        if (!buf) throw new Error("embedded model decode failed");
        var totalPrims = countPrimitives(buf);
        var donePrims = 0;
        window.__yikanDracoProgress = function () {
          donePrims++;
          if (totalPrims > 0) {
            var pct = 38 + Math.round((donePrims / totalPrims) * 57);
            if (donePrims >= totalPrims) {
              setProgress(96, "楼栋几何解码完成，正在生成贴图…");
            } else {
              setProgress(pct, "正在解码楼栋几何… 第 " + donePrims + " / " + totalPrims + " 块");
            }
          } else {
            setProgress(null, "正在解码楼栋几何… 第 " + donePrims + " 块");
          }
        };
        loader.parse(buf, "", function (gltf) {
          window.__yikanDracoProgress = null;
          onModelLoaded(gltf);
        }, function () {
          window.__yikanDracoProgress = null;
          showError("城市模型解码失败，请刷新页面重试；也可以先切回「旅游地图」继续看景点。");
        });
      }).catch(function () {
        window.__yikanDracoProgress = null;
        showError("城市模型解码失败，请刷新页面重试；也可以先切回「旅游地图」继续看景点。");
      });
      return;
    }

    setProgress(0, "正在下载城市模型…");
    loader.load(
      "assets/wuhan-city.glb",
      onModelLoaded,
      function (ev) {
        if (ev && ev.lengthComputable && ev.total > 0) {
          var pct = Math.round((ev.loaded / ev.total) * 100);
          if (pct >= 100) setProgress(100, "模型下载完成，正在解码，请稍候…");
          else setProgress(pct, "正在下载城市模型… " + pct + "%");
        } else if (ev && ev.loaded) {
          setProgress(null, "正在下载城市模型… " + (ev.loaded / 1048576).toFixed(1) + " MB");
        }
      },
      function () {
        showError("城市模型加载失败，请稍后重试；也可以先切回「旅游地图」继续看景点。");
      }
    );
  }

  function onModelLoaded(gltf) {
        model = gltf.scene;
        /* 修正版 GLB 已在 Blender 里把 142 个材质的金属度归零、缺的
           颜色按语义补齐，网页端不再改色。这里只摘掉 GLB 里残留的
           定向光节点（源场景的灯），只用查看器自己的灯光，
           免得双重打光。 */
        var strayLights = [];
        model.traverse(function (o) { if (o.isLight) strayLights.push(o); });
        strayLights.forEach(function (l) { if (l.parent) l.parent.remove(l); });
        scene.add(model);
        frameModel();
        countTriangles();
        ready = true;
        hook.loaded = true;
        hook.error = null;
        if (loadingEl) loadingEl.hidden = true;
        if (errorEl) errorEl.hidden = true;
        if (resetBtn) resetBtn.hidden = false;
        resize();
        startLoop();
  }

  function frameModel() {
    var box = new THREE.Box3().setFromObject(model);
    var sphere = box.getBoundingSphere(new THREE.Sphere());
    var center = sphere.center;
    var radius = Math.max(sphere.radius, 1);

    var vFov = THREE.MathUtils.degToRad(camera.fov);
    var hFov = 2 * Math.atan(Math.tan(vFov / 2) * (camera.aspect || 1));
    var fitFov = Math.min(vFov, hFov);
    var dist = (radius / Math.sin(fitFov / 2)) * 1.02;

    modelCenter = center.clone();

    /* 初始视角：斜视（约 49° 俯角），第一眼就能看到长江弯道与
       两岸楼群，不用俯视。 */
    var dir = new THREE.Vector3(0.45, 0.62, 0.55).normalize();
    homeTarget = center.clone();
    homePos = center.clone().add(dir.multiplyScalar(dist));

    camera.position.copy(homePos);
    camera.near = Math.max(dist / 1000, 0.1);
    camera.far = dist * 40;
    camera.updateProjectionMatrix();

    controls.target.copy(homeTarget);
    /* 防穿透三件套：最小距离 300 单位、俯仰角上限、再加每帧的
       目标点/相机高度夹取（见 clampCamera）。 */
    controls.minDistance = 300;
    controls.maxDistance = dist * 3;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();
  }

  /* 防穿透夹取：目标点始终留在模型中心附近（水平 ±4000 单位、
     高度 −100…150），相机高度下限 240 单位——要求是不低于 200，
     楼群最高约 192、地面约 −143，再留出近平面（约 33）的余量，
     怎么拖、怎么拉近都不会穿进楼里、切到楼顶或沉到地面以下。
     OrbitControls 每帧从相机当前位置反算偏移，事后夹取会成为
     下一帧的基准，不会和控制器打架。 */
  function clampCamera() {
    if (!modelCenter || !controls || !camera) return;
    var t = controls.target;
    t.x = THREE.MathUtils.clamp(t.x, modelCenter.x - 4000, modelCenter.x + 4000);
    t.z = THREE.MathUtils.clamp(t.z, modelCenter.z - 4000, modelCenter.z + 4000);
    t.y = THREE.MathUtils.clamp(t.y, -100, 150);
    if (camera.position.y < 240) camera.position.y = 240;
  }

  function countTriangles() {
    var tris = 0;
    model.traverse(function (o) {
      if (o.isMesh && o.geometry) {
        var g = o.geometry;
        tris += (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3;
      }
    });
    hook.triangles = Math.round(tris);
  }

  function resize() {
    if (!renderer || !camera) return;
    var w = ystage.clientWidth;
    var h = ystage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    forceRender = true; // 画布尺寸变了，下一帧必须重绘
  }

  if (window.ResizeObserver) {
    new ResizeObserver(function () { resize(); }).observe(ystage);
  }
  window.addEventListener("resize", resize);

  /* 按需渲染：循环只负责阻尼推进，相机没动就不真正绘制——
     静止时不占 GPU，拖动/缩放/点「回到全景」时才出新帧。 */
  var lastCamPos = null, lastCamQuat = null, lastTarget = null, forceRender = true;

  function cameraMoved() {
    if (forceRender || !lastCamPos) return true;
    return !camera.position.equals(lastCamPos) ||
      !camera.quaternion.equals(lastCamQuat) ||
      !controls.target.equals(lastTarget);
  }

  function snapshotCamera() {
    if (!lastCamPos) {
      lastCamPos = new THREE.Vector3();
      lastCamQuat = new THREE.Quaternion();
      lastTarget = new THREE.Vector3();
    }
    lastCamPos.copy(camera.position);
    lastCamQuat.copy(camera.quaternion);
    lastTarget.copy(controls.target);
    forceRender = false;
  }

  function startLoop() {
    if (rafId !== null || !ready) return;
    forceRender = true;
    var tick = function () {
      rafId = requestAnimationFrame(tick);
      if (panel.hidden || panel.offsetParent === null) return;
      controls.update();
      clampCamera();
      if (cameraMoved()) {
        renderer.render(scene, camera);
        snapshotCamera();
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }
})();
