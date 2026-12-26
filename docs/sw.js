/* Offline copy of the trip planner (registered by app.js). */
/* nt-guides: the deep-dive articles, which the page keeps itself (app.js fetchGuide) */
var SHELL="nt-shell-v71",PHOTOS="nt-photos",FONTS="nt-fonts-v1",DATA="nt-data-v1",GUIDES="nt-guides",KEEP=[SHELL,PHOTOS,FONTS,DATA,GUIDES];
var CORE=["./","index.html","privacy.html","tokens.css","styles.css","app.js","chat.js","config.js",
  "img/genshin/paimon-snack.webp"];

self.addEventListener("install",function(e){
  e.waitUntil(caches.open(SHELL).then(function(c){
    return Promise.all(CORE.map(function(u){return c.add(new Request(u,{cache:"no-cache"})).catch(function(){});}));
  }).then(function(){return self.skipWaiting();}));});

self.addEventListener("activate",function(e){
  e.waitUntil(caches.keys().then(function(ks){
    return Promise.all(ks.filter(function(k){return k.indexOf("nt-")===0&&KEEP.indexOf(k)<0;}).map(function(k){return caches.delete(k);}));
  }).then(function(){return self.clients.claim();}));});

self.addEventListener("fetch",function(e){
  var req=e.request;if(req.method!=="GET")return;
  var u=new URL(req.url);
  if(u.origin===location.origin){if(u.pathname.indexOf("/api/")<0)e.respondWith(fresh(req,SHELL,4000));return;}
  if(u.hostname==="images.unsplash.com"||u.hostname==="upload.wikimedia.org"){e.respondWith(photo(req.url));return;}
  if(u.hostname==="fonts.googleapis.com"||u.hostname==="fonts.gstatic.com"){e.respondWith(kept(req,FONTS));return;}
  if(u.hostname==="api.open-meteo.com"||u.hostname==="open.er-api.com")e.respondWith(fresh(req,DATA,6000));
});

function fresh(req,name,wait){
  return caches.open(name).then(function(c){
    /* every page address (?trip=…) is the same index.html: keep one copy of it, not one per address */
    var page=req.mode==="navigate",nav=page&&/\/(index\.html)?$/.test(new URL(req.url).pathname);
    function saved(){return c.match(nav?"./":req,{ignoreSearch:page}).then(function(r){return r||(nav?c.match("index.html"):null);});}
    var isLocal=/^(\[::1\]|::1|localhost|127\.0\.0\.1)$/.test(location.hostname);
    var net=fetch(req,isLocal?{cache:"no-store"}:undefined).then(function(r){if(!r.ok)throw new Error(r.status);c.put(nav?"./":req,r.clone());return r;});
    return new Promise(function(resolve,reject){var done=false;
      function give(r){if(!done&&r){done=true;resolve(r);}}
      var t=setTimeout(function(){saved().then(give);},wait);
      net.then(function(r){clearTimeout(t);give(r);},function(err){clearTimeout(t);
        saved().then(function(r){if(r)give(r);else if(!done){done=true;reject(err);}});});
    });});}

function kept(req,name){
  return caches.open(name).then(function(c){return c.match(req).then(function(r){
    return r||fetch(req).then(function(n){if(n.ok||n.type==="opaque")c.put(req,n.clone());return n;});});});}

function photo(url){
  return caches.open(PHOTOS).then(function(c){return c.match(url).then(function(r){if(r)return r;
    return fetch(url,{mode:"cors",credentials:"omit"}).then(function(n){if(n.ok)c.put(url,n.clone());return n;}).catch(function(err){
      var path=new URL(url).pathname;
      return c.keys().then(function(ks){var best=null,bw=-1;
        ks.forEach(function(k){var ku=new URL(k.url);if(ku.pathname!==path)return;var w=+ku.searchParams.get("w")||0;if(w>bw){bw=w;best=k;}});
        if(best)return c.match(best);throw err;});});});});}
