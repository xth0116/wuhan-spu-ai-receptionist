/* ============================================================
   武汉旅游地图（v10）：图一海报底图 + 字条热点层
   底图：assets/map/map-poster.jpg（用户图一「武汉旅游地图」2 倍放大锐化版）
   字条：22 处景点，位置按海报上字条本身逐个定位（百分比矩形）
   交互：点字条看介绍小卡；双击字条直达「武汉美景」对应条目；小卡可加入行程
   ============================================================ */
(function(){
"use strict";

var REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function curLang(){
  try { var s = localStorage.getItem("xj-lang"); if (s) return s; } catch (e) {}
  return "zh";
}
var STR_ALL = {
  zh:{ go:"去看看", add:"加入行程", added:"已加入行程", close:"关闭", mapAdd:"从地图加入", label:"景点字条（双击直达美景）" },
  tw:{ go:"去看看", add:"加入行程", added:"已加入行程", close:"關閉", mapAdd:"從地圖加入", label:"景點字條（雙擊直達美景）" },
  en:{ go:"View entry", add:"Add to trip", added:"Added", close:"Close", mapAdd:"Added from the map", label:"Sight label (double-tap to jump to Highlights)" },
  ja:{ go:"見どころを見る", add:"旅程に追加", added:"追加しました", close:"閉じる", mapAdd:"地図から追加", label:"観光地ラベル（ダブルタップで見どころへ）" },
  ko:{ go:"명소 보기", add:"일정에 추가", added:"추가됨", close:"닫기", mapAdd:"지도에서 추가", label:"명소 라벨 (두 번 누르면 명소로 이동)" }
};
function STR(){ return STR_ALL[curLang()] || STR_ALL.zh; }

/* 字条热点：x/y/w/h 为海报百分比矩形（按海报字条位置逐个核定）；spot 为美景条目 id */
var LABELS = [
  { n:"天河机场",     spot:"tianhe",          x:6.2,  y:0.8,  w:15.8, h:5.0, intro:"华中航空枢纽，进出武汉的第一站。" },
  { n:"武汉园博园",   spot:"yuanboyuan",      x:2.2,  y:10.7, w:17.4, h:4.4, intro:"金银湖畔的园林博览园，各地园林精华一园看全。" },
  { n:"古德寺",       spot:"gudesi",          x:66.1, y:11.0, w:11.7, h:4.0, intro:"长江二桥北岸的百年古刹，建筑融合欧亚风格，国内独一份。" },
  { n:"黎黄陂路",     spot:"lihuangpi",       x:38.2, y:18.6, w:13.4, h:3.9, intro:"百年租界，文艺街区——梧桐、老建筑与咖啡馆。" },
  { n:"江汉路步行街", spot:"jianghanlu",      x:36.7, y:25.3, w:15.5, h:4.0, intro:"百年商业街，中国最长的步行街之一。" },
  { n:"汉口江滩",     spot:"jiangtan",        x:58.4, y:25.1, w:12.4, h:4.1, intro:"沿江长条公园，散步、看两江灯光秀都合适。" },
  { n:"武汉欢乐谷",   spot:"huanlegu",        x:82.4, y:24.8, w:15.7, h:4.2, intro:"东湖边的大型主题乐园，亲子游玩一整天。" },
  { n:"江汉关博物馆", spot:"jianghanguan",    x:34.3, y:31.9, w:18.2, h:4.1, intro:"百年海关大楼，整点能听见威斯敏斯特钟声。" },
  { n:"湖北省博物馆", spot:"shengbo",         x:62.0, y:36.5, w:16.2, h:4.1, intro:"荆楚文化，镇馆之宝——曾侯乙编钟、越王勾践剑都在这里。" },
  { n:"东湖听涛景区", spot:"tingtao",         x:78.1, y:33.7, w:17.9, h:4.1, intro:"湖光山色，赏湖胜地，行吟阁纪念屈原。" },
  { n:"东湖绿道",     spot:"ludao",           x:83.2, y:42.6, w:13.7, h:4.1, intro:"101.98 公里环湖绿道，骑行、散步都是慢时光。" },
  { n:"晴川阁",       spot:"qingchuange",     x:14.4, y:46.4, w:10.6, h:4.0, intro:"两江交汇，观江胜地，与黄鹤楼隔江相望。" },
  { n:"武汉长江大桥", spot:"changjiangdaqiao",x:31.0, y:46.4, w:14.5, h:4.1, intro:"一桥飞架南北，1957 年通车的万里长江第一桥。" },
  { n:"古琴台",       spot:"guqintai",        x:1.1,  y:52.1, w:11.8, h:4.2, intro:"知音文化的发源地，月湖畔听高山流水。" },
  { n:"归元寺",       spot:"guiyuansi",       x:5.4,  y:61.1, w:11.7, h:4.1, intro:"千年古刹，五百罗汉堂里数罗汉。" },
  { n:"黄鹤楼",       spot:"huanghelou",      x:48.4, y:52.4, w:10.8, h:4.2, intro:"江南三大名楼，登楼俯瞰三镇与长江。" },
  { n:"户部巷",       spot:"hubuxiang",       x:54.2, y:57.3, w:13.1, h:4.2, intro:"黄鹤楼脚下的武汉小吃街，过早一次吃全。" },
  { n:"昙华林",       spot:"tanhualin",       x:55.2, y:63.7, w:12.6, h:4.2, intro:"武昌老城文艺街区，老建筑与小店混搭。" },
  { n:"武汉大学",     spot:"wuda",            x:69.2, y:60.5, w:14.1, h:4.2, intro:"百年名校，珞珈山与樱花。" },
  { n:"东湖磨山景区", spot:"moshan",          x:82.2, y:55.1, w:15.8, h:4.3, intro:"山水景观，樱花胜地——樱花园、梅园都在这里。" },
  { n:"楚河汉街",     spot:"chuhehanjie",     x:84.5, y:66.1, w:14.1, h:4.2, intro:"时尚商业街，汉秀剧场的红灯笼就在河边。" },
  { n:"光谷步行街",   spot:"guanggu",         x:81.1, y:76.5, w:17.3, h:4.2, intro:"商业中心，年轻潮流聚集地。" }
];

/* ---------- DOM ---------- */
var block = document.getElementById("map2dBlock");
if (!block) return;
var labelsBox = document.getElementById("map2dLabels"),
    pop = document.getElementById("map2dPop");
if (!labelsBox || !pop) return;

var pendingAdds = [];
var lastBtn = null;

function markSel(btn){
  labelsBox.querySelectorAll(".m2-label.sel").forEach(function(b){ b.classList.remove("sel"); });
  if (btn) btn.classList.add("sel");
}
function closePop(){
  pop.hidden = true;
  markSel(null);
  if (lastBtn) { try { lastBtn.focus(); } catch (e) {} lastBtn = null; }
}
function closePopSilent(){ pop.hidden = true; markSel(null); lastBtn = null; }

/* ---------- 直达美景条目 ---------- */
function jumpToSpot(spotId){
  closePopSilent();
  var nav = document.querySelector('.sidenav [data-go="spots"]') || document.querySelector('[data-go="spots"]');
  if (nav) nav.click();
  setTimeout(function(){
    var card = document.querySelector('.chapter[data-spotid="' + spotId + '"]');
    if (!card) return;
    card.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block:"center" });
    card.classList.add("map-flash");
    setTimeout(function(){ card.classList.remove("map-flash"); }, 1800);
  }, 450);
}

/* ---------- 介绍小卡 ---------- */
function showLabel(L, btn){
  lastBtn = btn || null;
  markSel(btn);
  var S = STR();
  var h = '<div class="m2-pop-head"><span>' + L.n + '</span>' +
    '<button class="m2-pop-x" type="button" aria-label="' + S.close + '">×</button></div><div class="m2-pop-body">' +
    '<p class="m2-pop-intro">' + L.intro + '</p>' +
    '<div class="m2-pop-btns">' +
    '<button class="btn" type="button" data-goto="' + L.spot + '">' + S.go + '</button>' +
    '<button class="btn primary" type="button" data-add="' + L.n + '">' + S.add + '</button>' +
    '</div></div>';
  pop.innerHTML = h; pop.hidden = false;
  var x = pop.querySelector(".m2-pop-x");
  if (x) x.addEventListener("click", closePop);
  var go = pop.querySelector("[data-goto]");
  if (go) go.addEventListener("click", function(){ jumpToSpot(go.getAttribute("data-goto")); });
  var add = pop.querySelector("[data-add]");
  if (add) add.addEventListener("click", function(){
    pendingAdds.push({ n: add.getAttribute("data-add") });
    applyPendingAdds();
    add.textContent = STR().added; add.disabled = true;
  });
}
document.addEventListener("keydown", function(e){
  if (e.key === "Escape" && !pop.hidden) closePop();
});

/* ---------- 加入行程（与规划器联动：行程生成后落入第一天） ---------- */
function consumeAdds(){
  if (!pendingAdds.length) return false;
  var firstDay = document.querySelector("#planOut .day-block");
  if (!firstDay) return false;
  var S = STR();
  var adds = pendingAdds; pendingAdds = [];
  adds.forEach(function(a){
    if (firstDay.querySelector('[data-mapadd="' + a.n + '"]')) return;
    var d = document.createElement("div");
    d.className = "stop map-added";
    d.setAttribute("data-mapadd", a.n);
    d.innerHTML = '<div class="time">' + S.mapAdd + '</div><div><b>' + a.n + '</b><div class="note">' + S.mapAdd + '</div></div>';
    var food = firstDay.querySelector(".food-line");
    if (food) firstDay.insertBefore(d, food); else firstDay.appendChild(d);
  });
  return true;
}
function applyPendingAdds(){ consumeAdds(); }

/* ---------- 渲染字条热点 ---------- */
function buildLabels(){
  labelsBox.innerHTML = "";
  LABELS.forEach(function(L){
    var b = document.createElement("button");
    b.type = "button";
    b.className = "m2-label";
    b.style.left = L.x + "%"; b.style.top = L.y + "%";
    b.style.width = L.w + "%"; b.style.height = L.h + "%";
    b.setAttribute("aria-label", L.n + " · " + STR().label);
    b.setAttribute("data-spot", L.spot);
    b.addEventListener("click", function(){ showLabel(L, b); });
    b.addEventListener("dblclick", function(){ jumpToSpot(L.spot); });
    labelsBox.appendChild(b);
  });
}
buildLabels();

/* 语言切换后关闭小卡（文案随新语言重开） */
var langMenu = document.getElementById("langMenu");
if (langMenu) langMenu.addEventListener("click", function(){ setTimeout(closePopSilent, 80); });

window.Map2D = { drawRouteFromDOM: consumeAdds, applyPendingAdds: applyPendingAdds, jumpToSpot: jumpToSpot };
})();
