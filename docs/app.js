(function(){
"use strict";
/* Editorial Travel & Route Planner — Data-Driven Frontend
 * Views: Overview (#all), Itinerary / Day (#YYYY-MM-DD), Guide (#guide), Photos (#photos), Prep (#prep), Ledger (#money).
 * Zero trip-specific hardcoding: every route, place, highlight, city portrait, visa profile,
 * currency set, climate label, and assistant prompt derives from the trip's plan (trip.json + its English, en.json).
 */

var CFG=window.TRIP_CONFIG||{};
var PFX=CFG.storagePrefix||"nt-";
var wide=window.matchMedia?matchMedia("(min-width: 821px)"):{matches:true};
var OUTDOORS={hike:1,glacier:1,visit:1,sight:1,water:1,city:1};
var SCENIC={visit:1,sight:1,hike:1,glacier:1,water:1,camp:1,city:1};
var WK=["周日","周一","周二","周三","周四","周五","周六"],WKEN=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
var MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var MON_FULL=["January","February","March","April","May","June","July","August","September","October","November","December"];
var MODE={drive:"开车",flight:"航班",ferry:"渡轮",train:"火车",metro:"地铁",tram:"电车",bus:"巴士",walk:"步行",bike:"骑行"};
var MODEEN={drive:"drive",flight:"flight",ferry:"ferry",train:"train",metro:"metro",tram:"tram",bus:"bus",walk:"walk",bike:"bike"};

/* Activity / stop kind colors (--k) */
var KCOL={
  visit:"#25638a",
  sight:"#25638a",
  hike:"#2b7a52",
  glacier:"#2882a6",
  water:"#237a82",
  city:"#6f4e96",
  food:"#c46816",
  meal:"#c46816",
  shop:"#c46816",
  stay:"#526470",
  camp:"#4d7c32",
  start:"#526470",
  move:"#526470"
};

/* ---------- Small Utilities ---------- */
var $=function(id){return document.getElementById(id);};
var GLOBAL_KEYS={"nt-theme":1,"nt-names":1,"nt-cur":1,"nt-fx":1,"nt-session":1};
function sk(k){if(GLOBAL_KEYS[k])return k;return k.indexOf("nt-")===0?PFX+k.slice(3):PFX+k;}
function store(k,v){var key=sk(k);try{if(v===undefined)return JSON.parse(localStorage.getItem(key));localStorage.setItem(key,JSON.stringify(v));}catch(e){return null;}}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function pad2(n){return (n<10?"0":"")+n;}
function mins(s){var p=s.split(":");return +p[0]*60+ +p[1];}
function fmt(m){m=Math.round(m);var h=Math.floor(m/60)%24,mm=m%60;return pad2(h)+":"+pad2(mm);}
function hm(d){var h=Math.floor(d/60),m=d%60;if(en())return ((h?h+"h ":"")+(m?m+"m":"")).trim()||"0m";return ((h?h+" 小时 ":"")+(m?m+" 分":"")).trim()||"0 分";}
/* A short duration, the page's way: 3h 05m in English, 3小时5分 in Chinese (20分钟 when under an hour). */
function hmS(d){d=Math.round(d);var h=Math.floor(d/60),m=d%60;
  if(!en())return h?h+"小时"+(m?m+"分":""):m+"分钟";
  return h?h+"h"+(m?"\u00a0"+pad2(m)+"m":""):m+"m";}
/* Minutes in a duration written like "7h 50m" or "1h25min" in the plan's own text. */
function durMins(str){var m=String(str||"").match(/(\d+)\s*h(?:\s*(\d+)\s*m)?/i);return m?(+m[1])*60+(+(m[2]||0)):0;}
/* Durations the plan's own text writes the English way ("1h 25m", "约 2 h", "20 min", "+6h"), said the Chinese way on the Chinese page. */
function zhDur(s){
  if(en()||!/\d\s*(?:h|min)/i.test(s))return s;
  return s.split(/(https?:[^\s)）]+)/).map(function(x,i){return i%2?x:zhDurPart(x);}).join("");
}
function zhDurPart(s){
  return s.replace(/(^|[\s（(·,，])([+\-−]\d+)\s*h(?![A-Za-z])/g,function(_,p,t){return p+"时差 "+t+" 小时";})
    .replace(/(^|[^\w+\-−.])(\d+(?:\.\d+)?)\s*h(?:\s*(\d+)\s*m(?:in)?)?(?![A-Za-z])/g,function(_,p,h,m){return p+h+"小时"+(m&&+m?(+m)+"分":"");})
    .replace(/(^|[^\w.])(\d+)\s*min(?![A-Za-z])/g,"$1$2分钟");
}
/* A time-zone shift like "+6h": as is in English, 时差 +6 小时 in Chinese. */
function tzTxt(t){t=String(t||"").replace(/\s+/g,"");if(!t||en())return t;return "时差 "+t.replace(/h$/i,"")+" 小时";}
function decode(s){var pts=[],i=0,lat=0,lng=0;while(i<s.length){for(var n=0;n<2;n++){var sh=0,r=0,b;do{b=s.charCodeAt(i++)-63;r|=(b&31)<<sh;sh+=5;}while(b>=32);var v=r&1?~(r>>1):r>>1;if(n)lng+=v;else lat+=v;}pts.push([lat/1e5,lng/1e5]);}return pts;}
function km(a,b){var k=Math.cos((a[0]+b[0])/2*Math.PI/180);return Math.hypot((a[0]-b[0])*111.2,(a[1]-b[1])*111.32*k);}
function along(pts,f){
  if(!pts||pts.length<2)return pts&&pts[0];
  var seg=[],tot=0;
  for(var i=1;i<pts.length;i++){var d=km(pts[i-1],pts[i]);seg.push(d);tot+=d;}
  var t=Math.max(0,Math.min(1,f))*tot;
  for(var j=0;j<seg.length;j++){
    if(t<=seg[j]||j===seg.length-1){var u=seg[j]?Math.min(1,t/seg[j]):0,a=pts[j],b=pts[j+1];return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];}
    t-=seg[j];
  }
  return pts[pts.length-1];
}
function nowIn(tz){var p={};new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()).forEach(function(x){p[x.type]=x.value;});
  return {date:p.year+"-"+p.month+"-"+p.day,mins:+p.hour*60+ +p.minute};}
function browserTz(){try{return Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC";}catch(e){return "UTC";}}
function homeToday(){var tz=(T&&T.homeTz)||browserTz();try{return nowIn(tz).date;}catch(e){return new Date().toISOString().slice(0,10);}}
function daysBetween(a,b){return Math.round((Date.parse(b+"T12:00:00Z")-Date.parse(a+"T12:00:00Z"))/864e5);}
function addDays(d,n){return new Date(Date.parse(d+"T12:00:00Z")+n*864e5).toISOString().slice(0,10);}
function wkday(d){return new Date(d+"T12:00:00Z").getUTCDay();}
function md(d){return (+d.slice(5,7))+"/"+(+d.slice(8,10));}
function mdPad(d){return d.slice(5,7)+"/"+d.slice(8,10);}
function dShort(n){return en()?n+"d":n+" 天";}
function cnDate(d){return en()?MON[+d.slice(5,7)-1]+" "+(+d.slice(8,10)):(+d.slice(5,7))+"月"+(+d.slice(8,10))+"日";}

function sunTimes(date,lat,lon,tz){
  var r=Math.PI/180,J=Date.parse(date+"T12:00:00Z")/864e5+2440587.5,n=Math.ceil(J-2451545+0.0008),Js=n-lon/360;
  var M=(357.5291+0.98560028*Js)%360,C=1.9148*Math.sin(M*r)+0.02*Math.sin(2*M*r)+0.0003*Math.sin(3*M*r);
  var L=(M+C+180+102.9372)%360,Jt=2451545+Js+0.0053*Math.sin(M*r)-0.0069*Math.sin(2*L*r);
  var sd=Math.sin(L*r)*Math.sin(23.4397*r),cd=Math.cos(Math.asin(sd));
  var cw=(Math.sin(-0.833*r)-Math.sin(lat*r)*sd)/(Math.cos(lat*r)*cd);
  if(cw<-1)return {polar:"day"};if(cw>1)return {polar:"night"};
  var w=Math.acos(cw)/r/360,f=new Intl.DateTimeFormat("en-GB",{timeZone:tz,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  function t(j){return f.format(new Date((j-2440587.5)*864e5));}
  return {rise:t(Jt-w),set:t(Jt+w),len:Math.round(w*2*1440)};
}

/* ---------- Theme (Fjord Mist Light default + Polar Night Dark toggle) ---------- */
var THEME=store("nt-theme")==="dark"?"dark":"light";
function applyTheme(){
  document.documentElement.dataset.theme=THEME;
  var m=$("themeMeta");if(m)m.content=THEME==="dark"?"#0b1015":"#eef2f5";
}
$("themeBtn").addEventListener("click",function(){
  THEME=THEME==="dark"?"light":"dark";
  store("nt-theme",THEME);
  applyTheme();
});

/* ---------- Language & Localization ---------- */
/* English by default; a visitor who picks 中 keeps Chinese on this browser ("nt-names" in localStorage). */
var NM=store("nt-names")==="zh"?"zh":"local";
function en(){return NM==="local";}
var EN={};
function normEnPunct(s){return en()?String(s).replace(/、/g,", "):String(s);}
function L(s){if(s==null)return "";var r=en()&&EN[s]!=null?EN[s]:en()&&GEN[s]!=null?GEN[s]:s;return normEnPunct(r);}

var UIEN={
  "不在本行程":"Not on this trip","待加入":"Not joined yet","添加邮箱":"Add email","邀请":"Invite","请在 Safari 或 Chrome 中打开":"Open this page in Safari or Chrome",
  "这个账号不在本行程中":"This account isn't on this trip","请行程管理员添加这个邮箱。":"Ask the trip organizer to add this email.",
  "换个账号":"Use another account","看公开行程":"View the itinerary","第一天":"Day 1","行程已保存在本设备":"Itinerary saved on this device","先添加同行成员":"Add travelers first",
  "我们的旅行":"Our trips","全部行程":"All trips","载入中…":"Loading…","请打开同行人分享的行程链接。":"Open the trip link your group shared.","暂时还没有行程。":"No trips yet.","已结束":"Finished","进行中":"Happening now","还有 {n} 天":"in {n} days","{n} 天":"{n} days","行程代号":"Trip ID","找不到该行程，请检查链接或行程代号。":"Trip not found. Check your link or trip ID.",
  "总览":"Overview","行程":"Itinerary","风物":"Guide","留影":"Photos","准备":"Prep","账本":"Ledger",
  "城市与风物志":"CITIES & DEEP-DIVES","沿途城市与风物深读":"Cities, History & Stories","沿途风物与人文深读":"Landmarks, History & Stories",
  "01 / 沿途城市志":"01 / CITIES ALONG THE ROUTE","沿途 {c} 座城市画像":"{c} Cities Along the Route",
  "01 / 地标与自然专页":"01 / LANDMARK STORIES","02 / 地标与自然专页":"02 / LANDMARK STORIES","重点地标 · 历史与人文故事":"Landmarks, History & Local Lore",
  "阅读城市专页 →":"Read city guide →","阅读深度专页":"Read full story","深度专页":"Full story",
  "{n} 篇专题":"{n} chapters","正在下载…":"Downloading…","目录":"Contents","全文需联网载入一次；这里先显示简介。":"The full story needs a connection once; showing the summary for now.","已缓存 {a} / {b} 篇深度专页":"{a} / {b} full stories saved offline","下载全部深度专页":"Save all full stories","资料来源 · {n}":"Sources · {n}","约 {n} 分钟读完":"{n} min read","← 返回风物志":"← All guides","← 返回 {d} 行程":"← Back to {d}",
  "在本趟行程中":"IN YOUR ITINERARY","本城及周边深度专页":"Deep-Dive Stops in This Region",
  "上一篇":"Previous","下一篇":"Next","{c} 座城市 · {n} 处深度考据与人文故事":"{c} cities · {n} deep-dive place stories","{n} 处深度考据与人文故事":"{n} deep-dive place stories",
  "主导航":"Main navigation","问行程助手":"Ask trip assistant","视图":"Views","价格换算":"Currency","货币":"Currency","语言":"Language",
  "切换深浅主题":"Switch theme","问助手":"Ask","问行程助手（⌘K）":"Ask trip assistant (⌘K)",
  "前一天":"Previous day","后一天":"Next day","选择日期":"Choose a day","前后日期导航":"Previous and next day",
  "离线模式：已缓存行程与照片可读；地图、助手与同步需联网":"Offline: cached itinerary and photos available; map, assistant, and sync require signal",
  "正在载入行程…":"Loading itinerary…",
  "行程数字总览":"Trip by the numbers","路线分段":"Route legs",
  "01 / 路线与日历":"01 / ROUTE & CALENDAR","全程路线与日历":"Route & daily calendar","日历":"Calendar","列表":"List",
  "02 / 观景点":"02 / VIEWPOINTS","沿途观景点":"Viewpoints along the route","观景点已解锁":"Viewpoint unlocked","往左翻":"Scroll left","往右翻":"Scroll right",
  "03 / 筹备与预算":"03 / READINESS & BUDGET","行前雷达与人均预算":"Booking radar & cost estimate",
  "04 / 路线分段":"04 / ROUTE LEGS","路线分段详情":"Route legs","{c} 国 {l} 段详情":"{l} legs across {c} countries","{l} 段路线详情":"{l} route legs",
  "当日时间轴":"DAILY TIMELINE","在地图打开路线":"Open route in Maps","显示地图":"Show map","收起地图":"Hide map",
  "留影机":"KAMERA","沿途留影":"Photos along the route","按国家筛选":"Filter by country",
  "01 / 签证与入境":"01 / ENTRY & VISAS","签证与入境":"Visas and entry",
  "02 / 预订清单":"02 / BOOKINGS","预订":"Bookings",
  "03 / 行装核对":"03 / CHECKLISTS","出发前核对":"Pre-departure checklists",
  "04 / 离线缓存":"04 / OFFLINE ACCESS","离线使用":"Offline access",
  "共享账本":"SHARED LEDGER",
  "地图":"Map","行程地图":"Trip map","地图控制":"Map controls","看全天 / 全程":"Reset map view","在 Google 地图打开":"Open in Google Maps",
  "照片查看":"Photo viewer","关闭":"Close","上一张":"Previous","下一张":"Next",
  "行程助手":"Trip assistant","所有对话":"All chats","新对话":"New chat","关闭（Esc）":"Close (Esc)",
  "添加收据或图片":"Attach receipt or photo","添加收据或截图":"Attach receipt or screenshot",
  "提问或发张小票记账…":"Ask about the itinerary, or attach a receipt…","输入问题":"Message trip assistant",
  "浏览每日行程":"Explore itinerary","查看今日行程":"Open today's schedule",
  "全部预订":"Bookings",
  "行程跨度":"Trip span","{d} 天 · {c} 国":"{d}d · {c} countries","{d} 天":"{d} days","{n} 晚 · {u} 种货币":"{n} nights · {u} currencies",
  "公路自驾":"Road trip","城际交通":"Transit legs","约 {h} 小时车程 · {s} 段":"~{h}h · {s} drives","{s} 段大交通":"{s} transit legs",
  "航海与铁道":"Air, sea & rail","{f} 航班 · {b} 渡轮":"{f} flights · {b} ferries","{f} 趟航班":"{f} flights","{t} 趟火车 · 1 晚过夜邮轮":"{t} rail legs · 1n ship","{t} 趟火车":"{t} rail legs",
  "徒步与冰川":"Trails & ice","{n} 改了行程":"{n} updated the plan","行程已更新":"Plan updated","户外与奇观":"Trails & nature","{h} 段徒步":"{h} hikes","{n} 处自然风物":"{n} outdoor stops","徒步与户外":"Trails & outdoors","{w} 座瀑布":"{w} waterfalls","{g} 处冰川":"{g} glaciers",
  "最北纬度":"Northernmost","最南纬度":"Southernmost","纬度跨度":"Latitude span",
  "{p} · 距北极圈 {k} km":"{p} · {k} km to 66.6°N","{p} · 北极圈以北 {k} km":"{p} · {k} km N of 66.6°N",
  "盛夏日照":"Summer daylight","沿途日照":"Daylight hours","最长白昼 {t}（{d}）":"Peak {t} ({d})",
  "{d} 天 · {n} 晚（{s} 晚住宿 + 1 晚过夜邮轮） · 自驾 {k} km · {f} 趟航班 · {b} 趟渡轮":"{d} days · {n} nights ({s} stays + 1 overnight ferry) · {k} km driving · {f} flights · {b} ferries",
  "{d} 天 · {n} 晚 · 自驾 {k} km · {f} 趟航班":"{d} days · {n} nights · {k} km driving · {f} flights",
  "{d} 天 · {n} 晚 · {f} 趟航班 · {t} 趟火车":"{d} days · {n} nights · {f} flights · {t} rail legs",
  "进入该段 →":"Open leg →","吃饭付钱":"Eating out & paying","展开详情":"Details","规划中":"Being planned","当日返程":"Fly home",
  "住 ":"Stay: ","不挪地方":"Local day",
  "节奏":"PACE","轻松":"Easy","适中":"Moderate","很满":"Full",
  "开车 {t}":"{t} drive","走路 {t}":"{t} walk","在路上 {t}":"{t} transit","{t} 出发":"dep {t}","{t} 结束":"ends {t}",
  "连续 {n} 天高强度（{a}–{b}）":"{n} consecutive full days ({a}–{b})",
  "预订与截止日":"Bookings & deadlines","已订 {a} / {b}":"{a} / {b} booked","查看全部预订与清单 →":"All bookings & checklists →",
  "{h} 项抢手 · {l} 项待开放":"{h} priority · {l} opening later",
  "开放预订":"Open now","尽早":"ASAP","今天开放":"Opens today",
  "人均费用估算":"Estimated cost per person","{n}人":"{n}p","约 {a}–{b} / 天 · {c}":"~{a}–{b}/day · {c}",
  "机票与邮轮":"Flights & ferry","机票与长途交通":"Flights & transit","{n} 晚住宿（另 1 晚邮轮）":"{n}n stays (+1n ferry)","{n} 晚住宿":"{n}n stays",
  "租车与油费 ÷{n}":"Car & fuel ÷{n}","城际与市内交通":"Local & rail transit","餐饮与超市":"Food & groceries","门票与活动":"Tours & activities",
  "打开共享账本 →":"Open shared ledger →","已记 {n} 笔 · 共 {t}":"{n} logged · {t}",
  "天气":"Weather","日照":"Daylight","交通":"Transit","户外":"Outdoors","住宿":"Stay",
  "约 {n} 天有雨":"~{n} rainy days","风速 {n} m/s":"Wind {n} m/s","降水 {n}%":"{n}% rain","极昼":"Midnight sun","极夜":"Polar night",
  "注意":"HEADS-UP","带上":"BRING","提前几天订":"BOOK DAYS AHEAD","已订":"Booked","待订":"Open",
  "{n} 个节点":"{n} STOPS","现在":"NOW","直飞":"Nonstop","官网":"Official site","导航":"Directions","询问助手":"Ask assistant",
  "背景与考据":"Background","小贴士":"Tips","营业时间":"Hours","问助手":"Ask","可选":"Optional","回到起点":"loop to start","步行路线":"Walking route","{n} 站":"{n} stops","步行 {t}":"{t} walk","地铁":"Metro","电车":"Tram",
  "第 {i} 天 / {n}":"Day {i} / {n}",
  "{d} 天 {n} 晚":"{d} days, {n} nights","{d} 天 1 晚":"{d} days, 1 night","天后出发":"days to go","天后出发 ":"day to go","旅途中 · 第几天":"on the road",
  "{d}起开放（{n} 天后）":"opens {d} (in {n} days)","下一件事":"Next up","另有 {n} 项预订还没完成。":"{n} more bookings still open.",
  "全部 {n} 项预订已完成":"All {n} bookings done","打开准备清单":"Open prep list","{n} 张":"{n} photos","沿途留影":"Photos along the route","住":"Stay in","连住第 {i} 晚":"night {i} here","连住 {n} 晚":"{n} nights here",
  "{d} 开放":"Opens {d}","何时订":"When to book","全程":"Whole trip","还有 {n} 天":"in {n} days","明天":"tomorrow","今天":"today",
  "现在就办":"Do now","越早订越便宜，或者名额少":"Cheaper, or fewer spots, the later you wait","开放后马上订":"Book the moment it opens","一开放就抢":"Sells out fast",
  "出发前 {a} 个月":"{a} months out","出发前 {a}–{b} 个月":"{a}–{b} months out","临近再订":"Closer to the trip","出发前 1 个月内":"Within a month of leaving",
  "正在载入第 {d} 天照片 · {a} / {b}":"Loading Day {d} · {a} / {b} photos",
  "正在载入影像 · {a} / {b}":"Loading archive · {a} / {b} photos",
  "{p} 张照片 · 覆盖 {s} 处地点 · {a} – {b}":"{p} photographs across {s} places · {a} – {b}",
  "全部":"All","全部照片":"All plates","每处一张":"One per place","第 {n} 天 →":"Day {n} →","第 {n} 天":"Day {n}","{n} 项待订":"{n} not booked yet",
  "全部同行人":"All travelers",
  "选择护照以查看对应的签证与入境步骤":"Choose your passport for visa & entry steps",
  "选护照":"Pick passport",
  "查看对应预订 →":"Open booking →",
  "现在可订":"Do now","已完成":"Booked",
  "打开 {w}":"Open {w}","标记已订":"Mark booked","取消已订":"Unmark booked","全员已订":"Booked (shared)","展开步骤":"All steps",
  "当地":"LOCAL","当地货币":"Local currency","按原价显示，不换算":"Original currencies as written","汇率约数 · {d}":"Approx. rates · {d}","汇率为约数":"Approximate rates",
  "已缓存 {a} / {b} 张高清照片":"{a} / {b} offline photos cached","正在下载 {a} / {b}…":"Downloading {a} / {b}…","下载离线照片（约 {m} MB）":"Cache photos offline (~{m} MB)",
  "{n} 张下载失败，联网后可重试":"{n} failed; retry with a stronger connection",
  "资料来源：":"Sources: ","天气数据：Open-Meteo":"Weather: Open-Meteo",
  "按 {c} 折算结算":"Settled in {c}",
  "无法连接行程服务器。":"Cannot reach the trip server.",
  "离线模式：显示上次同步记录；新记账目将在联网后自动同步。":"Offline: showing last synced ledger; new entries queue locally and sync when online.",
  "{n} 笔改动等待同步":"{n} change(s) waiting to sync",
  "同行成员":"Travelers","添加":"Add","展开全文":"Show more","收起":"Show less",
  "先在右上角的成员菜单里邀请同行人，他们会自动出现在账本里。":"Invite travelers from the members menu (top right); they appear in the ledger automatically.",
  "在右上角的成员菜单里管理同行人":"Manage travelers in the members menu (top right)","{n} 人":"{n} people",
  "说一句或拍张小票，例：昨晚晚餐 86 欧，我付的，大家平摊":"Say it or snap a receipt, e.g. dinner last night €86, I paid, split with everyone",
  "让 AI 帮你填":"Let AI fill it in","拍小票或选照片":"Snap or pick a receipt photo","自动填写":"Fill in","识别中…":"Reading…",
  "项目":"What","货币":"Currency","类别":"Category","全选":"All","每人 {v}":"{v} each","删除":"Delete","移除":"Remove",
  "这张图片打不开。":"Couldn't open that image.","写一句话或者拍张小票。":"Type a sentence or add a receipt photo.",
  "离线时不能自动填写，请手动填。":"Auto-fill needs a connection; fill it in by hand.",
  "已填好，请核对：":"Filled in. Please check:","已填好，核对一下再保存。":"Filled in. Check it, then save.",
  "写一下这笔是什么。":"Say what this was for.","选一下谁付的。":"Pick who paid.",
  "AI 现在太忙了，等一下再试。":"The AI is busy; try again in a moment.","AI 暂时连不上，请手动填写。":"Can't reach the AI right now; fill it in by hand.",
  "AI 没法识别这一笔，请手动填写。":"The AI couldn't read this one; fill it in by hand.","AI 没看懂，请换个说法或手动填写。":"The AI didn't get that; rephrase it or fill it in by hand.",
  "行程助手今天的提问次数用完了。":"The assistant has hit today's limit.",
  "累计支出":"Total spent","{n} 笔记录":"{n} entries","成员":"Traveler","已付":"Paid","应摊":"Share","差额":"Balance",
  "结清方案":"Settlement","{a} 支付给 {b}":"{a} → {b}","账目已平，无需转账。":"All balances settled.",
  "记一笔开销":"Log an expense","例：超市采购、加油、晚餐":"e.g. groceries, fuel, dinner","说一句或拍张小票，例：昨晚晚餐 86 欧":"Say it or snap a receipt, e.g. dinner last night €86","上个月":"Previous month","下个月":"Next month","行程日":"Trip days","金额":"Amount","日期":"Date","谁付的":"Paid by","平摊给":"Split","保存记录":"Save expense",
  "暂无开销记录。":"No expenses logged yet.","{p} 付款":"Paid by {p}","全员平摊":"split equally","个人消费":"personal","{n} 人平摊（{w}）":"split {n} ways ({w})","待同步":"pending","没存上":"not saved","还有 {n} 笔账没同步，退出会丢失。":"{n} unsynced ledger changes will be lost.",
  "请输入大于 0 的金额。":"Enter an amount greater than 0.","请至少选择一人分摊。":"Select at least one person.",
  "确定删除「{w}」？":"Delete “{w}”?","确定移除成员 {p}？":"Remove {p}?","{p} 名下仍有账目，请先删除相关记录。":"{p} still has logged expenses.",
  "晴":"Clear","晴间多云":"Partly cloudy","阴":"Overcast","雾":"Fog","毛毛雨":"Drizzle","雨":"Rain","雪":"Snow","阵雨":"Showers","阵雪":"Snow showers","雷雨":"Thunderstorm",
  "点什么":"What to order","价格":"Prices","人均":"Per person","订位":"Booking","需提前订位":"Book ahead","环线":"loop","往返":"out & back","单程":"one way",
  "步道长度":"Trail length","住一晚":"1 night","途经":"Via","步道":"Trail","免费":"Free","停留":"Time here","门票":"Admission","需订位":"Book ahead","晚":"Night",
  "进入":"Unlock","这一天尚在规划中":"This day is not yet scheduled","让助手草拟当天安排":"Ask assistant to draft this day",
  "一分钟时间线":"One-minute timeline","现场看点":"What to look for","注意安全":"Stay safe","出发前确认":"Check before you go","先确认":"Check first",
  "规矩":"House rules","停车时间":"Parking time","停车限 {l}，计划待 {d}：会超时":"Parking allows {l}, the plan stays {d}: it runs over",
  "停车限 {l}，计划待 {d}：只有 {m} 余量":"Parking allows {l}, the plan stays {d}: only {m} to spare",
  "砾石 {k} km":"{k} km gravel","有砾石路段":"Some gravel","可加油":"Fuel on the way","加油：{p}":"Fuel: {p}","轮渡":"Car ferry","轮渡 ×{n}":"Car ferry ×{n}",
  "收费路段":"Toll road","隧道":"Tunnel","当地开车规矩":"Driving here","砾石 {n} 段 · 约 {k} km":"Gravel: {n} stretches · about {k} km","砾石 {n} 段":"Gravel: {n} stretches",
  "{n} 分钟内换乘":"{n} min transfers","买票：{a}":"Buy: {a}","买票":"Buy a ticket","{n} 分钟内随便换":"Change freely for {n} min","{p} 下车":"Get off at {p}",
  "关键时间":"Key times","舱位与价格":"Cabins & prices","场次":"Slot","集合":"Meet","{t} 报到":"Check in {t}","带":"Bring","≥{n} 岁":"Age {n}+",
  "报到":"Check in","开始":"Starts","结束":"Ends","这一场":"This slot","集合点":"Meeting point","订好后补上集合点":"Add it once booked","包含":"Included",
  "年龄":"Age","要带":"Bring","最低 {n} 岁":"{n} and older","当天休息":"Closed that day","营业中":"Open","到店时没开":"Closed when you arrive","{d}休息":"Closed {d}",
  "{d}营业时间待查":"{d} hours unknown","休息":"closed","营业时间 · 你 {t} 到":"Hours · you arrive {t}","招牌":"Signature","菜品示意照片":"Photos show the dish, not this restaurant",
  "给店员看":"Show the staff","怎么点":"How to order","沿途节点":"Along the way","最晚折返":"Turn back by","这时还没到最远点就往回走，{t} 能回到起点":"Not at the farthest point by then? Head back to make {t}",
  "时间不够":"Not enough time","按计划时间走不到 {p} 再回来":"The planned time isn't enough to reach {p} and back",
  "同行人":"Group",
  "已复制":"Copied",
  "登录":"Sign in","我":"Me","管理员":"Owner","访客":"Guest",
  "邀请同行人":"Invite someone",
  "成员":"Members",
  "退出登录":"Sign out","链接":"Link","移除":"Remove",
  "邮箱":"Email","添加":"Add","载入中…":"Loading…",
  "加入「{t}」":"Join {t}",
  "已登录：{e}":"Signed in as {e}","换个账号":"Use another account",
  "复制链接":"Copy link","连接失败":"Connection problem","暂时连不上行程服务器":"Can't reach the trip server",
  "浏览器拦住了连接":"Your browser blocked the connection","点地址栏左边的图标，允许访问本地网络，页面会自动重新载入。":"Click the icon to the left of the address, then allow local network access. The page reloads by itself.",
  "行程放在我们自己的小服务器上，这次没能连上。可能是：":"The trip lives on our own small server, and this time it didn't answer. Most likely:",
  "服务器可能在重启或更新，通常一两分钟就好。":"The server is restarting or updating. This usually takes a minute or two.",
  "浏览器插件（比如广告拦截）或 App 内置浏览器可能拦住了连接，换 Safari 或 Chrome 打开试试。":"A browser extension (like an ad blocker) or an app's built-in browser blocked the connection. Try opening the link in Safari or Chrome.",
  "网络可能不稳定，换个网络或稍后再试。":"The network is unstable. Try another network, or try again later.",
  "离线":"Offline","你现在没有联网":"You're offline","这台设备上还没有保存过这个行程。联网后页面会自动重新载入。":"This trip hasn't been saved on this device yet. The page will reload by itself once you're back online.",
  "找不到行程":"Not found","找不到这个行程":"We couldn't find this trip","链接可能不完整，或者行程已经改名。请检查链接，或向发链接的人要一个新的。":"The link may be incomplete, or the trip was renamed. Check the link, or ask whoever sent it for a new one.",
  "查看全部行程":"See all trips","重试":"Try again","隐私说明":"Privacy","测试登录":"Test sign-in","进入":"Enter",
  "先看看公开行程":"Just look at the itinerary","先不登录":"Not now","这个服务器还没有开启 Google 登录。":"Google sign-in isn't set up on this server yet.",
  "无法载入 Google 登录，请检查网络后重试。":"Couldn't load Google sign-in. Check your connection and try again.",
  "邀请链接已失效，请向行程管理员要新的。":"This invite link has expired. Ask the trip owner for a new one.",
  "欢迎，{n}":"Welcome, {n}","欢迎回来，{n}":"Welcome back, {n}",
  "通过邀请链接加入":"Joined by invite link","在另一台设备登录":"Sign in on another device","复制链接，1 天内有效":"Copy a link, good for 1 day",
  "停用":"Turn off","停用 {n}":"Turn off {n}","需要 Google":"Google only","需要 Google · 最多 10 人":"Google only · 10 max","还没用":"unused",
  "朋友的名字":"Friend's name","生成链接":"Make link",
  "给 {n} 新的登录链接":"New sign-in link for {n}","登录链接已复制，只能用一次，14 天内有效。":"Sign-in link copied. It works once, for 14 days.",
  "邀请链接":"Invite link","群链接":"Group link","旧群链接":"Old group link","剩 {n} 天":"{n}d",
  "退出后需要新链接才能再登录。":"You'll need a new link to get back in.","仍要退出":"Sign out anyway",
  "这个邀请链接已经用过或过期了。请向行程管理员要一个新的。":"This invite link was already used or has expired. Ask the trip owner for a new one.",
  "你的名字":"Your name","加入行程":"Join the trip","或":"or","请向行程管理员要邀请链接。":"Ask the trip owner for an invite link.",
  "已经有同行人叫这个名字了，换一个吧。":"Someone on this trip already uses that name. Pick another.","写一下你的名字。":"Enter your name.","这个链接要用 Google 登录。":"This link needs Google sign-in.",
  "这个链接是给另一位成员的，先退出登录再打开它。":"This link is for another member. Sign out first, then open it.","这个链接已经用过或取消了。":"This link was already used or cancelled.",
  "对方也在别的行程里，请让对方自己生成链接，或移除后重新邀请。":"They're on another trip too, so ask them to make the link themselves, or remove them and invite them again.",
  "登录已过期，请重新登录。":"Your sign-in expired. Please sign in again.",
  "登录后才能用行程助手。":"Sign in to use the trip assistant.","没信号……派蒙先吃会儿零食":"No signal… Paimon's having a snack","咦？这里什么都没有！":"Huh? There's nothing here!","公开行程":"Shared itinerary",
  "邀请链接已失效，当前以访客视图浏览":"Invite link expired — showing public itinerary",
  "私密预订详情":"Private booking details","仅同行人可见":"Group only","编辑":"Edit","完成":"Done",
  "+ 添加确认号 / 凭证":"+ Add confirmation / voucher","确认号 / PNR":"Confirmation / PNR",
  "预订平台 / 供应商":"Provider / Hotel / Airline","实付金额":"Exact paid",
  "免费取消截止":"Cancellation deadline","准确地址":"Exact address",
  "入住 / 取车 / 门禁说明":"Check-in / Pickup / Access","私密备注":"Private notes",
  "保存":"Save","保存中…":"Saving…","取消":"Cancel","上传 PDF / 截图":"Upload PDF / photo",
  "上传中…":"Uploading…","私密预订凭证":"Private voucher",
  "复制":"Copy","已复制确认号":"Confirmation number copied","已保存私密预订详情":"Saved private booking details",
  "文件不能超过 10 MB。":"File must be 10 MB or smaller.","仅支持 PDF 或图片文件。":"Only PDF or image files are supported.",
  "上传失败，请稍后重试。":"Upload failed. Please try again.","保存失败，请检查网络连接。":"Save failed. Check your connection.",
  "打开凭证失败。":"Could not open attachment.","确定删除凭证「{n}」？":"Delete attachment “{n}”?",
  "{n} 份凭证":"{n} file(s)",
  "自由闲逛":"Free to wander","自由时间":"free","{n} 处可逛":"{n} places","从 {p} 出发":"Start at {p}","回到 {p}":"Back to {p}","最后到 {p}":"Finish at {p}",
  "步行约 {t}":"~{t} walking","可逛约 {t}":"~{t} to linger","建议顺序，随意调整":"Suggested order, change it as you go","步行 {t} · {k}":"{t} walk · {k}",
  "离我最近":"Near me","已看 {a} / {b}":"{a} of {b} seen","看过了":"Seen it","{w} 看过 · {t}":"{w} saw it · {t}","看过 · {t}":"Seen · {t}",
  "{t} 前到 {p}":"Be at {p} by {t}","自由时间到 {t}":"Free until {t}","自由时间到 {t} · 还剩 {f}":"Free until {t} · {f} left","{t} 前到 {p}，从这里走 {m} 分钟":"Be at {p} by {t}. It's a {m} min walk from here.",
  "现在就出发去 {p}，走 {m} 分钟":"Leave for {p} now. It's a {m} min walk.","{t} 出发去 {p}（走 {m} 分钟）· 还剩 {f}":"Leave for {p} by {t} ({m} min walk) · {f} free",
  "今天不开，只在 {d}":"Not today: {d} only","只在 {d}":"{d} only","{t} 开门":"Opens {t}","已关门":"Closed now","{t} 关门 · 还剩 {m} 分钟":"Closes {t} · {m} min left","营业到 {t}":"Open until {t}",
  "正在定位…":"Finding you…","这台设备无法定位":"This device can't share its location","没有定位权限，请在浏览器设置里允许":"Location is blocked. Allow it in your browser settings.","暂时定不了位":"Can't find your location right now",
  "住宿候选":"Hotel options","{n} 个住宿候选":"{n} hotel options","去 {s} 看":"View on {s}","{n} 人共":"total for {n}","{p}/人":"{p} each",
  "{d}及之前可免费取消":"Free cancellation until {d}","不可退款":"Non-refundable","{d}查的价":"Price checked {d}",
  "你离这里 {k} 公里，到了附近再看会更准。":"You're {k} km away. This gets useful once you're nearby.","我":"Me","步行":"walk"
};

function U(s,v){
  var r=en()&&UIEN[s]!=null?UIEN[s]:s;
  if(en()&&v){
    if(v.n===1)r=r.replace(/\{n\} stops/g,"1 stop").replace(/\{n\} STOPS/g,"1 STOP").replace(/\{n\} hikes/g,"1 hike").replace(/\{n\} outdoor stops/g,"1 outdoor stop").replace(/\{n\} chapters/g,"1 chapter").replace(/\{n\} deep-dive place stories/g,"1 deep-dive place story").replace(/\{n\} itineraries/g,"1 itinerary").replace(/\{n\} places/g,"1 place").replace(/\{n\} hotel options/g,"1 hotel option");
    if(v.h===1)r=r.replace(/\{h\} hikes/g,"1 hike");
    if(v.f===1)r=r.replace(/\{f\} flights/g,"1 flight");
    if(v.b===1)r=r.replace(/\{b\} ferries/g,"1 ferry");
    if(v.s===1)r=r.replace(/\{s\} drives/g,"1 drive").replace(/\{s\} transit legs/g,"1 transit leg");
    if(v.c===1)r=r.replace(/\{c\} cities/g,"1 city").replace(/\{c\} Cities/g,"1 City").replace(/\{c\} countries/g,"1 country");
    if(v.t===1)r=r.replace(/\{t\} rail legs/g,"1 rail leg");
    if(v.u===1)r=r.replace(/\{u\} currencies/g,"1 currency");
  }
  return v?r.replace(/\{(\w+)\}/g,function(_,k){return v[k];}):r;
}
function wk(d){return (en()?WKEN:WK)[wkday(d)];}
function mode(m){return en()?MODEEN[m]||m:MODE[m]||m;}
function kindLabel(k){
  if(!k)return "";
  if(T&&T.kinds&&T.kinds[k])return L(T.kinds[k]);
  if(k==="sight")return en()?"Sights":"景点";
  if(k==="meal")return en()?"Dining":"吃饭";
  return L(k);
}

/* ---------- Currency ---------- */
var COUNTRY_CURRENCY={
  is:"ISK",fo:"DKK",no:"NOK",se:"SEK",dk:"DKK",fi:"EUR",ee:"EUR",lv:"EUR",lt:"EUR",pl:"PLN",
  de:"EUR",fr:"EUR",it:"EUR",es:"EUR",pt:"EUR",nl:"EUR",be:"EUR",at:"EUR",ie:"EUR",gr:"EUR",
  hr:"EUR",si:"EUR",sk:"EUR",mt:"EUR",cy:"EUR",lu:"EUR",ad:"EUR",mc:"EUR",sm:"EUR",va:"EUR",
  ch:"CHF",li:"CHF",gb:"GBP",uk:"GBP",cz:"CZK",hu:"HUF",ro:"RON",bg:"BGN",rs:"RSD",tr:"TRY",
  us:"USD",ca:"CAD",mx:"MXN",cr:"CRC",pa:"USD",pe:"PEN",cl:"CLP",ar:"ARS",br:"BRL",co:"COP",
  jp:"JPY",kr:"KRW",cn:"CNY",hk:"HKD",tw:"TWD",mo:"MOP",sg:"SGD",th:"THB",vn:"VND",my:"MYR",
  id:"IDR",ph:"PHP",in:"INR",lk:"LKR",np:"NPR",ae:"AED",qa:"QAR",il:"ILS",jo:"JOD",
  ma:"MAD",eg:"EGP",za:"ZAR",ke:"KES",tz:"TZS",au:"AUD",nz:"NZD",fj:"FJD"
};
var ZERO_DEC={ISK:1,JPY:1,KRW:1,VND:1,CLP:1,HUF:1};
function countryCur(c){
  if(!c)return "";
  var co=T&&T.countries&&T.countries[c];
  return (co&&co.currency)||COUNTRY_CURRENCY[String(c).toLowerCase()]||"";
}
function tripCurrencies(){
  var out=[],seen={};
  if(!T)return out;
  DATES.forEach(function(d){var cu=countryCur(cOf(d));if(cu&&!seen[cu]){seen[cu]=1;out.push(cu);}});
  Object.keys(T.countries||{}).forEach(function(c){var cu=countryCur(c);if(cu&&!seen[cu]){seen[cu]=1;out.push(cu);}});
  return out;
}

var CUR=/^[A-Z]{3}$/.test(store("nt-cur")||"")?store("nt-cur"):"local";
var FX=null,FXAT=null;
var CSYM={CAD:"C$",CNY:"¥",USD:"US$",EUR:"€",GBP:"£",JPY:"JP¥",AUD:"A$",NZD:"NZ$",CHF:"CHF ",HKD:"HK$",SGD:"S$"};
var MSYM={CAD:"C$",USD:"US$",CNY:"¥",EUR:"€",GBP:"£",JPY:"JP¥",AUD:"A$",NZD:"NZ$",HKD:"HK$",SGD:"S$"};
var SYMCODE={
  "US$":"USD","$":"USD","USD":"USD","C$":"CAD","CA$":"CAD","CAD":"CAD","A$":"AUD","AUD":"AUD",
  "NZ$":"NZD","NZD":"NZD","HK$":"HKD","HKD":"HKD","S$":"SGD","SGD":"SGD","NT$":"TWD","TWD":"TWD",
  "€":"EUR","EUR":"EUR","£":"GBP","GBP":"GBP","CHF":"CHF","JPY":"JPY","JP¥":"JPY","KRW":"KRW",
  "THB":"THB","MXN":"MXN","PLN":"PLN","DKK":"DKK","SEK":"SEK","NOK":"NOK","ISK":"ISK","CNY":"CNY","CZK":"CZK","HUF":"HUF"
};
var NUM="(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)";
var ISO_PRE="USD|CAD|EUR|GBP|CHF|JPY|KRW|AUD|NZD|HKD|SGD|TWD|THB|MXN|PLN|DKK|SEK|NOK|ISK|CNY|CZK|HUF";
var SYM_PRE="US\\$|CA\\$|C\\$|NZ\\$|HK\\$|NT\\$|A\\$|S\\$|JP¥|€|£|\\$";
var RE_PRE=new RegExp("(?<![A-Za-z])("+SYM_PRE+"|(?:"+ISO_PRE+")(?=\\s|\\d))\\s?"+NUM+"(?:\\s*[–-]\\s*(?:"+SYM_PRE+")?\\s?"+NUM+")?","g");
var RE_SUF=new RegExp(NUM+"(?:\\s*[–-]\\s*"+NUM+")?\\s?("+ISO_PRE+")(?![A-Za-z])","g");

function fmtMoney(v){
  var sym=CSYM[CUR]||(CUR+" ");
  var a=Math.abs(v),r=a>=1000?Math.round(v/10)*10:a>=10?Math.round(v):a>=1?Math.round(v*10)/10:Math.round(v*100)/100;
  return sym+r.toLocaleString("en-US",{maximumFractionDigits:ZERO_DEC[CUR]?0:2});
}
function money(s,hold){
  if(CUR==="local"||!FX)return s;
  var sym=CSYM[CUR]||(CUR+" ");
  function conv(m,code,a,b){
    if(!code||code===CUR||!FX[code]||!FX[CUR])return m;
    var f=function(x){return +x.replace(/,/g,"")/FX[code]*FX[CUR];},t=fmtMoney(f(a))+(b?"–"+fmtMoney(f(b)).replace(sym,""):"");
    return hold?hold('<span class="pl money" data-lo="'+esc(m)+'">'+esc(t)+"</span>"):t;
  }
  return s.replace(RE_PRE,function(m,sp,a,b){return conv(m,SYMCODE[sp],a,b);}).replace(RE_SUF,function(m,a,b,code){return conv(m,code,a,b);});
}
function curContext(){
  if(CUR==="local"||!FX)return "";
  var list=tripCurrencies().filter(function(k){return k!==CUR&&FX[k];});
  if(!list.length)return CUR;
  return CUR+" (1 "+CUR+" = "+list.map(function(k){
    var r=FX[k]/FX[CUR];
    return r.toFixed(r>=20?0:2)+" "+k;
  }).join(", ")+")";
}
function loadFx(){
  var fallback=Object.assign({USD:1,EUR:0.9,CAD:1.4,CNY:7.1,GBP:0.78,JPY:150},(T.fx||{}).rates||{});
  var c=store("nt-fx");if(c&&Date.now()-c.t<12*36e5){FX=Object.assign({},fallback,c.rates);FXAT=c.t;return;}
  FX=fallback;FXAT=T.fx&&T.fx.date?Date.parse(T.fx.date+"T12:00:00Z"):null;
  fetch("https://open.er-api.com/v6/latest/USD").then(function(r){return r.ok?r.json():Promise.reject();}).then(function(j){
    if(j.result!=="success")return;FX=Object.assign({},fallback,j.rates);FXAT=Date.now();store("nt-fx",{t:FXAT,rates:j.rates});renderCur();if(CUR!=="local")rerender();
  }).catch(function(){});
}

/* ---------- Icons & Weather SVGs ---------- */
var ICON={
  check:'<svg viewBox="0 0 20 20"><path d="M4 10.5l4 4 8-9"/></svg>',
  chev:'<svg class="chev" viewBox="0 0 20 20"><path d="M5 8l5 5 5-5"/></svg>',
  map:'<svg viewBox="0 0 20 20"><path d="M10 17.5s5.5-5 5.5-9.2a5.5 5.5 0 1 0-11 0c0 4.2 5.5 9.2 5.5 9.2z"/><circle cx="10" cy="8.3" r="1.9"/></svg>',
  dir:'<svg viewBox="0 0 20 20"><path d="M4 15.5V9.5a2.5 2.5 0 0 1 2.5-2.5H15"/><path d="M12 4l3.5 3-3.5 3"/></svg>',
  ask:'<svg viewBox="0 0 24 24"><path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.13-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.13a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.13 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.13a.5.5 0 0 1-.96 0z"/><path d="M20 3v4M22 5h-4M4 17v2M5 18H3"/></svg>',
  book:'<svg viewBox="0 0 24 24"><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/></svg>',
  globe:'<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.2"/><path d="M2.8 10h14.4M10 2.8c2.1 2 3.2 4.5 3.2 7.2s-1.1 5.2-3.2 7.2c-2.1-2-3.2-4.5-3.2-7.2S7.9 4.8 10 2.8z"/></svg>',
  peak:'<svg viewBox="0 0 20 20"><path d="M2.5 15.5l5.2-9 3.2 5.2 2.2-3.5 4.4 7.3z"/></svg>',
  north:'<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.2"/><path d="M10 5l2.2 5-2.2 5-2.2-5z"/></svg>',
  sun:'<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="3.6"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4"/></svg>',
  drive:'<svg viewBox="0 0 20 20"><path d="M4 13V9.5L5.6 5h8.8L16 9.5V13M4 13h12M4 13v2M16 13v2"/></svg>',
  flight:'<svg viewBox="0 0 20 20"><path d="M2.5 11.5l15-5.5-1-2-5.5 2.5L6 3.5 4.5 4l3 4-3.5 1.5L2.5 8l-1 .5zM4 16.5h12"/></svg>',
  ferry:'<svg viewBox="0 0 20 20"><path d="M3 12h14l-2 4H5zM6 12V8h8v4M9 8V5h2v3"/></svg>',
  train:'<svg viewBox="0 0 20 20"><rect x="5" y="3" width="10" height="11" rx="2"/><path d="M5 9h10M8 17l-2 1.5M12 17l2 1.5"/></svg>',
  metro:'<svg viewBox="0 0 20 20"><path d="M3 14.5V9.5a7 7 0 0 1 14 0v5"/><rect x="6" y="7" width="8" height="7" rx="1.5"/><path d="M6 10.5h8M7.5 16.5L6 18M12.5 16.5L14 18"/></svg>',
  tram:'<svg viewBox="0 0 20 20"><path d="M7 2.5h6M10 2.5V5"/><rect x="5" y="5" width="10" height="10" rx="2"/><path d="M5 10h10M7.5 17.5L6.5 19M12.5 17.5l1 1.5"/></svg>',
  bus:'<svg viewBox="0 0 20 20"><rect x="4" y="3" width="12" height="12" rx="2"/><path d="M4 10h12M6 15v2M14 15v2"/></svg>',
  bike:'<svg viewBox="0 0 20 20"><circle cx="5" cy="13.5" r="3"/><circle cx="15" cy="13.5" r="3"/><path d="M5 13.5l3-6h5l2 6"/></svg>',
  walk:'<svg viewBox="0 0 20 20"><circle cx="11" cy="3.8" r="1.6"/><path d="M8 18l2-5 2 2v3M10 13l1-5-3 2-1 3M11 8l2 3h2.5"/></svg>',
  bed:'<svg viewBox="0 0 20 20"><path d="M2.5 15.5v-9M2.5 12h15v3.5M17.5 12v-1.5a2.5 2.5 0 0 0-2.5-2.5H9V12"/><circle cx="5.8" cy="9.6" r="1.6"/></svg>',
  passport:'<svg viewBox="0 0 20 20"><rect x="4" y="2.2" width="12" height="15.6" rx="2"/><circle cx="10" cy="8.6" r="2.9"/><path d="M7.1 8.6h5.8M10 5.7c1 1 1 4.8 0 5.8M10 5.7c-1 1-1 4.8 0 5.8M7.5 14.3h5"/></svg>'
};

var WX_SVG={
  clear:'<svg viewBox="0 0 32 32"><circle class="sun" cx="16" cy="16" r="6"/><path class="sun" d="M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2.1 2.1M22.4 22.4l2.1 2.1M24.5 7.5l-2.1 2.1M9.6 22.4l-2.1 2.1"/></svg>',
  partly:'<svg viewBox="0 0 32 32"><path class="sun" d="M11 6v2M5 12h2M6.8 7.8l1.4 1.4M15.2 7.8l-1.4 1.4"/><path class="sun" d="M9.2 15.5a4 4 0 1 1 5.6-4.5"/><path d="M11 23h12a4.2 4.2 0 0 0 .4-8.4A5.8 5.8 0 0 0 12.3 13a4.6 4.6 0 0 0-1.3 10z"/></svg>',
  cloud:'<svg viewBox="0 0 32 32"><path d="M9.5 23.5h13.5a4.5 4.5 0 0 0 .5-9A6.5 6.5 0 0 0 11 12.8a5 5 0 0 0-1.5 10.7z"/></svg>',
  rain:'<svg viewBox="0 0 32 32"><path d="M9.5 20.5h13.5a4.2 4.2 0 0 0 .4-8.4A6 6 0 0 0 11.4 10.5a4.6 4.6 0 0 0-1.9 10z"/><path d="M12 24l-1.2 3.2M17 24l-1.2 3.2M22 24l-1.2 3.2"/></svg>',
  snow:'<svg viewBox="0 0 32 32"><path d="M9.5 20.5h13.5a4.2 4.2 0 0 0 .4-8.4A6 6 0 0 0 11.4 10.5a4.6 4.6 0 0 0-1.9 10z"/><circle cx="12" cy="25.5" r="1"/><circle cx="16.5" cy="26.5" r="1"/><circle cx="21" cy="25.5" r="1"/></svg>',
  fog:'<svg viewBox="0 0 32 32"><path d="M7 13h18M5 17.5h22M8 22h16"/></svg>'
};
function wxIconFor(code,clim){
  if(code!=null){
    if(code===0)return WX_SVG.clear;
    if(code<=2)return WX_SVG.partly;
    if(code===3)return WX_SVG.cloud;
    if(code<=48)return WX_SVG.fog;
    if((code>=71&&code<=77)||(code>=85&&code<=86))return WX_SVG.snow;
    return WX_SVG.rain;
  }
  if(clim&&clim.rain>=14)return WX_SVG.rain;
  if(clim&&clim.hi>=19)return WX_SVG.partly;
  return WX_SVG.partly;
}
function wmo(c){
  var w=c===0?"晴":c<=2?"晴间多云":c===3?"阴":c<=48?"雾":c<=57?"毛毛雨":c<=67?"雨":c<=77?"雪":c<=82?"阵雨":c<=86?"阵雪":"雷雨";
  return U(w);
}

/* ---------- Place Names & Inline Markup ---------- */
function names(id){
  var p=T.places[id]||T.countries[id];if(!p)return null;
  return {zh:p.zh||p.local||p.en,lo:p.local||p.en||p.zh,en:p.en||p.local||p.zh};
}
function pn(id,plain){
  var n=names(id);if(!n)return plain?id:esc(id);
  if(NM==="local"){
    var loTxt=(/[^\u0000-\u024f]/.test(n.lo)&&n.en)?n.en:n.lo;
    return plain?loTxt:esc(loTxt);
  }
  if(plain||n.lo===n.zh)return plain?n.zh:esc(n.zh);
  return '<span class="pl" data-lo="'+esc(n.lo)+'">'+esc(n.zh)+"</span>";
}
function tx(s){
  if(s==null)return "";
  s=zhDur(String(L(s)));
  var held=[];function hold(h){held.push(h);return "\u0001"+(held.length-1)+"\u0001";}
  s=String(s).replace(/\[\[([\w-]+)\]\]/g,function(_,id){return hold(pn(id));});
  s=money(s,hold);
  s=esc(s).replace(/`([^`]+)`/g,"<code>$1</code>").replace(/\*\*([^*]+)\*\*/g,"<b>$1</b>").replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>');
  return s.replace(/\u0001(\d+)\u0001/g,function(_,i){return held[+i];});
}
/* Longer notes: blank-line-free lines become paragraphs, "- " lines a bullet list, "1. " lines a numbered list. */
function txBlock(s){
  var h="",list=null,items=[];
  function flush(){if(list)h+="<"+list+">"+items.join("")+"</"+list+">";list=null;items=[];}
  String(L(s)||"").split(/\n/).forEach(function(line){
    var m=line.match(/^\s*(?:([-•])|(\d+)[.、])\s+(.*)$/),tag=m?(m[1]?"ul":"ol"):null;
    if(!line.trim()){flush();return;}
    if(!m){flush();h+="<p>"+tx(line)+"</p>";return;}
    if(list!==tag)flush();
    list=tag;items.push("<li>"+tx(m[3])+"</li>");
  });
  flush();return h;
}
function plain(s){
  return normEnPunct(money(zhDur(String(L(s)||""))).replace(/\[\[([\w-]+)\]\]/g,function(_,id){return pn(id,true);}).replace(/\*\*|`/g,"").replace(/\[([^\]]+)\]\([^)]+\)/g,"$1"));
}

/* Hover tooltip for Chinese place names & converted amounts */
var tip=document.createElement("div");tip.className="pl-tip";tip.hidden=true;document.body.appendChild(tip);
var tipT=null;
function showTip(p){
  var r=p.getBoundingClientRect();tip.textContent=p.dataset.lo;tip.hidden=false;
  tip.style.left=Math.max(8+tip.offsetWidth/2,Math.min(innerWidth-8-tip.offsetWidth/2,r.left+r.width/2))+"px";
  tip.style.top=(r.top-6)+"px";
}
document.addEventListener("mouseover",function(e){var p=e.target.closest&&e.target.closest(".pl");if(p)showTip(p);else tip.hidden=true;});
document.addEventListener("pointerdown",function(e){if(e.pointerType!=="touch")return;var p=e.target.closest&&e.target.closest(".pl");if(!p)return;
  showTip(p);clearTimeout(tipT);tipT=setTimeout(function(){tip.hidden=true;},1600);});
document.addEventListener("scroll",function(){tip.hidden=true;},true);

/* ---------- State ---------- */
var T,DATES=[],BYDATE={},N={},GPID={},PACE={},TRIP_STATS=null,STAY_SET={},SCENIC_SET={};
var state={view:"all",date:null,sel:null,itin:"cal",phFilter:"all",phUnique:true,bgtFocus:null,guideId:null,gdFilter:"all",gdFrom:null};
var weather={};
var VIEWS={all:1,guide:1,photos:1,prep:1,money:1};

function LL(x){return typeof x==="string"?N[x]:x;}
function gPlace(id){var ll=N[id];var u="https://www.google.com/maps/search/?api=1&query="+ll[0]+"%2C"+ll[1];if(GPID[id])u+="&query_place_id="+GPID[id];return u;}
/* Google opens at most 9 places between the start and the end, so a longer route is thinned evenly. */
function gRoute(ids,m){if(ids.length>11){var all=ids;ids=[];for(var k=0;k<11;k++)ids.push(all[Math.round(k*(all.length-1)/10)]);}var c=ids.map(function(id){var p=LL(id);return p[0]+","+p[1];});return "https://www.google.com/maps/dir/?api=1&travelmode="+(m||"driving")+"&origin="+encodeURIComponent(c[0])+"&destination="+encodeURIComponent(c[c.length-1])+(c.length>2?"&waypoints="+encodeURIComponent(c.slice(1,-1).join("|")):"");}
function legOf(d){return (T.legs||[]).filter(function(l){return d>=l.from&&d<=l.to;})[0]||null;}
function cOf(d){var D=BYDATE[d];return D?D.c:(legOf(d)||{}).c;}
function colorOf(d){var c=cOf(d);return (T&&T.countries&&T.countries[c]&&T.countries[c].color)||"#1f5678";}
/* Minutes the clock moves forward going from day a's time zone to day b's (an overnight ferry into Finland: +60). */
function tzShift(a,b){
  function off(d){
    var at=new Date(d+"T12:00:00Z"),p={};
    try{new Intl.DateTimeFormat("en-CA",{timeZone:tzOf(d),hour:"2-digit",minute:"2-digit",day:"2-digit",hourCycle:"h23"}).formatToParts(at).forEach(function(x){p[x.type]=+x.value;});}catch(e){return 0;}
    var dd=p.day-at.getUTCDate();if(dd>1)dd=-1;else if(dd<-1)dd=1;
    return (dd*1440+p.hour*60+p.minute)-720;
  }
  return off(b)-off(a);
}
function tzOf(d){
  var c=T&&T.countries&&T.countries[cOf(d)];
  if(c&&c.tz)return c.tz;
  var ks=T&&T.countries?Object.keys(T.countries):[];
  for(var i=0;i<ks.length;i++){if(T.countries[ks[i]]&&T.countries[ks[i]].tz)return T.countries[ks[i]].tz;}
  return browserTz();
}
function day(){return BYDATE[state.date]||null;}
function dayNum(d){var i=DATES.indexOf(d);return i>=0?i+1:1;}
/* A flight's length as its note gives it ("3h 55m"): its two clocks are in different time zones. Not "+6h", the zone change. */
function noteMins(s){
  if(s.mode!=="flight"||(s.path||[]).length>2)return 0;
  var m=String(s.note||"").match(/(?:^|[^+\-−\d])(\d+)\s*h(?:\s*(\d+)\s*m)?/i);return m?+m[1]*60+ +(m[2]||0):0;
}
function dur(s){if(s.mins)return s.mins;var fm=noteMins(s);if(fm)return fm;if(!s.start||!s.end)return 0;var d=mins(s.end)-mins(s.start);return d<0?d+1440:d;}
function liveDate(){for(var i=0;i<DATES.length;i++){if(nowIn(tzOf(DATES[i])).date===DATES[i])return DATES[i];}return null;}
function dayLabel(d){var D=BYDATE[d];return D?plain(D.short||D.title):U("规划中");}

/* Truthful stay helper: final departure day may set stay solely as a weather coordinate anchor */
function stayOf(D){
  if(!D||!D.stay)return null;
  if(D.date===T.dates.end||/^无|^none/i.test(D.stayNote||""))return null;
  return D.stay;
}

/* ---------- Informative Image Loading Progress ---------- */
function trackImages(rootEl,barId,labelFn){
  var bar=$(barId);if(!bar||!rootEl)return;
  var vh=(window.innerHeight||900)*1.5;
  var imgs=[].slice.call(rootEl.querySelectorAll("img")).filter(function(im){
    if(im.complete)return false;
    var r=im.getBoundingClientRect();
    return r.bottom>0&&r.top<vh;
  });
  if(!imgs.length){bar.hidden=true;return;}
  var total=imgs.length,done=0,shown=false,tm=setTimeout(function(){
    if(done<total){shown=true;bar.hidden=false;paint();}
  },220);
  function paint(){
    var pct=Math.max(10,Math.round(done/total*100));
    bar.innerHTML='<div class="load-bar-head"><span class="mono">'+esc(labelFn(done,total))+'</span><span class="mono">'+pct+'%</span></div><div class="progress-line"><span style="width:'+pct+'%"></span></div>';
  }
  function tick(){
    done++;
    if(shown)paint();
    if(done>=total){clearTimeout(tm);setTimeout(function(){bar.hidden=true;},160);}
  }
  imgs.forEach(function(im){
    im.addEventListener("load",tick,{once:true});
    im.addEventListener("error",tick,{once:true});
  });
}

/* ---------- Index & Boot ---------- */
function index(trip){
  T=trip;
  T.places=T.places||{};T.countries=T.countries||{};T.legs=T.legs||[];T.days=T.days||[];
  T.bookings=T.bookings||[];T.prep=T.prep||[];T.sources=T.sources||[];
  AIRLINES=Object.assign({},AIRLINES_BUILTIN,T.airlines);
  TRANSIT_OPS=Object.assign({},TRANSIT_OPS_BUILTIN,T.transitOps);
  N={};GPID={};DATES=[];BYDATE={};PACE={};UTIL_CACHE=null;STAY_SET={};SCENIC_SET={};
  Object.keys(T.places).forEach(function(k){N[k]=T.places[k].ll;if(T.places[k].gid)GPID[k]=T.places[k].gid;});
  for(var d=T.dates.start;d<=T.dates.end;d=addDays(d,1))DATES.push(d);
  T.days.forEach(function(D){
    BYDATE[D.date]=D;var n=0;
    if(D.stay)STAY_SET[D.stay]=1;
    D.segs.forEach(function(s,i){
      s.i=i;if(s.t==="stop"){s.num=++n;if(/^(visit|sight|hike|glacier|water|city)$/.test(s.kind||""))SCENIC_SET[s.place]=1;}
      s.pts=s.geom?decode(s.geom):(s.t==="move"?s.path.map(LL):null);
    });
    (D.options||[]).forEach(function(o){o.pts=o.geom?decode(o.geom):null;});
    PACE[D.date]=pace(D);
  });
  GUIDE_CITIES=deriveGuideCities();
  TRIP_STATS=calcTripStats();
  drawnFor=null;FOCUS_GRP=null;/* both hold the old plan's items */
}

function boot(trip){
  pinSize(store("nt-pin"));
  var bs=$("bootState");if(bs)bs.hidden=true;
  index(trip);
  loadFx();renderCur();applyTheme();applyNames();applyStatic();
  renderHeader();renderAll();renderStrip();renderGuide();renderPhotos();renderPrep();renderMoney();

  var h=decodeURIComponent(location.hash.slice(1)),saved=store("nt-pos")||{};
  var gMatch=h.indexOf("guide/")===0?h.slice(6):null;
  if(gMatch&&T.places[gMatch])state.guideId=gMatch;
  var live=liveDate(),date=BYDATE[h]||DATES.indexOf(h)>=0?h:live||saved.date||T.dates.start;
  var view=gMatch?"guide":VIEWS[h]?h:DATES.indexOf(h)>=0||live?"day":VIEWS[saved.view]||saved.view==="day"?saved.view:"all";
  setView(view,date);
  loadMap();
  if(!isGuest()&&backendAvailable()&&hasCreds()){loadVault();loadHotels();}
  if(OUT.length&&hasCreds())flush();
  paintOnline();
  if(SEENQ.length&&seenSync())flushSeen().catch(function(){});
  setInterval(nowTick,60000);
  window.addEventListener("hashchange",function(){
    var hh=decodeURIComponent(location.hash.slice(1));
    if(hh.indexOf("guide/")===0){var gid=hh.slice(6);if(T.places[gid]){state.guideId=gid;setView("guide");renderGuide();return;}}
    if(hh==="guide"&&(state.view!=="guide"||state.guideId)){state.guideId=null;setView("guide");renderGuide();return;}
    if(DATES.indexOf(hh)>=0&&!(state.view==="day"&&state.date===hh))setView("day",hh);
    else if(VIEWS[hh]&&state.view!==hh)setView(hh);
  });

  window.tripApp={
    context:function(){var c=viewContext(),pp=passportText();if(pp)c.passport=pp;return c;},
    lang:function(){return en()?"en":"zh";},
    place:mapPlace,
    photos:function(id,k){var phs=photosOf(id);if(phs.length)openLb(phs.map(function(ph){return {s:{place:id},ph:ph};}),k||0);},
    goTo:goToPlace,
    suggestions:buildChatSuggestions
  };
  function viewContext(){
    var D=day(),s=D&&state.sel!=null?D.segs[state.sel]:null;
    var lang=en()?"en":"zh",curTxt=curContext();
    if(state.view==="prep")return {lang:lang,currency:curTxt,day:"Prep",looking_at:"visas, bookings and checklists"};
    if(state.view==="photos")return {lang:lang,currency:curTxt,day:"Photos",looking_at:"photographic archive"};
    if(state.view==="guide")return {lang:lang,currency:curTxt,day:"Guide",looking_at:state.guideId?("deep-dive guide for "+pn(state.guideId,true)):"city portraits and landmark stories"};
    if(state.view==="all")return {lang:lang,currency:curTxt,day:"Overview",looking_at:"route legs, "+DATES.length+"-day calendar, highlights, readiness and cost estimate"};
    if(state.view==="money")return {lang:lang,currency:curTxt,day:"Ledger",looking_at:"shared expense ledger"};
    return {lang:lang,currency:curTxt,day:state.date+" · "+(D?plain(D.title):"being planned"),looking_at:s?(s.t==="move"?rideWord(s)+" "+moveLabel(s,true):s.num+". "+plain(s.name||"[["+s.place+"]]")):"whole day"};
  }
  document.dispatchEvent(new CustomEvent("trip:lang"));
  document.dispatchEvent(new CustomEvent("trip:view"));
  document.dispatchEvent(new CustomEvent("trip:ready"));
}

function buildChatSuggestions(){
  if(!T)return [];
  if(T.chatSuggestions){
    if(Array.isArray(T.chatSuggestions))return T.chatSuggestions.map(function(s){return plain(s);});
    var list=T.chatSuggestions[en()?"en":"zh"];
    if(Array.isArray(list)&&list.length)return list;
  }
  var S=TRIP_STATS||calcTripStats(),out=[];
  var hikeStop=null;
  T.days.forEach(function(D){D.segs.forEach(function(s){
    if(!hikeStop&&s.t==="stop"&&(s.kind==="hike"||s.kind==="glacier")&&s.place)hikeStop=s;
  });});
  if(hikeStop){
    var hName=pn(hikeStop.place,true);
    out.push(en()?"What should we know and pack for "+hName+"?":"去"+hName+"要注意什么？需要准备哪些装备？");
  }else if(S.driveCnt>0){
    out.push(en()?"What road, parking, and fuel tips should we watch for?":"沿途自驾的路况、停车和加油要注意什么？");
  }else{
    out.push(en()?"Which days have the fullest pace, and how could we ease them?":"哪几天的节奏最满，怎么微调更轻松？");
  }

  var done=bookedIds(),unbooked=shownBookings().filter(function(b){return !done[b.id];});
  var stayBk=unbooked.filter(function(b){return /stay|住宿|hotel|酒店|木屋|cabin/i.test(b.id+" "+(b.what||""));})[0]||unbooked[0];
  if(stayBk){
    var bShort=plain(stayBk.what).split(/[:：—–]/)[0].trim();
    out.push(en()?"We booked "+bShort+" — mark it as booked":"我们订好「"+bShort+"」了，标记已订");
  }

  var mIdx=(+T.dates.start.slice(5,7)||1)-1;
  var topC=S.countries.slice(0,2).map(function(c){var co=T.countries[c]||{};return en()?(co.en||pn(c,true)):(co.zh||pn(c,true));});
  if(topC.length){
    out.push(en()
      ?"What layers and gear should we pack for "+topC.join(" & ")+" in "+MON_FULL[mIdx]+"?"
      :(mIdx+1)+" 月去"+topC.join("、")+"要带哪些衣物和装备？");
  }

  if(hasEntry()){
    out.push(en()?"Walk me through the visa timeline and entry steps for this trip":"帮我梳理这趟行程的签证申请时间线与入境材料");
  }else{
    out.push(en()?"Which flights, stays, or tickets should we lock in first?":"帮我按截止时间梳理最优先要订的项目");
  }
  return out.slice(0,4);
}

/* ---------- Trip Stats & Overview Header ---------- */
function bookedIds(){var d=store("nt-booked")||{},o={};T.bookings.forEach(function(b){if(b.booked||d[b.id])o[b.id]=1;});return o;}

function calcTripStats(){
  var days=DATES.length,nights=Math.max(1,days-1),cList=[],cSeen={},curSeen={};
  DATES.forEach(function(d){
    var c=cOf(d);
    if(c&&!cSeen[c]){cSeen[c]=1;cList.push(c);}
    var cu=countryCur(c);
    if(cu)curSeen[cu]=1;
  });
  var driveKm=0,driveMins=0,driveCnt=0,flights=0,ferries=0,trains=0,buses=0,hikes=0,glaciers=0,falls=0,outdoorStops=0;
  var seenGl={},seenFall={},maxLat=-90,minLat=90,northPlace=null,northDate=T.dates.start,southPlace=null,southDate=T.dates.start,firstHikeDate=T.dates.start,hasHike=false;
  T.days.forEach(function(D){
    D.segs.forEach(function(s){
      var m=dur(s);
      if(s.t==="move"){
        if(s.mode==="drive"){
          driveCnt++;driveMins+=m;var k=s.km||0;
          if(!k&&s.pts&&s.pts.length>1){for(var p=1;p<s.pts.length;p++)k+=km(s.pts[p-1],s.pts[p]);}
          driveKm+=k;
        }else if(s.mode==="flight")flights++;
        else if(s.mode==="ferry")ferries++;
        else if(s.mode==="train")trains++;
        else if(s.mode==="bus")buses++;
      }else{
        if(OUTDOORS[s.kind])outdoorStops++;
        if(s.kind==="hike"){hikes++;if(!hasHike){hasHike=true;firstHikeDate=D.date;}}
        if(s.kind==="glacier"&&s.place&&!seenGl[s.place]){seenGl[s.place]=1;glaciers++;}
        var pl=T.places[s.place]||{};
        if(s.place&&!seenFall[s.place]&&(/foss|fossen|waterfall|falls|cascad|catarat/i.test(s.place+" "+(pl.en||"")+" "+(pl.local||""))||/瀑布/.test(pl.zh||""))){
          seenFall[s.place]=1;falls++;
        }
        if(s.place&&N[s.place]&&!isUtilStop(s.place)){
          if(N[s.place][0]>maxLat){maxLat=N[s.place][0];northPlace=s.place;northDate=D.date;}
          if(N[s.place][0]<minLat){minLat=N[s.place][0];southPlace=s.place;southDate=D.date;}
        }
      }
    });
  });
  if(!northPlace){
    var pks=Object.keys(N);
    pks.forEach(function(pid){
      if(!N[pid])return;
      if(N[pid][0]>maxLat){maxLat=N[pid][0];northPlace=pid;}
      if(N[pid][0]<minLat){minLat=N[pid][0];southPlace=pid;}
    });
  }
  var sunTotalMins=0,maxSunLen=0,maxSunDate=T.dates.start;
  DATES.forEach(function(d){
    var id=wxPlace(d);
    if(id&&N[id]){
      var st=sunTimes(d,N[id][0],N[id][1],tzOf(d));
      var len=st.polar==="day"?1440:st.polar==="night"?0:(st.len||0);
      sunTotalMins+=len;
      if(len>maxSunLen){maxSunLen=len;maxSunDate=d;}
    }
  });
  var arcticKm=Math.round(Math.abs(66.563-maxLat)*111.2);
  var overnightCruise=(T.bookings||[]).some(function(b){return /过夜邮轮|overnight\s*(cruise|ferry|ship)|silja\s*symphony/i.test(b.id+" "+(b.what||""));})
    ||T.days.some(function(D){return /过夜邮轮|overnight\s*(cruise|ferry|ship)/i.test(D.stayNote||"");});
  var stayNights=Math.max(1,nights-(overnightCruise?1:0));
  return {
    days:days,nights:nights,stayNights:stayNights,overnightCruise:overnightCruise,
    countries:cList,currencies:Math.max(1,Object.keys(curSeen).length),
    driveKm:Math.round(driveKm),driveHrs:Math.round(driveMins/60),driveCnt:driveCnt,
    flights:flights,ferries:ferries,trains:trains,buses:buses,
    hikes:hikes,glaciers:glaciers,falls:falls,outdoorStops:outdoorStops,
    maxLat:maxLat>-90?maxLat:0,minLat:minLat<90?minLat:0,
    northPlace:northPlace,northDate:northDate,southPlace:southPlace,southDate:southDate,arcticKm:arcticKm,
    sunHrs:Math.round(sunTotalMins/60),maxSunLen:maxSunLen,maxSunDate:maxSunDate,firstHikeDate:firstHikeDate
  };
}

function renderHeader(){
  var S=TRIP_STATS||calcTripStats();
  var fullTitle=en()&&T.titleEn?T.titleEn:(T.title||T.titleEn||"Trip Planner");
  document.title=fullTitle;
  document.documentElement.lang=en()?"en":"zh-Hans";

  var brandZh=T.brand||String(T.title||"行程").replace(/\s+\d{4}$/,"");
  var brandEn=T.brandEn||String(T.titleEn||T.title||"Trip").replace(/\s+\d{4}$/,"");
  if($("brandName"))$("brandName").textContent=en()?brandEn:brandZh;
  if($("brandLink")){$("brandLink").setAttribute("aria-label",fullTitle);$("brandLink").setAttribute("href","#all");}
  if($("metaDesc")&&T.lede)$("metaDesc").setAttribute("content",plain(T.lede).slice(0,180));

  var archiveList=archivePhotos(false),guideList=allGuideItems();
  var hasPrepData=!!((T.bookings&&T.bookings.length)||(T.prep&&T.prep.length)||hasEntry());
  if($("guideTab"))$("guideTab").hidden=!guideList.length;
  if($("photosTab"))$("photosTab").hidden=!archiveList.length;
  if($("prepTab"))$("prepTab").hidden=isGuest()||!hasPrepData;
  applyAccessUI();

  var cNames=S.countries.map(function(c){var co=T.countries[c]||{};return en()?(co.en||c):(co.zh||co.en||c);});
  var ttl=en()&&T.titleEn?T.titleEn:(T.title||T.titleEn||"");
  var multi=cNames.length>1;
  $("eyebrow").textContent=multi?ttl:"";
  $("eyebrow").hidden=!multi||!ttl;
  /* one span per country with its "·" after it, so the dot that would end a line can be hidden (heroWrap) */
  $("title").innerHTML=multi?cNames.map(function(n,i){return '<span class="tn">'+esc(n)+(i<cNames.length-1?'<i class="tsep">·</i>':'')+'</span>';}).join(" "):esc(ttl||cNames[0]||"");
  var d0=T.dates.start,d1=T.dates.end;
  $("ovDates").textContent=cnDate(d0)+" – "+cnDate(d1)+(en()?", "+d1.slice(0,4):"")+" · "+U(S.nights===1?"{d} 天 1 晚":"{d} 天 {n} 晚",{d:S.days,n:S.nights});
  $("lede").innerHTML=tx(T.lede);
  $("lede").hidden=!T.lede;
  $("lede").classList.toggle("open",!!state.ledeOpen);
  requestAnimationFrame(heroWrap);

  var live=liveDate(),today=homeToday(),dGo=daysBetween(today,T.dates.start);
  var P=prepStats();
  var ctaDate=live||T.dates.start;
  var ctaLabel=live?U("查看今日行程"):U("浏览每日行程");

  var cnt="";
  if(dGo>0)cnt='<b>'+dGo+'</b><span>'+esc(U(dGo===1?"天后出发 ":"天后出发"))+'</span>';
  else if(today<=T.dates.end)cnt='<b>'+(1-dGo)+'<small>/'+S.days+'</small></b><span>'+esc(U("旅途中 · 第几天"))+'</span>';
  $("ovCount").innerHTML=cnt;$("ovCount").hidden=!cnt;

  var nextBk=P.later[0]||P.now[0]||null,open=P.shown.length-P.booked.length;
  var nx="";
  var firstDay=(T.days||[])[0];
  if(isGuest()&&!live&&firstDay){
    nx='<span class="ov-lbl">'+esc(U("第一天"))+'</span><b class="ov-next-t">'+tx(firstDay.title)+'</b>';
  }else if(live){
    nx='<span class="ov-lbl">'+esc(U("今天"))+'</span><b class="ov-next-t">'+tx(BYDATE[live].title)+'</b>';
  }else if(nextBk){
    var shortBk=bkShort(nextBk.what),od=nextBk.opens&&nextBk.opens.slice(0,10);
    var when=od&&od>today?U("{d}起开放（{n} 天后）",{d:cnDate(od),n:daysBetween(today,od)}):U("现在可订");
    nx='<span class="ov-lbl">'+esc(U("下一件事"))+'</span>'+
      '<button type="button" class="ov-next-t" data-booking="'+esc(nextBk.id)+'">'+esc(shortBk)+' · <span class="nw">'+esc(when)+'</span></button>'+
      '<p>'+(nextBk.when?tx(nextBk.when)+(open>1&&!/[。.!！?？]\s*$/.test(plain(nextBk.when))?(en()?". ":"。"):" "):'')+(open>1?esc(U("另有 {n} 项预订还没完成。",{n:open-1})):'')+'</p>';
  }else if(P.shown.length){
    nx='<span class="ov-lbl ok">'+esc(U("准备"))+'</span><b class="ov-next-t">'+esc(U("全部 {n} 项预订已完成",{n:P.shown.length}))+'</b>';
  }
  $("heroActions").innerHTML=nx+
    '<div class="ov-acts"><button type="button" class="btn-primary" data-date="'+esc(ctaDate)+'">'+esc(ctaLabel)+' →</button>'+
    (P.shown.length?'<button type="button" class="btn-secondary" data-go-view="prep">'+esc(U("打开准备清单"))+'</button>':'')+'</div>';
}


/* ---------- 6-Tile Telemetry Card (#funNums) ---------- */
function fmtLat(v){return Math.abs(v).toFixed(1)+"°"+(v>=0?"N":"S");}
function renderFunNums(){
  var box=$("funNums");if(!box||!T)return;
  var S=TRIP_STATS||calcTripStats();
  var latLbl,latVal,latSub,latAct;
  if(S.maxLat>=55&&S.northPlace){
    latLbl=U("最北纬度");
    latVal=fmtLat(S.maxLat);
    latSub=S.maxLat<66.563?U("{p} · 距北极圈 {k} km",{p:pn(S.northPlace,true),k:Math.max(1,S.arcticKm)}):U("{p} · 北极圈以北 {k} km",{p:pn(S.northPlace,true),k:Math.max(1,S.arcticKm)});
    latAct='data-jewel="'+esc(S.northPlace)+'" data-jdate="'+esc(S.northDate)+'"';
  }else if(S.minLat<=-45&&S.southPlace){
    latLbl=U("最南纬度");
    latVal=fmtLat(S.minLat);
    latSub=pn(S.southPlace,true);
    latAct='data-jewel="'+esc(S.southPlace)+'" data-jdate="'+esc(S.southDate)+'"';
  }else{
    latLbl=U("纬度跨度");
    latVal=Math.abs(S.maxLat-S.minLat)<0.4?fmtLat(S.maxLat):(fmtLat(S.minLat)+"–"+fmtLat(S.maxLat));
    latSub=S.northPlace?pn(S.northPlace,true):"";
    latAct=S.northPlace?'data-jewel="'+esc(S.northPlace)+'" data-jdate="'+esc(S.northDate)+'"':'data-scroll="itinSec"';
  }

  var mStart=+T.dates.start.slice(5,7)||7;
  var isSummer=(S.maxLat>=0&&mStart>=6&&mStart<=8)||(S.minLat<0&&(mStart===12||mStart<=2));
  var roadTile=S.driveCnt>0
    ?{cls:"ice",ic:ICON.drive,act:'data-scroll="routeSec"',lbl:U("公路自驾"),val:S.driveKm.toLocaleString("en-US")+" km",sub:U("约 {h} 小时车程 · {s} 段",{h:S.driveHrs,s:S.driveCnt})}
    :{cls:"ice",ic:ICON.train,act:'data-scroll="routeSec"',lbl:U("城际交通"),val:(S.flights+S.ferries+S.trains+S.buses)+"",sub:U("{s} 段大交通",{s:S.flights+S.ferries+S.trains+S.buses})};
  var seaVal=S.ferries>0?U("{f} 航班 · {b} 渡轮",{f:S.flights,b:S.ferries}):U("{f} 趟航班",{f:S.flights});
  var seaSub=S.overnightCruise?U("{t} 趟火车 · 1 晚过夜邮轮",{t:S.trains}):U("{t} 趟火车",{t:S.trains});
  var natureBits=[S.falls?U("{w} 座瀑布",{w:S.falls}):"",S.glaciers?U("{g} 处冰川",{g:S.glaciers}):""].filter(Boolean);
  var natureSub=natureBits.length?natureBits.join(" · "):U("{n} 处自然风物",{n:S.outdoorStops});
  var natureTile=(S.hikes||S.falls||S.glaciers)
    ?{cls:"moss",ic:ICON.peak,act:'data-scroll="jewelsSec"',lbl:S.glaciers?U("徒步与冰川"):U("徒步与户外"),val:U("{h} 段徒步",{h:S.hikes}),sub:natureSub}
    :{cls:"moss",ic:ICON.peak,act:'data-scroll="jewelsSec"',lbl:U("户外与奇观"),val:U("{n} 处自然风物",{n:S.outdoorStops}),sub:""};

  var nPh=archivePhotos(false).length;
  var tiles=[
    nPh?{cls:"",ic:ICON.globe,act:'data-go-view="photos"',lbl:U("留影"),val:U("{n} 张",{n:nPh}),sub:U("沿途留影")}:
    {cls:"",ic:ICON.globe,act:'data-scroll="itinSec"',lbl:U("行程跨度"),val:S.countries.length>1?U("{d} 天 · {c} 国",{d:S.days,c:S.countries.length}):U("{d} 天",{d:S.days}),sub:U("{n} 晚 · {u} 种货币",{n:S.nights,u:S.currencies})},
    roadTile,
    {cls:"",ic:ICON.ferry,act:'data-go-view="prep"',lbl:U("航海与铁道"),val:seaVal,sub:seaSub},
    natureTile,
    {cls:"ice",ic:ICON.north,act:latAct,lbl:latLbl,val:latVal,sub:latSub},
    {cls:"sun",ic:ICON.sun,act:'data-date="'+esc(S.maxSunDate)+'"',lbl:U(isSummer?"盛夏日照":"沿途日照"),val:en()?"~"+S.sunHrs+" h":"约 "+S.sunHrs+" 小时",sub:U("最长白昼 {t}（{d}）",{t:hmS(S.maxSunLen),d:md(S.maxSunDate)})}
  ];
  /* A number stays on the same line as its unit ("8 渡轮", "83 km"). */
  function nb(v){return String(v==null?"":v).replace(/(\d) /g,"$1\u00a0");}
  tiles.forEach(function(t){t.val=nb(t.val);t.sub=nb(t.sub);});
  box.innerHTML=tiles.map(function(t){
    return '<button type="button" class="fn-cell'+(t.cls?" "+t.cls:"")+'" '+t.act+'>'+
      '<span class="fn-lbl">'+esc(t.lbl)+'</span>'+
      '<span class="fn-val">'+esc(t.val)+'</span>'+
      '<span class="fn-sub"'+(t.sub?' title="'+esc(t.sub)+'"':'')+'>'+esc(t.sub)+'</span></button>';
  }).join("");
}

/* ---------- Highlights Strip (#jewelsSec — Auto-curated or overridden via T.highlights) ---------- */
function stopHighlightNote(s,D){
  var pl=T.places[s.place]||{};
  if(s.tagline||pl.tagline)return plain(s.tagline||pl.tagline);
  var lg=legOf(D.date);
  var region=lg?plain(lg.short||lg.title):pn(D.c,true);
  var durTxt=dur(s)>=30?hmS(dur(s)):"";
  return [kindLabel(s.kind),durTxt,region].filter(Boolean).join(" · ");
}

function pickHeroPlates(){
  var byPlace={},cands=[];
  T.days.forEach(function(D){D.segs.forEach(function(s){
    if(s.t!=="stop"||!s.place||!SCENIC[s.kind]||isUtilStop(s.place))return;
    var phs=photosOf(s.place);if(!phs.length)return;
    if(byPlace[s.place])return;
    var sto=(T.places[s.place]||{}).story||[];
    var score=(D.hero===s.place?8:0)+(s.kind==="hike"||s.kind==="glacier"?5:s.kind==="water"?4:s.kind==="visit"||s.kind==="sight"?3:2)+Math.min(3,phs.length)+Math.min(3,sto.length)+(dur(s)>=90?1:0);
    var rec={id:s.place,date:D.date,dayIdx:dayNum(D.date),c:D.c,ph:phs[0],s:s,D:D,score:score,seq:cands.length};
    byPlace[s.place]=rec;
    cands.push(rec);
  });});

  if(Array.isArray(T.highlights)&&T.highlights.length){
    var custom=[];
    T.highlights.forEach(function(item){
      var id=typeof item==="string"?item:Array.isArray(item)?item[0]:item&&item.place;
      var hit=id&&byPlace[id];if(!hit)return;
      var note=Array.isArray(item)?(en()?(item[2]||item[1]):(item[1]||item[2]))
        :(item&&typeof item==="object"?(en()?(item.en||item.note||item.zh):(item.zh||item.note||item.en)):null);
      custom.push({id:id,date:hit.date,dayIdx:hit.dayIdx,c:hit.c,ph:hit.ph,note:note?plain(note):stopHighlightNote(hit.s,hit.D),seq:hit.seq});
    });
    if(custom.length){
      custom.sort(function(a,b){return a.seq-b.seq;});
      return custom;
    }
  }

  var maxPick=13,picked=[],pickedIds={},pickedDays={};
  var sorted=cands.slice().sort(function(a,b){return b.score-a.score||a.seq-b.seq;});
  /* Ensure every visited country with scenic photos gets a highlight first */
  (TRIP_STATS||calcTripStats()).countries.forEach(function(c){
    var top=sorted.filter(function(x){return x.c===c&&!pickedIds[x.id];})[0];
    if(top&&picked.length<maxPick){picked.push(top);pickedIds[top.id]=1;pickedDays[top.date]=1;}
  });
  /* Fill remaining slots across distinct days first, then highest remaining score */
  sorted.forEach(function(x){
    if(picked.length>=maxPick||pickedIds[x.id]||pickedDays[x.date])return;
    picked.push(x);pickedIds[x.id]=1;pickedDays[x.date]=1;
  });
  sorted.forEach(function(x){
    if(picked.length>=maxPick||pickedIds[x.id])return;
    picked.push(x);pickedIds[x.id]=1;
  });
  picked.sort(function(a,b){return a.seq-b.seq;});
  return picked.map(function(x){
    return {id:x.id,date:x.date,dayIdx:x.dayIdx,c:x.c,ph:x.ph,note:stopHighlightNote(x.s,x.D)};
  });
}

function renderJewels(){
  var box=$("jewels"),sec=$("jewelsSec");if(!box||!sec)return;
  var plates=pickHeroPlates();
  if(!plates.length){sec.hidden=true;return;}
  sec.hidden=false;
  box.innerHTML=plates.map(function(p){
    var col=(T.countries[p.c]||{}).color||"#1f5678";
    var tag=md(p.date)+" · "+pn(p.c,true);
    /* a viewpoint whose day is over gets the game's postmark: unlocked */
    var seen=nowIn(tzOf(p.date)).date>p.date;
    return '<button type="button" class="jewel'+(seen?" jw-seen":"")+'" role="listitem" style="--c:'+esc(col)+'" data-jewel="'+esc(p.id)+'" data-jdate="'+esc(p.date)+'">'+
      '<div class="jw-img"><span class="img-tag"><span class="dot" style="--c:'+esc(col)+'"></span>'+esc(tag)+'</span>'+img(p.ph,500)+
      (seen?'<img class="jw-stamp" src="img/genshin/stamp.webp" alt="'+esc(U("观景点已解锁"))+'" title="'+esc(U("观景点已解锁"))+'" width="68" height="40">':'')+'</div>'+
      '<div class="jw-body"><b>'+esc(pn(p.id,true))+'</b><small>'+esc(p.note)+'</small></div></button>';
  }).join("");
  syncJewelArrows();
}
function syncJewelArrows(){
  var box=$("jewels"),p=$("jPrev"),n=$("jNext");if(!box||!p||!n)return;
  p.disabled=box.scrollLeft<=4;
  n.disabled=box.scrollLeft+box.clientWidth>=box.scrollWidth-4;
}
$("jPrev").addEventListener("click",function(){$("jewels").scrollBy({left:-440,behavior:"smooth"});});
$("jNext").addEventListener("click",function(){$("jewels").scrollBy({left:440,behavior:"smooth"});});
$("jewels").addEventListener("scroll",syncJewelArrows,{passive:true});

/* Overview hero after layout: hide the "·" before a country name that starts a line, and offer "show more" only
   when the summary is longer than its clamp. */
function heroWrap(){
  /* the dot is hidden with visibility, which keeps every width the same, so hiding it can't move a name to another line */
  var tn=document.querySelectorAll("#title .tn");
  [].forEach.call(tn,function(sp,i){var nx=tn[i+1];sp.classList.toggle("le",!!nx&&nx.offsetTop>sp.offsetTop+2);});
  var l=$("lede"),b=$("ledeMore");if(!l||!b)return;
  var open=l.classList.contains("open");
  b.hidden=l.hidden||(!open&&l.scrollHeight<=l.clientHeight+2);
  b.textContent=open?U("收起"):U("展开全文");b.setAttribute("aria-expanded",open);
}
var heroT=null;function heroLater(){clearTimeout(heroT);heroT=setTimeout(heroWrap,80);}
addEventListener("resize",heroLater,{passive:true});
if(window.ResizeObserver)new ResizeObserver(heroLater).observe($("title"));
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(heroLater);
$("ledeMore").addEventListener("click",function(){state.ledeOpen=!$("lede").classList.contains("open");$("lede").classList.toggle("open",state.ledeOpen);heroWrap();});

/* ---------- Overview Render ---------- */
function renderAll(){
  var S=TRIP_STATS||calcTripStats();
  renderHeader();
  renderFunNums();

  /* Route legs in the hero, one chip per leg: a click goes down to that leg's card below. */
  $("ribbon").style.setProperty("--n",T.legs.length);
  $("ribbon").innerHTML=T.legs.map(function(l,li){
    var n=daysBetween(l.from,l.to)+1;
    var col=(T.countries[l.c]||{}).color||"#1f5678";
    var shortName=plain(l.short||l.title);
    var sameDay=l.from===l.to,sameMon=l.from.slice(5,7)===l.to.slice(5,7);
    var dateRng=sameDay?md(l.from):(md(l.from)+"–"+(sameMon?(+l.to.slice(8,10)):md(l.to)));
    var sub=dateRng+" · "+(en()?n+"d":n+"天");
    return '<button type="button" class="rt" data-leg-go="'+li+'" style="--c:'+esc(col)+'">'+
      '<span class="rt-bar"></span>'+
      '<b>'+esc(shortName)+'</b>'+
      '<small>'+esc(sub)+'</small>'+
    '</button>';
  }).join("");

  renderItinerarySection();
  renderPaceSum();
  renderJewels();
  renderReady();
  renderBudget();
  if($("logSec"))$("logSec").hidden=isGuest();

  /* 04 / ROUTE LEGS */
  var routeSec=$("routeSec");
  if(routeSec)routeSec.hidden=!T.legs.length;
  var lh=$("legsHeading");
  if(lh)lh.textContent=S.countries.length>1?U("{c} 国 {l} 段详情",{c:S.countries.length,l:T.legs.length}):U("{l} 段路线详情",{l:T.legs.length});
  $("routeSummary").textContent=S.overnightCruise
    ?U("{d} 天 · {n} 晚（{s} 晚住宿 + 1 晚过夜邮轮） · 自驾 {k} km · {f} 趟航班 · {b} 趟渡轮",{d:S.days,n:S.nights,s:S.stayNights,k:S.driveKm.toLocaleString("en-US"),f:S.flights,b:S.ferries})
    :(S.driveCnt>0
      ?U("{d} 天 · {n} 晚 · 自驾 {k} km · {f} 趟航班",{d:S.days,n:S.nights,k:S.driveKm.toLocaleString("en-US"),f:S.flights})
      :U("{d} 天 · {n} 晚 · {f} 趟航班 · {t} 趟火车",{d:S.days,n:S.nights,f:S.flights,t:S.trains}));

  $("legs").innerHTML=T.legs.map(function(l,li){
    var n=daysBetween(l.from,l.to)+1,lp=legPhotos(l).slice(0,4);
    var col=(T.countries[l.c]||{}).color||"#1f5678";
    var spanMono=esc("0"+(li+1)+" · "+mdPad(l.from)+"–"+mdPad(l.to))+'<span class="leg-d">'+esc(dShort(n))+'</span>';
    return '<details class="leg-row" style="--c:'+esc(col)+'" data-leg-idx="'+li+'">'+
      '<summary class="leg-sum">'+
        '<span class="leg-meta mono">'+spanMono+'</span>'+
        '<span class="leg-main"><span class="leg-title">'+tx(l.title)+'</span>'+(l.body?'<span class="leg-brief">'+tx(l.body)+'</span>':'')+'</span>'+
        '<span class="leg-right"><span class="mono">'+esc(U("展开详情"))+'</span><svg class="b-chev" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5"/></svg></span>'+
      '</summary>'+
      '<div class="leg-body">'+
        (lp.length?'<div class="leg-imgs">'+lp.map(function(x,k){
          return '<figure class="img-frame leg-img" tabindex="0" role="button" data-leg="'+li+'" data-k="'+k+'"><span class="img-tag">'+esc(mdPad(x.date||l.from))+'</span>'+img(x.ph,600)+'</figure>';
        }).join("")+'</div>':'')+
        (l.items&&l.items.length?'<ul class="leg-days-ul">'+l.items.map(function(x){return '<li>'+tx(x)+'</li>';}).join("")+'</ul>':'')+
        (l.pay&&l.pay.length?'<div class="leg-pay"><h5>'+esc(U("吃饭付钱"))+'</h5><ul class="tips">'+l.pay.map(function(x){return '<li>'+tx(x)+'</li>';}).join("")+'</ul></div>':'')+
        '<div><button type="button" class="text-link" data-date="'+esc(l.from)+'">'+esc(U("进入该段 →"))+' ('+cnDate(l.from)+')</button></div>'+
      '</div></details>';
  }).join("");
}

/* Scroll to a leg's card in 04 / ROUTE LEGS, open it and flash its edge so the eye lands on it. */
function goLeg(i){
  var det=document.querySelector('#legs .leg-row[data-leg-idx="'+i+'"]');if(!det)return;
  /* Other open legs shut at once, not animated, so the card doesn't move while the page scrolls to it. */
  document.querySelectorAll("#legs .leg-row[open]").forEach(function(o){
    if(o===det)return;if(o._anim){o._anim.cancel();o._anim=null;}o.open=false;o.classList.remove("is-closing");
  });
  if(!det.open||det.classList.contains("is-closing"))toggleDetails(det,true);
  det.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
  det.classList.remove("hit");void det.offsetWidth;det.classList.add("hit");
  setTimeout(function(){det.classList.remove("hit");},1600);
}

function portCode(id){
  if(!id||typeof id!=="string")return "";
  var pl=T.places[id];
  if(pl&&pl.code)return String(pl.code).toUpperCase();
  if(/^[a-z]{3}$/i.test(id))return id.toUpperCase();
  var base=id.replace(/_(port|terminal|olympia|west_terminal|harbor|harbour|pier|ferry|station|old_town)$/i,"");
  var ll=N[id]||N[base];
  if(ll){
    var best="",bestD=35;
    Object.keys(T.places).forEach(function(k){
      if(/^[a-z]{3}$/.test(k)&&N[k]&&!(T.places[k].photos&&T.places[k].photos.length)){
        var d=hav(ll,N[k]);
        if(d<bestD){bestD=d;best=k.toUpperCase();}
      }
    });
    if(best)return best;
  }
  var nm=names(base)||names(id);
  var raw=(nm&&(nm.en||nm.lo)||base).replace(/[^A-Za-z]/g,"");
  return raw.length>=3?raw.slice(0,3).toUpperCase():"";
}
function dayTransitTile(D){
  if(!D)return {ic:ICON.globe,txt:""};
  for(var i=0;i<D.segs.length;i++){
    var s=D.segs[i];
    if(s.t==="move"&&s.mode==="flight"&&s.path&&s.path.length>=2){
      return {ic:ICON.flight,txt:String(s.path[0]).toUpperCase()+" → "+String(s.path[s.path.length-1]).toUpperCase()};
    }
    var fl=extractFlights(s);
    var f0=fl.flights&&fl.flights[0];
    if(f0&&!f0.kind&&f0.from&&f0.to)return {ic:ICON.flight,txt:f0.from+" → "+f0.to};
  }
  for(var j=0;j<D.segs.length;j++){
    var sf=D.segs[j];
    if(sf.t==="move"&&sf.mode==="ferry"&&sf.path&&sf.path.length>=2){
      var a=portCode(sf.path[0]),b=portCode(sf.path[sf.path.length-1]);
      if(a&&b&&a!==b)return {ic:ICON.ferry,txt:a+" → "+b};
      var co=T.countries[D.c]||{};
      return {ic:ICON.ferry,txt:(en()?(co.en||D.c):(co.zh||D.c)).toUpperCase()};
    }
  }
  var cObj=T.countries[D.c]||{};
  return {ic:ICON.globe,txt:(en()?(cObj.en||D.c):(cObj.zh||D.c)).toUpperCase()};
}

function stayShort(d,D){
  if(D&&D.stayNote&&/过夜邮轮|overnight\s*(cruise|ferry|ship)|silja\s*symphony/i.test(D.stayNote)){
    return en()?"Overnight ship":"过夜邮轮";
  }
  var stId=stayOf(D);
  if(!stId)return d===T.dates.end?U("当日返程"):"";
  if(stId.indexOf("_")>0){
    var pfx=stId.split("_")[0];
    if(T.places[pfx]&&N[stId]&&N[pfx]&&hav(N[stId],N[pfx])<=25)stId=pfx;
  }
  var stName=names(stId);
  return stName?(U("住 ")+(en()?stName.lo:stName.zh)):"";
}

function renderItinerarySection(){
  $("itinListCnt").textContent=DATES.length;
  document.querySelectorAll("#itinTabs [data-itin]").forEach(function(b){
    b.setAttribute("aria-selected",b.dataset.itin===state.itin?"true":"false");
  });
  var box=$("itinBody"),live=liveDate();
  if(state.itin==="list"){
    box.innerHTML='<ol class="itin-list">'+DATES.map(function(d,i){
      var D=BYDATE[d],col=colorOf(d);
      var openBk=dayBookings(d).filter(function(b){return !b.done;}).length;
      var dk=D?dayDriveKm(D):0,hero=D?dayCover(D):null,tt=!hero?dayTransitTile(D):null;
      var thumb=hero&&hero.ph
        ?'<div class="img-frame itin-thumb">'+img(hero.ph,240)+'</div>'
        :'<div class="img-frame itin-thumb"><span class="cd-transit" style="--c:'+esc(col)+'">'+(tt?tt.ic:ICON.globe)+'</span></div>';
      var stayTxt=esc(stayShort(d,D));
      return '<li><button type="button" class="itin-row'+(d===live?" today":"")+'" data-date="'+d+'">'+
        '<span class="itin-cbar" style="--c:'+esc(col)+'"></span>'+
        '<span class="itin-d"><b>'+esc(U("第 {n} 天",{n:i+1}))+'</b><small>'+esc(en()?wk(d)+", "+cnDate(d):md(d)+" "+wk(d))+'</small></span>'+
        thumb+
        '<span class="itin-main"><span class="itin-title">'+(D?tx(D.short||D.title):esc(U("规划中")))+'</span>'+(stayTxt?'<span class="itin-stay">'+stayTxt+'</span>':'')+'</span>'+
        '<span class="itin-meta">'+(dk?'<span class="mono">'+dk+' km</span>':'')+(D?paceMeter(d,true):'')+(openBk?'<span class="dot amber" title="'+esc(U("{n} 项待订",{n:openBk}))+'"></span>':'')+'</span>'+
      '</button></li>';
    }).join("")+'</ol>';
  }else{
    var h=(en()?WKEN:WK).map(function(w){return '<div class="cal-h">'+(en()?w:w.slice(1))+'</div>';}).join("");
    for(var p=0;p<wkday(DATES[0]);p++)h+='<div class="cal-pad"></div>';
    DATES.forEach(function(d){
      var D=BYDATE[d],col=colorOf(d);
      var openBk=dayBookings(d).filter(function(b){return !b.done;}).length;
      var hero=D?dayCover(D):null,tt=!hero?dayTransitTile(D):null;
      var topMedia=hero&&hero.ph
        ?'<span class="cd-img">'+img(hero.ph,320)+'</span>'
        :'<span class="cd-img"><span class="cd-transit">'+(tt?tt.ic:ICON.globe)+(tt&&tt.txt?'<span>'+esc(tt.txt)+'</span>':'')+'</span></span>';
      var stayLine=stayShort(d,D);
      h+='<button type="button" class="cd'+(d===live?" today":"")+'" style="--c:'+esc(col)+'" data-date="'+d+'">'+
        topMedia+
        '<span class="cd-d"><span>'+md(d)+'<small class="cd-wk"> '+esc(wk(d))+'</small></span><span style="display:inline-flex;align-items:center;gap:4px">'+(D?paceMeter(d,true):"")+(openBk?'<span class="dot amber"></span>':'')+'</span></span>'+
        '<span class="cd-t">'+(D?tx(D.short||D.title):esc(U("规划中")))+'</span>'+
        '<span class="cd-s">'+esc(stayLine)+'</span>'+
      '</button>';
    });
    box.innerHTML='<div class="cal">'+h+'</div>';
  }
}

function dayDriveKm(D){
  var k=0;
  D.segs.forEach(function(s){
    if(s.t==="move"&&s.mode==="drive"){
      var sk=s.km||0;
      if(!sk&&s.pts&&s.pts.length>1){for(var p=1;p<s.pts.length;p++)sk+=km(s.pts[p-1],s.pts[p]);}
      k+=sk;
    }
  });
  return Math.round(k);
}

/* ---------- Overview Readiness & Budget Bento Cards ---------- */
function prepStats(){
  var today=homeToday(),done=bookedIds(),shown=shownBookings(),now=[],later=[],booked=[];
  shown.forEach(function(b){
    if(done[b.id])booked.push(b);
    else if(b.opens&&b.opens.slice(0,10)>today)later.push(b);
    else now.push(b);
  });
  later.sort(function(a,b){return a.opens<b.opens?-1:1;});
  now.sort(function(a,b){return (b.hot?1:0)-(a.hot?1:0);});
  return {today:today,shown:shown,now:now,later:later,booked:booked};
}

function renderReady(){
  var box=$("bentoReady");if(!box||!T)return;
  var P=prepStats(),pr=profile(),hotCnt=P.now.filter(function(b){return b.hot;}).length,openNorm=Math.max(0,P.now.length-hotCnt);
  var ppChip="";
  if(hasEntry()){
    var ppLbl=pr?profileLabel(pr):U("选护照");
    ppChip='<button type="button" class="pp-chip'+(pr?" set":"")+'" data-go-view="prep">'+ICON.passport+'<span>'+esc(ppLbl)+'</span></button>';
  }
  var h='<div class="log-col-head"><h3>'+esc(U("预订与截止日"))+'</h3>'+ppChip+'</div>';
  h+='<div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap">'+
       '<span class="log-stat-big">'+esc(U("已订 {a} / {b}",{a:P.booked.length,b:P.shown.length}))+'</span>'+
       '<span class="mono">'+esc(U("{h} 项抢手 · {l} 项待开放",{h:hotCnt,l:P.later.length}))+'</span>'+
     '</div>';

  h+='<div class="rdy-bar" aria-hidden="true">'+
       (P.booked.length?'<span class="rb-done" style="flex:'+P.booked.length+'"></span>':'')+
       (hotCnt?'<span class="rb-hot" style="flex:'+hotCnt+'"></span>':'')+
       (openNorm?'<span class="rb-open" style="flex:'+openNorm+'"></span>':'')+
       (P.later.length?'<span class="rb-later" style="flex:'+P.later.length+'"></span>':'')+
     '</div>';

  var rows=[];
  P.later.slice(0,2).forEach(function(b){
    var dt=b.opens.slice(0,10),n=daysBetween(P.today,dt);
    rows.push('<button type="button" class="kv-row" data-booking="'+esc(b.id)+'">'+
      '<span class="kv-label"><span class="dot sky"></span><span>'+esc(plain(b.what))+'</span></span>'+
      '<span class="kv-right">'+mdPad(dt)+' · '+(n<=0?U("今天开放"):dShort(n))+'</span></button>');
  });
  P.now.slice(0,4).forEach(function(b){
    rows.push('<button type="button" class="kv-row" data-booking="'+esc(b.id)+'">'+
      '<span class="kv-label"><span class="dot '+(b.hot?"amber":"sky")+'"></span><span>'+esc(plain(b.what))+'</span></span>'+
      '<span class="kv-right">'+esc(plain(b.for||U("开放预订")))+'</span></button>');
  });
  if(rows.length)h+='<div class="kv-rows">'+rows.join("")+'</div>';

  h+='<div class="card-foot"><button type="button" class="text-link" data-go-view="prep">'+esc(U("查看全部预订与清单 →"))+'</button></div>';
  box.innerHTML=h;
}

var BGT_COL={fly:"#2b7da3",stay:"#6f4e96",car:"#1f5678",food:"#c46816",fun:"#2b7a52"};
function bgtGroupSize(){
  var s=+store("nt-bgt-n");if(s===2||s===3||s===4)return s;
  var p=MNY&&MNY.people?MNY.people.length:0;
  return p>=2&&p<=4?p:4;
}

function calcBudget(n){
  var S=TRIP_STATS||calcTripStats(),sc=settleCur();
  var rates=FX||(T.fx&&T.fx.rates)||{USD:1,CAD:1.4,CNY:7.1,EUR:0.9};
  var baseCur=(T.budget&&T.budget.currency)||"USD";
  var mult=(rates[sc]||1)/(rates[baseCur]||1),cStep=ZERO_DEC[sc]?1000:sc==="CNY"?100:50,tStep=ZERO_DEC[sc]?5000:sc==="CNY"?500:100,dStep=ZERO_DEC[sc]?500:sc==="CNY"?10:5;
  function rnd(u,st){return Math.round(u*mult/st)*st;}
  var raw;
  if(T.budget&&Array.isArray(T.budget.categories)&&T.budget.categories.length){
    raw=T.budget.categories.map(function(c,idx){
      var div=c.splitByGroup?n:1,mul=c.perDay?S.days:(c.perNight?S.stayNights:1);
      return {
        k:c.k||("c"+idx),
        lbl:en()?(c.en||L(c.zh||c.label||c.k)):(c.zh||c.label||c.en||c.k),
        col:c.color||BGT_COL[c.k]||"#1f5678",
        uLo:(+c.lo||0)*mul/div,
        uHi:(+c.hi||+c.lo||0)*mul/div
      };
    });
  }else{
    var hasDrive=S.driveKm>0;
    var kmBase=Math.max(800,S.driveKm);
    raw=[
      {k:"fly",lbl:S.ferries?U("机票与邮轮"):U("机票与长途交通"),uLo:(S.flights?1160:320)+120/n,uHi:(S.flights?1810:580)+220/n},
      {k:"stay",lbl:S.overnightCruise?U("{n} 晚住宿（另 1 晚邮轮）",{n:S.stayNights}):U("{n} 晚住宿",{n:S.stayNights}),uLo:S.stayNights*(59+16/n),uHi:S.stayNights*(88+26/n)},
      hasDrive
        ?{k:"car",lbl:U("租车与油费 ÷{n}",{n:n}),uLo:(kmBase*0.84)/n,uHi:(kmBase*1.14)/n}
        :{k:"car",lbl:U("城际与市内交通"),uLo:S.days*18,uHi:S.days*34},
      {k:"food",lbl:U("餐饮与超市"),uLo:S.days*38,uHi:S.days*62},
      {k:"fun",lbl:U("门票与活动"),uLo:Math.max(120,S.days*16),uHi:Math.max(200,S.days*22)}
    ];
  }
  var sumLo=0,sumHi=0,cats=raw.map(function(c){
    var lo=rnd(c.uLo,cStep),hi=Math.max(lo,rnd(c.uHi,cStep));
    sumLo+=lo;sumHi+=hi;
    return {k:c.k,lbl:c.lbl,lo:lo,hi:hi,mid:(lo+hi)/2,col:c.col||BGT_COL[c.k]||"#1f5678"};
  });
  var totLo=Math.round(sumLo/tStep)*tStep,totHi=Math.round(sumHi/tStep)*tStep;
  var dayLo=Math.round(totLo/Math.max(1,S.days)/dStep)*dStep,dayHi=Math.round(totHi/Math.max(1,S.days)/dStep)*dStep;
  return {sc:sc,sym:CSYM[sc]||(sc+" "),totLo:totLo,totHi:totHi,dayLo:dayLo,dayHi:dayHi,cats:cats};
}

function budgetTableHtml(includeLedgerLink){
  var n=bgtGroupSize(),B=calcBudget(n),sym=B.sym,foc=state.bgtFocus;
  function rng(a,b){return sym+a.toLocaleString("en-US")+"–"+b.toLocaleString("en-US");}
  var midSum=B.cats.reduce(function(a,c){return a+c.mid;},0)||1;
  var focCat=foc?B.cats.filter(function(c){return c.k===foc;})[0]:null;

  var h='<div class="log-col-head"><h3>'+esc(U("人均费用估算"))+'</h3>'+
    '<div class="seg-box" role="radiogroup">'+[2,3,4].map(function(k){
      return '<button type="button" role="radio" class="seg-opt" aria-checked="'+(k===n)+'" data-bgt-n="'+k+'">'+esc(U("{n}人",{n:k}))+'</button>';
    }).join("")+'</div></div>';

  h+='<div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap">'+
       '<span class="log-stat-big tabular">'+esc(rng(B.totLo,B.totHi))+'</span>'+
       '<span class="mono">'+esc(U("约 {a}–{b} / 天 · {c}",{a:sym+B.dayLo.toLocaleString("en-US"),b:B.dayHi.toLocaleString("en-US"),c:B.sc}))+'</span>'+
     '</div>';

  h+='<div class="bgt-bar">'+B.cats.map(function(c){
    var dim=foc&&foc!==c.k?" dim":"";
    return '<button type="button" class="bb-seg'+dim+'" data-bgt-cat="'+c.k+'" style="--k:'+c.col+';flex:'+Math.round(c.mid)+' 1 0" title="'+esc(c.lbl+": "+rng(c.lo,c.hi))+'" aria-label="'+esc(c.lbl)+'"></button>';
  }).join("")+'</div>';

  if(focCat){
    var share=Math.round(focCat.mid/midSum*100);
    h+='<div class="bgt-focus on"><b>'+esc(focCat.lbl)+'</b> · '+esc(rng(focCat.lo,focCat.hi))+' ('+share+'%)</div>';
  }

  h+='<div class="kv-rows">'+B.cats.map(function(c){
    return '<button type="button" class="kv-row" data-bgt-cat="'+c.k+'">'+
      '<span class="kv-label"><span class="dot" style="--c:'+c.col+'"></span><span>'+esc(c.lbl)+'</span></span>'+
      '<span class="kv-right">'+esc(rng(c.lo,c.hi))+'</span></button>';
  }).join("")+'</div>';

  if(includeLedgerLink){
    var items=mItems(),logged=items.length?balances(items).total:0;
    h+='<div class="card-foot">'+
      '<button type="button" class="text-link" data-go-view="money">'+esc(U("打开共享账本 →"))+'</button>'+
      (items.length?'<span class="mono">'+esc(U("已记 {n} 笔 · 共 {t}",{n:items.length,t:fmtC(logged,B.sc)}))+'</span>':'')+
    '</div>';
  }
  return h;
}

function renderBudget(){
  var box=$("bentoBudget");if(box&&T)box.innerHTML=budgetTableHtml(true);
  var fb=$("moneyEstFallback");if(fb&&T)fb.innerHTML=budgetTableHtml(false);
}

/* Overview event listeners */
$("allView").addEventListener("click",function(e){
  var sc=e.target.closest("[data-scroll]");
  if(sc){var tgt=$(sc.dataset.scroll);if(tgt)tgt.scrollIntoView({behavior:"smooth",block:"start"});return;}
  var li=e.target.closest(".leg-img");
  if(li){openLb(legPhotos(T.legs[+li.dataset.leg]),+li.dataset.k);return;}
  var it=e.target.closest("[data-itin]");
  if(it){state.itin=it.dataset.itin;renderItinerarySection();return;}
  var bk=e.target.closest("[data-booking]");
  if(bk){openBooking(bk.dataset.booking);return;}
  var gv=e.target.closest("[data-go-view]");
  if(gv){setView(gv.dataset.goView);window.scrollTo({top:0,behavior:"instant"});return;}
  var bn=e.target.closest("[data-bgt-n]");
  if(bn){store("nt-bgt-n",+bn.dataset.bgtN);renderBudget();return;}
  var bc=e.target.closest("[data-bgt-cat]");
  if(bc){state.bgtFocus=state.bgtFocus===bc.dataset.bgtCat?null:bc.dataset.bgtCat;renderBudget();return;}
  var lg=e.target.closest("[data-leg-go]");
  if(lg){goLeg(+lg.dataset.legGo);return;}
  var jw=e.target.closest("[data-jewel]");
  if(jw){goToPlace(jw.dataset.jewel,jw.dataset.jdate);return;}
  var b=e.target.closest("[data-date]");
  if(b){setView("day",b.dataset.date);window.scrollTo({top:0,behavior:"instant"});}
});

/* ---------- Country-Colored Day Strip ---------- */
function renderStrip(){
  var live=liveDate();
  $("strip").innerHTML=DATES.map(function(d){
    var col=colorOf(d),D=BYDATE[d];
    return '<button type="button" role="tab" class="sd'+(d===live?" today":"")+'" style="--c:'+esc(col)+'" data-date="'+d+'" aria-selected="false" title="'+esc(dayLabel(d))+'">'+
      '<b>'+mdPad(d)+'</b><small>'+wk(d)+'</small>'+(D?paceMeter(d):"")+'</button>';
  }).join("");
}
$("strip").addEventListener("click",function(e){var b=e.target.closest("[data-date]");if(b)setView("day",b.dataset.date);});
$("prevDay").addEventListener("click",function(){var i=DATES.indexOf(state.date);if(i>0)setView("day",DATES[i-1]);});
$("nextDay").addEventListener("click",function(){var i=DATES.indexOf(state.date);if(i<DATES.length-1)setView("day",DATES[i+1]);});
document.addEventListener("keydown",function(e){
  if(state.view!=="day"||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||""))return;
  /* Not while the assistant or the currency menu is open over the page: the arrows belong to them. */
  var ch=$("chat");if((ch&&ch.dataset.open==="true")||!$("curMenu").hidden||(document.activeElement&&document.activeElement.isContentEditable))return;
  if(e.key==="ArrowLeft")$("prevDay").click();else if(e.key==="ArrowRight")$("nextDay").click();
});
function markStrip(){
  var i=DATES.indexOf(state.date);$("prevDay").disabled=i<=0;$("nextDay").disabled=i>=DATES.length-1;
  document.querySelectorAll(".sd").forEach(function(b){
    var on=b.dataset.date===state.date;b.setAttribute("aria-selected",on);
    /* centre the day; a far jump (page load, a re-render) goes straight there, since a re-render cuts a smooth scroll short */
    if(on&&state.view==="day"){var s=$("strip"),x=b.offsetLeft-s.offsetLeft-(s.clientWidth-b.offsetWidth)/2;s.scrollTo({left:x,behavior:Math.abs(x-s.scrollLeft)>s.clientWidth||prefersStill()?"auto":"smooth"});}
  });
}

/* ---------- Views, Routing & Smooth View Transitions ---------- */
function prefersStill(){return !!(window.matchMedia&&matchMedia("(prefers-reduced-motion:reduce)").matches);}
function morph(fn){
  if(!document.startViewTransition||document.hidden||prefersStill()){fn();return;}
  var t=document.startViewTransition(fn),noop=function(){};
  t.ready.catch(noop);t.finished.catch(noop);
}

/* Sticky topbar subtle scroll shadow */
addEventListener("scroll",function(){
  var st=$("sticky");if(st)st.classList.toggle("stuck",window.scrollY>8);
},{passive:true});

function setView(v,date){
  if(isGuest()&&(v==="prep"||v==="money"))v="all";
  var was={view:state.view,date:state.date};
  state.view=v;
  if(date)state.date=date;
  if(!state.date)state.date=T.dates.start;
  state.sel=null;FOCUS_GRP=null;
  placeMap();
  store("nt-pos",{view:v,date:state.date});

  var hash=v==="day"?state.date:(v==="guide"&&state.guideId?"guide/"+state.guideId:v);
  if(decodeURIComponent(location.hash.slice(1))!==hash)history.replaceState(null,"","#"+hash);

  document.querySelectorAll(".seg-btn").forEach(function(b){b.setAttribute("aria-selected",b.dataset.view===v?"true":"false");});
  $("daySub").textContent=DATES.length;

  var showMap=(v==="all"||v==="day");
  var shell=$("appShell");
  shell.classList.toggle("no-map",!showMap);
  shell.classList.toggle("day-mode",v==="day");
  $("sticky").classList.toggle("in-day",v==="day");
  shell.classList.toggle("wide-archive",v==="photos"||v==="guide");
  $("mapCol").hidden=!showMap;

  $("allView").hidden=v!=="all";
  $("dayView").hidden=v!=="day";
  if($("guideView"))$("guideView").hidden=v!=="guide";
  $("photosView").hidden=v!=="photos";
  $("prepView").hidden=v!=="prep";
  $("moneyView").hidden=v!=="money";
  $("stripWrap").hidden=v!=="day";
  if(v==="all")requestAnimationFrame(heroWrap);
  fitLbl();

  if(was.view!==v||was.date!==state.date){
    var vEl=$(v+"View");
    if(vEl){
      vEl.dataset.dir=was.view===v&&v==="day"?(state.date>was.date?"next":"prev"):"";
      vEl.classList.remove("enter");void vEl.offsetWidth;vEl.classList.add("enter");
    }
  }

  markStrip();
  if(was.view!==v||was.date!==state.date)setTimeout(nearCheck,0);
  if(v==="all")setTimeout(syncJewelArrows,30);
  if(v==="prep"&&!isGuest())loadVault();
  if(v==="money")loadMoney();
  if(v==="guide")renderGuide();
  if(v==="photos")renderPhotos();
  if(v==="day"){
    loadHotels();
    var D=day(),cur=D&&liveDate()===state.date?nowSeg():null;
    if(cur&&cur.t==="wander")GOPEN[state.date+"|"+cur.i]=false;/* so openWander really opens it, map and all */
    renderDay();
    if(cur&&cur.t==="wander"){openWander(cur);return;}
    if(cur){select(cur.i,false);return;}
  }
  if(showMap){
    setTimeout(function(){if(lMap)lMap.invalidateSize();fitView();},30);
  }
  document.dispatchEvent(new CustomEvent("trip:view"));
}

document.querySelectorAll(".seg-btn").forEach(function(b){
  b.addEventListener("click",function(){
    var v=b.dataset.view;
    if(v==="guide"&&state.view==="guide"&&state.guideId){
      morph(function(){state.guideId=null;setView("guide");renderGuide();window.scrollTo({top:0,behavior:"instant"});});
      return;
    }
    if(state.view!==v){
      if(v==="guide")state.guideId=null;
      morph(function(){setView(v);window.scrollTo({top:0,behavior:"instant"});});
    }
  });
});

/* ---------- View 2: Daily Itinerary & Stop Detail ---------- */
function moveLabel(s,asText){
  var t=s.label||("[["+s.path[0]+"]] → [["+s.path[s.path.length-1]+"]]");
  return asText?plain(t):tx(t);
}
/* What's on now; between two items, the next one; after the last, the last. */
function nowSeg(){
  var D=day(),t=nowIn(tzOf(state.date)).mins,segs=D.segs.filter(function(s){return s.start;}),best=null,next=null;
  if(!segs.length)return null;
  for(var i=0;i<segs.length;i++){
    var s=segs[i],a=mins(s.start),e=mins(s.end||s.start);
    /* past midnight: a ride that lands before the next item left yesterday, anything else ends tomorrow */
    if(e<a){if(segs[i+1]&&mins(segs[i+1].start)<a)a=0;else e=1440;}
    if(t>=a&&t<=e){if(s.t==="stop"&&a!==e)return s;best=best||s;}
    else if(a>t)next=next||s;
  }
  return best||next||segs[segs.length-1];
}
/* A page left open: move the "now" marks along when the item or the day changes. */
var nowAt=null;
function nowTick(){
  if(!T||!state.date)return;
  var live=liveDate(),cur=live===state.date&&day()?nowSeg():null,key=state.date+"|"+live+"|"+(cur?cur.i:"");
  if(state.view==="day"&&live===state.date)renderGlance();
  if(key===nowAt)return;nowAt=key;
  document.querySelectorAll("#strip .sd").forEach(function(b){b.classList.toggle("today",b.dataset.date===live);});
  document.querySelectorAll("#rows li.now").forEach(function(li){li.classList.remove("now");});
  if(cur){
    var li=document.querySelector('#rows li[data-i="'+cur.i+'"],#rows li.wd[data-g="'+cur.i+'"]');
    if(li)li.classList.add("now");
  }
  drawnFor=null;if(state.view==="day")redrawMap();
}
document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible")nowTick();});

function renderDay(){
  var D=day(),d=state.date,idx=dayNum(d),col=colorOf(d),co=T.countries[cOf(d)]||{};
  var cName=en()?(co.en||""):(co.zh||co.en||"");
  var p=D&&PACE[d],why=p?paceWhy(d):[];
  $("dayEyebrow").innerHTML=
    '<span class="de-n">'+esc(U("第 {i} 天 / {n}",{i:idx,n:DATES.length}))+'</span>'+
    '<span>'+esc(en()?WKEN[wkday(d)]+", "+MON[+d.slice(5,7)-1]+" "+(+d.slice(8,10)):cnDate(d)+" "+wk(d))+'</span>'+
    (cName?'<span class="de-c"><span class="dot" style="--c:'+esc(col)+'"></span>'+esc(cName)+'</span>':'')+
    (p?'<span class="de-pace p'+p.lv+'"'+(why.length?' title="'+esc(why.join(" · "))+'"':'')+'>'+paceMeter(p.lv)+esc(U(PACEN[p.lv]))+'</span>':'');
  $("dayTitle").innerHTML=D?tx(D.title):esc(U("规划中"));
  var desc=$("dayDesc");desc.hidden=!(D&&D.sub);desc.innerHTML=D&&D.sub?tx(D.sub):"";

  renderHero();
  renderGlance();
  renderRows();
  renderHotels();
  renderDayNav();

  var box=$("draftBox");
  if(D){
    box.hidden=true;
    var stopCnt=D.segs.filter(function(s){return s.t==="stop";}).length;
    $("tlCount").textContent=U("{n} 个节点",{n:stopCnt});
    $("tlHead").hidden=false;
    trackImages($("dayView"),"dayPhotoLoad",function(a,b){return U("正在载入第 {d} 天照片 · {a} / {b}",{d:pad2(idx),a:a,b:b});});
    return;
  }
  $("tlHead").hidden=true;
  box.hidden=false;
  box.innerHTML='<h3>'+esc(U("这一天尚在规划中"))+'</h3>'+
    '<div style="margin-top:10px"><button type="button" class="btn-secondary" id="draftAsk">'+esc(U("让助手草拟当天安排"))+'</button></div>';
  $("draftAsk").addEventListener("click",function(){
    if(window.tripChat)window.tripChat.ask(cnDate(d)+" ("+wk(d)+") "+U("这一天尚在规划中"));
  });
}

/* The rail runs from the first badge to the last one, not past it: its ends are measured from the
   badges (stop number, move icon or walking-group badge) whenever the list changes size. */
function fitRail(){
  var lists=[$("rows")].concat([].slice.call(document.querySelectorAll("#rows .grp-list")));
  lists.forEach(function(ol){
    var rows=[].slice.call(ol.children).map(function(li){return li.querySelector(":scope > .row > :nth-child(2)");}).filter(Boolean);
    if(!rows.length||!ol.offsetHeight)return;
    var box=ol.getBoundingClientRect(),a=rows[0].getBoundingClientRect(),z=rows[rows.length-1].getBoundingClientRect();
    ol.style.setProperty("--rail-t",Math.max(0,Math.round(a.top+a.height/2-box.top))+"px");
    ol.style.setProperty("--rail-b",Math.max(0,Math.round(box.bottom-(z.top+z.height/2)))+"px");
  });
}
if(window.ResizeObserver)new ResizeObserver(function(){fitRail();}).observe($("rows"));

function renderRows(){
  var D=day(),ol=$("rows");
  ol.innerHTML="";
  if(!D)return;
  var cur=liveDate()===state.date?nowSeg():null,opts=optGroups(D),optDone={},segs=D.segs;
  function after(s,to){
    if(s.t==="stop"&&opts[s.place]&&!optDone[s.place]){
      optDone[s.place]=1;
      opts[s.place].forEach(function(o,j){to.appendChild(optRow(o,s.place+"#"+j));});
    }
  }
  for(var i=0;i<segs.length;i++){
    var s=segs[i];
    if(s.t==="wander"){ol.appendChild(wanderRow(s,cur));continue;}
    if(s.group){
      var gname=s.group,run=[s];
      while(i+1<segs.length&&(segs[i+1].group===gname||(!segs[i+1].group&&(segs[i+1].t==="stop"||segs[i+1].mode==="walk")&&segs[i+2]&&segs[i+2].group===gname))){
        run.push(segs[++i]);
      }
      var stopN=run.filter(function(x){return x.t==="stop";}).length;
      if(stopN>=2||(stopN>=1&&run.length>=2)){
        var g=grpRow(run,cur);ol.appendChild(g);run.forEach(function(x){after(x,ol);});continue;
      }
      i-=run.length-1;
    }
    ol.appendChild(segLi(s,cur));after(s,ol);
  }
  Object.keys(opts).forEach(function(k){if(!optDone[k])opts[k].forEach(function(o,j){ol.appendChild(optRow(o,k+"#"+j));});});
}

/* ---------- Timeline Cards: tickets ----------
   Every entry you go to is a ticket on the rail: time · rail badge · ticket. The ticket's main part
   says what and when (kind · length, title, one detail line); the stub on its right holds the one
   figure you'd ask about first (price per head, trail length, ride time, admission, night 2/3) and
   whether it's booked. Opening a ticket unfolds it downward (detail()): photos, then the type's
   list with dotted leaders (dishes and prices, trail numbers), the facts the same way, text, buttons.
   A card type fills in its hooks:
     cls        extra class on the <li> (c-food, c-trail, c-exp, c-ride, c-stay, c-start, c-visit)
     tk         draws a ticket (every type but hop)
     stub(s)    {fig, cap, warn, bad, len}: the stub's figure (HTML) and caption; warn is shown when the
                entry needs booking but has no booking record (bad: always, in red, e.g. closed that day);
                len marks a figure that is the length
     line(s)    HTML for the detail line under the title
     tyx(s)     HTML added to the kind · length line (a meal's open/closed state)
     lead(s)    HTML at the top of the opened card's reading column
     side(s)    HTML at the top of the info panel
     own(s)     facts the type already shows itself, so the info panel doesn't repeat them
   Types: food (kind food/meal), trail (hike, glacier), exp (a stop with a slot: tours and timed
   entries), ride (flights, ferries and the longer drives, trains and buses), hop (short moves: a quiet
   note on the rail, no ticket), stay, start (a light ticket for a signpost), visit (everything else).
   Any stop can also carry the extras defined just above CARDS (era, look, hook, rules, notice, safety). */
function cardKind(s){
  if(s.t==="move")return isRide(s)?"ride":"hop";
  var k=s.kind;
  if(s.slot&&k!=="food"&&k!=="meal"&&k!=="stay"&&k!=="start")return "exp";
  if(k==="food"||k==="meal")return "food";
  if(k==="hike"||k==="glacier")return "trail";
  if(k==="stay"||(k==="camp"&&campSleep(s)))return "stay";
  if(k==="start")return "start";
  return "visit";
}
function isRide(s){
  if(s.t!=="move")return false;
  var m=dur(s);
  if(s.mode==="flight"||s.mode==="ferry")return true;
  if(s.mode==="drive")return m>=45;
  if(s.mode==="train"||s.mode==="bus")return m>=60;
  return false;
}
function cardOf(s){return CARDS[cardKind(s)]||CARDS.visit;}
function ids(path){return (path||[]).filter(function(x){return typeof x==="string";});}
function svgIc(k,cls){return '<svg class="'+(cls||"fact-ic")+'" viewBox="0 0 24 24" aria-hidden="true">'+FACT_SVG[k]+'</svg>';}
/* A fact's text cut into list items: "A；B；C" (and "A、B" in Chinese) */
function factItems(v,loose){
  var t=L(v),re=loose&&!en()?/\s*[；;、]\s*/:/\s*[；;]\s*/;
  return t.split(re).map(function(x){return x.trim();}).filter(Boolean);
}
function shortVal(f,n){var v=plain(f[1]);return v.length<=(n||16)?v:"";}
/* The first price in a text ("约 40–55 EUR", "成人 70 DKK，学生…"), converted like any other
   amount; "免费" when the text says free and names no price. */
function firstPrice(t){
  var a=t.match(RE_PRE),b=t.match(RE_SUF);
  if(a&&b)return t.indexOf(a[0])<=t.indexOf(b[0])?a[0]:b[0];
  return (a||b||[])[0]||null;
}
function priceFig(v){
  var t=String(L(v)),m=firstPrice(t);
  if(m)return tx(m.trim());
  return /免费|^free|free of charge/i.test(t)?esc(U("免费")):"";
}
function lenOf(s){return s.start&&s.end&&s.start!==s.end?hmS(dur(s)):s.mins?hmS(s.mins):"";}
function lenStub(s){var l=lenOf(s);return l?{fig:'<span class="m-num">'+esc(l)+'</span>',cap:U("停留"),len:true}:null;}
function verbLine(s){
  if(!s.verb)return "";
  var v=plain(s.verb);
  return v&&plain(s.name||"").indexOf(v)<0?tx(s.verb):"";
}

/* Bookings that belong to this entry: the stay booking on a sleep stop, a booking naming the stop's
   place, or a ticket of the same mode on the day of a ride. */
var BK_MODE={flight:/机票|航班|flight/i,ferry:/渡轮|邮轮|快船|游船|ferry|cruise/i,train:/火车|铁路|高铁|train|rail/i,bus:/巴士|大巴|bus/i};
function isStayBk(b){return /stay|lodging/.test(b.id)||/住宿/.test(b.what||"");}
function segBookings(s){
  var D=day();if(!D)return [];
  return dayBookings(D.date).filter(function(x){
    var b=x.b,w=b.what||"";
    if(s.t==="move"){
      if(!isRide(s)||isStayBk(b)||!BK_MODE[s.mode]||!BK_MODE[s.mode].test(w))return false;
      return true;
    }
    if(isSleep(s))return stayFirst(s)&&isStayBk(b);
    /* A ticket for a flight, train or ferry belongs to the ride, not to the stations at its ends. */
    if(isStayBk(b)||Object.keys(BK_MODE).some(function(m){return BK_MODE[m].test(w);}))return false;
    if(w.indexOf("[["+s.place+"]]")<0)return false;
    /* Several stops that day at the same place (a boat tour, lunch and a glacier hike all at
       Jökulsárlón): the booking goes to the one whose name shares the most with it. */
    var same=D.segs.filter(function(x){return x.t==="stop"&&x.place===s.place&&x.kind!=="stay";});
    return same.length<2||bkOwner(w,same)===s;
  });
}
function bkOwner(w,stops){
  function grams(t){t=String(L(t)).replace(/\[\[[\w-]+\]\]/g," ").toLowerCase();var g={};for(var i=0;i<t.length-1;i++){var p=t.slice(i,i+2);if(!/\s|[（）()·,，、]/.test(p))g[p]=1;}return g;}
  var bg=grams(w),best=stops[0],top=0;
  stops.forEach(function(x){var g=grams(x.name||""),n=0;for(var k in g)if(bg[k])n++;if(n>top){top=n;best=x;}});
  return best;
}

/* ---- Visit: admission when the stop has a price, else the time there ---- */
var TK_PRICE=/门票|票价|费用|Ticket|Admission|Fee|Price/i;
function visitStub(s){
  var f=(s.facts||[]).filter(function(f){return TK_PRICE.test(f[0])&&!/停车|Parking/i.test(f[0]);})[0],p=f&&priceFig(f[1]);
  return p?{fig:p,cap:U("门票")}:lenStub(s);
}

/* ---- Food: price per head on the stub, the dishes on the line, "book ahead" when it says so ---- */
var FOOD_ORDER=/招牌|必点|必吃|点什么|推荐菜|菜单|Signature|Order|Must/i,FOOD_PP=/人均|Per person/i,FOOD_PRICE=/价格|价位|Price/i,
    FOOD_HOURS=/营业|开放|Hours|Open/i,FOOD_BOOK=/订位|预订|预约|Booking|Reserv/i,
    NO_BOOK=/(不收|不用|无需|不接受|不需要?|不)(订位|预订|预约)|no (bookings?|reservations?)|walk-?in/gi;
function foodInfo(s){
  var o={order:[],pp:null,prices:[],hours:[],book:[]};
  (s.facts||[]).forEach(function(f){
    if(FOOD_ORDER.test(f[0]))o.order.push(f);
    else if(FOOD_PP.test(f[0])&&!o.pp)o.pp=f;
    else if(FOOD_PRICE.test(f[0]))o.prices.push(f);
    else if(FOOD_HOURS.test(f[0]))o.hours.push(f);
    else if(FOOD_BOOK.test(f[0]))o.book.push(f);
  });
  var txt=[s.name||"",s.body||""].concat(s.tips||[]).join(" ");
  /* "不收订位" / "No bookings" is the opposite of a booking hint */
  o.hint=!o.book.length&&/务必.{0,6}订|提前.{0,8}订|订位|book (ahead|early)|reserve/i.test(txt.replace(NO_BOOK,""));
  o.need=o.hint||o.book.some(function(f){return /订|book|reserv/i.test(String(L(f[1])).replace(NO_BOOK,""));});
  o.own=o.order.concat(o.pp?[o.pp]:[],o.prices,o.hours,o.book);
  return o;
}
function foodDishes(o){var it=[];o.order.forEach(function(f){it=it.concat(factItems(f[1],true));});return it;}
function foodStub(s){
  var o=foodInfo(s),p=o.pp&&(priceFig(o.pp[1])||(shortVal(o.pp,10)?tx(o.pp[1]):""));
  var st=p?{fig:p,cap:L(o.pp[0])}:(lenStub(s)||{}),hs=hoursState(s);
  if(o.need)st.warn=U("需订位");
  if(hs&&hs.closed){st.warn=U("当天休息");st.bad=1;}
  return st;
}
function foodLine(s){
  var it=s.dishes&&s.dishes.length?s.dishes.map(function(d){return d.n;}):foodDishes(foodInfo(s));
  return it.length?it.slice(0,3).map(function(x){return tx(x);}).join(en()?", ":"、"):verbLine(s);
}
/* Opened: lists with dotted leaders, a dish (or price line) on the left and its price on the right. */
function ldHead(ic,t){return '<h6 class="ld-h">'+(ic?svgIc(ic):"")+esc(t)+'</h6>';}
function ldRows(rows,cls){
  return rows.length?'<div class="ld-list'+(cls?" "+cls:"")+'">'+rows.map(function(r){
    return '<div class="ld'+(r.w?" w":"")+'"><span class="ld-k">'+r.k+'</span>'+(r.v?'<i></i><span class="ld-v">'+r.v+'</span>':'')+'</div>';
  }).join("")+'</div>':"";
}
function priceSplit(x){
  var t=String(L(x)),a=(t.match(RE_PRE)||[]).concat(t.match(RE_SUF)||[]);
  if(!a.length)return {k:tx(t),v:""};
  var m=a.sort(function(p,q){return t.lastIndexOf(q)-t.lastIndexOf(p);})[0],i=t.lastIndexOf(m);
  var name=(t.slice(0,i)+t.slice(i+m.length)).replace(/[（(]\s*[)）]/g,"").replace(/[\s:：，,·-]*(约|about|ca\.?)?[\s:：，,·-]*$/i,"").trim();
  return name?{k:tx(name),v:tx(m.trim())}:{k:tx(t),v:""};
}
function foodLead(s){
  var o=foodInfo(s),h="",it=foodDishes(o),cards=dishCards(s);
  /* Dishes with a photo show as cards; the rest (and the plan's 推荐菜 text when there are no dishes) as a menu list. */
  if(s.dishes&&s.dishes.length){
    var rest=s.dishes.filter(function(d){return d&&!d.img;});
    h+=ldHead("dish",U("点什么"))+cards+ldRows(rest.map(function(d){return {k:tx(d.n)+(d.local?' <span class="x-loc">'+tx(d.local)+'</span>':''),v:d.price?tx(d.price):""};}),"dishes");
  }else if(it.length)h+=ldHead("dish",U("点什么"))+ldRows(it.map(priceSplit),"dishes");
  if(o.prices.length){
    var pr=[];o.prices.forEach(function(f){pr=pr.concat(factItems(f[1]));});
    h+=ldHead("ticket",L(o.prices[0][0]))+ldRows(pr.map(priceSplit));
  }
  if(s.order)h+=ldHead("route",U("怎么点"))+'<p class="body x-order">'+tx(s.order)+'</p>';
  return h?'<div class="ld-card">'+h+'</div>':"";
}
/* The price per head, hours and booking note sit in the info panel beside the photos: each value
   under its label, a trailing "(…)" aside on its own quieter line, booking as an amber callout. */
function noteSplit(v){
  var t=String(L(v)),m=t.match(/^(.+?)\s*[（(]([^（()）]+)[)）]\s*$/);
  return m?'<span class="sf-v">'+tx(m[1])+'</span><span class="sf-n">'+tx(m[2])+'</span>':'<span class="sf-v">'+tx(t)+'</span>';
}
function sideFact(ic,k,v,w){return '<div class="sf'+(w?" w":"")+'"><span class="sf-k">'+svgIc(ic)+esc(k)+'</span>'+v+'</div>';}
function foodSide(s){
  var o=foodInfo(s),h=hoursBlock(s),hb=!!h;
  if(o.pp)h+=sideFact("coins",L(o.pp[0]),noteSplit(o.pp[1]));
  /* With the week laid out above, the plan's own hours text stays as a quiet note. */
  o.hours.forEach(function(f){h+=hb?'<div class="sf"><span class="sf-n">'+tx(f[1])+'</span></div>':sideFact("clock",L(f[0]),noteSplit(f[1]));});
  h+=sayBox(s);
  o.book.forEach(function(f){h+=sideFact("book",L(f[0]),'<span class="sf-v">'+tx(f[1])+'</span>',1);});
  if(o.hint)h+=sideFact("book",U("订位"),'<span class="sf-v">'+esc(U("需提前订位"))+'</span>',1);
  return h?'<div class="sf-list">'+h+'</div>':"";
}

/* ---- Trail: length and shape from its line on the stub; difficulty, climb, parking on the line ---- */
var TRAIL_STAT=[[/难度|Difficulty/i,"gauge"],[/爬升|Climb|Elevation/i,"climb"],[/距离|Distance/i,"ruler"],[/^时长|Duration/i,"timer"],[/停车费|Parking/i,"parking"]];
function trailLine(s){
  var p=s.t!=="move"&&s.kind!=="stay"?s.pts:null;
  if(!p||p.length<2)return null;
  var k=0;for(var j=1;j<p.length;j++)k+=hav(p[j-1],p[j]);
  var closed=hav(p[0],p[p.length-1])<0.15&&k>0.5,back=false;
  /* Closed and the second half retraces the first: out and back, not a loop. */
  if(closed){
    var h=Math.floor(p.length/2),st=Math.max(1,Math.floor(h/60)),miss=0,n=0;
    for(var a=h;a<p.length;a+=st){n++;var near=false;for(var b=0;b<h&&!near;b+=st)if(hav(p[a],p[b])<0.06)near=true;if(!near)miss++;}
    back=miss<=n*0.2;
  }
  return {pts:p,km:Math.round(k*10)/10,loop:closed&&!back,back:back};
}
function trailShape(t){return t.loop?U("环线"):t.back?U("往返"):U("单程");}
function trailSketch(t,w,h){
  var la=t.pts.map(function(x){return x[0];}),lo=t.pts.map(function(x){return x[1];});
  var c=Math.cos((Math.min.apply(null,la)+Math.max.apply(null,la))/2*Math.PI/180);
  var x0=Math.min.apply(null,lo)*c,x1=Math.max.apply(null,lo)*c,y0=Math.min.apply(null,la),y1=Math.max.apply(null,la);
  var sp=Math.max(x1-x0,y1-y0)||1e-6,pad=3,sc=Math.min((w-2*pad)/((x1-x0)||sp),(h-2*pad)/((y1-y0)||sp));
  var ox=(w-(x1-x0)*sc)/2,oy=(h-(y1-y0)*sc)/2;
  var step=Math.max(1,Math.floor(t.pts.length/80)),d="";
  for(var i=0;i<t.pts.length;i+=step){var q=t.pts[i];d+=(d?"L":"M")+(ox+(q[1]*c-x0)*sc).toFixed(1)+" "+(oy+(y1-q[0])*sc).toFixed(1);}
  var e=t.pts[t.pts.length-1],a=t.pts[0];
  d+="L"+(ox+(e[1]*c-x0)*sc).toFixed(1)+" "+(oy+(y1-e[0])*sc).toFixed(1);
  return '<svg class="tr-sketch" viewBox="0 0 '+w+' '+h+'" aria-hidden="true"><path d="'+d+'"/>'+
    '<circle class="a" cx="'+(ox+(a[1]*c-x0)*sc).toFixed(1)+'" cy="'+(oy+(y1-a[0])*sc).toFixed(1)+'" r="2.4"/></svg>';
}
function trailStats(s){
  var out=[];
  (s.facts||[]).forEach(function(f){TRAIL_STAT.forEach(function(r){if(r[0].test(f[0])&&!out.some(function(x){return x.f===f;}))out.push({f:f,ic:r[1]});});});
  return out;
}
var TRAIL_DIST=/距离|Distance/i;
function trailStub(s){
  var t=trailLine(s);if(t)return {fig:'<span class="m-num">'+t.km+' km</span>',cap:trailShape(t)};
  var d=trailStats(s).filter(function(x){return TRAIL_DIST.test(x.f[0])&&shortVal(x.f,10);})[0];
  return d?{fig:tx(d.f[1]),cap:L(d.f[0])}:lenStub(s);
}
function trailNote(s){
  /* Distance is on the stub and the time on the top line, so only difficulty, climb and parking. */
  var bits=trailStats(s).filter(function(x){return !TRAIL_DIST.test(x.f[0])&&x.ic!=="timer"&&shortVal(x.f,16);}).map(function(x){
    var v=String(L(x.f[1]));if(en())v=v.replace(/^[A-Z](?=[a-z])/,function(c){return c.toLowerCase();});
    return esc(L(x.f[0]))+(en()?": ":" ")+tx(v);
  });
  return bits.length?bits.join(" · "):verbLine(s);
}
function trailLead(s){
  var t=trailLine(s),rows=[];
  if(t)rows.push({k:esc(U("步道长度")),v:'<span class="m-num">'+t.km+' km</span> · '+esc(trailShape(t))});
  trailStats(s).forEach(function(x){if(shortVal(x.f,22))rows.push({k:esc(L(x.f[0])),v:tx(x.f[1])});});
  if(!rows.length)return cpsHtml(s);
  return '<div class="ld-card tr">'+(t?'<div class="tr-big">'+trailSketch(t,120,84)+'</div>':'')+'<div>'+ldHead("route",U("步道"))+ldRows(rows)+'</div></div>'+cpsHtml(s);
}
function trailOwn(s){return trailStats(s).filter(function(x){return shortVal(x.f,22);}).map(function(x){return x.f;});}

/* ---- Ride: from → to as the title, the ride time on the stub with its price (or distance) ---- */
function rideInfo(s){
  var dt=state.date,info=s.mode==="flight"?flightFromMove(s,dt):(s.mode==="train"||s.mode==="metro"||s.mode==="tram"||s.mode==="ferry")?transitFromMove(s,dt):null;
  var e=ids(s.path),a=e[0],b=e[e.length-1];
  var r={from:a?plain("[["+a+"]]"):"",to:b?plain("[["+b+"]]"):"",dep:s.start||"",arr:(info&&info.arr)||s.end||"",next:!!(info&&info.nextDay),
    dur:info&&info.nextDay&&info.dur?info.dur:(dur(s)?hmS(dur(s)):""),km:s.km?s.km+" km":"",price:info&&info.price?money(info.price):"",op:"",via:e.slice(1,-1)};
  if(s.mode==="flight"){
    var al=detectAirlines(s.note||"");
    if(al.length)r.op='<span class="mv-al">'+al.map(function(c){return airlineBadge(c,"","mv-logo");}).join("")+esc(al.map(function(c){return AIRLINES[c].name;}).join(" / "))+'</span>';
  }else if(info&&(s.op||detectTransitOp(s))){
    r.op='<span class="mv-al"><span class="mv-logo code" style="--al:'+esc(info.color)+'">'+esc(info.badge)+'</span>'+esc(info.airline)+'</span>';
  }
  return r;
}
function rideStub(s){var r=rideInfo(s);return r.dur?{fig:'<span class="m-num">'+esc(r.dur)+'</span>',cap:r.price||r.km}:null;}
function rideNote(s){
  var r=rideInfo(s),bits=[];
  if(r.op)bits.push(r.op);
  if(s.mode==="drive"){var dm=driveMini(s);if(dm)bits.push(dm);}
  if(r.price&&r.km)bits.push('<span class="m-num">'+esc(r.km)+'</span>');
  if(r.via.length)bits.push(esc(U("途经"))+" "+r.via.slice(0,2).map(function(p){return tx("[["+p+"]]");}).join("、")+(r.via.length>2?" …":""));
  return bits.join(" · ");
}
function rideLead(s){
  var v=ids(s.path).slice(1,-1);
  if(s.mode!=="drive"||!v.length)return "";
  return '<div class="rd-via"><span class="k">'+esc(U("途经"))+'</span>'+v.map(function(p){return '<span class="grp-chip">'+tx("[["+p+"]]")+'</span>';}).join('<span class="grp-ar">→</span>')+'</div>';
}

/* ---- Stay: which night of how many, and the stay's booking ---- */
function stayNights(d){
  var D=BYDATE[d],p=D&&D.stay;if(!p)return null;
  /* The same bed even when a night names the town and the next its old town: within 3 km. */
  function same(x){var q=BYDATE[x]&&BYDATE[x].stay;return !!q&&(q===p||(N[q]&&N[p]&&hav(N[q],N[p])<3));}
  var a=d,b=d;
  while(same(addDays(a,-1)))a=addDays(a,-1);
  while(same(addDays(b,1)))b=addDays(b,1);
  return {i:daysBetween(a,d)+1,n:daysBetween(a,b)+1};
}
/* The nights and the stay's booking go on the day's first stay row in the town you sleep in (the
   check-in, when there is one), not on every stay row. */
/* A camp stop is where you sleep when it's the day's last camp stop and near the night's bed. */
function campSleep(s){
  var D=day();if(!D||!D.stay)return false;
  var last=null;D.segs.forEach(function(x){if(x.t==="stop"&&x.kind==="camp")last=x;});
  return last===s&&(s.place===D.stay||(N[s.place]&&N[D.stay]&&hav(N[s.place],N[D.stay])<3));
}
function isSleep(x){return x.t==="stop"&&(x.kind==="stay"||(x.kind==="camp"&&campSleep(x)));}
function stayHere(D,x){return isSleep(x)&&D.stay&&(x.place===D.stay||(N[x.place]&&N[D.stay]&&hav(N[x.place],N[D.stay])<3));}
function stayFirst(s){
  var D=day(),first=null,j;if(!D)return false;
  for(j=0;j<D.segs.length&&!first;j++)if(stayHere(D,D.segs[j]))first=D.segs[j];
  if(!first)for(j=D.segs.length-1;j>=0&&!first;j--)if(isSleep(D.segs[j]))first=D.segs[j];
  return first===s;
}
function stayStub(s){
  /* Every stay row where you sleep shows the night (the booking pill only goes on the first). */
  var D=day(),ns=(stayFirst(s)||stayHere(D,s))&&stayNights(D.date);
  if(!ns)return lenStub(s);
  return ns.n>1?{fig:'<span class="m-num">'+ns.i+"/"+ns.n+'</span>',cap:U("晚")}:{fig:esc(U("住一晚"))};
}

/* ---- Extras any stop may carry (all optional) ----
   The stop's own field wins, else its place's, except on a city's place (it would show on every stop in town)
   and on start/stay rows. era: [[year, label]] a one-minute timeline · look: [[what, more]] things to look for
   once there · hook: one line that replaces the ticket's verb · rules: house rules (services, photos, dress) ·
   notice: check before going (a closure), also 先确认 on the stub · safety: a hazard box, rows [title],
   [g|y|r, label, text] for warning lights, then [note]. */
function xOf(s,k){
  if(s[k]!=null&&s[k]!=="")return s[k];
  if(s.t!=="stop"||!s.place||s.kind==="start"||s.kind==="stay")return null;
  var p=T.places[s.place];
  return p&&p[k]!=null&&p[k]!==""&&!isCityStoryPlace(p)?p[k]:null;
}
function eraHtml(s){
  var e=xOf(s,"era");if(!e||!e.length)return "";
  return '<div class="x-blk">'+ldHead("clock",U("一分钟时间线"))+'<ol class="x-era" style="--n:'+Math.min(e.length,5)+'">'+e.map(function(r){
    return '<li><b class="m-num">'+tx(r[0])+'</b>'+(r[1]?'<span>'+tx(r[1])+'</span>':'')+'</li>';
  }).join("")+'</ol></div>';
}
function lookHtml(s){
  var l=xOf(s,"look");if(!l||!l.length)return "";
  return '<div class="x-blk">'+ldHead("eye",U("现场看点"))+'<ol class="x-look">'+l.map(function(r){
    r=Array.isArray(r)?r:[r];
    return '<li><b>'+tx(r[0])+'</b>'+(r[1]?'<span>'+tx(r[1])+'</span>':'')+'</li>';
  }).join("")+'</ol></div>';
}
function safetyHtml(s){
  var rows=xOf(s,"safety");if(!rows||!rows.length)return "";
  var title="",lv=[],notes=[];
  rows.forEach(function(r,i){
    r=Array.isArray(r)?r:[r];
    if(r.length>=3)lv.push(r);else if(i===0)title=r[0];else notes.push(r[0]);
  });
  return '<div class="x-safe" role="note"><h6>'+svgIc("alert")+(title?tx(title):esc(U("注意安全")))+'</h6>'+
    (lv.length?'<div class="x-lights">'+lv.map(function(r){
      return '<div><i class="lt-'+esc(r[0])+'"></i><span><b>'+tx(r[1])+'</b> '+tx(r[2])+'</span></div>';
    }).join("")+'</div>':'')+notes.map(function(n){return '<p>'+tx(n)+'</p>';}).join("")+'</div>';
}
/* A paid car park whose time limit is close to (or under) how long you're there. A stop in a walking group
   keeps the car parked for the whole walk. */
var PARK_LIM=/\/\s*(\d+(?:\.\d+)?)\s*(?:小时|h(?:ours?)?\b)/i;
function parkCheck(s){
  if(s.t!=="stop"||!s.start||!s.end)return null;
  var f=(s.facts||[]).filter(function(f){return /停车|Parking/i.test(f[0]);})[0],m=f&&String(f[1]).match(PARK_LIM);
  if(!m)return null;
  var a=mins(s.start),b=mins(s.end),D=day();
  if(s.group&&D){D.segs.forEach(function(x){if(x.group===s.group&&x.start){a=Math.min(a,mins(x.start));if(x.end)b=Math.max(b,mins(x.end));}});}
  var lim=Math.round(+m[1]*60),d=(b-a+1440)%1440;
  if(d>lim)return {over:1,lim:lim,d:d};
  return lim-d<=30?{lim:lim,d:d,left:lim-d}:null;
}
function xSide(s){
  if(s.t!=="stop")return "";
  var h="",n=xOf(s,"notice"),r=xOf(s,"rules"),pk=parkCheck(s);
  if(n)h+=sideFact("alert",U("出发前确认"),'<span class="sf-v">'+tx(n)+'</span>',1);
  if(pk)h+=sideFact("parking",U("停车时间"),'<span class="sf-v">'+esc(pk.over?U("停车限 {l}，计划待 {d}：会超时",{l:hmS(pk.lim),d:hmS(pk.d)}):
    U("停车限 {l}，计划待 {d}：只有 {m} 余量",{l:hmS(pk.lim),d:hmS(pk.d),m:hmS(pk.left)}))+'</span>',1);
  if(r&&r.length)h+='<div class="sf x-rules"><span class="sf-k">'+svgIc("ban")+esc(U("规矩"))+'</span><ul>'+r.map(function(x){return '<li>'+tx(x)+'</li>';}).join("")+'</ul></div>';
  return h;
}
function visitLine(s){var h=xOf(s,"hook");return h?tx(h):verbLine(s);}

/* ---- Drive: road numbers, gravel, fuel, ferries and tolls ----
   From the move's own fields (roads, gravel km, fuel, toll, wp: [[km, label, note, type]]) or, failing that,
   read out of its note ("41 → 1 → 36 号公路", "约 3 km 砾石路", "经 X（可加油…）"). Clauses that talk about
   an alternative or something avoided ("若…可改抄…碎石捷径", "避开收费的…隧道") don't count. */
var ROAD_RE=/(?:[EF]\d{1,3}|\d{1,4})(?=\s*(?:号|→|->|转))|\b[EF]\d{1,3}\b/g,IFFY=/若|如果|可改|改走|改抄|备选|避开|绕开|不走/;
var GRAVEL=/砾石|碎石|砂石|搓衣板|土路|gravel/i;
function segKm(s){
  var k=s.km||0;
  if(!k&&s.pts&&s.pts.length>1){for(var p=1;p<s.pts.length;p++)k+=km(s.pts[p-1],s.pts[p]);}
  return Math.round(k);
}
function driveInfo(s){
  var n=String(s.note||""),parts=n.split(/([，,；;。（）()])/).filter(function(p){return !IFFY.test(p);}),c=parts.join("");
  var o={roads:[],gravel:0,gvSome:false,fuel:"",ferry:0,toll:false,tunnel:false};
  if(Array.isArray(s.roads))o.roads=s.roads.map(String);
  else (c.match(ROAD_RE)||[]).forEach(function(r){r=r.replace(/\s/g,"");if(o.roads[o.roads.length-1]!==r)o.roads.push(r);});
  if(typeof s.gravel==="number")o.gravel=s.gravel;
  else if(s.gravel===true)o.gvSome=true;
  else if(s.gravel!==false&&GRAVEL.test(c)){
    var m=c.match(/([\d.]+)\s*km\s*(?:的)?\s*[^，,；;\d]{0,3}?(?:砾石|碎石|砂石|搓衣板|土路)/)||c.match(/(?:砾石|碎石|砂石|搓衣板|土路)[^，,；;（）()]*[，,]\s*约\s*([\d.]+)\s*km/);
    if(m)o.gravel=+m[1];else o.gvSome=true;
  }
  if(s.fuel)o.fuel=s.fuel===true?" ":String(s.fuel);
  else if(/可加油|加油站|加满油/.test(c)){var f=n.match(/经\s*([^（(，,；;]+?)\s*[（(][^）)]*加油/);o.fuel=f?f[1]:" ";}
  o.ferry=(c.match(/轮渡|渡船/g)||[]).length;
  o.toll=!!s.toll||parts.some(function(p){return /收费|AutoPASS|过路费/.test(p)&&!/免费/.test(p);});
  o.tunnel=/隧道|tunnel/i.test(c);
  return o;
}
function shield(r,g){return '<span class="x-shield'+(g?" g":"")+(/^F/.test(r)?" f":"")+'">'+esc(r)+'</span>';}
function gravelTxt(o){return o.gravel?U("砾石 {k} km",{k:o.gravel}):U("有砾石路段");}
/* On the quiet move line: the road numbers and small marks for fuel and gravel. */
function driveMini(s){
  var o=driveInfo(s),r=o.roads.slice(0,3).map(function(x){return shield(x);}).join('<span class="x-ar">→</span>')+(o.roads.length>3?"…":"");
  var mk=(o.fuel?'<span class="x-mk fuel" title="'+esc(U("可加油")+(o.fuel.trim()?" · "+o.fuel:""))+'">'+svgIc("fuel")+'</span>':'')+
    (o.gravel||o.gvSome?'<span class="x-mk gv" title="'+esc(gravelTxt(o))+'"></span>':'');
  return r||mk?'<span class="mv-x">'+r+mk+'</span>':'';
}
function driveChips(o){
  var c=[];
  if(o.gravel||o.gvSome)c.push('<span class="x-chip gv">'+esc(gravelTxt(o))+'</span>');
  if(o.fuel)c.push('<span class="x-chip ok">'+svgIc("fuel")+esc(o.fuel.trim()?U("加油：{p}",{p:o.fuel}):U("可加油"))+'</span>');
  if(o.ferry)c.push('<span class="x-chip">'+esc(o.ferry>1?U("轮渡 ×{n}",{n:o.ferry}):U("轮渡"))+'</span>');
  if(o.toll)c.push('<span class="x-chip">'+esc(U("收费路段"))+'</span>');
  if(o.tunnel)c.push('<span class="x-chip">'+esc(U("隧道"))+'</span>');
  return c.join("");
}
function driveLead(s){
  var o=driveInfo(s),roads=o.roads.map(function(x){return shield(x);}).join('<span class="x-ar">→</span>'),ch=driveChips(o),h="";
  if(roads||ch)h+='<div class="x-ribbon">'+roads+ch+'</div>';
  if(s.wp&&s.wp.length)h+='<ol class="x-ladder">'+s.wp.map(function(w){
    return '<li class="wp-'+esc(w[3]||"")+'"><span class="m-num">'+(w[0]!=null&&w[0]!==""?esc(w[0]):"")+'</span><i></i><div><b>'+tx(w[1])+'</b>'+(w[2]?'<small>'+tx(w[2])+'</small>':'')+'</div></li>';
  }).join("")+'</ol>';
  var rules=isRide(s)&&(T.countries[cOf(state.date)]||{}).driveRules;
  if(rules&&rules.length)h+='<div class="sf w x-rules"><span class="sf-k">'+svgIc("alert")+esc(U("当地开车规矩"))+'</span><ul>'+rules.map(function(x){return '<li>'+tx(x)+'</li>';}).join("")+'</ul></div>';
  return h;
}
/* The day's drives as one strip under the time bar: each drive's share of the kilometres, gravel hatched,
   a pump where you can fill up. Shown on days with two or more drives and at least 60 km. Tap a drive to open it. */
/* ---- Transit: line, fare, how long a ticket lasts, the app, where to get off ----
   From the move's own fields (line, fare, valid in minutes, app, alight) or read out of its note
   ("DOT 2 区单程票 24 DKK，75 分钟内…免费换乘"). */
function transitInfo(s){
  if(s.t!=="move"||!/^(train|metro|tram|bus|ferry)$/.test(s.mode))return null;
  var n=String(s.note||""),o={line:s.line||"",fare:s.fare||"",valid:s.valid||0,app:s.app||"",alight:s.alight||""};
  if(!o.fare){var m=n.match(FARE_RE);if(m)o.fare=m[1].replace(/^~/,"").trim();}
  if(!o.valid){var v=n.match(/(\d{2,3})\s*分钟内[^，,；;。]*?(?:换乘|有效)/);if(v)o.valid=+v[1];}
  if(!o.line){var l=n.match(/\b(M\d{1,2})\b/);if(l)o.line=l[1];}
  return o.fare||o.valid||o.line||o.app||o.alight?o:null;
}
function farePill(o){
  var t=[o.fare?money(o.fare):"",o.valid?U("{n} 分钟内换乘",{n:o.valid}):""].filter(Boolean).join(" · ");
  return t?'<span class="x-fare">'+esc(t)+'</span>':"";
}
function transitSteps(o){
  var st=[];
  if(o.app||o.fare)st.push('<li><b>'+esc(o.app?U("买票：{a}",{a:o.app}):U("买票"))+'</b>'+(o.fare?' <span>· '+esc(money(o.fare))+'</span>':'')+'</li>');
  if(o.valid)st.push('<li><b>'+esc(U("{n} 分钟内随便换",{n:o.valid}))+'</b></li>');
  if(o.alight)st.push('<li><b>'+esc(U("{p} 下车",{p:plain(o.alight)}))+'</b></li>');
  return st.length>1?'<ol class="x-steps">'+st.join("")+'</ol>':"";
}
/* A ferry or train's key times ([time, label, note, cut|see]; a time like "09:30+1" is the next day) and
   its cabins or classes ([name, price, note]; a note marks the one you plan to book). */
function boardHtml(s){
  var h="";
  if(s.board&&s.board.length)h+='<div class="x-blk">'+ldHead("clock",U("关键时间"))+'<ol class="x-board">'+s.board.map(function(b){
    var t=String(b[0]||""),nx=/\+1$/.test(t);t=t.replace(/\+1$/,"");
    return '<li class="'+esc(b[3]||"")+'"><span class="m-num">'+esc(t)+(nx?'<sup>+1</sup>':'')+'</span><i></i><div>'+(b[3]==="cut"?'<b>'+tx(b[1])+'</b>':tx(b[1]))+(b[2]?'<small>'+tx(b[2])+'</small>':'')+'</div></li>';
  }).join("")+'</ol></div>';
  if(s.cabins&&s.cabins.length)h+='<div class="ld-card x-blk">'+ldHead("bed",U("舱位与价格"))+ldRows(s.cabins.map(function(c){
    return {k:tx(c[0])+(c[2]?' <span class="x-rec">★ '+tx(c[2])+'</span>':''),v:tx(c[1]||"")};
  }))+'</div>';
  return h;
}
function moveExtras(s){
  if(s.t!=="move")return "";
  var h=s.mode==="drive"?driveLead(s):"",ti=transitInfo(s);
  if(ti)h+=transitSteps(ti);
  return h+boardHtml(s);
}

/* ---- Experience: a tour or timed entry (a stop with a slot) ----
   slot (start time), checkin, meet, incl and bring lists, minAge. Its bring list also goes into the day's 带上. */
function expPrice(s){
  for(var i=0;i<(s.facts||[]).length;i++){
    if(/停车|Parking/i.test(s.facts[i][0]))continue;
    var t=String(L(s.facts[i][1])),m=firstPrice(t);if(m)return money(m.trim());
    if(/^(免费|free)/i.test(t))return U("免费");
  }
  return "";
}
function expStub(s){var p=expPrice(s);return {fig:'<span class="m-num">'+esc(s.slot)+'</span>',cap:p||U("场次")};}
function expLine(s){
  var b=[];
  if(s.meet)b.push(esc(U("集合"))+(en()?": ":"：")+tx(s.meet));
  if(s.checkin)b.push(esc(U("{t} 报到",{t:s.checkin})));
  if(s.bring&&s.bring.length)b.push(esc(U("带"))+(en()?" ":"")+tx(s.bring[0]));
  if(s.minAge)b.push(esc(U("≥{n} 岁",{n:s.minAge})));
  return b.length?b.join(" · "):verbLine(s);
}
function expLead(s){
  var rows=[];
  if(s.checkin)rows.push([s.checkin,U("报到")]);
  rows.push([s.slot,U("开始")]);
  if(s.end&&s.end!==s.start)rows.push([s.end,U("结束")]);
  return '<div class="x-blk">'+ldHead("clock",U("这一场"))+'<div class="x-slot">'+rows.map(function(r){
    return '<span class="m-num">'+esc(r[0])+'</span><span>'+esc(r[1])+'</span>';
  }).join("")+'</div></div>';
}
function chipsOf(list,cls){return '<div class="x-chips">'+list.map(function(x){return '<span class="x-chip'+(cls?" "+cls:"")+'">'+tx(x)+'</span>';}).join("")+'</div>';}
function expSide(s){
  var h=s.meet?sideFact("pin",U("集合点"),'<span class="sf-v">'+tx(s.meet)+'</span>'):
    '<div class="sf"><span class="sf-k">'+svgIc("pin")+esc(U("集合点"))+'</span><div class="x-fill">'+esc(U("订好后补上集合点"))+'</div></div>';
  if(s.incl&&s.incl.length)h+='<div class="sf"><span class="sf-k">'+svgIc("check")+esc(U("包含"))+'</span>'+chipsOf(s.incl)+'</div>';
  if(s.bring&&s.bring.length)h+='<div class="sf"><span class="sf-k">'+svgIc("cart")+esc(U("要带"))+'</span>'+chipsOf(s.bring,"w")+'</div>';
  if(s.minAge)h+=sideFact("users",U("年龄"),'<span class="sf-v">'+esc(U("最低 {n} 岁",{n:s.minAge}))+'</span>');
  return h;
}

/* ---- Food extras: dishes with photos, opening hours checked against the day, how to order, a line to say ----
   dishes: [{n, local, price, img, by, lic, page, must}] · hours: seven entries Mon…Sun ("11:00-15:45",
   several joined by commas; null closed; "" unknown) · order: how ordering works · say: [local words, meaning]. */
function hoursState(s){
  var h=s.hours;if(!Array.isArray(h)||h.length!==7||!state.date)return null;
  var i=(wkday(state.date)+6)%7,v=h[i];
  if(v===null)return {closed:1,i:i};
  if(!v)return {unknown:1,i:i};
  var spans=String(v).split(/[,，]/).map(function(x){
    var m=x.match(/(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/);if(!m)return null;
    var a=mins(m[1]),b=mins(m[2]);return [a,b<=a?b+1440:b];
  }).filter(Boolean);
  var st=s.start?mins(s.start):null,e=s.end&&s.end!==s.start?mins(s.end):st;
  if(e!=null&&st!=null&&e<st)e+=1440;
  return {i:i,v:v,ok:st==null||!spans.length||spans.some(function(p){return st>=p[0]&&e<=p[1];})};
}
var WKS=["一","二","三","四","五","六","日"],WKS_EN=["M","T","W","T","F","S","S"];
function foodTy(s){
  var hs=hoursState(s);if(!hs||hs.unknown)return "";
  if(hs.closed)return '<span class="x-st bad">'+esc(U("当天休息"))+'</span>';
  return hs.ok?'<span class="x-st ok">'+esc(U("营业中"))+'</span>':'<span class="x-st warn">'+esc(U("到店时没开"))+'</span>';
}
function hoursBlock(s){
  var hs=hoursState(s);if(!hs)return "";
  var dn=wk(state.date),head;
  if(hs.closed)head='<span class="x-open bad">'+esc(U("{d}休息",{d:dn}))+'</span>';
  else if(hs.unknown)head='<span class="x-open">'+esc(U("{d}营业时间待查",{d:dn}))+'</span>';
  else head='<span class="x-open '+(hs.ok?"ok":"warn")+'">'+esc(U("{d} {h}",{d:dn,h:hs.v.replace(/-/g,"–")}))+(hs.ok?"":" · "+esc(U("到店时没开")))+'</span>';
  var grid='<div class="x-week">'+s.hours.map(function(v,i){
    return '<span class="'+(v===null?"off":!v?"unk":"")+(i===hs.i?" on":"")+'" title="'+esc((en()?WKEN[(i+1)%7]:WK[(i+1)%7])+" "+(v===null?U("休息"):v||"?"))+'">'+esc((en()?WKS_EN:WKS)[i])+'</span>';
  }).join("")+'</div>';
  return '<div class="sf"><span class="sf-k">'+svgIc("clock")+esc(s.start?U("营业时间 · 你 {t} 到",{t:s.start}):U("营业时间"))+'</span>'+head+grid+'</div>';
}
function dishCards(s){
  var ds=(s.dishes||[]).filter(function(d){return d&&d.img;});if(!ds.length)return "";
  var cr=ds.filter(function(d){return d.by||d.lic;}).map(function(d){return (d.page?'<a href="'+esc(d.page)+'" target="_blank" rel="noopener">'+esc(d.by||"Wikimedia Commons")+'</a>':esc(d.by||""))+(d.lic?" · "+esc(d.lic):"");});
  return '<div class="x-dishes">'+ds.map(function(d){
    return '<figure class="x-dish'+(d.must?" must":"")+'"><img src="'+esc(sized(d.img,500))+'" alt="'+esc(plain(d.n))+'" loading="lazy" decoding="async">'+
      '<figcaption>'+(d.must?'<span class="x-tag">'+esc(U("招牌"))+'</span>':'')+'<b>'+tx(d.n)+'</b>'+(d.local?'<i>'+tx(d.local)+'</i>':'')+
      (d.price?'<span class="m-num">'+tx(d.price)+'</span>':'')+'</figcaption></figure>';
  }).join("")+'</div>'+(cr.length?'<p class="x-credit">'+esc(U("菜品示意照片"))+' · '+cr.join(" · ")+'</p>':'');
}
function sayBox(s){
  var y=s.say;if(!y||!y[0])return "";
  return '<div class="x-say"><span class="sf-k">'+svgIc("chat")+esc(U("给店员看"))+'</span><div class="big" lang="">'+esc(y[0])+'</div>'+(y[1]?'<div class="sm">'+tx(y[1])+'</div>':'')+'</div>';
}

/* ---- Trail checkpoints: [label, km from the start, minutes from the start, note, p|w|v] ----
   Times come from the stop's start; the latest turn-back time assumes the way back takes as long as the way
   out to the farthest point. */
function cpsHtml(s){
  var c=s.cps;if(!c||!c.length)return "";
  var st=s.start?mins(s.start):null,far=null;
  c.forEach(function(r){if(r[2]!=null&&(!far||r[2]>far[2]))far=r;});
  var rows=c.map(function(r){
    var t=st!=null&&r[2]!=null?(r[2]?"≈":"")+fmt(st+r[2]):"";
    return '<li class="cp-'+esc(r[4]||"v")+'"><span class="m-num">'+t+'</span><i></i><div><b>'+tx(r[0])+'</b>'+(r[3]?'<small>'+tx(r[3])+'</small>':'')+'</div>'+
      '<span class="m-num cp-k">'+(r[1]!=null&&r[1]!==""?esc(r[1])+" km":"")+'</span></li>';
  });
  if(far&&far[2]>0&&s.end&&st!=null){
    var e=mins(s.end);if(e<st)e+=1440;
    var tb=e-far[2],fp=plain(far[0]);
    rows.push(tb>=st+far[2]?'<li class="cp-t"><span class="m-num">'+fmt(tb)+'</span><i></i><div><b>'+esc(U("最晚折返"))+'</b><small>'+esc(U("这时还没到最远点就往回走，{t} 能回到起点",{t:s.end}))+'</small></div><span></span></li>':
      '<li class="cp-t"><span class="m-num"></span><i></i><div><b>'+esc(U("时间不够"))+'</b><small>'+esc(U("按计划时间走不到 {p} 再回来",{p:fp}))+'</small></div><span></span></li>');
  }
  return '<div class="ld-card x-blk">'+ldHead("route",U("沿途节点"))+'<ol class="x-cp">'+rows.join("")+'</ol></div>';
}

var CARDS={
  visit:{cls:"c-visit",tk:1,stub:visitStub,line:visitLine},
  start:{cls:"c-start",tk:1,line:verbLine},
  stay:{cls:"c-stay",tk:1,stub:stayStub,line:verbLine},
  food:{cls:"c-food",tk:1,stub:foodStub,line:foodLine,lead:foodLead,side:foodSide,tyx:foodTy,own:function(s){return foodInfo(s).own;}},
  trail:{cls:"c-trail",tk:1,stub:trailStub,line:trailNote,lead:trailLead,own:trailOwn},
  exp:{cls:"c-exp",tk:1,stub:expStub,line:expLine,lead:expLead,side:expSide},
  ride:{cls:"c-ride",tk:1,stub:rideStub,line:rideNote,lead:rideLead},
  hop:{cls:"c-hop"}
};

/* One pill per booking state; two open bookings read "待订 ×2", the pill opens the first. */
function bkPills(s){
  var bs=segBookings(s);
  return [false,true].map(function(done){
    var g=bs.filter(function(x){return !!x.done===done;});if(!g.length)return "";
    return '<button type="button" class="tk-st '+(done?"ok":"warn")+'" data-seg-booking="'+esc(g[0].b.id)+'" title="'+esc(g.map(function(x){return plain(x.b.what);}).join("\n"))+'">'+
      esc(U(done?"已订":"待订"))+(g.length>1?' ×'+g.length:'')+'</button>';
  }).join("");
}
/* The ticket: main part (kind · length or mode · times, title, detail line) and the stub. */
function ticket(s,ct,cur){
  var st=(ct.stub&&ct.stub(s))||{},ty,title;
  var now=cur&&cur.i===s.i?'<span class="m-now">'+esc(U("现在"))+'</span>':'';
  if(s.t==="move"){
    var r=rideInfo(s);
    ty=['<b class="kd">'+esc(rideWord(s))+'</b>',r.dep?'<span class="m-num">'+esc(r.dep)+(r.arr?' → '+esc(r.arr)+(r.next?'<sup>+1</sup>':''):'')+'</span>':''];
    title=r.from&&r.to?esc(r.from)+' <span class="tk-ar">→</span> '+esc(r.to):moveLabel(s);
  }else{
    var kl=kindLabel(s.kind),len=st.len?"":lenOf(s);
    ty=[kl?'<b class="kd">'+esc(kl)+'</b>':'',len?'<span class="m-num">'+esc(len)+'</span>':''];
    title=tx(s.name||"[["+s.place+"]]");
  }
  if(ct.tyx)ty.push(ct.tyx(s));
  ty=[now].concat(ty).filter(Boolean).join(" · ");
  var ln=ct.line?ct.line(s):"",bk=bkPills(s),ntc=s.t==="stop"&&xOf(s,"notice");
  if(st.bad)bk='<span class="tk-st bad">'+esc(st.warn)+'</span>'+bk;
  else if(!bk&&st.warn)bk='<span class="tk-st warn">'+esc(st.warn)+'</span>';
  else if(!bk&&ntc)bk='<span class="tk-st warn" title="'+esc(plain(ntc))+'">'+esc(U("先确认"))+'</span>';
  var stub=st.fig||bk?'<span class="tk-stub">'+(st.fig?'<b class="tk-fig">'+st.fig+'</b>'+(st.cap?'<small>'+esc(st.cap)+'</small>':''):'')+bk+'</span>':'';
  return '<span class="tk'+(stub?'':' nostub')+'"><span class="tk-m">'+(ty?'<span class="tk-ty">'+ty+'</span>':'')+
    '<span class="n">'+title+'</span>'+(ln?'<span class="tk-d">'+ln+'</span>':'')+'</span>'+stub+'</span>';
}

/* A short move is a small note on the rail: mode, time and distance, then the from → to route
   (on hover only; always for a ride, whose route is the point). */
function hopLine(s,inGrp,ride){
  var dm=dur(s),wkm=inGrp&&s.mode==="walk"?walkKm(s):0,alCodes=s.mode==="flight"?detectAirlines(s.note||""):[];
  var alTag=alCodes.length?'<span class="mv-al">'+alCodes.map(function(c){return airlineBadge(c,"","mv-logo");}).join("")+esc(alCodes.map(function(c){return AIRLINES[c].name;}).join("/"))+"</span> · ":"";
  var distPart=s.km?s.km+" km":(wkm?wkm+" km":"");
  var far=ride||s.mode==="flight"||s.mode==="ferry",timed=s.start&&(s.mode==="flight"||(ride&&s.mode!=="drive"));
  var mvBits=[rideWord(s),timed?s.start:"",dm?hmS(dm):"",distPart].filter(Boolean).join(" · ");
  /* A drive adds its road numbers and fuel/gravel marks; a train, bus or ferry its line and fare. */
  var ti=transitInfo(s),xtra=s.mode==="drive"?driveMini(s):ti?(ti.line?'<span class="x-line">'+esc(ti.line)+'</span>':'')+farePill(ti):"";
  return '<span class="t"></span><span class="mv-ic" title="'+esc(rideWord(s))+'">'+(ICON[s.mode]||ICON.drive)+'</span>'+
    '<span class="n'+(ride?' rd-line':'')+'"><span class="mv-meta">'+esc(mvBits)+'</span>'+xtra+'<span class="mv-rt'+(far?" far":"")+'">'+alTag+moveLabel(s)+'</span></span>';
}
function segLi(s,cur,inGrp){
  var li=document.createElement("li");li.dataset.i=s.i;
  var ct=inGrp&&s.t==="move"?CARDS.hop:cardOf(s);
  if(cur&&cur.i===s.i)li.classList.add("now");
  if(s.t==="move"){li.classList.add("mv-li");li.dataset.m=s.mode;}
  else li.style.setProperty("--k",KCOL[s.kind]||"#1f5678");
  li.classList.add(ct.cls);
  /* A ride (drive, train, ferry, flight) reads like a short move until you open it: most of the day is
     about the places, so the ticket only unfolds for someone who wants the journey (paintOpen swaps
     .tkr on and off with the open state). */
  var ride=ct===CARDS.ride;
  var b=document.createElement("div");b.className="row"+(s.t==="move"?" move":"")+(ride?" ride":ct.tk?" tkr":"");
  b.setAttribute("role","button");b.tabIndex=0;b.setAttribute("aria-expanded","false");

  if(ride){
    b.innerHTML=hopLine(s,inGrp,true)+'<span class="rd-end">'+bkPills(s)+ICON.chev+'</span>'+ticket(s,ct,cur);
  }else if(ct.tk){
    var badge=s.t==="move"?'<span class="mv-ic" title="'+esc(rideWord(s))+'">'+(ICON[s.mode]||ICON.drive)+'</span>':'<span class="num">'+pad2(s.num)+'</span>';
    b.innerHTML='<span class="t">'+(s.start?esc(s.start):'')+'</span>'+badge+ticket(s,ct,cur);
  }else{
    b.innerHTML=hopLine(s,inGrp)+ICON.chev;
  }
  b.addEventListener("click",function(e){
    var bk=e.target.closest("[data-seg-booking]");
    if(bk){e.stopPropagation();openBooking(bk.dataset.segBooking);return;}
    if(state.sel===s.i){state.sel=null;paintOpen();markSel();fitFocus();}else select(s.i,true);
  });
  b.addEventListener("keydown",function(e){if(e.target===b&&(e.key==="Enter"||e.key===" ")){e.preventDefault();b.click();}});
  li.appendChild(b);
  return li;
}

/* ---------- Walking Route Groups & Optional Extras ---------- */
var GOPEN={},OPTOPEN={};
function hav(a,b){var R=6371,r=Math.PI/180,dl=(b[0]-a[0])*r,dn=(b[1]-a[1])*r,x=Math.sin(dl/2)*Math.sin(dl/2)+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dn/2)*Math.sin(dn/2);return 2*R*Math.asin(Math.sqrt(x));}
function walkKm(s){if(s.km)return s.km;var ps=(s.path||[]).map(function(x){return typeof x==="string"?(N[x]||null):x;}).filter(Boolean),k=0;
  for(var j=1;j<ps.length;j++)k+=hav(ps[j-1],ps[j]);return Math.round(k*1.25*10)/10;}
function inLang(l,fn){var was=NM;NM=l;try{return fn();}finally{NM=was;}}
function quoteEvent(ref,fn){return {ref:ref,zh:inLang("zh",fn),en:inLang("local",fn)};}
/* Stop facts: a generic label (路线, 停车费, 门票…) shows as an icon alone, one with more to it (停车费（2026）) as icon
   and text; labels with no fitting icon stay text. The label is always the tooltip and what screen readers read. */
var FACT_SVG={
  plane:'<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  parking:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/>',
  bulb:'<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4"/>',
  ticket:'<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2M13 17v2M13 11v2"/>',
  coins:'<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4M16.71 13.88l.7.71-2.82 2.82"/>',
  clock:'<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  timer:'<path d="M10 2h4M12 14l3-3"/><circle cx="12" cy="14" r="8"/>',
  walk:'<path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0ZM20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0ZM16 17h4M4 13h4"/>',
  route:'<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  ruler:'<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2"/>',
  climb:'<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
  gauge:'<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  pin:'<path d="M20 10c0 4.99-5.53 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.53 20.19 4 14.99 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  book:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M9 16l2 2 4-4"/>',
  alert:'<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  road:'<path d="M4 20 8 4M20 20 16 4M12 6v2M12 11v2M12 16v2"/>',
  cart:'<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  check:'<path d="M20 6 9 17l-5-5"/>',
  dish:'<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  shield:'<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  eye:'<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  ban:'<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  fuel:'<path d="M3 22h12M4 9h10M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
  chat:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  bed:'<path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9"/>'
};
var FACT_RULES=[[/航班/,"plane"],[/停车/,"parking"],[/省钱/,"bulb"],[/票/,"ticket"],[/费用|付款|过路费|新费/,"coins"],
  [/营业|开放/,"clock"],[/时长/,"timer"],[/步行/,"walk"],[/路线|步道|短线|环线|自己走/,"route"],[/距离/,"ruler"],[/爬升/,"climb"],
  [/难度/,"gauge"],[/地址|定位/,"pin"],[/预订|预约|导览|徒步团|Guides|Adventure/,"book"],[/注意|规定|新规|关闭|风险|预警|管制/,"alert"],
  [/路况|道路/,"road"],[/超市/,"cart"],[/包含/,"check"],[/保险|覆盖/,"shield"]];
var FACT_BARE={"路线":1,"停车费":1,"停车":1,"门票":1,"步行":1,"费用":1,"票价":1,"营业时间":1,"开放时间":1,"开放":1,"地址":1,"距离":1,
  "时长":1,"难度":1,"爬升":1,"定位":1,"付款":1,"买票":1,"预订":1,"预约":1,"注意":1,"规定":1,"路况":1,"道路":1,"步道":1,"包含":1,"超市":1,"过路费":1};
function factIcon(f){
  for(var i=0;i<FACT_RULES.length;i++)if(FACT_RULES[i][0].test(f[0]))return '<svg class="fact-ic" viewBox="0 0 24 24" aria-hidden="true">'+FACT_SVG[FACT_RULES[i][1]]+'</svg>';
  return "";
}
/* A short fact (price, ticket, hours…) fits in the info panel; longer ones go in the reading column. */
function isShortFact(f){return (plain(f[0])+plain(f[1])).length<=30;}
function factRow(f){
  var k=null,lab=L(f[0]);
  for(var i=0;i<FACT_RULES.length&&!k;i++)if(FACT_RULES[i][0].test(f[0]))k=FACT_RULES[i][1];
  if(!k)return '<div><dt>'+esc(lab)+'</dt><dd>'+tx(f[1])+'</dd></div>';
  var ic='<svg class="fact-ic" viewBox="0 0 24 24" aria-hidden="true">'+FACT_SVG[k]+'</svg>';
  if(FACT_BARE[f[0]])return '<div class="fi bare"><dt title="'+esc(lab)+'">'+ic+'<span class="sr">'+esc(lab)+'</span></dt><dd>'+tx(f[1])+'</dd></div>';
  return '<div class="fi"><dt>'+ic+esc(lab)+'</dt><dd>'+tx(f[1])+'</dd></div>';
}
function itemLines(x){
  var out=[],sto=x.place&&T.places[x.place]&&T.places[x.place].story;
  if(x.why)out.push(plain(x.why));
  if(x.body||x.note)out.push(plain(x.body||x.note));
  (x.facts||[]).forEach(function(f){out.push(L(f[0])+": "+plain(f[1]));});
  (x.tips||[]).forEach(function(t){out.push("• "+plain(t));});
  (sto||[]).forEach(function(p){out.push(L(p[0])+": "+plain(p[1]));});
  return out.join("\n").slice(0,1800);
}

/* Smooth WAAPI Disclosure Animator for .detail-fold, .grp-fold, and .opt-fold */
function animateFold(fold,wantOpen,onDone,fromZero){
  if(!fold)return;
  if(!fold.animate){
    fold.hidden=!wantOpen;fold.inert=!wantOpen;
    fold.style.height="";fold.style.opacity="";fold.style.overflow="";
    if(!wantOpen&&onDone)onDone();
    return;
  }
  var midH=fold._anim?fold.offsetHeight:null;
  var midOp=fold._anim?parseFloat(getComputedStyle(fold).opacity):null;
  if(fold._anim){fold._anim.onfinish=null;fold._anim.oncancel=null;fold._anim.cancel();fold._anim=null;}
  if(wantOpen){
    var wasHidden=fold.hidden||!!fromZero;
    fold.hidden=false;fold.inert=false;
    fold.style.overflow="hidden";
    fold.style.height="auto";
    var endH=fold.scrollHeight;
    var startH=midH!=null?midH:(wasHidden?0:endH);
    if(Math.abs(endH-startH)<2){
      fold.style.height="";fold.style.opacity="";fold.style.overflow="";
      if(onDone)onDone();
      return;
    }
    var startOp=midOp!=null?midOp:0;
    var a=fold.animate(
      [{height:startH+"px",opacity:startOp},{height:endH+"px",opacity:1}],
      {duration:280,easing:"cubic-bezier(0.32, 0.72, 0, 1)"}
    );
    fold._anim=a;
    a.onfinish=function(){
      fold._anim=null;fold.style.height="";fold.style.opacity="";fold.style.overflow="";
      if(onDone)onDone();
    };
  }else{
    if(fold.hidden){if(onDone)onDone();return;}
    var h0=midH!=null?midH:fold.offsetHeight;
    var op0=midOp!=null?midOp:1;
    fold.inert=true;
    if(h0<2){
      fold.hidden=true;fold.style.height="";fold.style.opacity="";fold.style.overflow="";
      if(onDone)onDone();
      return;
    }
    fold.style.overflow="hidden";
    var a2=fold.animate(
      [{height:h0+"px",opacity:op0},{height:"0px",opacity:0}],
      {duration:250,easing:"cubic-bezier(0.32, 0.72, 0, 1)"}
    );
    fold._anim=a2;
    a2.onfinish=function(){
      fold._anim=null;fold.hidden=true;fold.style.height="";fold.style.opacity="";fold.style.overflow="";
      if(onDone)onDone();
    };
  }
}

function grpRow(run,cur){
  var li=document.createElement("li"),first=run[0],last=run[run.length-1],id=state.date+"|"+first.i;
  var open=!!GOPEN[id]||run.some(function(x){return x.i===state.sel;});
  li.className="grp"+(open?" open":"");li.dataset.g=first.i;
  li.style.setProperty("--k",KCOL.hike);
  var st=run.filter(function(x){return x.t==="stop";}),walks=run.filter(function(x){return x.t==="move"&&x.mode==="walk";}),wm=0,wkm=0;
  walks.forEach(function(w){wm+=dur(w);wkm+=walkKm(w);});
  var t0=first.start||"",t1=last.end||last.start||"",span=t0&&t1?(mins(t1)-mins(t0)+1440)%1440:0;
  /* Drawn as a ticket like every other entry: kind · span · stops on top, the route's stops as
     chips, and the walking distance and time on the stub. */
  var ty=['<b class="kd">'+esc(U("步行路线"))+'</b>',span?'<span class="m-num">'+esc(hmS(span))+'</span>':'',esc(U("{n} 站",{n:st.length}))].filter(Boolean).join(" · ");
  var km=wkm?Math.round(wkm*10)/10+" km":"",wt=wm?U("步行 {t}",{t:hmS(wm)}):"";
  var ends=[];run.forEach(function(x){var p=x.t==="stop"?x.place:null;if(p&&ends[ends.length-1]!==p)ends.push(p);});
  var loop=false;if(last.t==="move"){var e=last.path[last.path.length-1],b0=first.t==="move"?first.path[0]:first.place;if(e===b0)loop=true;else if(typeof e==="string"&&ends[ends.length-1]!==e)ends.push(e);}

  var route=ends.map(function(p){return tx("[["+p+"]]");}).concat(loop?[esc(U("回到起点"))]:[]).join('<span class="grp-ar"> → </span>');
  var b=document.createElement("div");b.className="row grp-row tkr";b.setAttribute("role","button");b.tabIndex=0;b.setAttribute("aria-expanded",open);
  var fig=km||wt,cap=km?wt:"";
  b.innerHTML='<span class="t">'+(t0?esc(t0):'')+'</span><span class="num">'+ICON.walk+'</span>'+
    '<span class="tk'+(fig?'':' nostub')+'"><span class="tk-m"><span class="tk-ty">'+ty+
      '<button type="button" class="grp-ask" title="'+esc(U("询问助手"))+'" aria-label="'+esc(U("询问助手"))+'">'+ICON.ask+'</button></span>'+
      '<span class="n">'+tx(first.group)+'</span><span class="tk-d grp-route">'+route+'</span></span>'+
      (fig?'<span class="tk-stub"><b class="tk-fig"><span class="m-num">'+esc(fig)+'</span></b>'+(cap?'<small>'+esc(cap)+'</small>':'')+'</span>':'')+'</span>';
  li.appendChild(b);

  var fold=document.createElement("div");fold.className="grp-fold";fold.hidden=!open;fold.inert=!open;
  var box=document.createElement("div");box.className="grp-box";
  var ul=document.createElement("ol");ul.className="grp-list";
  run.forEach(function(x){ul.appendChild(segLi(x,cur,true));});
  b.querySelector(".grp-ask").addEventListener("click",function(e){
    e.stopPropagation();
    if(!window.tripChat)return;
    var dt=state.date;
    window.tripChat.quote(quoteEvent(dt+" · WALK [group="+first.group+"]",function(){
      var rt=ends.map(function(p){return plain("[["+p+"]]");}).join(" → ");
      return {meta:md(dt)+" · "+U("{n} 站",{n:st.length}),title:plain(first.group),sub:rt,full:rt};
    }));
  });
  box.appendChild(ul);fold.appendChild(box);li.appendChild(fold);

  b.addEventListener("click",function(){
    var on=!li.classList.contains("open");
    if(on){closeGroups(li);closeOpts(null);FOCUS_GRP={date:state.date,run:run,li:li,ends:ends};if(state.sel!=null){state.sel=null;paintOpen();}markSel();}
    else{if(FOCUS_GRP&&FOCUS_GRP.li===li)FOCUS_GRP=null;if(run.some(function(x){return x.i===state.sel;})){state.sel=null;paintOpen();}markSel();}
    GOPEN[id]=on;li.classList.toggle("open",on);b.setAttribute("aria-expanded",on);
    animateFold(fold,on);if(on)underPin(li);
    if(on)fitGroup(FOCUS_GRP);else if(state.sel==null)fitView();
  });
  b.addEventListener("keydown",function(e){if(e.target===b&&(e.key==="Enter"||e.key===" ")){e.preventDefault();b.click();}});
  return li;
}
/* Frame an open walking route: its walks and stops on the map, or its places on the basic embed. */
function fitGroup(F){
  var gp=!embed?focusPts(mapFocus()):[];
  if(gp.length>1&&(map||lMap)){hideHikeMap();caption();fitPts(gp,16);}
  else if(F.wd&&embed){
    /* The basic embed can't shade an area: centre it on the places, close enough to read the streets. */
    var ps=wanderPts(F.wd);hideHikeMap();caption();
    if(ps.length)embedPlace([ps.reduce(function(a,p){return a+p[0];},0)/ps.length,ps.reduce(function(a,p){return a+p[1];},0)/ps.length],15);
  }
  else frameGroup(F.ends);
}
/* After closing an event: back to the walking route it sits in if that route is still open, else the whole day. */
function fitFocus(){
  if(FOCUS_GRP&&FOCUS_GRP.date===state.date&&FOCUS_GRP.li.isConnected&&FOCUS_GRP.li.classList.contains("open"))fitGroup(FOCUS_GRP);
  else fitView();
}
function closeGroups(keep){
  if(FOCUS_GRP&&FOCUS_GRP.li!==keep)FOCUS_GRP=null;
  document.querySelectorAll("#rows li.grp.open").forEach(function(el){
    if(el===keep)return;
    el.classList.remove("open");el.querySelector(".grp-row").setAttribute("aria-expanded","false");
    var gf=el.querySelector(":scope > .grp-fold");animateFold(gf,false);
    GOPEN[state.date+"|"+el.dataset.g]=false;
  });
  if(NEAR.on)setTimeout(nearCheck,0);/* after the one being opened has opened */
}
function closeOpts(keep){
  document.querySelectorAll("#rows li.opts.open").forEach(function(el){
    if(el===keep)return;
    el.classList.remove("open");el.querySelector(".opt-toggle").setAttribute("aria-expanded","false");
    var of=el.querySelector(":scope > .opt-fold");animateFold(of,false);
    OPTOPEN[state.date+"|"+el.dataset.opt]=false;
  });
}
function frameGroup(ids){
  hideHikeMap();var ps=ids.map(LL);caption();
  if(embed){if(ps.length>1)embedRoute(ps,true);else embedPlace(ps[0],15);return;}
  if(map||lMap)fitPts(ps,16);
}

function optGroups(D){var g={};(D.options||[]).forEach(function(o){var k=o.after||"";(g[k]=g[k]||[]).push(o);});return g;}
function optMove(m){
  if(!m)return "";
  var bits=[mode(m.mode),m.mins?hmS(m.mins):""];
  var ids=(m.path||[]).filter(function(x){return typeof x==="string";});
  if(ids.length>1)bits.push(plain("[["+ids[0]+"]] → [["+ids[ids.length-1]+"]]"));
  return '<div class="mono" style="display:inline-flex;align-items:center;gap:6px"><span>'+esc(bits.filter(Boolean).join(" · "))+'</span></div>';
}
function optCard(o,k){
  var when=o.start?(o.end&&o.end!==o.start?o.start+"–"+o.end:o.start):o.mins?hmS(o.mins):"";
  var kind=kindLabel(o.kind),phs=o.place?photosOf(o.place):[],col=KCOL[o.kind]||"#1f5678";
  var h='<div class="opt-card" style="--k:'+esc(col)+'">';
  h+='<div class="mono">'+esc([U("可选"),when,kind].filter(Boolean).join(" · "))+'</div>';
  h+='<h4>'+tx(o.name||"[["+o.place+"]]")+'</h4>';
  if(phs.length)h+=photoGrid(phs,k);
  if(o.why)h+='<p style="color:var(--text-dim);font-size:13px">'+tx(o.why)+'</p>';
  var oc=o.kind==="food"||o.kind==="meal"?CARDS.food:(o.kind==="hike"||o.kind==="glacier")?CARDS.trail:null,own=oc?oc.own(o):[];
  if(oc)h+=oc.lead(o);
  if(o.body)h+='<p class="body">'+tx(o.body)+'</p>';
  var of=(o.facts||[]).filter(function(f){return own.indexOf(f)<0;});
  if(of.length)h+='<dl class="facts">'+of.map(factRow).join("")+'</dl>';
  h+='<div class="item-actions">'+(o.place&&N[o.place]?'<a class="btn-secondary btn-ic" target="_blank" rel="noopener" href="'+esc(gPlace(o.place))+'" title="'+esc(U("在 Google 地图打开"))+'" aria-label="'+esc(U("在 Google 地图打开"))+'">'+ICON.map+'</a>':'')+
     '<button type="button" class="btn-secondary btn-ic" data-opt-ask="'+esc(k)+'" title="'+esc(U("询问助手"))+'" aria-label="'+esc(U("询问助手"))+'">'+ICON.ask+'</button></div></div>';
  return optMove(o["in"])+h+optMove(o.out);
}
function optByKey(k){var p=k.split("#");return (optGroups(day())[p[0]]||[])[+p[1]];}
function optRow(o,k){
  var li=document.createElement("li"),id=state.date+"|"+k,open=!!OPTOPEN[id];
  li.className="opts"+(open?" open":"");li.dataset.opt=k;
  var label=plain(o.name||"[["+o.place+"]]");
  li.innerHTML='<button type="button" class="opt-toggle" aria-expanded="'+open+'"><span class="opt-ar">›</span>'+esc(U("可选"))+' · '+esc(label)+'</button>'+
    '<div class="opt-fold"'+(open?"":" hidden inert")+'><div class="opt-list">'+optCard(o,k)+'</div></div>';
  return li;
}

/* ---------- Free Time to Wander (t:"wander") ----------
   A neighbourhood walk has no route to follow: it's an area, some free time and the places worth passing.
   The row reads like a ticket (free time · places · loop length); opened, the places sit on the timeline's
   spine in a suggested order with the walk between them, like a walking route without the clock, and the
   map draws a light dashed loop through them over a faint area. "Near me" sorts the same places by walking
   time from where you are and works out when to leave for the next stop with a time. Members tick off what
   they've seen (shared through /api/seen). */
var WALK_MPM=70,WALK_DETOUR=1.3;
var NEAR={on:false,pos:null,err:"",watch:null,painted:null};
var SEEN=store("nt-seen")||{},SEENQ=store("nt-seen-q")||[],seenAt=0;
var TICK_SVG='<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5"/></svg>';
var ARROW_SVG='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M4 7l4-4 4 4"/></svg>';
function pickName(p){return p.name||"[["+p.place+"]]";}
function walkMin(a,b){return Math.max(1,Math.round(km(a,b)*1000*WALK_DETOUR/WALK_MPM));}
function walkKmOf(a,b){return Math.max(0.1,Math.round(km(a,b)*WALK_DETOUR*10)/10);}
/* Where the loop starts and ends: the place you arrive at (the stop before, or where the move before ends)
   and the one you leave from (the stop after, or where the move after starts). */
function lastBed(D){
  var k=T.days.indexOf(D),pd=k>0?T.days[k-1]:null;
  return pd?pd.segs.filter(function(x){return x.t==="stop"&&x.kind==="stay";}).pop()||null:null;
}
function wanderFrom(D,s){
  var pv=D.segs[s.i-1];
  if(!pv){
    /* First thing in the day: you set out from last night's bed. */
    pv=lastBed(D);if(!pv)return null;
  }
  var id=pv.t==="stop"?pv.place:pv.t==="move"&&pv.path?pv.path[pv.path.length-1]:pv.t==="wander"?wanderEdge(pv,-1):null;
  return typeof id==="string"&&N[id]?id:null;
}
function wanderTo(D,s){
  var nx=D.segs[s.i+1];if(!nx)return null;
  var id=nx.t==="stop"?nx.place:nx.t==="move"&&nx.path?nx.path[0]:nx.t==="wander"?wanderEdge(nx,0):null;
  return typeof id==="string"&&N[id]?id:null;
}
/* Another free-time block next to this one starts or ends at its first or last place. */
function wanderEdge(w,end){var ps=(w.picks||[]).filter(function(p){return N[p.place];});return ps.length?ps[end<0?ps.length-1:0].place:null;}
/* The suggested loop: start, the places in the plan's order, end; with the walk on each leg. */
function wanderRoute(D,s){
  if(s._route&&s._route.d===D.date)return s._route;
  var from=wanderFrom(D,s),to=wanderTo(D,s),stops=[];
  (s.picks||[]).forEach(function(p){if(N[p.place])stops.push({pick:p,place:p.place});});
  /* No separate start or finish when the first or last place already is it. */
  if(from&&!(stops[0]&&stops[0].place===from))stops.unshift({end:"from",place:from});
  if(to&&!(stops.length&&stops[stops.length-1].place===to))stops.push({end:"to",place:to});
  var legs=[],tk=0,tm=0;
  for(var j=1;j<stops.length;j++){
    var a=N[stops[j-1].place],b=N[stops[j].place],m=stops[j-1].place===stops[j].place?0:walkMin(a,b),k=m?walkKmOf(a,b):0;
    legs.push({m:m,k:k});tk+=k;tm+=m;
  }
  return (s._route={d:D.date,from:from,to:to,stops:stops,legs:legs,km:Math.round(tk*10)/10,mins:tm,pts:stops.map(function(x){return N[x.place];})});
}
function bearing(a,b){var k=Math.cos((a[0]+b[0])/2*Math.PI/180);return Math.atan2((b[1]-a[1])*k,b[0]-a[0])*180/Math.PI;}
function wkList(days){return days.map(function(d){var i=WKEN.indexOf(d);return en()?d:WK[i];}).join(en()?", ":"、");}
function pickOffDay(p,date){return !!(p.days&&p.days.length&&p.days.indexOf(WKEN[wkday(date)])<0);}
/* Where you have to be when the free time ends: the next stop with a time, if you walk there. After a drive,
   a train or a night's stay there's nothing to walk to, and the block just says when the free time ends. */
function nextFixed(D,s){
  for(var j=s.i+1;j<D.segs.length;j++){
    var x=D.segs[j];
    if((x.t==="move"&&x.mode!=="walk")||x.t==="wander")return null;
    if(x.t==="stop"&&x.start&&x.place&&N[x.place])return x.kind==="stay"||x.kind==="start"?null:x;
  }
  return null;
}
function wanderPts(s){return (s.picks||[]).map(function(p){return N[p.place];}).filter(Boolean);}
/* Opening hours against the clock, on the day only. */
function pickOpen(p,now){
  if(!p.hours)return null;
  var h=p.hours.split("-");
  if(now==null)return {t:h[0]+"–"+h[1]};
  var a=mins(h[0]),b=mins(h[1]);
  if(now<a)return {warn:1,t:U("{t} 开门",{t:h[0]})};
  if(now>=b)return {bad:1,t:U("已关门")};
  if(b-now<=45)return {warn:1,t:U("{t} 关门 · 还剩 {m} 分钟",{t:h[1],m:b-now})};
  return {t:U("营业到 {t}",{t:h[1]})};
}

/* Shared ticks: "<date>|<place>" -> {at, by}. Changes wait in a queue (nt-seen-q) until the server has them. */
function seenKey(p){return state.date+"|"+p.place;}
function canTick(){return !isGuest();}
function seenSync(){return backendAvailable()&&hasCreds()&&!isGuest();}
function applySeenQ(){SEENQ.forEach(function(o){if(o.on)SEEN[o.key]=SEEN[o.key]||{at:o.at,by:o.by||""};else delete SEEN[o.key];});}
var seenFlight=null;
function flushSeen(){
  if(seenFlight)return seenFlight;
  function sent(o){SEENQ=SEENQ.filter(function(x){return x!==o;});store("nt-seen-q",SEENQ);}
  seenFlight=(function step(){
    if(!SEENQ.length)return Promise.resolve();
    var o=SEENQ[0];
    return mApi("/api/seen",{body:{key:o.key,on:o.on}}).then(function(j){
      sent(o);
      if(j&&j.items){SEEN=j.items;applySeenQ();store("nt-seen",SEEN);}
      return step();
    },function(e){if(e.code===400||e.code===422){sent(o);return step();}throw e;});/* refused for good: don't hold up the rest */
  })();
  function done(){seenFlight=null;}
  seenFlight.then(done,done);
  return seenFlight;
}
function loadSeen(force){
  if(!seenSync()||(!force&&Date.now()-seenAt<60000))return;
  seenAt=Date.now();
  flushSeen().then(function(){return mApi("/api/seen");}).then(function(j){
    if(j&&j.items){SEEN=j.items;applySeenQ();store("nt-seen",SEEN);repaintWander();}
  }).catch(function(){});
}
function toggleSeen(key){
  var on=!SEEN[key],me=(ME&&ME.name)||"";
  if(on)SEEN[key]={at:Date.now(),by:me};else delete SEEN[key];
  store("nt-seen",SEEN);repaintWander();
  if(!hasCreds()||isGuest())return;
  SEENQ=SEENQ.filter(function(o){return o.key!==key;});SEENQ.push({key:key,on:on,at:Date.now(),by:me});store("nt-seen-q",SEENQ);
  if(seenSync())flushSeen().catch(function(){}).then(repaintWander);
}

function nearOff(){
  NEAR.on=false;NEAR.pos=NEAR.painted=null;NEAR.err="";
  if(NEAR.watch!=null&&navigator.geolocation)navigator.geolocation.clearWatch(NEAR.watch);
  NEAR.watch=null;repaintWander();drawnFor=null;redrawMap();
}
/* GPS runs only while a free-time block is open: its button is the only way to turn it off. */
function nearCheck(){if(NEAR.on&&!(state.view==="day"&&document.querySelector("#rows li.wd.open")))nearOff();}
function nearToggle(){
  if(NEAR.on){nearOff();return;}
  NEAR.on=true;NEAR.err="";
  if(!navigator.geolocation){NEAR.err=U("这台设备无法定位");repaintWander();return;}
  repaintWander();
  NEAR.watch=navigator.geolocation.watchPosition(function(p){
    NEAR.pos=[p.coords.latitude,p.coords.longitude];NEAR.err="";
    /* Repaint only once you've moved a little: GPS jitters by a few metres all the time. */
    if(NEAR.painted&&km(NEAR.painted,NEAR.pos)<0.015)return;
    NEAR.painted=NEAR.pos;repaintWander();drawnFor=null;redrawMap();
  },function(e){NEAR.err=e.code===1?U("没有定位权限，请在浏览器设置里允许"):U("暂时定不了位");repaintWander();},
  {enableHighAccuracy:true,maximumAge:15000,timeout:20000});
}

/* When to be where: the next timed stop, and with your position how long the walk there takes and how much
   free time that leaves. */
function wanderAnchor(D,s){
  var nx=nextFixed(D,s),live=liveDate()===state.date;
  if(!nx){
    if(!s.end)return "";
    var left=live?mins(s.end)-nowIn(tzOf(state.date)).mins:null;
    return '<div class="wd-anchor'+(left!=null&&left<15?' warn':'')+'">'+svgIc("clock")+'<span>'+
      esc(left!=null&&left>0?U("自由时间到 {t} · 还剩 {f}",{t:s.end,f:hmS(left)}):U("自由时间到 {t}",{t:s.end}))+'</span></div>';
  }
  var nm=plain(nx.name||"[["+nx.place+"]]");
  if(!(NEAR.on&&NEAR.pos))return '<div class="wd-anchor">'+svgIc("clock")+'<span>'+esc(U("{t} 前到 {p}",{t:nx.start,p:nm}))+'</span></div>';
  var w=walkMin(NEAR.pos,N[nx.place]),leave=mins(nx.start)-w;
  if(!live)return '<div class="wd-anchor">'+svgIc("clock")+'<span>'+esc(U("{t} 前到 {p}，从这里走 {m} 分钟",{t:nx.start,p:nm,m:w}))+'</span></div>';
  var free=leave-nowIn(tzOf(state.date)).mins;
  return '<div class="wd-anchor'+(free<15?' warn':'')+'">'+svgIc("clock")+'<span>'+
    esc(free<=0?U("现在就出发去 {p}，走 {m} 分钟",{p:nm,m:w}):U("{t} 出发去 {p}（走 {m} 分钟）· 还剩 {f}",{t:fmt(leave),p:nm,m:w,f:hmS(free)}))+'</span></div>';
}
/* One place on the spine: letter (or, near me, an arrow pointing at it), name, why, and today's notes; a
   round tick for seen. Near me, the stub gives the walk from where you are. */
function pickLi(p,s,n,near){
  var D=day(),key=seenKey(p),seen=SEEN[key],off=pickOffDay(p,D.date);
  var now=liveDate()===state.date?nowIn(tzOf(state.date)).mins:null,op=off?null:pickOpen(p,near?now:null);
  var meta=[];
  if(p.why)meta.push('<span>'+tx(p.why)+'</span>');
  if(off)meta.push('<span class="bad">'+esc(U("今天不开，只在 {d}",{d:wkList(p.days)}))+'</span>');
  else if(p.days&&p.days.length)meta.push('<span>'+esc(U("只在 {d}",{d:wkList(p.days)}))+'</span>');
  if(op)meta.push('<span class="'+(op.bad?"bad":op.warn?"warn":"")+'">'+esc(op.t)+'</span>');
  if(seen)meta.push('<span class="ok">'+esc(seen.by?U("{w} 看过 · {t}",{w:seen.by,t:clockOf(seen.at)}):U("看过 · {t}",{t:clockOf(seen.at)}))+'</span>');
  var ll=N[p.place],badge,stub="";
  if(near&&ll){
    badge='<span class="num wd-arr" style="--r:'+Math.round(bearing(NEAR.pos,ll))+'deg">'+ARROW_SVG+'</span>';
    var d=km(NEAR.pos,ll);
    stub='<span class="tk-stub"><b class="tk-fig"><span class="m-num">'+(d>3?esc((Math.round(d*10)/10)+" km"):walkMin(NEAR.pos,ll)+"′")+'</span></b><small>'+esc(U("步行"))+'</small></span>';
  }else badge='<span class="num">'+pickTag(n)+'</span>';
  var more=pickMore(p),op1=more&&!near&&PKOPEN[key];
  var tick=canTick()?'<button type="button" class="wd-tick" data-tick="'+esc(key)+'" aria-pressed="'+!!seen+'" title="'+esc(U("看过了"))+'" aria-label="'+esc(U("看过了"))+'">'+TICK_SVG+'</button>':'';
  return '<li class="wd-pick'+(seen?" seen":"")+(off||(op&&op.bad)?" off":"")+(more?" has-more":"")+(op1?" open":"")+'" data-pick="'+esc(p.place)+'" data-key="'+esc(key)+'">'+
    '<div class="row tkr"'+(more?' aria-expanded="'+!!op1+'"':'')+'><span class="t"></span>'+badge+
    '<span class="tk'+(stub?'':' nostub')+'"><span class="tk-m'+(tick?' has-tick':'')+'"><span class="n">'+tx(pickName(p))+(more?'<span class="wd-chev">'+ICON.chev+'</span>':'')+'</span>'+
      (meta.length?'<span class="tk-d">'+meta.join('<span class="sep"> · </span>')+'</span>':'')+tick+'</span>'+stub+'</span></div>'+
    (op1?'<div class="wd-more">'+more+'</div>':'')+'</li>';
}
/* A place's details (history, directions, prices), shown when you tap it. */
var PKOPEN={};
function pickMore(p){
  var h="";
  if(p.body)h+='<p class="body">'+tx(p.body)+'</p>';
  if(p.facts&&p.facts.length)h+='<dl class="facts">'+p.facts.map(factRow).join("")+'</dl>';
  if(p.tips&&p.tips.length)h+='<ul class="wd-tips">'+p.tips.map(function(t){return '<li>'+svgIc("bulb")+'<span>'+tx(t)+'</span></li>';}).join("")+'</ul>';
  return h;
}
function legLi(l){
  return '<li class="mv-li wd-leg" data-m="walk"><div class="row move"><span class="t"></span><span class="mv-ic">'+ICON.walk+'</span>'+
    '<span class="n"><span class="mv-meta">'+esc(U("步行 {t} · {k}",{t:hmS(l.m),k:l.k+" km"}))+'</span></span></div></li>';
}
function endLi(x,r){
  var nm=plain("[["+x.place+"]]"),txt=x.end==="from"?U("从 {p} 出发",{p:nm}):(r.from===x.place?U("回到 {p}",{p:nm}):U("最后到 {p}",{p:nm}));
  return '<li class="wd-end"><div class="row"><span class="t"></span><span class="num wd-endc">'+(x.end==="from"?"↗":"↘")+'</span>'+
    '<span class="tk nostub"><span class="tk-m"><span class="n">'+esc(txt)+'</span></span></span></div></li>';
}
function clockOf(ms){try{return new Intl.DateTimeFormat("en-GB",{timeZone:tzOf(state.date),hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(ms));}catch(e){return "";}}
/* Photos for the block: the area's own place first (a few), then one from each place worth passing. */
function wanderPhotos(s){
  var out=[],seen={},ids=(s.place?[s.place]:[]).concat((s.picks||[]).map(function(p){return p.place;}));
  ids.forEach(function(id,j){
    photosOf(id).slice(0,j===0&&s.place?3:1).forEach(function(ph){
      if(ph&&ph.src&&!seen[ph.src]){seen[ph.src]=1;out.push({s:{place:id,name:"[["+id+"]]"},ph:ph,date:state.date});}
    });
  });
  return out;
}
function wanderBody(s){
  var D=day(),picks=s.picks||[],near=NEAR.on&&!!NEAR.pos,h="",phs=wanderPhotos(s);
  var r=wanderRoute(D,s),tot=wanderTotals(D,s),span=dur(s),left=span&&tot.mins?span-tot.mins:0;
  h+='<div class="wd-head">';
  if(phs.length)h+='<div class="wd-photos">'+photoGrid(phs.map(function(x){return x.ph;}))+'</div>';
  if(s.body)h+='<p class="wd-body">'+tx(s.body)+'</p>';
  var n=picks.filter(function(p){return SEEN[seenKey(p)];}).length;
  h+='<div class="wd-bar"><button type="button" class="wd-near" aria-pressed="'+NEAR.on+'">'+svgIc("pin")+'<span>'+esc(U("离我最近"))+'</span></button>'+
    '<span class="wd-chip">'+esc(U("建议顺序，随意调整"))+'</span>'+(left>=10?'<span class="wd-chip">'+esc(U("可逛约 {t}",{t:hmS(left)}))+'</span>':'')+
    (canTick()?'<span class="wd-count m-num">'+esc(U("已看 {a} / {b}",{a:n,b:picks.length}))+'</span>':'')+'</div>';
  h+=wanderAnchor(D,s);
  if(NEAR.on&&NEAR.err)h+='<p class="wd-note warn">'+esc(NEAR.err)+'</p>';
  else if(NEAR.on&&!NEAR.pos)h+='<p class="wd-note">'+esc(U("正在定位…"))+'</p>';
  if(near){
    var far=Math.min.apply(null,wanderPts(s).map(function(ll){return km(NEAR.pos,ll);}));
    if(far>3)h+='<p class="wd-note">'+esc(U("你离这里 {k} 公里，到了附近再看会更准。",{k:Math.round(far)}))+'</p>';
    /* Open places first, nearest first; ones closed or not on today, then the ones already seen, sink. */
    var now=liveDate()===state.date?nowIn(tzOf(state.date)).mins:null;
    function rank(p){if(SEEN[seenKey(p)])return 2;if(pickOffDay(p,D.date))return 1;var o=pickOpen(p,now);return o&&o.bad?1:0;}
    var sorted=picks.slice().sort(function(a,b){
      var sa=rank(a),sb=rank(b);if(sa!==sb)return sa-sb;
      var A=N[a.place],B=N[b.place];return (A?km(NEAR.pos,A):1e9)-(B?km(NEAR.pos,B):1e9);
    });
    h+='</div><ol class="grp-list wd-route near">'+sorted.map(function(p){return pickLi(p,s,0,true);}).join("")+'</ol>';
  }else{
    var k=0;h+='</div><ol class="grp-list wd-route">';
    r.stops.forEach(function(x,j){
      var lg=j&&r.legs[j-1];
      if(lg&&lg.m)h+=legLi({m:Math.max(1,Math.round(lg.m*tot.f)),k:Math.max(.1,Math.round(lg.k*tot.f*10)/10)});
      h+=x.pick?pickLi(x.pick,s,++k,false):endLi(x,r);
    });
    h+='</ol>';
  }
  if(s.tips&&s.tips.length)h+='<ul class="wd-tips">'+s.tips.map(function(t){return '<li>'+svgIc("bulb")+'<span>'+tx(t)+'</span></li>';}).join("")+'</ul>';
  return h;
}
function repaintWander(){
  var D=day();if(!D)return;
  document.querySelectorAll("#rows li.wd").forEach(function(li){
    var s=D.segs[+li.dataset.g],box=li.querySelector(".wd-box");
    if(s&&box&&li.classList.contains("open"))box.innerHTML=wanderBody(s);
  });
}
function wanderRow(s,cur){
  var D=day(),li=document.createElement("li"),id=state.date+"|"+s.i,open=!!GOPEN[id],picks=s.picks||[];
  li.className="grp wd"+(open?" open":"")+(cur&&cur.i===s.i?" now":"");li.dataset.g=s.i;
  li.style.setProperty("--k",KCOL.hike);
  var span=dur(s),r=wanderRoute(D,s);
  var ty=['<b class="kd">'+esc(U("自由闲逛"))+'</b>',span?'<span class="m-num">'+esc(hmS(span))+'</span>':'',esc(U("{n} 处可逛",{n:picks.length}))].filter(Boolean).join(" · ");
  var line=picks.map(function(p){return tx(pickName(p));}).join('<span class="grp-ar"> → </span>');
  var tot=wanderTotals(D,s),fig=tot.km?tot.km+" km":span?hmS(span):"",cap=tot.km?U("步行约 {t}",{t:hmS(tot.mins)}):span?U("自由时间"):"";
  var b=document.createElement("div");b.className="row grp-row wd-row tkr";b.setAttribute("role","button");b.tabIndex=0;b.setAttribute("aria-expanded",open);
  b.innerHTML='<span class="t">'+esc(s.start||"")+'</span><span class="num">'+ICON.walk+'</span>'+
    '<span class="tk'+(fig?'':' nostub')+'"><span class="tk-m"><span class="tk-ty">'+ty+
      '<button type="button" class="grp-ask" title="'+esc(U("询问助手"))+'" aria-label="'+esc(U("询问助手"))+'">'+ICON.ask+'</button></span>'+
      '<span class="n">'+tx(s.name)+'</span><span class="tk-d grp-route">'+line+'</span></span>'+
      (fig?'<span class="tk-stub"><b class="tk-fig"><span class="m-num">'+esc(fig)+'</span></b><small>'+esc(cap)+'</small></span>':'')+'</span>';
  li.appendChild(b);
  var fold=document.createElement("div");fold.className="grp-fold";fold.hidden=!open;fold.inert=!open;
  var box=document.createElement("div");box.className="wd-box";if(open)box.innerHTML=wanderBody(s);
  fold.appendChild(box);li.appendChild(fold);
  b.querySelector(".grp-ask").addEventListener("click",function(e){
    e.stopPropagation();if(!window.tripChat)return;var dt=state.date;
    window.tripChat.quote(quoteEvent(dt+" · WANDER [seg="+s.i+"]",function(){
      var names=picks.map(function(p){return plain(pickName(p));}).join(" · ");
      return {meta:md(dt)+" · "+U("自由闲逛"),title:plain(s.name),sub:names,full:itemLines(s)+"\n"+names};
    }));
  });
  b.addEventListener("click",function(){
    var on=!li.classList.contains("open");
    if(on){
      closeGroups(li);closeOpts(null);
      var pv=D.segs[s.i-1],nx=nextFixed(D,s),run=[pv&&pv.t==="stop"?pv:null,s,nx].filter(Boolean);
      FOCUS_GRP={date:state.date,run:run,li:li,ends:picks.map(function(p){return p.place;}).filter(function(x){return N[x];}),wd:s};
      if(state.sel!=null){state.sel=null;paintOpen();}markSel();
      box.innerHTML=wanderBody(s);loadSeen();
    }else{if(FOCUS_GRP&&FOCUS_GRP.li===li)FOCUS_GRP=null;markSel();}
    GOPEN[id]=on;li.classList.toggle("open",on);b.setAttribute("aria-expanded",on);nearCheck();
    animateFold(fold,on);if(on)underPin(li);
    if(on){fitGroup(FOCUS_GRP);setCaption(plain(s.name),span?hmS(span):"");}else if(state.sel==null)fitView();
  });
  b.addEventListener("keydown",function(e){if(e.target===b&&(e.key==="Enter"||e.key===" ")){e.preventDefault();b.click();}});
  return li;
}
$("rows").addEventListener("click",function(e){
  var t=e.target.closest(".wd-tick");
  if(t){e.stopPropagation();toggleSeen(t.dataset.tick);drawnFor=null;redrawMap();return;}
  if(e.target.closest(".wd-near")){e.stopPropagation();nearToggle();return;}
  if(e.target.closest(".wd-go"))return;
  var ph=e.target.closest(".wd-photos .d-photo");
  if(ph){var wl=ph.closest("li.wd"),ws=wl&&day().segs[+wl.dataset.g];if(ws)openLb(wanderPhotos(ws),+ph.dataset.k||0);return;}
  var pk=e.target.closest("li.wd-pick");
  if(pk&&!e.target.closest(".wd-more")){
    var again=pk.classList.contains("hit");
    if(pk.classList.contains("has-more")&&!(NEAR.on&&NEAR.pos)){PKOPEN[pk.dataset.key]=!PKOPEN[pk.dataset.key];repaintWander();}
    showPick(pk.dataset.pick);
    /* The pinned phone map is too small to tell close pins apart: go to the place, and back to the loop on a second tap. */
    if(!wide.matches&&FOCUS_GRP){if(again){showPick(null);fitGroup(FOCUS_GRP);}else if(N[pk.dataset.pick])fitPts([N[pk.dataset.pick]],16);}
  }
});
/* A place picked in the list lights up its pin; a pin picked on the map lights up its row. */
function showPick(pid){
  markers.forEach(function(m){if(m.pick)m.el.classList.toggle("sel",m.pick===pid);});
  document.querySelectorAll("#rows li.wd-pick").forEach(function(li){li.classList.toggle("hit",li.dataset.pick===pid);});
}
/* Free-time places are lettered, on the map and in the list, so they don't read as the day's numbered stops. */
var PICK_COL="#b84d08";
function pickTag(n){return n<=26?String.fromCharCode(64+n):String(n);}
function pickMarkers(s){
  var n=0;
  (s.picks||[]).forEach(function(p){
    var ll=N[p.place];if(!ll)return;n++;
    var seen=!!SEEN[seenKey(p)];
    var m=addMarker(ll,seen?"✓":pickTag(n),plain(pickName(p)),seen?"#2b7a52":PICK_COL,function(){
      showPick(p.place);var li=document.querySelector('#rows li.wd-pick[data-pick="'+p.place+'"]');if(li)li.scrollIntoView({block:"nearest",behavior:"smooth"});
    });
    m.pick=p.place;m.el.classList.add("mk-pick");if(seen)m.el.classList.add("seen");
  });
}
/* The suggested loop: a light dashed line, so it reads as a hint and not a route. It follows the streets when
   scripts/build_routes.py has walked it (geom), else it goes straight from place to place. A geom that no longer
   fits the loop (the picks edited since) is left out: every pick has to be within 150 m of it, and its ends within
   300 m of the start and finish (a quay or a park can be well off the street). */
var LOOP_FIT=0.15,LOOP_END=0.3;
function nearLine(p,g){
  var k=Math.cos(p[0]*Math.PI/180);
  for(var i=1;i<g.length;i++){
    var ax=(g[i-1][1]-p[1])*111.32*k,ay=(g[i-1][0]-p[0])*111.2,dx=(g[i][1]-p[1])*111.32*k-ax,dy=(g[i][0]-p[0])*111.2-ay,l2=dx*dx+dy*dy;
    var t=l2?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/l2)):0;
    if(Math.hypot(ax+t*dx,ay+t*dy)<=LOOP_FIT)return true;
  }
  return false;
}
function loopLine(D,s){
  var r=wanderRoute(D,s),pts=r.pts,g=s.pts;
  if(r.line)return r.line;
  var fits=!!(g&&g.length>1&&pts.length>1&&km(g[0],pts[0])<=LOOP_END&&km(g[g.length-1],pts[pts.length-1])<=LOOP_END&&
    r.stops.every(function(x){return !x.pick||nearLine(N[x.place],g);}));
  return (r.line=fits?g:pts);
}
/* Length and walking time of the loop: measured along the streets when the loop has been walked, and each leg
   scaled to match; else the straight-line estimate. */
function wanderTotals(D,s){
  var r=wanderRoute(D,s),g=loopLine(D,s);
  if(g===r.pts||!r.km)return {km:r.km,mins:r.mins,f:1};
  var k=0;for(var i=1;i<g.length;i++)k+=hav(g[i-1],g[i]);
  var f=k/r.km;
  return {km:Math.round(k*10)/10,mins:Math.round(k*1000/WALK_MPM),f:f};
}
function openWander(s){var r=document.querySelector('#rows li.wd[data-g="'+s.i+'"] > .grp-row');if(r&&!r.parentNode.classList.contains("open"))r.click();}
/* The block's loop along the streets. On the whole day (open=false) it's the only mark the block has, and a tap opens it. */
function drawLoop(s,open){
  var pts=loopLine(day(),s);if(pts.length<2)return;
  function openIt(){openWander(s);}
  if(lMap){
    window.L.polyline(pts,{color:"#ffffff",weight:open?8:5,opacity:open?.95:.8,interactive:false,lineCap:"round",lineJoin:"round"}).addTo(lLayer);
    var pl=window.L.polyline(pts,{color:open?OPEN_WALK:"#15803d",weight:open?4:2.6,opacity:.95,dashArray:open?"7,8":"7,7",interactive:!open,lineCap:"round",lineJoin:"round"}).addTo(lLayer);
    if(!open)pl.on("click",openIt);return;
  }
  if(map&&G){
    var path=pts.map(function(p){return {lat:p[0],lng:p[1]};});
    lines.push(new G.Polyline({map:map,path:path,strokeColor:"#ffffff",strokeOpacity:open?.95:.8,strokeWeight:open?8:5,clickable:false,zIndex:3}));
    var gp=new G.Polyline({map:map,path:path,strokeOpacity:0,clickable:!open,zIndex:4,
      icons:[{icon:{path:"M 0,-1 0,1",strokeOpacity:.95,strokeColor:open?OPEN_WALK:"#15803d",strokeWeight:open?4:2.6,scale:3},offset:"0",repeat:"14px"}]});
    if(!open)gp.addListener("click",openIt);lines.push(gp);
  }
}
function gpsMarker(){
  if(!NEAR.on||!NEAR.pos)return;
  var el=document.createElement("div");el.className="you gps";el.innerHTML='<span class="you-tag">'+esc(U("我"))+'</span>';
  if(lMap){var w=document.createElement("div");w.appendChild(el);window.L.marker(NEAR.pos,{icon:window.L.divIcon({className:"l-mk",html:w,iconSize:[0,0],iconAnchor:[0,0]}),zIndexOffset:1100,interactive:false}).addTo(lLayer);}
  else if(map&&Marker){var gm=new Marker({map:map,position:{lat:NEAR.pos[0],lng:NEAR.pos[1]},content:el,zIndex:1100});gm.el=el;gm.nameEl=el;markers.push(gm);}
}

/* Selecting a row's title by dragging ends in a click: swallow it so the row doesn't open or close. */
$("rows").addEventListener("click",function(e){
  var row=e.detail&&e.target.closest(".row"),sel=row&&window.getSelection&&getSelection();
  if(sel&&!sel.isCollapsed&&String(sel).trim()&&row.contains(sel.anchorNode))e.stopPropagation();
},true);
$("rows").addEventListener("click",function(e){
  var t=e.target.closest(".opt-toggle");
  if(t){
    var li=t.closest("li.opts"),id=state.date+"|"+li.dataset.opt,on=!OPTOPEN[id];
    if(on){closeOpts(li);closeGroups(null);if(state.sel!=null){state.sel=null;paintOpen();markSel();}}
    OPTOPEN[id]=on;li.classList.toggle("open",on);t.setAttribute("aria-expanded",on);
    var of=li.querySelector(":scope > .opt-fold");animateFold(of,on);if(on)underPin(li);
    if(on){var o=optByKey(li.dataset.opt);if(o&&(o.kind==="hike"||(o.pts&&o.pts.length>1)))frameOptHike(o);else if(o&&o.place&&N[o.place])frameOpt(o);}
    else if(state.sel==null)fitView();
    return;
  }
  var a=e.target.closest("[data-opt-ask]");
  if(a){
    var k=a.dataset.optAsk.split("#"),o=optGroups(day())[k[0]][+k[1]],dt=state.date;
    if(o&&window.tripChat)window.tripChat.quote(quoteEvent(dt+" · OPTIONAL",function(){
      return {meta:md(dt)+" · "+U("可选"),title:plain(o.name||"[["+o.place+"]]"),sub:plain(o.body||o.why||"").slice(0,180),full:itemLines(o)};
    }));
    return;
  }
  var pf=e.target.closest(".d-photo[data-opt-k]");
  if(pf){
    var kk=pf.dataset.optK.split("#"),oo=optGroups(day())[kk[0]][+kk[1]];
    if(oo&&oo.place){var phs=photosOf(oo.place);if(phs.length)openLb(phs.map(function(p){return {s:{place:oo.place,name:oo.name},ph:p,date:state.date};}),+pf.dataset.k||0);}
  }
});

function select(i,scroll){
  state.sel=i;
  paintOpen();
  var s=day().segs[i];
  markSel();frame(s);caption();
  var li=document.querySelector('#rows li[data-i="'+i+'"]');
  if(!wide.matches)underPin(li,scroll===false);
  else if(scroll===false&&li)li.scrollIntoView({block:"center"});
}

function paintOpen(){
  var nextLi=state.sel!=null?document.querySelector('#rows li[data-i="'+state.sel+'"]'):null;
  var prevY=nextLi?nextLi.getBoundingClientRect().top:null;
  var closingAboveH=0,createdNew=false;

  document.querySelectorAll("#rows li[data-i]").forEach(function(li){
    var i=+li.dataset.i,on=i===state.sel;
    var row=li.querySelector(".row");row.setAttribute("aria-expanded",on);
    if(row.classList.contains("ride"))row.classList.toggle("tkr",on);
    var fold=li.querySelector(":scope > .detail-fold");
    if(on){
      li.classList.remove("closing");
      if(!fold){
        fold=document.createElement("div");fold.className="detail-fold";
        fold.appendChild(detail(day().segs[i]));
        li.appendChild(fold);
        createdNew=true;
      }
      fold.hidden=false;fold.inert=false;
    }else if(fold){
      if(li.classList.contains("open")&&nextLi&&(li.compareDocumentPosition(nextLi)&Node.DOCUMENT_POSITION_FOLLOWING)){
        closingAboveH+=fold.offsetHeight;
      }
      li.classList.remove("open");
      li.classList.add("closing");
      animateFold(fold,false,function(){
        if(li.classList.contains("open"))return;
        li.classList.remove("closing");
        fold.remove();
      });
    }
  });

  var gl=nextLi&&nextLi.closest("li.grp");
  if(state.sel!=null){closeGroups(gl);closeOpts(null);}
  if(gl&&!gl.classList.contains("open")){
    gl.classList.add("open");
    gl.querySelector(".grp-row").setAttribute("aria-expanded",true);
    var gf=gl.querySelector(":scope > .grp-fold");animateFold(gf,true);
    GOPEN[state.date+"|"+gl.dataset.g]=true;
  }

  if(nextLi){
    var nf=nextLi.querySelector(":scope > .detail-fold");
    var wasOpen=nextLi.classList.contains("open");
    nextLi.classList.add("open");
    if(nf&&!wasOpen)animateFold(nf,true,null,createdNew);
    if(wide.matches&&closingAboveH>0&&prevY!=null){
      var stickyBottom=($("sticky")?$("sticky").getBoundingClientRect().bottom:96)+8;
      var targetTop=Math.max(stickyBottom,prevY);
      var tEnd=performance.now()+270;
      (function pinRow(){
        if(state.sel==null||!nextLi.isConnected)return;
        var curTop=nextLi.getBoundingClientRect().top,dy=curTop-targetTop;
        if(dy<-1&&window.scrollY>0)window.scrollBy(0,Math.max(dy,-window.scrollY));
        if(performance.now()<tEnd)requestAnimationFrame(pinRow);
      })();
    }
  }
  document.dispatchEvent(new CustomEvent("trip:view"));
}

/* Smooth <details> Accordion Animator (Route Legs, Bookings, Steps) */
function toggleDetails(det,wantOpen){
  if(!det.animate){det.open=wantOpen;return;}
  var midH=det._anim?det.offsetHeight:null;
  if(det._anim){det._anim.onfinish=null;det._anim.oncancel=null;det._anim.cancel();det._anim=null;}
  var sum=det.querySelector(":scope > summary");if(!sum)return;
  var cs=getComputedStyle(det),bt=parseFloat(cs.borderTopWidth)||0,bb=parseFloat(cs.borderBottomWidth)||0;
  if(!wantOpen){
    if(!det.open)return;
    var h0=midH!=null?midH:det.offsetHeight,h1=sum.offsetHeight+bt+bb;
    det.classList.add("is-closing");
    det.style.overflow="hidden";
    var a=det.animate([{height:h0+"px"},{height:h1+"px"}],{duration:250,easing:"cubic-bezier(0.32, 0.72, 0, 1)"});
    det._anim=a;
    a.onfinish=function(){det._anim=null;det.open=false;det.classList.remove("is-closing");det.style.height="";det.style.overflow="";};
    a.oncancel=function(){det._anim=null;det.classList.remove("is-closing");det.style.height="";det.style.overflow="";};
  }else{
    var s0=midH!=null?midH:(det.open?det.offsetHeight:(sum.offsetHeight+bt+bb));
    det.classList.remove("is-closing");
    det.open=true;
    var s1=det.offsetHeight;
    det.style.overflow="hidden";
    var a2=det.animate([{height:s0+"px"},{height:s1+"px"}],{duration:280,easing:"cubic-bezier(0.32, 0.72, 0, 1)"});
    det._anim=a2;
    a2.onfinish=a2.oncancel=function(){det._anim=null;det.style.height="";det.style.overflow="";};
  }
}
document.addEventListener("click",function(e){
  var sum=e.target.closest("summary");
  if(!sum||e.target.closest("a,button,input"))return;
  var det=sum.parentElement;
  if(!det||det.tagName!=="DETAILS")return;
  e.preventDefault();
  /* A mouse click that ends a text selection inside the summary (dragging across a booking title to
     copy it) leaves the card as it is. */
  var sel=e.detail&&window.getSelection&&getSelection();
  if(sel&&!sel.isCollapsed&&String(sel).trim()&&sum.contains(sel.anchorNode))return;
  var want=!det.open||det.classList.contains("is-closing");
  if(want&&det.classList.contains("booking")){
    OPEN_BK_ID=det.id.slice(3);
    var bkBox=$("bkList");
    if(bkBox)bkBox.querySelectorAll("details.booking[open]").forEach(function(other){if(other!==det)toggleDetails(other,false);});
  }else if(!want&&det.classList.contains("booking")&&OPEN_BK_ID===det.id.slice(3)){
    OPEN_BK_ID="";
  }
  toggleDetails(det,want);
});

/* ---------- Responsive Map Slot Placement ---------- */
/* One map, three homes: the side column on a wide screen; on a phone, the overview's slot or the day's pinned slot. */
var STAGE=$("mapStage"),MAPHOME=$("mapCol");
function placeMap(){
  var to=MAPHOME;
  if(!wide.matches){
    if(state.view==="all")to=$("overviewMapSlot");
    else if(state.view==="day")to=$("dayMapSlot");
  }
  /* One finger pans the pinned map; in the overview it still scrolls the page. */
  if(map)map.setOptions({gestureHandling:wide.matches||state.view==="day"?"greedy":"cooperative"});
  if(STAGE.parentNode===to)return;
  to.appendChild(STAGE);
  if(lMap)setTimeout(function(){lMap.invalidateSize();},40);
}
if(wide.addEventListener)wide.addEventListener("change",function(){placeMap();setTimeout(refitMap,50);});

/* ---------- Pinned map (phones, day view) ----------
   The map stays under the day strip while the day scrolls beneath it, and follows whatever is open. Its
   handle drags between three sizes (styles.css, data-pin) and a tap hides or shows it; the size is kept. */
var PINROOT=document.documentElement,PINS=["off","std","tall"],pinWas="std",pinRun=0;
function pinSize(k){
  if(PINS.indexOf(k)<0)k="std";
  PINROOT.dataset.pin=k;PINROOT.style.removeProperty("--pin-h");
  if(k!=="off")pinWas=k;
  $("pinGrab").setAttribute("aria-expanded",k!=="off");
  $("pinGrab").setAttribute("aria-label",U(k==="off"?"显示地图":"收起地图"));
}
function setPin(k){
  pinSize(k);store("nt-pin",k);
  setTimeout(refitMap,prefersStill()?0:260);
}
/* Brings an opened row up to just under the pinned map, and holds it there while its details unfold. */
function underPin(li,now){
  if(wide.matches||!li)return;
  var run=++pinRun,t0=performance.now(),ms=now||prefersStill()?0:320;
  function gap(){return li.getBoundingClientRect().top-$("dayPin").getBoundingClientRect().bottom-8;}
  function step(){
    if(run!==pinRun||!li.isConnected)return;
    var el=performance.now()-t0,k=ms?Math.min(1,el/ms):1,g=gap();
    window.scrollBy({top:k<1?g*(.12+k*.4):g,behavior:"instant"});
    if(k<1||(el<6000&&folding()))requestAnimationFrame(step);
  }
  /* Folds above and below still opening or closing would push the row off its place. */
  function folding(){return [].some.call(document.querySelectorAll("#rows .detail-fold,#rows .grp-fold,#rows .opt-fold"),function(f){return !!f._anim;});}
  /* The pin only reaches its place under the strip once the page has scrolled past the top bar, so a jump settles in two goes. */
  step();if(!ms)step();
}
["touchstart","wheel"].forEach(function(t){addEventListener(t,function(){pinRun++;},{passive:true});});
(function(){
  var g=$("pinGrab"),y0=null,h0=0,moved=false;
  function height(){return $("dayMapSlot").offsetHeight;}
  function sizeOf(k){
    var was=PINROOT.dataset.pin,inl=PINROOT.style.getPropertyValue("--pin-h");
    PINROOT.style.removeProperty("--pin-h");PINROOT.dataset.pin=k;
    var h=height();
    PINROOT.dataset.pin=was;if(inl)PINROOT.style.setProperty("--pin-h",inl);
    return h;
  }
  g.addEventListener("pointerdown",function(e){
    if(e.button)return;
    y0=e.clientY;h0=height();moved=false;
    PINROOT.classList.add("pin-drag");
    try{g.setPointerCapture(e.pointerId);}catch(x){}
  });
  g.addEventListener("pointermove",function(e){
    if(y0==null)return;
    var d=e.clientY-y0;if(!moved&&Math.abs(d)<5)return;
    if(!moved){moved=true;if(PINROOT.dataset.pin==="off")PINROOT.dataset.pin="std";}
    PINROOT.style.setProperty("--pin-h",Math.max(0,Math.min(sizeOf("tall"),h0+d))+"px");
    if(lMap)lMap.invalidateSize({pan:false});
  });
  function end(){
    if(y0==null)return;y0=null;
    if(moved){
      var h=height(),best=PINS.reduce(function(a,k){return Math.abs(sizeOf(k)-h)<Math.abs(sizeOf(a)-h)?k:a;},"off");
      PINROOT.classList.remove("pin-drag");setPin(best);
    }else PINROOT.classList.remove("pin-drag");
  }
  g.addEventListener("pointerup",end);g.addEventListener("pointercancel",end);
  /* The click that ends a drag isn't a tap. */
  g.addEventListener("click",function(){if(moved){moved=false;return;}setPin(PINROOT.dataset.pin==="off"?pinWas:"off");});
  /* The top bar scrolls away on a phone's day view and the strip stays: both heights go to the CSS. */
  function measure(){
    var bar=document.querySelector(".topbar").offsetHeight;
    PINROOT.style.setProperty("--bar-h",bar+"px");
    PINROOT.style.setProperty("--pin-top",Math.max(0,$("sticky").offsetHeight-bar)+"px");
  }
  measure();
  if(window.ResizeObserver)new ResizeObserver(measure).observe($("sticky"));
})();

/* ---------- Airlines, Transit Operators & Boarding-Pass Cards ---------- */
var AIRLINES_BUILTIN={
  FI:{name:"Icelandair",logo:"img/airlines/FI.png",color:"#00468B",re:/icelandair|冰岛航空/i},
  BA:{name:"British Airways",logo:"img/airlines/BA.png",color:"#C8102E",re:/british\s*airways|英航/i},
  SK:{name:"SAS",logo:"img/airlines/SK.png",color:"#00205B",re:/\bsas\b|斯堪的纳维亚/i},
  DY:{name:"Norwegian",logo:"img/airlines/DY.png",color:"#D81939",full:true,re:/norwegian|挪威航空/i},
  AC:{name:"Air Canada",logo:"img/airlines/AC.png",color:"#D80621",re:/air\s*canada|加航/i},
  W6:{name:"Wizz Air",logo:"img/airlines/W6.png",color:"#C6007E",re:/wizz\s*air|威兹/i},
  LH:{name:"Lufthansa",logo:"img/airlines/LH.png",color:"#05164D",re:/lufthansa|汉莎/i},
  AF:{name:"Air France",logo:"img/airlines/AF.png",color:"#002157",re:/air\s*france|法航/i},
  KL:{name:"KLM",logo:"img/airlines/KL.png",color:"#00A1DE",re:/\bklm\b|荷航/i},
  AY:{name:"Finnair",logo:"img/airlines/AY.png",color:"#0B1560",re:/finnair|芬兰航空/i},
  LX:{name:"SWISS",logo:"img/airlines/LX.png",color:"#C8102E",re:/\bswiss\b|瑞航/i},
  FR:{name:"Ryanair",logo:"img/airlines/FR.png",full:true,color:"#073590",re:/ryanair|瑞安/i},
  U2:{name:"easyJet",logo:"img/airlines/U2.png",color:"#FF6600",re:/easyjet|易捷/i},
  NH:{name:"ANA",logo:"img/airlines/NH.png",color:"#13448F",re:/\bana\b|全日空/i},
  JL:{name:"JAL",logo:"img/airlines/JL.png",color:"#C8102E",re:/\bjal\b|japan\s*airlines|日航/i},
  SQ:{name:"Singapore Airlines",logo:"img/airlines/SQ.png",color:"#1D428A",re:/singapore\s*airlines|新航/i},
  CX:{name:"Cathay Pacific",logo:"img/airlines/CX.png",color:"#006564",re:/cathay|国泰/i},
  KE:{name:"Korean Air",logo:"img/airlines/KE.png",full:true,color:"#0064DE",re:/korean\s*air|大韩航空/i},
  BR:{name:"EVA Air",logo:"img/airlines/BR.png",color:"#006940",re:/eva\s*air|长荣/i},
  CI:{name:"China Airlines",logo:"img/airlines/CI.png",color:"#1E3A8A",re:/china\s*airlines|华航/i},
  UA:{name:"United",logo:"img/airlines/UA.png",full:true,color:"#005DAA",re:/\bunited\b|美联航/i},
  DL:{name:"Delta",logo:"img/airlines/DL.png",color:"#003366",re:/\bdelta\b|达美/i},
  AA:{name:"American",logo:"img/airlines/AA.png",color:"#0078D2",re:/american\s*airlines|美航/i},
  QF:{name:"Qantas",logo:"img/airlines/QF.png",color:"#E40000",re:/qantas|澳航/i},
  NZ:{name:"Air New Zealand",logo:"img/airlines/NZ.png",color:"#111827",re:/air\s*new\s*zealand|纽航/i},
  EK:{name:"Emirates",logo:"img/airlines/EK.png",color:"#D71921",re:/emirates|阿联酋航空/i},
  QR:{name:"Qatar Airways",logo:"img/airlines/QR.png",color:"#5C0632",re:/qatar\s*airways|卡塔尔航空/i},
  TK:{name:"Turkish Airlines",logo:"img/airlines/TK.png",color:"#C8102E",re:/turkish\s*airlines|土航/i}
};
var IATA_CITY={
  YYZ:["多伦多","Toronto"],YVR:["温哥华","Vancouver"],YUL:["蒙特利尔","Montréal"],YYC:["卡尔加里","Calgary"],
  JFK:["纽约","New York"],EWR:["纽瓦克","Newark"],LAX:["洛杉矶","Los Angeles"],SFO:["旧金山","San Francisco"],
  ORD:["芝加哥","Chicago"],BOS:["波士顿","Boston"],SEA:["西雅图","Seattle"],IAD:["华盛顿","Washington"],
  LHR:["伦敦","London"],LGW:["伦敦","London"],EDI:["爱丁堡","Edinburgh"],DUB:["都柏林","Dublin"],UK:["英国","UK"],
  CDG:["巴黎","Paris"],ORY:["巴黎","Paris"],AMS:["阿姆斯特丹","Amsterdam"],FRA:["法兰克福","Frankfurt"],
  MUC:["慕尼黑","Munich"],ZRH:["苏黎世","Zurich"],GVA:["日内瓦","Geneva"],VIE:["维也纳","Vienna"],
  FCO:["罗马","Rome"],MXP:["米兰","Milan"],VCE:["威尼斯","Venice"],MAD:["马德里","Madrid"],BCN:["巴塞罗那","Barcelona"],
  LIS:["里斯本","Lisbon"],ATH:["雅典","Athens"],PRG:["布拉格","Prague"],BUD:["布达佩斯","Budapest"],IST:["伊斯坦布尔","Istanbul"],
  KEF:["凯夫拉维克","Keflavík"],RKV:["雷克雅未克","Reykjavík"],OSL:["奥斯陆","Oslo"],BGO:["卑尔根","Bergen"],
  TOS:["特罗姆瑟","Tromsø"],AES:["奥勒松","Ålesund"],SVG:["斯塔万格","Stavanger"],TRD:["特隆赫姆","Trondheim"],
  ARN:["斯德哥尔摩","Stockholm"],GOT:["哥德堡","Gothenburg"],CPH:["哥本哈根","Copenhagen"],FAE:["沃格岛","Vágar"],
  HEL:["赫尔辛基","Helsinki"],RVN:["罗瓦涅米","Rovaniemi"],TLL:["塔林","Tallinn"],RIX:["里加","Riga"],VNO:["维尔纽斯","Vilnius"],
  GDN:["格但斯克","Gdańsk"],WAW:["华沙","Warsaw"],KRK:["克拉科夫","Kraków"],
  NRT:["东京","Tokyo"],HND:["东京","Tokyo"],KIX:["大阪","Osaka"],ITM:["大阪","Osaka"],CTS:["札幌","Sapporo"],FUK:["福冈","Fukuoka"],
  ICN:["首尔","Seoul"],GMP:["首尔","Seoul"],TPE:["台北","Taipei"],HKG:["香港","Hong Kong"],SIN:["新加坡","Singapore"],
  BKK:["曼谷","Bangkok"],PVG:["上海","Shanghai"],SHA:["上海","Shanghai"],PEK:["北京","Beijing"],PKX:["北京","Beijing"],CAN:["广州","Guangzhou"],
  DXB:["迪拜","Dubai"],DOH:["多哈","Doha"],SYD:["悉尼","Sydney"],MEL:["墨尔本","Melbourne"],AKL:["奥克兰","Auckland"],ZQN:["皇后镇","Queenstown"]
};
function iataCity(code){
  if(!code)return "";
  var up=String(code).toUpperCase();
  if(T&&T.airports&&T.airports[up]){
    var ap=T.airports[up];
    return typeof ap==="string"?L(ap):(en()?(ap.en||ap.zh||""):(ap.zh||ap.en||""));
  }
  if(IATA_CITY[up])return en()?IATA_CITY[up][1]:IATA_CITY[up][0];
  var pl=T&&T.places&&T.places[up.toLowerCase()];
  if(pl){
    var nm=en()?(pl.en||pl.local||pl.zh||""):(pl.zh||pl.local||pl.en||"");
    return nm.replace(/\s*(国际)?机场$|\s+International\s+Airport$|\s+Airport$/i,"").trim();
  }
  return "";
}
function airlineBadge(code,alt,cls){
  var al=AIRLINES[code],c=cls||"fl-logo";
  if(al&&al.logo)return '<span class="'+c+(al.full?" full":"")+'"><img src="'+esc(al.logo)+'" alt="'+esc(alt||al.name)+'" loading="lazy"></span>';
  if(al&&al.badge)return '<span class="'+c+' code" style="--al:'+esc(al.color||"#1f5678")+'">'+esc(al.badge)+'</span>';
  return "";
}
function detectAirlines(str){
  var out=[],s=String(str||"");
  Object.keys(AIRLINES).forEach(function(k){
    var al=AIRLINES[k];
    var rx=al.re||(al.pattern?new RegExp(al.pattern,"i"):null);
    if(rx&&rx.test(s))out.push(k);
  });
  return out;
}
var FL_PRICE_RE=new RegExp("~?(?:(?:"+SYM_PRE+"|(?:"+ISO_PRE+")\\s+)\\s*\\d[\\d.,]*|\\d[\\d,]*(?:\\s*[–-]\\s*\\d[\\d,]*)?\\s*(?:"+ISO_PRE+"))","i");
/* A single fare in a transit note: "单程票 … 42 DKK" (the price in the same clause). */
var FARE_RE=new RegExp("单程票?[^，,；;。（(]*?("+FL_PRICE_RE.source+")","i");
function parseFlightFact(f){
  var val=String(f[1]||""),m=val.match(/(?:^|\s)(?:(\d+\/\d+)\s+)?(\d{1,2}:\d{2})\s+([A-Z]{2,3})\s*(?:→|->)\s*(?:(\d+\/\d+)\s+)?(\d{1,2}:\d{2})\s+([A-Z]{2,3})/);
  if(!m)return null;
  var codes=detectAirlines(val),d1=m[1]||"",d2=m[4]||"",nextDay=!!(d1&&d2&&d1!==d2);
  var pm=val.match(FL_PRICE_RE);
  var dm=val.match(/(\d+\s*h(?:\s*\d+\s*m(?:in)?)?)/i);
  var tm=val.match(/([+-]\d+\s*h)/i);
  var aname=codes.length?codes.map(function(c){return AIRLINES[c].name;}).join(" / "):val.split(/\s+/)[0];
  return {codes:codes,airline:aname,tag:f[0],from:m[3],fromCity:iataCity(m[3]),to:m[6],toCity:iataCity(m[6]),
    dep:m[2],arr:m[5],dateDep:d1,dateArr:d2,nextDay:nextDay,dur:dm?hmS(durMins(dm[1])):"",tz:tm?tm[1]:"",price:pm?pm[0]:"",direct:/直飞|nonstop|direct/i.test(val)};
}
function flightFromMove(s,dt){
  if(!s||s.t!=="move"||s.mode!=="flight"||!s.path||s.path.length<2)return null;
  var note=s.note||"",codes=detectAirlines(note),p0=String(s.path[0]).toUpperCase(),p1=String(s.path[s.path.length-1]).toUpperCase();
  var len=s.mins||noteMins(s),dr=len?hmS(len):"",f=parseFlightFact(["",note])||{};
  /* the day it leaves and lands: from the note when it has both ("6/29 17:20 … 6/30 07:10") */
  var dated=!!(f.dateDep&&f.dateArr),over=dated?f.nextDay:!!(s.start&&s.end&&mins(s.end)<mins(s.start));
  var tm=note.match(/([+-]\s*\d+\s*h)/i),pm=note.match(FL_PRICE_RE),mdStr=dt?md(dt):"";
  var aname=codes.length?codes.map(function(c){return AIRLINES[c].name;}).join(" / "):(s.carrier||"Flight");
  return {codes:codes,airline:aname,tag:"",from:p0,fromCity:iataCity(p0),to:p1,toCity:iataCity(p1),
    dep:s.start||"",arr:s.end||"",dateDep:dated?f.dateDep:mdStr,dateArr:dated?f.dateArr:over&&dt?md(addDays(dt,1)):mdStr,nextDay:over,dur:dr,tz:tm?tm[1].replace(/\s+/g,""):"",price:pm?pm[0]:"",direct:/直飞|nonstop|direct/i.test(note)};
}
/* Rail, metro, tram and ferry operators the page knows by name. Each one only counts where it runs ("box": one or more
   [south, west, north, east] areas, checked against the move's own points), so a word like 地铁 (metro) becomes the
   metro of the city the trip is in, never another city's. A trip adds its own in "transitOps" (same fields; one with
   no box counts anywhere), and a move can name its operator outright with "op". */
var TRANSIT_OPS_BUILTIN={
  SJ_X2000:{name:"SJ 高速铁路 · X2000",enName:"SJ High-Speed · X2000",badge:"SJ",color:"#1A7F37",tag:"高铁",enTag:"High-speed",mode:"train",re:/x2000/i,box:[[55.3,10.9,69.1,24.2]]},
  SJ:{name:"SJ / Mälartåg 区域火车",enName:"SJ / Mälartåg Regional",badge:"SJ",color:"#1A7F37",tag:"区域火车",enTag:"Regional",mode:"train",re:/\bsj\b|mälartåg|malartag/i,box:[[55.3,10.9,69.1,24.2]]},
  ARLANDA:{name:"Arlanda Express 机场快线",enName:"Arlanda Express",badge:"AE",color:"#FFD100",tag:"机场快线",enTag:"Airport express",mode:"train",re:/arlanda\s*express/i,box:[[58.7,17.2,60.3,19.3]]},
  S_TOG:{name:"S-tog 哥本哈根市郊列车",enName:"S-tog Copenhagen S-train",badge:"S",color:"#C8102E",tag:"市郊列车",enTag:"S-train",vehicle:["市郊列车","S-train"],mode:"train",re:/s-tog|s-train|市郊列车/i,box:[[55.45,12.0,56.05,12.65]]},
  SL_PENDEL:{name:"SL 通勤列车 · Pendeltåg",enName:"SL Commuter Rail · Pendeltåg",badge:"J",color:"#EC619F",tag:"通勤列车",enTag:"Commuter rail",vehicle:["通勤列车","commuter rail"],mode:"train",re:/pendelt|市郊火车|通勤火车|通勤列车/i,box:[[58.7,17.2,60.3,19.3]]},
  DSB:{name:"DSB 丹麦铁路",enName:"DSB Rail",badge:"DSB",color:"#B41730",tag:"城际/沿海线",enTag:"Rail",mode:"train",re:/kystbanen|\bdsb\b|火车|沿海铁路/i,box:[[54.5,8.0,57.8,15.2]]},
  PKP:{name:"PKP / SKM 波兰铁路",enName:"PKP / SKM Rail",badge:"PKP",color:"#1D4ED8",tag:"城铁/快车",enTag:"Rail",mode:"train",re:/\bpkp\b|\bskm\b|\bpkm\b|polregio|火车/i,box:[[49.0,14.1,54.9,24.2]]},
  FLY:{name:"Flytoget 机场快线",enName:"Flytoget Airport Express",badge:"FLY",color:"#E85D04",tag:"机场快线",enTag:"Express",mode:"train",re:/flytoget|机场快线/i,box:[[59.7,10.4,60.25,11.3]]},
  BYB:{name:"Bybanen 轻轨 1 号线",enName:"Bybanen Light Rail",badge:"BYB",color:"#C8102E",tag:"轻轨",enTag:"Light rail",vehicle:["轻轨","light rail"],mode:"tram",re:/bybanen|轻轨/i,box:[[60.25,5.1,60.5,5.5]]},
  HSL:{name:"HSL 赫尔辛基电车",enName:"HSL Helsinki Tram",badge:"HSL",color:"#007AC9",tag:"电车",enTag:"Tram",mode:"tram",re:/\bhsl\b|电车/i,box:[[60.1,24.7,60.3,25.2]]},
  SL_TRAM:{name:"SL 斯德哥尔摩电车",enName:"SL Stockholm Tram",badge:"SL",color:"#0077C8",tag:"电车",enTag:"Tram",mode:"tram",re:/\bsl\b|电车/i,box:[[59.2,17.8,59.5,18.4]]},
  SL:{name:"SL 斯德哥尔摩地铁",enName:"SL Stockholm Metro",badge:"SL",color:"#0077C8",tag:"地铁",enTag:"Metro",mode:"metro",re:/\bsl\b|tunnelbana|地铁|蓝线|绿线|红线/i,box:[[59.2,17.8,59.5,18.4]]},
  RUT:{name:"Ruter 奥斯陆电车",enName:"Ruter Oslo Tram",badge:"RUT",color:"#D90429",tag:"电车",enTag:"Tram",mode:"tram",re:/ruter|电车/i,box:[[59.7,10.4,60.25,11.3]]},
  TLLT:{name:"塔林有轨电车",enName:"Tallinn Tram",badge:"TRM",color:"#007A5E",tag:"电车",enTag:"Tram",mode:"tram",re:/电车|\btram\b/i,box:[[59.35,24.55,59.5,24.95]]},
  FLOIBANEN:{name:"Fløibanen 登山缆车",enName:"Fløibanen Funicular",badge:"FLØ",color:"#C8102E",tag:"缆车",enTag:"Funicular",vehicle:["缆车","funicular"],mode:"tram",re:/fløibanen|缆车/i,box:[[60.25,5.1,60.5,5.5]]},
  METRO_CPH:{name:"哥本哈根地铁",enName:"Copenhagen Metro",badge:"M",color:"#0F766E",tag:"地铁",enTag:"Metro",mode:"metro",re:/metro|地铁|\bm[1-4]\b/i,box:[[55.55,12.4,55.75,12.7]]},
  JR:{name:"JR 新干线 / 特急",enName:"JR Shinkansen / Express",badge:"JR",color:"#0072BC",tag:"新干线/JR",enTag:"JR Rail",mode:"train",re:/shinkansen|新干线|\bjr\b|narita\s*express|haruka/i,box:[[24,122,46,146]]},
  TGV:{name:"SNCF / TGV 高铁",enName:"SNCF / TGV High-Speed",badge:"TGV",color:"#6D28D9",tag:"高铁",enTag:"High-speed",mode:"train",re:/\btgv\b|\bsncf\b|eurostar|欧洲之星/i,box:[[42.3,-5.2,51.6,8.3],[49.9,-8.2,58.7,1.8]]},
  TREN:{name:"Trenitalia / Frecciarossa",enName:"Frecciarossa High-Speed",badge:"FR",color:"#B91C1C",tag:"高铁",enTag:"High-speed",mode:"train",re:/trenitalia|frecciarossa|italo/i,box:[[36.6,6.6,47.1,18.6]]},
  SBB:{name:"SBB 瑞士联邦铁路",enName:"SBB Swiss Rail",badge:"SBB",color:"#DC2626",tag:"城际/观光",enTag:"Swiss Rail",mode:"train",re:/\bsbb\b|glacier\s*express|bernina/i,box:[[45.8,5.9,47.8,10.5]]},
  DB:{name:"DB ICE 高铁",enName:"DB ICE High-Speed",badge:"ICE",color:"#BE123C",tag:"ICE",enTag:"High-speed",mode:"train",re:/\bice\b|deutsche\s*bahn|\bdb\b/i,box:[[47.3,5.9,55.1,15.0]]},
  TALLINK_SHIP:{name:"Tallink Silja · Silja Symphony",enName:"Tallink Silja · Silja Symphony",badge:"TS",color:"#003B71",tag:"旗舰过夜邮轮",enTag:"Overnight cruise",mode:"ferry",re:/silja\s*(symphony|serenade)|baltic\s*queen/i,box:[[56.9,17.5,60.6,25.5]]},
  TALLINK_FAST:{name:"Tallink Shuttle · Megastar",enName:"Tallink Shuttle · Megastar",badge:"TS",color:"#0055A4",tag:"高速快船",enTag:"Fast ferry",mode:"ferry",re:/megastar|mystar|tallink\s*shuttle/i,box:[[56.9,17.5,60.6,25.5]]},
  FJORDS:{name:"The Fjords 全电动游船",enName:"The Fjords Electric Cruise",badge:"FJ",color:"#0F766E",tag:"峡湾观光船",enTag:"Fjord cruise",mode:"ferry",re:/the\s*fjords|电动/i,box:[[60.75,6.7,61.0,7.25]]},
  WAX:{name:"Waxholmsbolaget 群岛船",enName:"Waxholmsbolaget",badge:"WAX",color:"#0369A1",tag:"群岛渡轮",enTag:"Archipelago ferry",mode:"ferry",re:/waxholm|群岛/i,box:[[59.2,17.8,59.8,19.2]]},
  DJU:{name:"Djurgårdsfärjan 渡轮",enName:"Djurgårdsfärjan Ferry",badge:"SL",color:"#0077C8",tag:"市内渡轮",enTag:"City ferry",mode:"ferry",re:/djurgård/i,box:[[59.2,17.8,59.5,18.4]]},
  BYG:{name:"Bygdøy 博物馆渡轮",enName:"Bygdøy Museum Ferry",badge:"BYG",color:"#1E40AF",tag:"博物馆渡轮",enTag:"Museum ferry",mode:"ferry",re:/bygdø|博物馆渡轮/i,box:[[59.7,10.4,60.25,11.3]]}
};var AIRLINES=AIRLINES_BUILTIN,TRANSIT_OPS=TRANSIT_OPS_BUILTIN;

/* What a ride is called on the page: the operator's own vehicle ("vehicle": [中文, English]) when it isn't the
   mode's usual one (an S-train, a funicular), else the mode (火车, 电车 …). */
function rideWord(s){
  var k=s&&s.t==="move"&&(s.op||detectTransitOp(s)),op=k&&TRANSIT_OPS[k];
  return op&&op.vehicle?(en()?op.vehicle[1]:op.vehicle[0]):mode(s.mode);
}
function moveLLs(s){
  return (s.path||[]).map(function(x){return typeof x==="string"?((T.places||{})[x]||{}).ll:x;}).filter(function(ll){return ll&&ll.length===2;});
}
function opRunsHere(op,lls){
  if(!op.box)return true;
  return lls.some(function(ll){return op.box.some(function(b){return ll[0]>=b[0]&&ll[0]<=b[2]&&ll[1]>=b[1]&&ll[1]<=b[3];});});
}
function detectTransitOp(s){
  var note=String(s.note||""),lls=moveLLs(s),hit=null;
  Object.keys(TRANSIT_OPS).some(function(k){
    var op=TRANSIT_OPS[k];
    if(op.mode&&op.mode!==s.mode)return false;
    var rx=op.re||(op.pattern?new RegExp(op.pattern,"i"):null);
    if(rx&&rx.test(note)&&opRunsHere(op,lls))hit=k;
    return !!hit;
  });
  return hit;
}
function transitFromMove(s,dt){
  if(!s||s.t!=="move"||(s.mode!=="train"&&s.mode!=="metro"&&s.mode!=="tram"&&s.mode!=="ferry")||!s.path||s.path.length<2)return null;
  var note=s.note||"",opKey=s.op||detectTransitOp(s),op=opKey&&TRANSIT_OPS[opKey];
  var p0=s.path[0],p1=s.path[s.path.length-1];
  var n0=typeof p0==="string"?plain("[["+p0+"]]"):"",n1=typeof p1==="string"?plain("[["+p1+"]]"):"";
  var dep=s.start||"",arr=s.end||"",nextDay=false;
  if(s.mode==="ferry"&&arr==="23:59"){
    var nm=note.match(/(?:次日|next\s*day)\s*(\d{1,2}:\d{2})/i);
    if(nm){arr=nm[1];nextDay=true;}
  }
  var minsVal=s.mins||dur(s);
  if(nextDay&&dep&&arr){
    var m1=mins(dep),m2=mins(arr);
    if(m1!=null&&m2!=null)minsVal=(1440-m1)+m2-(dt?tzShift(dt,addDays(dt,1)):(note.indexOf("+1")>=0?60:0));
  }
  var dr=minsVal?hmS(minsVal):"";
  var tm=note.match(/([+-]\s*\d+\s*h)/i);
  var pm=note.match(FL_PRICE_RE);
  var mdStr=dt?md(dt):"",arrDate=nextDay&&dt?md(addDays(dt,1)):mdStr;
  return {
    kind:s.mode,
    badge:op?op.badge:(s.badge||(s.mode==="ferry"?(en()?"FRY":"船"):s.mode==="metro"?(en()?"M":"铁"):s.mode==="tram"?(en()?"TRM":"电"):(en()?"TRN":"轨"))),
    color:op?op.color:(s.mode==="ferry"?"#0369A1":s.mode==="metro"?"#6f4e96":s.mode==="tram"?"#1f5678":"#1A7F37"),
    airline:op?(en()&&op.enName?op.enName:op.name):(s.carrier||(s.mode==="ferry"?U("渡轮"):s.mode==="metro"?U("地铁"):s.mode==="tram"?U("电车"):U("火车"))),
    tag:op?(en()&&op.enTag?op.enTag:op.tag):(s.tag?L(s.tag):""),
    fromName:n0,toName:n1,
    dep:dep,arr:arr,dateDep:mdStr,dateArr:arrDate,nextDay:nextDay,
    dur:dr,tz:tm?tm[1].replace(/\s+/g,""):"",price:pm?pm[0]:"",direct:false
  };
}
function extractFlights(s){
  if(s.flights&&s.flights.length)return {flights:s.flights,facts:s.facts||[]};
  var flights=[],rest=[];
  (s.facts||[]).forEach(function(f){var fl=parseFlightFact(f);if(fl)flights.push(fl);else rest.push(f);});
  if(!flights.length&&s.t==="move"&&s.mode==="flight"){var fm=flightFromMove(s,state.date);if(fm)flights.push(fm);}
  if(!flights.length&&s.t==="move"&&(s.mode==="train"||s.mode==="metro"||s.mode==="tram"||s.mode==="ferry")){var tm=transitFromMove(s,state.date);if(tm)flights.push(tm);}
  /* Only a departure or check-in stop (airport, terminal, the first stop after an overnight ferry) borrows the
     ticket of the ride next to it; a meal, sight or stay beside a ferry is not about the ferry. */
  if(!flights.length&&s.t==="stop"&&s.kind==="start"&&day()&&s.i!=null){
    var segs=day().segs,nx=segs[s.i+1],pv=segs[s.i-1];
    var adj=(nx&&nx.t==="move"&&(nx.mode==="flight"||nx.mode==="ferry"||(nx.mode==="train"&&dur(nx)>=120))&&nx.path&&nx.path[0]===s.place)?nx:
            (pv&&pv.t==="move"&&(pv.mode==="flight"||pv.mode==="ferry"||(pv.mode==="train"&&dur(pv)>=120))&&pv.path&&pv.path[pv.path.length-1]===s.place)?pv:null;
    var adjDt=state.date;
    if(!adj){var ib=inboundMove(day(),s.i);if(ib&&ib.date!==state.date&&ib.seg.mode==="ferry"){adj=ib.seg;adjDt=ib.date;}}
    var af=adj?(adj.mode==="flight"?flightFromMove(adj,adjDt):transitFromMove(adj,adjDt)):null;
    if(af)flights.push(af);
  }
  return {flights:flights,facts:rest};
}
/* The move that brings you to stop i: the seg before it, or for a day's first stop the previous day's
   last move when it ends here (an overnight ferry that docks the next morning). */
function inboundMove(D,i){
  var s=D&&D.segs[i];if(!s||s.t!=="stop")return null;
  var pv=D.segs[i-1];
  if(pv)return pv.t==="move"?{seg:pv,date:D.date}:null;
  var P=BYDATE[addDays(D.date,-1)],l=P&&P.segs[P.segs.length-1];
  if(l&&l.t==="move"&&l.path&&l.path[l.path.length-1]===s.place)return {seg:l,date:P.date};
  return null;
}
function flightCards(list){
  if(!list||!list.length)return "";
  var ICON_PLANE='<svg class="fl-plane" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>';
  var ICON_TRAIN='<svg class="fl-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c-4 0-8 .5-8 4v9.5A3.5 3.5 0 0 0 7.5 19L6 20.5v.5h2.2l2-2h3.6l2 2H18v-.5L16.5 19a3.5 3.5 0 0 0 3.5-3.5V6c0-3.5-3.58-4-8-4zM7.5 17a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3.5-6H6V6h5v5zm2 0V6h5v5h-5zm3.5 6a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/></svg>';
  var ICON_SHIP='<svg class="fl-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21c-1.39 0-2.78-.47-4-1.32-2.44 1.71-5.56 1.71-8 0C6.78 20.53 5.39 21 4 21H2v2h2c1.38 0 2.74-.35 4-.99 2.52 1.29 5.48 1.29 8 0 1.26.65 2.62.99 4 .99h2v-2h-2zM3.95 19H4c1.6 0 3.02-.88 4-2 .98 1.12 2.4 2 4 2s3.02-.88 4-2c.98 1.12 2.4 2 4 2h.05l1.89-6.68c.08-.26.06-.54-.06-.78s-.34-.42-.6-.5L20 10.62V6c0-1.1-.9-2-2-2h-3V1H9v3H6c-1.1 0-2 .9-2 2v4.62l-1.29.42c-.26.08-.48.26-.6.5s-.15.52-.06.78L3.95 19zM6 6h12v3.97L12 8 6 9.97V6z"/></svg>';
  return '<div class="fl-grid'+(list.length>1?" multi":"")+'">'+list.map(function(f){
    var isTransit=f.kind==="train"||f.kind==="metro"||f.kind==="tram"||f.kind==="ferry";
    var codes=f.codes||[],alCol=f.color||(codes[0]&&AIRLINES[codes[0]]&&AIRLINES[codes[0]].color)||"#1f5678";
    var brand=f.airline||(codes.length?codes.map(function(c){return (AIRLINES[c]||{}).name||c;}).join(" / "):"Flight");
    var logos=isTransit
      ?'<span class="fl-logo code" style="--al:'+esc(alCol)+'">'+esc(f.badge||"")+'</span>'
      :(codes.length?codes.map(function(c){return airlineBadge(c,brand);}).join("")
        :'<span class="fl-logo code" style="--al:'+esc(alCol)+'">'+esc(String(brand).replace(/[^A-Za-z]/g,"").slice(0,2).toUpperCase()||"FL")+'</span>');
    var badges=[];
    if(isTransit&&f.tag)badges.push('<span class="fl-badge">'+esc(f.tag)+'</span>');
    else if(!isTransit&&f.direct!==false)badges.push('<span class="fl-badge">'+esc(U("直飞"))+'</span>');
    if(f.price)badges.push('<span class="fl-badge price">'+esc(money(f.price))+'</span>');
    var midMeta=[f.dur,tzTxt(f.tz)].filter(Boolean).join(" · ");
    var midIcon=(f.kind==="train"||f.kind==="metro"||f.kind==="tram")?ICON_TRAIN:(f.kind==="ferry"?ICON_SHIP:ICON_PLANE);
    var leftCode=isTransit?'<div class="fl-place">'+esc(f.fromName||"")+'</div>':'<div class="fl-iata">'+esc(f.from)+'</div>';
    var rightCode=isTransit?'<div class="fl-place">'+esc(f.toName||"")+'</div>':'<div class="fl-iata">'+esc(f.to)+'</div>';
    var fCity=isTransit?"":(f.fromCity||iataCity(f.from));
    var tCity=isTransit?"":(f.toCity||iataCity(f.to));
    return '<div class="fl-card" style="--al:'+esc(alCol)+'">'+
      '<div class="fl-top"><div class="fl-brand"><span class="fl-logos">'+logos+'</span><span class="fl-aname">'+esc(brand)+'</span>'+(!isTransit&&f.tag?'<span class="fl-tag">· '+esc(L(f.tag))+'</span>':'')+'</div>'+
      '<div class="fl-badges">'+badges.join("")+'</div></div>'+
      '<div class="fl-route">'+
        '<div class="fl-end"><div class="fl-time">'+esc(f.dep)+'</div>'+leftCode+'<div class="fl-city">'+esc([fCity,f.dateDep||""].filter(Boolean).join(" · "))+'</div></div>'+
        '<div class="fl-mid">'+(midMeta?'<div class="fl-dur">'+esc(midMeta)+'</div>':'')+'<div class="fl-track"><span class="fl-dot"></span><span class="fl-line"></span>'+midIcon+'<span class="fl-line"></span><span class="fl-dot"></span></div></div>'+
        '<div class="fl-end right"><div class="fl-time">'+esc(f.arr)+(f.nextDay?'<sup>+1</sup>':'')+'</div>'+rightCode+'<div class="fl-city">'+esc([tCity,f.dateArr||""].filter(Boolean).join(" · "))+'</div></div>'+
      '</div></div>';
  }).join("")+'</div>';
}

/* Photos for a stop's detail card: skip logistics rows (start, stay, shop), and on food rows only
   show place photos when the place itself is a food/market venue rather than a city, stay town, or
   scenic landmark (whose scenery photos don't match the meal). */
function stopPhotos(s){
  if(!s||s.t!=="stop"||!s.place)return [];
  if(s.kind==="start"||s.kind==="stay"||s.kind==="shop")return [];
  if(s.kind==="food"||s.kind==="meal"){
    var pl=T.places[s.place];
    if(!pl)return [];
    var isVenue=/market|hall|torget|fisk/i.test(s.place)||(!isCityStoryPlace(pl)&&!STAY_SET[s.place]&&!SCENIC_SET[s.place]);
    if(!isVenue)return [];
  }
  return photosOf(s.place);
}

function detail(s){
  var d=document.createElement("div");d.className="detail";
  var when=s.start?(s.end&&s.end!==s.start?s.start+"–"+s.end:s.start):"";
  var phs=stopPhotos(s),h="";

  var pl=s.t==="stop"?T.places[s.place]:null;
  var skipCityStory=pl&&isCityStoryPlace(pl)&&(s.kind==="food"||s.kind==="meal"||s.kind==="start"||s.kind==="stay"||s.kind==="shop");
  var sto=pl&&!skipCityStory&&pl.story;
  /* Info-panel layout: photos and reading on the left, a panel with the quick facts and labelled
     buttons on the right. Below ~620px of card width it stacks: photos, panel, text, story. */
  var pri=sto&&sto.length?'<button type="button" class="btn-primary go-guide" data-guide-id="'+esc(s.place)+'">'+ICON.book+'<span>'+esc(U("阅读深度专页"))+'</span></button>':"";
  var acts=[];
  if(s.t==="stop")acts.push('<a class="btn-secondary" target="_blank" rel="noopener" href="'+esc(gPlace(s.place))+'" title="'+esc(U("在 Google 地图打开"))+'">'+ICON.map+'<span>'+esc(U("地图"))+'</span></a>');
  if(s.t==="move"&&(s.mode==="drive"||s.mode==="walk"||s.mode==="bike"||s.mode==="train"||s.mode==="metro"||s.mode==="tram"||s.mode==="bus")){
    var ends=[s.path[0],s.path[s.path.length-1]].filter(function(x){return typeof x==="string";});
    if(ends.length===2)acts.push('<a class="btn-secondary" target="_blank" rel="noopener" href="'+esc(gRoute(s.path.filter(function(x){return typeof x==="string";}),s.mode==="drive"?"driving":s.mode==="walk"?"walking":s.mode==="bike"?"bicycling":"transit"))+'">'+ICON.dir+'<span>'+esc(U("导航"))+'</span></a>');
  }
  acts.push('<button type="button" class="btn-secondary ask" title="'+esc(U("询问助手"))+'">'+ICON.ask+'<span>'+esc(U("问助手"))+'</span></button>');

  /* The row header already shows a stop's times, length and kind; a move's header shows its length,
     so only a move's clock times are added here. */
  var ct=cardOf(s),own=ct.own?ct.own(s):[];
  var fl=extractFlights(s),rest=fl.facts.filter(function(f){return own.indexOf(f)<0;});
  var shortFacts=rest.filter(isShortFact),longFacts=rest.filter(function(f){return !isShortFact(f);});
  /* A plain leg (drive, walk, bus… with no ticket card) reads as a note under its row: the text lines
     up with the row title, then one quiet line with the clock times and small buttons. */
  var lite=s.t==="move"&&!fl.flights.length;
  var side='<aside class="d-side">'+(s.t==="move"&&when?'<div class="d-when mono">'+esc((lite?"":rideWord(s)+" · ")+when.replace("–"," – "))+'</div>':'')+
    (ct.side?ct.side(s):"")+xSide(s)+'<dl class="d-kv">'+shortFacts.map(factRow).join("")+'</dl>'+
    '<div class="d-acts">'+pri+'<div class="d-acts-row actions">'+acts.join("")+'</div></div></aside>';

  /* The reading column opens with a hazard box when there is one, then the move's extras (roads, fares,
     boarding times) and the card's own list; a stop's optional timeline and things to look for follow its text. */
  var lead=safetyHtml(s)+moveExtras(s)+(ct.lead?ct.lead(s):""),txt="";
  if(fl.flights.length)txt+=flightCards(fl.flights);
  if(longFacts.length)txt+='<dl class="d-kv long">'+longFacts.map(factRow).join("")+'</dl>';
  var body=s.body||s.note;if(body)txt+='<p class="body">'+tx(body)+'</p>';
  if(s.t==="stop")txt+=eraHtml(s)+lookHtml(s);
  if(s.tips&&s.tips.length)txt+='<div class="d-tips"><h5><svg class="fact-ic" viewBox="0 0 24 24" aria-hidden="true">'+FACT_SVG.bulb+'</svg>'+esc(U("小贴士"))+'</h5><ul class="tips">'+s.tips.map(function(t){return '<li>'+tx(t)+'</li>';}).join("")+'</ul></div>';

  var story="";
  if(sto&&sto.length){
    story='<section class="story"><h5>'+ICON.book+esc(U("背景与考据"))+'</h5>'+
      '<dl>'+sto.slice(0,2).map(function(x){
        return '<div><dt>'+esc(L(x[0]))+'</dt><dd>'+tx(x[1])+'</dd></div>';
      }).join("")+'</dl></section>';
  }

  h='<div class="dx '+ct.cls+(lite?" lite":(!phs.length&&!txt&&!lead?" solo":""))+'"><div class="d-main">'+(phs.length?photoGrid(phs):"")+
    (lead?'<div class="d-lead">'+lead+'</div>':'')+
    (txt?'<div class="d-text">'+txt+'</div>':'')+'</div>'+side+story+'</div>';

  d.innerHTML=h;

  function bindPhotos(){
    var cur=stopPhotos(s);
    d.querySelectorAll(".d-photo[data-k]").forEach(function(fig){
      fig.addEventListener("click",function(e){
        var ph=cur[+fig.dataset.k];if(!ph)return;
        var own=cur.map(function(p){return {s:s,ph:p,date:state.date};});
        var g=cur.length>3?own:dayGallery(day());
        /* The day gallery only holds scenic stops; a food or stay stop's photo isn't in it, so fall
           back to this stop's own photos rather than opening some other stop's picture. */
        if(galleryIndex(g,ph)<0)g=own;
        openLb(g,galleryIndex(g,ph));
      });
    });
  }
  bindPhotos();

  if(s.t==="stop"&&s.place&&SCENIC[s.kind]){
    loadGooglePhotos(s.place,function(added){
      if(!added||!d.isConnected)return;
      var cur=photosOf(s.place);if(!cur.length)return;
      var old=d.querySelector(".d-photos-block")||d.querySelector(".d-photos");
      var wrap=document.createElement("div");wrap.innerHTML=photoGrid(cur);
      var fresh=wrap.firstChild;
      if(old)old.replaceWith(fresh);else{var dmn=d.querySelector(".d-main");dmn.insertBefore(fresh,dmn.firstChild);d.querySelector(".dx").classList.remove("solo");}
      bindPhotos();
      if(day())renderHero();
    });
  }
  if(s.t==="stop"&&s.place){
    var stopDate=state.date;
    loadPlaceInfo(s.place,function(info){
      if(!info||!d.isConnected)return;
      var badge=renderPlaceHours(info,s,stopDate);
      if(badge&&!s.hours){var kv=d.querySelector(".d-side .d-kv");if(kv&&!d.querySelector(".g-hours"))kv.insertAdjacentHTML("afterbegin",'<div class="fi bare g-hours-row"><dt title="'+esc(U("营业时间"))+'"><svg class="fact-ic" viewBox="0 0 24 24" aria-hidden="true">'+FACT_SVG.clock+'</svg><span class="sr">'+esc(U("营业时间"))+'</span></dt><dd>'+badge.replace(/^<div|<\/div>$/g,function(t){return t==="<div"?"<span":"</span>";})+'</dd></div>');}
      if(info.website){
        var actsEl=d.querySelector(".actions");
        if(actsEl&&!actsEl.querySelector(".g-web")){
          var a=document.createElement("a");a.className="btn-secondary g-web";a.target="_blank";a.rel="noopener";a.href=info.website;
          a.innerHTML=ICON.globe+"<span>"+esc(U("官网"))+"</span>";
          actsEl.insertBefore(a,actsEl.lastChild);
        }
      }
    });
  }

  d.querySelectorAll(".go-guide").forEach(function(btn){
    btn.addEventListener("click",function(){openGuide(btn.dataset.guideId,state.date);});
  });

  d.querySelector(".ask").addEventListener("click",function(){
    if(!window.tripChat)return;
    var dt=state.date;
    if(s.t==="move"){
      window.tripChat.quote(quoteEvent(dt+" · "+s.mode.toUpperCase()+" [path=days/"+dt+"/segs/"+s.i+"]",function(){
        return {meta:md(dt)+" · "+rideWord(s),title:moveLabel(s,true),sub:plain(s.note||s.body||"").slice(0,180),full:itemLines(s)};
      }));
    }else{
      window.tripChat.quote(quoteEvent(dt+" · STOP "+(s.num||"")+" [place="+s.place+"]",function(){
        return {meta:md(dt)+" · "+L(T.kinds[s.kind]),title:plain(s.name||"[["+s.place+"]]"),sub:plain(s.body||"").slice(0,180),full:itemLines(s)};
      }));
    }
  });
  return d;
}

function renderDayNav(){
  var i=DATES.indexOf(state.date),h="";
  [[i-1,"prev","←"],[i+1,"next","→"]].forEach(function(x){
    var d=DATES[x[0]];
    if(!d){h+="<span></span>";return;}
    var col=colorOf(d);
    var lbl=x[1]==="prev"?x[2]+" "+(en()?"DAY "+pad2(x[0]+1):"第 "+pad2(x[0]+1)+" 天")+" · "+mdPad(d)+" "+wk(d)
                         :(en()?"DAY "+pad2(x[0]+1):"第 "+pad2(x[0]+1)+" 天")+" · "+mdPad(d)+" "+wk(d)+" "+x[2];
    h+='<button type="button" class="dn '+x[1]+'" style="--c:'+esc(col)+'" data-date="'+d+'"><small>'+esc(lbl)+'</small><b>'+esc(dayLabel(d))+'</b></button>';
  });
  $("dayNav").innerHTML=h;
}
$("dayNav").addEventListener("click",function(e){
  var b=e.target.closest("[data-date]");
  if(b){setView("day",b.dataset.date);window.scrollTo({top:0,behavior:"instant"});}
});

/* ---------- Photos, Hero & Lightbox ---------- */
var GPHOTOS={},GPHOTOS_WAIT={},GPHOTOS_OFF=false;
var GINFO={},GINFO_WAIT={},GINFO_OFF=false;

function backendAvailable(){
  if(!planApi())return false;
  if(window.__NT_BACKEND_UP===false)return false;
  if(LOCALDEV&&!HAS_API_PARAM&&!hasCreds())return false;
  return true;
}

function loadPlaceInfo(id,cb){
  if(!id||GINFO_OFF||!backendAvailable()){if(cb)cb(null);return;}
  if(GINFO[id]){if(cb)Promise.resolve().then(function(){cb(GINFO[id]);});return;}/* later, once the card is on the page */
  if(GINFO_WAIT[id]){if(cb)GINFO_WAIT[id].push(cb);return;}
  GINFO_WAIT[id]=cb?[cb]:[];
  fetch(planApi()+"/api/place-info/"+encodeURIComponent(id),{headers:authHeaders()})
    .then(function(r){return r.ok?r.json():null;})
    .then(function(j){
      if(j&&j.enabled===false)GINFO_OFF=true;
      /* The backend checks Google's hit against the plan's pin and name; a hit it calls someone else
         (match false) says nothing about this stop, so its hours, status and website are all dropped. */
      var info=(j&&j.match!==false&&(j.website||j.status||(j.hours&&j.hours.periods)))?j:null;
      GINFO[id]=info||{};
      var cbs=GINFO_WAIT[id]||[];delete GINFO_WAIT[id];
      cbs.forEach(function(fn){fn(info);});
    })
    .catch(function(){var cbs=GINFO_WAIT[id]||[];delete GINFO_WAIT[id];cbs.forEach(function(fn){fn(null);});});
}

/* Opening-hours chip for a stop, from Google. It only warns when the warning can be trusted:
   - the backend confirmed Google found this place (match true), not a shop next door;
   - the place is a venue with a door, not a town, park or coastline (area), and the stop is one
     where you go inside (visit, food, shop, water), not a city wander;
   - the day is within HOURS_TRUST_DAYS: Google only knows the hours it keeps now, and a summer
     day months away often has longer ones, so further out the chip shows the hours plainly;
   - less than half the planned time falls inside them (arriving 20 minutes before opening for a
     75-minute stop is a wait, not a conflict).
   Otherwise it shows the hours with no colour, saying where they came from on hover. */
var HOURS_TRUST_DAYS=30;
function renderPlaceHours(info,s,date){
  if(!info||s.kind==="start"||info.area)return "";
  var trusted=info.match===true,near=daysBetween(homeToday(),date)<=HOURS_TRUST_DAYS;
  var src=info.name?(en()?"Google: ":"Google：")+info.name:"Google";
  var tip=src+(near?"":(en()?" · current hours; they may differ on "+date:" · 现行营业时间，"+date+" 当天可能不同"));
  function chip(cls,body){return '<div class="tag-chip '+cls+' g-hours" title="'+esc(tip)+'">'+esc(body)+"</div>";}
  if(info.status==="CLOSED_PERMANENTLY")return trusted?chip("warn",en()?"Marked permanently closed (Google)":"Google 标记永久停业"):"";
  if(info.status==="CLOSED_TEMPORARILY")return trusted&&near?chip("warn",en()?"Marked temporarily closed (Google)":"Google 标记暂时歇业"):"";
  var periods=(info.hours&&info.hours.periods)||[];
  if(!periods.length)return "";
  if(periods.length===1&&periods[0].open&&periods[0].open.day===0&&periods[0].open.hour===0&&!periods[0].close)return chip("ok",en()?"Open 24h":"24h 开放");
  var dow=new Date(date+"T12:00:00").getDay(),dn=(en()?WKEN:WK)[dow];
  var warnable=trusted&&near&&/^(visit|food|shop|water)$/.test(s.kind||"");
  var slots=periods.filter(function(p){return p.open&&p.open.day===dow;});
  if(!slots.length)return chip(warnable?"warn":"",en()?"Closed on "+dn:"周"+dn.slice(-1)+"休息");
  var spans=slots.map(function(p){
    var o=p.open.hour*60+(p.open.minute||0);
    var c=p.close?(p.close.day===dow?p.close.hour*60+(p.close.minute||0):1440+p.close.hour*60+(p.close.minute||0)):1440;
    return {o:o,c:c,label:pad2(p.open.hour)+":"+pad2(p.open.minute||0)+"–"+(p.close?pad2(p.close.hour)+":"+pad2(p.close.minute||0):"24:00")};
  });
  var txt=dn+" "+spans.map(function(x){return x.label;}).join(", ");
  if(!s.start)return chip("",txt);
  var st=mins(s.start),enM=s.end&&s.end!==s.start?mins(s.end):st;if(enM<st)enM+=1440;
  var inside=spans.reduce(function(a,x){return a+Math.max(0,Math.min(enM,x.c)-Math.max(st,x.o));},0);
  var fits=enM===st?spans.some(function(x){return st>=x.o&&st<x.c;}):inside*2>=enM-st;
  if(!fits&&warnable)return chip("warn",(en()?"Hours conflict · ":"时间冲突 · ")+txt);
  return chip(fits&&trusted&&near?"ok":"",txt);
}

function photosOf(id){
  var p=T&&T.places[id],base=(p&&p.photos)||[],gp=GPHOTOS[id]||[];
  if(!gp.length)return base;if(!base.length)return gp;
  var seen={},out=[];
  base.concat(gp).forEach(function(x){if(x&&x.src&&!seen[x.src]){seen[x.src]=1;out.push(x);}});
  return out;
}
function loadGooglePhotos(id,cb){
  if(!id||GPHOTOS_OFF||GPHOTOS[id]||!backendAvailable()){if(cb)cb(0);return;}
  if(GPHOTOS_WAIT[id]){if(cb)GPHOTOS_WAIT[id].push(cb);return;}
  GPHOTOS_WAIT[id]=cb?[cb]:[];
  fetch(planApi()+"/api/place-photos/"+encodeURIComponent(id),{headers:authHeaders()})
    .then(function(r){return r.ok?r.json():null;})
    .then(function(j){
      if(j&&j.enabled===false)GPHOTOS_OFF=true;
      var list=(j&&Array.isArray(j.photos))?j.photos:[];
      GPHOTOS[id]=list;
      var cbs=GPHOTOS_WAIT[id]||[];delete GPHOTOS_WAIT[id];
      cbs.forEach(function(fn){fn(list.length);});
    })
    .catch(function(){var cbs=GPHOTOS_WAIT[id]||[];delete GPHOTOS_WAIT[id];cbs.forEach(function(fn){fn(0);});});
}

function sized(src,w){
  if(/googleusercontent\.com|googleapis\.com/.test(src))return src;
  if(src.indexOf("images.unsplash.com")<0)return src.replace(/\/(\d+)px-/,"/"+(w<=500?500:w<=960?960:w<=1280?1280:1920)+"px-");
  var u=src.replace(/([?&])(w|q|fm|fit|auto)=[^&]*/g,"$1").replace(/&&+/g,"&").replace(/[?&]+$/,"");
  return u+(u.indexOf("?")<0?"?":"&")+"w="+w+"&q=80&fm=jpg&fit=max";
}
function img(ph,w,cls,eager){
  return '<img class="'+(cls||"")+'" src="'+esc(sized(ph.src,w))+'" width="'+(ph.w||1200)+'" height="'+(ph.h||800)+'" alt="'+esc(ph.alt||"")+'" '+(eager?'fetchpriority="high"':'loading="lazy"')+' decoding="async" onload="this.classList.add(\'ok\')">';
}

function photoGrid(phs,optK){
  var oa=optK!=null?' data-opt-k="'+esc(optK)+'"':"";
  var show=phs.slice(0,4),extra=phs.length-show.length;
  var tag=phs.length>1?'<span class="img-tag">'+phs.length+(en()?" PHOTOS":" 张")+'</span>':"";
  return '<div class="d-photos-block"><div class="d-photos n'+show.length+'">'+show.map(function(ph,k){
    var more=(extra>0&&k===show.length-1)?'<span class="d-photo-more">+'+extra+'</span>':"";
    return '<div class="d-photo-wrap"><figure class="img-frame d-photo" tabindex="0" role="button"'+oa+' data-k="'+k+'">'+(k===0?tag:"")+img(ph,k?600:1200)+more+'</figure></div>';
  }).join("")+'</div></div>';
}

function dayStops(D){
  var seen={},out=[];if(!D)return out;
  D.segs.forEach(function(s){if(s.t==="stop"&&SCENIC[s.kind]&&!seen[s.place]){seen[s.place]=1;var p=photosOf(s.place)[0]||null;if(p)out.push({s:s,ph:p,date:D.date});}});
  return out;
}
function dayGallery(D){
  var out=[];if(!D)return out;
  var seen={};
  D.segs.forEach(function(s){
    if(s.t==="stop"&&SCENIC[s.kind]&&!seen[s.place]){
      seen[s.place]=1;
      photosOf(s.s?s.s.place:s.place).forEach(function(ph){out.push({s:s,ph:ph,date:D.date});});
    }
  });
  return out;
}
function galleryIndex(list,ph){for(var i=0;i<list.length;i++)if(list[i].ph===ph||(ph&&list[i].ph&&list[i].ph.src===ph.src))return i;return -1;}
function heroOf(D){
  var ps=dayStops(D);if(!ps.length)return null;
  if(D.hero){var h=ps.filter(function(x){return x.s.place===D.hero;})[0];if(h)return h;}
  return ps.filter(function(x){return x.s.kind==="hike"||x.s.kind==="glacier"||x.s.kind==="water";})[0]||ps.filter(function(x){return x.s.kind!=="city";})[0]||ps[0];
}
/* The picture on a day's card in the itinerary. A day with no scenic stop (an arrival day, a free-walk day,
   or one of checkout, car return and check-in) borrows its walk's photos, then the town it ends in; only a
   day with none of those shows its route tile. */
function dayCover(D){
  var h=heroOf(D);if(h||!D)return h;
  for(var i=0;i<D.segs.length;i++){var s=D.segs[i];if(s.t==="wander"){var w=wanderPhotos(s)[0];if(w)return w;}}
  var st=D.segs.filter(function(s){return s.t==="stop"&&s.place;});
  st.sort(function(a,b){return (b.kind==="stay")-(a.kind==="stay");});
  for(var j=0;j<st.length;j++){var ph=photosOf(st[j].place)[0];if(ph)return {s:st[j],ph:ph,date:D.date};}
  return null;
}
function legPhotos(l){
  var seen={},out=[],ds=T.days.filter(function(D){return D.date>=l.from&&D.date<=l.to;});
  function add(x){if(x&&x.ph&&!seen[x.s.place]){seen[x.s.place]=1;out.push(x);}}
  ds.forEach(function(D){add(heroOf(D));});
  ds.forEach(function(D){dayStops(D).forEach(add);});
  return out;
}

function renderHero(){
  var D=day(),box=$("hero"),st=dayStops(D),h=D&&heroOf(D);
  if(!h){box.hidden=true;box.innerHTML="";return;}
  box.hidden=false;
  var col=KCOL[h.s.kind]||colorOf(D.date);
  var tag=(en()?"STOP ":"站 ")+pad2(h.s.num)+" · "+plain(h.s.name||"[["+h.s.place+"]]");
  var switchers=st.length>1?'<div class="hero-thumbs">'+st.slice(0,6).map(function(x){
    return '<button type="button" class="ht'+(x.s.place===h.s.place?" on":"")+'" data-i="'+x.s.i+'" title="'+esc(plain(x.s.name||"[["+x.s.place+"]]"))+'">'+
      img(x.ph,240)+'<span>'+pad2(x.s.num)+'</span></button>';
  }).join("")+'</div>':"";
  box.innerHTML='<figure class="img-frame hero-fig" tabindex="0" role="button" data-lb="1"><span class="img-tag"><span class="dot" style="--c:'+esc(col)+'"></span>'+esc(tag)+'</span>'+img(h.ph,1600,"hero-img",true)+'</figure>'+switchers;
}
$("hero").addEventListener("click",function(e){
  var t=e.target.closest(".ht");if(t){select(+t.dataset.i,false);return;}
  if(e.target.closest("[data-lb]")){var D=day(),g=dayGallery(D);if(g.length)openLb(g,Math.max(0,galleryIndex(g,heroOf(D).ph)));}
});

/* ---------- View 2.5: City & Landmark Deep-Dive Guide (#guideView) ---------- */
var GUIDE_CITIES=[];
/* the places a timeline entry visits, each with its line of text: a stop's own place, or every pick of a free-time
   walk (and the walk's own place) */
function segVisits(s){
  if(s.t==="stop")return s.place?[{place:s.place,body:s.body||"",kind:s.kind}]:[];
  if(s.t!=="wander")return [];
  var out=(s.picks||[]).filter(function(p){return p.place;}).map(function(p){return {place:p.place,body:p.why||"",kind:"walk"};});
  if(s.place&&!out.some(function(p){return p.place===s.place;}))out.push({place:s.place,body:"",kind:"walk"});
  return out;
}
function isCityStoryPlace(pl){
  if(!pl)return false;
  if(pl.isCity===true)return true;
  if(pl.isCity===false)return false;
  return (pl.story||[]).concat(pl.guide||[],(pl.guideToc||[]).map(function(h){return [h];})).some(function(ch){
    return /^(城市画像|城市志|城市概览|city\s*(portrait|profile|overview|guide))$/i.test(String(ch&&ch[0]||"").trim());
  });
}
function deriveGuideCities(){
  if(!T||!T.places)return [];
  var rawIds=[];
  if(Array.isArray(T.guideCities)&&T.guideCities.length){
    rawIds=T.guideCities.map(function(x){return typeof x==="string"?{id:x}:Object.assign({},x);});
  }else{
    Object.keys(T.places).forEach(function(id){
      if(isCityStoryPlace(T.places[id]))rawIds.push({id:id});
    });
  }
  var out=[];
  rawIds.forEach(function(item){
    var cid=item.id,pl=cid&&T.places[cid];
    if(!pl)return;
    var cityLL=N[cid],cDays=[];
    T.days.forEach(function(D){
      var hit=false;
      D.segs.forEach(function(s){
        if(hit||s.kind==="start")return;
        segVisits(s).forEach(function(v){
          if(v.place===cid||(cityLL&&N[v.place]&&hav(N[v.place],cityLL)<=28))hit=true;
        });
      });
      if(!hit){
        var st=stayOf(D),ship=/过夜邮轮|overnight\s*(cruise|ferry|ship)|silja\s*symphony/i.test(D.stayNote||"");
        if(st&&!ship&&(st===cid||st.indexOf(cid+"_")===0||(cityLL&&N[st]&&hav(N[st],cityLL)<=20)))hit=true;
      }
      if(hit)cDays.push(D.date);
    });
    var from=item.from||(cDays.length?cDays[0]:T.dates.start);
    var to=item.to||(cDays.length?cDays[cDays.length-1]:from);
    var c=item.c||pl.c||"";
    if(!c){
      var wxLeg=(T.legs||[]).filter(function(l){return l.wx===cid;})[0];
      if(wxLeg)c=wxLeg.c;
    }
    if(!c&&cityLL){
      var bestC="",bestD=1e9;
      Object.keys(T.countries).forEach(function(ck){
        var ce=T.countries[ck]&&T.countries[ck].center;
        if(ce&&ce.length===2){var dist=hav(cityLL,ce);if(dist<bestD){bestD=dist;bestC=ck;}}
      });
      if(bestC&&bestD<900)c=bestC;
    }
    if(!c)c=cOf(from)||Object.keys(T.countries)[0]||"";
    out.push({id:cid,c:c,from:from,to:to});
  });
  out.sort(function(a,b){return a.from<b.from?-1:a.from>b.from?1:a.to<b.to?-1:a.to>b.to?1:0;});
  return out;
}

function openGuide(id,fromDate){
  if(!id||!T||!T.places[id])return;
  state.guideId=id;if(GD_WAIT[id]==="fail")delete GD_WAIT[id];
  if(fromDate)state.gdFrom={date:fromDate,place:id};
  morph(function(){setView("guide");renderGuide();window.scrollTo({top:0,behavior:"instant"});});
}

function guideMetaFor(id){
  var cm=GUIDE_CITIES.filter(function(x){return x.id===id;})[0];
  var days=[],stops=[];
  T.days.forEach(function(D){
    D.segs.forEach(function(s){
      segVisits(s).forEach(function(v){
        if(v.place!==id)return;
        if(days.indexOf(D.date)<0)days.push(D.date);
        stops.push({date:D.date,s:v});
      });
    });
    (D.options||[]).forEach(function(o){
      if(o.place===id&&days.indexOf(D.date)<0)days.push(D.date);
    });
  });
  var c=cm?cm.c:(days.length?cOf(days[0]):guessPlaceCountry(id));
  return {c:c,cityMeta:cm||null,days:days,stops:stops};
}

function allGuideItems(){
  var seen={},out=[];
  GUIDE_CITIES.forEach(function(cm){
    var pl=T.places[cm.id];
    if(pl&&guideCount(pl)){
      seen[cm.id]=1;out.push({id:cm.id,c:cm.c,date:cm.from,to:cm.to,isCity:true});
    }
  });
  T.days.forEach(function(D){
    D.segs.forEach(function(s){
      segVisits(s).forEach(function(v){
        if(!seen[v.place]&&T.places[v.place]&&guideCount(T.places[v.place])){
          seen[v.place]=1;out.push({id:v.place,c:D.c,date:D.date,kind:v.kind,isCity:false});
        }
      });
    });
    (D.options||[]).forEach(function(o){
      if(o.place&&!seen[o.place]&&T.places[o.place]&&guideCount(T.places[o.place])){
        seen[o.place]=1;out.push({id:o.place,c:D.c,date:D.date,kind:o.kind,isCity:false});
      }
    });
  });
  return out;
}

var GUIDE_HERO_LB=[];
function renderGuide(){
  var box=$("guideView");if(!box||!T)return;
  var items=allGuideItems();
  var placeItems=items.filter(function(x){return !x.isCity;});
  if($("guideSub"))$("guideSub").textContent=items.length;

  if(state.guideId&&T.places[state.guideId]){
    var id=state.guideId,pl=T.places[id],sto=pl.story||[],m=guideMetaFor(id);
    var col=(T.countries[m.c]||{}).color||"#1f5678";
    var phs=photosOf(id);
    if(!phs.length&&m.cityMeta){
      /* fallback: grab first photo from any stop in that city's date range */
      T.days.forEach(function(D){
        if(!phs.length&&D.date>=m.cityMeta.from&&D.date<=m.cityMeta.to){
          D.segs.forEach(function(s){if(!phs.length&&s.t==="stop"&&s.place){var sp=photosOf(s.place);if(sp.length)phs=sp.slice(0,2);}});
        }
      });
    }
    GUIDE_HERO_LB=phs.map(function(ph){return {place:id,ph:ph,date:m.days[0]||(m.cityMeta&&m.cityMeta.from)||null};});

    var heroHtml="";
    if(phs.length===1){
      heroHtml='<div class="gd-hero-grid one"><figure class="gd-hero-main" data-gd-lb="0">'+img(phs[0],1200)+'</figure></div>';
    }else if(phs.length===2){
      heroHtml='<div class="gd-hero-grid two"><figure class="gd-hero-main" data-gd-lb="0">'+img(phs[0],1000)+'</figure><figure class="gd-hero-main" data-gd-lb="1">'+img(phs[1],1000)+'</figure></div>';
    }else if(phs.length>=3){
      heroHtml='<div class="gd-hero-grid"><figure class="gd-hero-main" data-gd-lb="0">'+img(phs[0],1200)+'</figure>'+
        '<div class="gd-hero-side"><figure data-gd-lb="1">'+img(phs[1],700)+'</figure><figure data-gd-lb="2">'+img(phs[2],700)+'</figure></div></div>';
    }

    var dateBadge=m.cityMeta
      ?(m.cityMeta.from===m.cityMeta.to?md(m.cityMeta.from):md(m.cityMeta.from)+"–"+md(m.cityMeta.to))
      :(m.days.length?m.days.map(md).join(", "):"");
    var nm=names(id)||{zh:id,lo:id,en:id};
    var titleMain=en()?nm.lo:nm.zh;
    var titleSub=en()?(nm.en!==nm.lo?nm.en:""):(nm.lo!==nm.zh?nm.lo:"");

    var itinHtml="";
    if(m.cityMeta||m.stops.length){
      var targetDate=m.cityMeta?m.cityMeta.from:m.days[0];
      var summaryLines=m.stops.slice(0,3).map(function(st){
        var b=st.s.body||"";
        return b?'<li>'+tx(b)+'</li>':"";
      }).filter(Boolean).join("");
      itinHtml='<div class="gd-itin-box">'+
        '<div class="gd-itin-row"><span class="gd-side-label">'+esc(U("在本趟行程中"))+'</span><span class="gd-itin-date">'+esc(dateBadge)+'</span></div>'+
        (summaryLines?'<ul class="gd-itin-list">'+summaryLines+'</ul>':'')+
        (targetDate?'<button type="button" class="gd-itin-go" data-gd-goto="'+esc(id)+'" data-date="'+esc(targetDate)+'">'+esc(U("第 {n} 天 →",{n:pad2(dayNum(targetDate))}))+'</button>':'')+
      '</div>';
    }

    /* the long article when there is one (fetched now if it isn't here yet: its headings show while it loads),
       else the short story the day view shows */
    loadGuide(id);
    var art=guideOf(id),wait=!art&&pl.guideToc&&GD_WAIT[id]==="wait";
    var chaps=wait?pl.guideToc.map(function(h){return [h,""];}):guideChaps(pl,id);
    var chapsHtml='<div class="gd-chaps'+(wait?' gd-wait':'')+'">'+
      (!art&&pl.guideToc&&GD_WAIT[id]==="fail"?'<p class="gd-note">'+esc(U("全文需联网载入一次；这里先显示简介。"))+'</p>':'')+
      chaps.map(function(ch,idx){
      var paras=String(L(ch[1])).split(/\n\s*\n/).filter(function(x){return x.trim();});
      return '<section class="gd-chap" id="gd-ch-'+(idx+1)+'"><div class="gd-chap-head"><span class="gd-chap-num">'+pad2(idx+1)+'</span><h2>'+esc(L(ch[0]))+'</h2></div>'+
        (wait?'<p class="gd-skel"></p><p class="gd-skel"></p><p class="gd-skel short"></p>':paras.map(function(x){return '<p>'+tx(x.trim())+'</p>';}).join(""))+'</section>';
    }).join("")+'</div>';
    /* the contents sit in the side column (chips above the text on a phone), each heading a link to its chapter;
       the one being read is highlighted as the page scrolls (gdSpy) */
    var tocHtml=chaps.length>=3?'<nav class="gd-toc" aria-label="'+esc(U("目录"))+'"><span class="gd-side-label">'+esc(U("目录"))+'</span><ol>'+chaps.map(function(ch,idx){
      return '<li><a href="#" data-gd-ch="'+(idx+1)+'"><span class="n">'+pad2(idx+1)+'</span><span class="t">'+esc(L(ch[0]))+'</span></a></li>';}).join("")+'</ol></nav>':"";
    var srcs=(art&&art.guideSrc)||[];
    var srcHtml=srcs.length?'<details class="gd-src"><summary>'+esc(U("资料来源 · {n}",{n:srcs.length}))+'</summary><ol>'+srcs.map(function(x){
      return '<li><a href="'+esc(x[1])+'" target="_blank" rel="noopener">'+esc(x[0])+'</a></li>';
    }).join("")+'</ol></details>':"";
    var mins=wait?0:readMins(chaps);

    /* Related landmarks when viewing a city */
    var relHtml="";
    if(m.cityMeta){
      /* with several cities in one country, a place goes under the nearest city whose dates cover its day,
         if it is within 75 km (a day's drive between two cities belongs to neither) */
      var cInC=GUIDE_CITIES.filter(function(x){return x.c===m.c;});
      var homeCity=function(x){
        var best=null,bd=1e9;
        cInC.forEach(function(cm){
          if(x.date<cm.from||x.date>addDays(cm.to,1))return;
          var d=N[x.id]&&N[cm.id]?hav(N[x.id],N[cm.id]):0;
          if(d<=75&&d<bd){bd=d;best=cm.id;}
        });
        return best;
      };
      var rel=placeItems.filter(function(x){return x.c===m.c&&(cInC.length<2||homeCity(x)===id);});
      if(rel.length){
        relHtml='<section class="gd-sec"><div class="sec-head"><h3>'+esc(U("本城及周边深度专页"))+'</h3></div>'+
          '<div class="gd-place-grid">'+rel.map(guidePlaceCard).join("")+'</div></section>';
      }
    }

    var idxInAll=-1;items.forEach(function(x,k){if(x.id===id)idxInAll=k;});
    var prevIt=idxInAll>0?items[idxInAll-1]:null,nextIt=idxInAll>=0&&idxInAll<items.length-1?items[idxInAll+1]:null;
    var backBtn=state.gdFrom&&state.gdFrom.date
      ?'<button type="button" class="btn-secondary" data-gd-back-day="'+esc(state.gdFrom.date)+'" data-place="'+esc(state.gdFrom.place||id)+'">'+esc(U("← 返回 {d} 行程",{d:md(state.gdFrom.date)}))+'</button>'
      :"";

    var actsHtml='<div class="gd-side-acts">'+
        '<a class="btn-secondary btn-ic" target="_blank" rel="noopener" href="'+esc(gPlace(id))+'" title="'+esc(U("在 Google 地图打开"))+'" aria-label="'+esc(U("在 Google 地图打开"))+'">'+ICON.map+'</a>'+
        '<button type="button" class="btn-secondary btn-ic" data-gd-ask="'+esc(id)+'" title="'+esc(U("询问助手"))+'" aria-label="'+esc(U("询问助手"))+'">'+ICON.ask+'</button>'+
      '</div>';

    box.innerHTML='<div class="gd-article" style="--c:'+esc(col)+'">'+
      '<div class="gd-backbar"><button type="button" class="btn-secondary" data-gd-index="1">'+esc(U("← 返回风物志"))+'</button>'+backBtn+'</div>'+
      '<header class="gd-art-head">'+
        '<div class="gd-art-kicker"><span class="gd-art-country">'+esc(pn(m.c,true))+'</span>'+(dateBadge?'<span>'+esc(dateBadge)+'</span>':'')+(mins>1?'<span>'+esc(U("约 {n} 分钟读完",{n:mins}))+'</span>':'')+'</div>'+
        '<h1 class="gd-art-title">'+esc(titleMain)+(titleSub?' <span class="gd-art-local">'+esc(titleSub)+'</span>':'')+'</h1>'+
      '</header>'+
      heroHtml+
      '<div class="gd-body">'+
        '<aside class="gd-side">'+itinHtml+tocHtml+actsHtml+'</aside>'+
        '<div class="gd-main">'+chapsHtml+srcHtml+'</div>'+
      '</div>'+
      relHtml+
      '<nav class="daynav">'+
        (prevIt?'<button type="button" class="dn prev" style="--c:'+esc((T.countries[prevIt.c]||{}).color||"#1f5678")+'" data-gd-open="'+esc(prevIt.id)+'"><small>← '+esc(U("上一篇"))+'</small><b>'+pn(prevIt.id)+'</b></button>':'<span></span>')+
        (nextIt?'<button type="button" class="dn next" style="--c:'+esc((T.countries[nextIt.c]||{}).color||"#1f5678")+'" data-gd-open="'+esc(nextIt.id)+'"><small>'+esc(U("下一篇"))+' →</small><b>'+pn(nextIt.id)+'</b></button>':'<span></span>')+
      '</nav></div>';
    gdSpy();
    return;
  }

  /* Index Page: Cities + Filterable Landmarks */
  var cntByC={all:placeItems.length};
  placeItems.forEach(function(x){cntByC[x.c]=(cntByC[x.c]||0)+1;});
  var cOrder=[];(TRIP_STATS||calcTripStats()).countries.forEach(function(c){if(cOrder.indexOf(c)<0&&cntByC[c])cOrder.push(c);});
  Object.keys(cntByC).forEach(function(c){if(c!=="all"&&cOrder.indexOf(c)<0&&cntByC[c])cOrder.push(c);});
  var filterTabs=[["all",U("全部")]].concat(cOrder.map(function(c){return [c,pn(c,true)];})).map(function(p){
    var on=state.gdFilter===p[0];
    var col=p[0]!=="all"?((T.countries[p[0]]||{}).color||"#1f5678"):"";
    var dot=(!on&&col)?'<span class="dot" style="--c:'+esc(col)+'"></span>':"";
    return '<button type="button" role="tab" class="tab-btn" aria-selected="'+on+'" data-gd-c="'+p[0]+'">'+dot+esc(p[1])+' <small>'+(cntByC[p[0]]||0)+'</small></button>';
  }).join("");

  var shownPlaces=state.gdFilter==="all"?placeItems:placeItems.filter(function(x){return x.c===state.gdFilter;});
  var cityList=GUIDE_CITIES.filter(function(cm){return T.places[cm.id]&&guideCount(T.places[cm.id]);});

  var cityCards=cityList.map(function(cm){
    var pl=T.places[cm.id];if(!pl)return "";
    var col=(T.countries[cm.c]||{}).color||"#1f5678";
    var phs=photosOf(cm.id),ph=phs[0]||null;
    var sto=guideChaps(pl);
    var excerpt=sto.length?plain(L(sto[0][1])):"";
    var nChap=guideCount(pl,cm.id);
    var nm=names(cm.id)||{zh:cm.id,lo:cm.id};
    var span=cm.from===cm.to?md(cm.from):md(cm.from)+"–"+md(cm.to);
    return '<button type="button" class="gd-city-card" style="--c:'+esc(col)+'" data-gd-open="'+esc(cm.id)+'">'+
      '<div class="gd-city-img">'+(ph?img(ph,700):'')+'</div>'+
      '<div class="gd-city-body">'+
        '<div class="gd-city-meta"><span>'+esc(pn(cm.c,true))+'</span><span>'+esc(span)+'</span></div>'+
        '<div class="gd-city-title"><h3>'+esc(en()?nm.lo:nm.zh)+'</h3>'+(nm.lo!==nm.zh&&!en()?'<span>'+esc(nm.lo)+'</span>':'')+'</div>'+
        '<p class="gd-city-excerpt">'+esc(excerpt)+'</p>'+
        '<div class="gd-city-foot"><span>'+esc(U("{n} 篇专题",{n:nChap}))+'</span><span>'+esc(U("阅读城市专页 →"))+'</span></div>'+
      '</div></button>';
  }).join("");

  var subCopy=cityList.length
    ?U("{c} 座城市 · {n} 处深度考据与人文故事",{c:cityList.length,n:placeItems.length})
    :U("{n} 处深度考据与人文故事",{n:placeItems.length});

  box.innerHTML='<header class="sec-head">'+
      '<span class="eyebrow">'+esc(U("城市与风物志"))+'</span>'+
      '<h1 style="font-size:clamp(23px,2.6vw,30px)">'+esc(U(cityList.length?"沿途城市与风物深读":"沿途风物与人文深读"))+'</h1>'+
      '<p class="sec-sub">'+esc(subCopy)+'</p>'+
    '</header>'+
    (cityList.length?'<section class="gd-sec" style="margin-top:16px">'+
      '<div class="sec-head"><span class="eyebrow">'+esc(U("01 / 沿途城市志"))+'</span><h2>'+esc(U("沿途 {c} 座城市画像",{c:cityList.length}))+'</h2></div>'+
      '<div class="gd-city-grid">'+cityCards+'</div>'+
    '</section>':'')+
    (placeItems.length?'<section class="gd-sec"'+(cityList.length?'':' style="margin-top:16px"')+'>'+
      '<div class="sec-head"><span class="eyebrow">'+esc(U(cityList.length?"02 / 地标与自然专页":"01 / 地标与自然专页"))+'</span><h2>'+esc(U("重点地标 · 历史与人文故事"))+'</h2></div>'+
      '<div class="tab-row" role="tablist">'+filterTabs+'</div>'+
      '<div class="gd-place-grid">'+shownPlaces.map(guidePlaceCard).join("")+'</div>'+
    '</section>':'');
}

/* The deep-dive articles aren't in the plan the backend sends, only their chapter headings (guideToc) and version
   (guideV): an article is fetched from /api/guide/<id> when its page opens, and the page keeps a copy for
   offline use in the browser's cache (Prep → Offline access can fetch them all). A local preview of trip.json has them in the plan itself.
   GEN holds the English of the fetched articles, apart from EN, which a new plan replaces. */
var GUIDES={},GEN={},GD_WAIT={};
function guideOf(id){
  var pl=T.places[id]||{},g=GUIDES[id];
  if(pl.guide&&pl.guide.length)return {guide:pl.guide,guideSrc:pl.guideSrc||[]};
  return g&&g.v===pl.guideV?g:null;
}
/* the page keeps each article in the browser's cache (nt-guides) under its versioned URL, replacing older versions */
function guideUrl(id){return planApi()+"/api/guide/"+encodeURIComponent(id)+"?v="+T.places[id].guideV;}
function fetchGuide(id){
  var url=guideUrl(id),path=new URL(url).pathname,box=window.caches?caches.open("nt-guides").catch(function(){return null;}):Promise.resolve(null);
  return box.then(function(c){
    return (c?c.match(url):Promise.resolve(null)).then(function(r){
      if(r)return r.json();
      return fetch(url,{headers:authHeaders()}).then(function(n){
        if(!n.ok)throw httpErr(n.status);
        if(!c)return n.json();
        var keep=n.clone();
        return c.keys().then(function(ks){return Promise.all(ks.filter(function(k){return new URL(k.url).pathname===path;}).map(function(k){return c.delete(k);}));})
          .then(function(){return c.put(url,keep);}).catch(function(){}).then(function(){return n.json();});
      });
    });
  }).then(function(j){if(!j||!j.guide)throw new Error("no article");GUIDES[id]=j;Object.keys(j.en||{}).forEach(function(k){GEN[k]=j.en[k];});return j;});
}
function loadGuide(id){
  var pl=T.places[id];if(!pl||!pl.guideV||guideOf(id)||GD_WAIT[id])return;
  GD_WAIT[id]="wait";
  fetchGuide(id).then(function(){delete GD_WAIT[id];GOFF.have=null;},function(){GD_WAIT[id]="fail";}).then(function(){
    if(state.view==="guide"&&state.guideId===id){var y=window.scrollY;renderGuide();window.scrollTo({top:y,behavior:"instant"});}
  });
}
function guideChaps(pl,id){var g=id&&guideOf(id);return (g?g.guide:pl.guide&&pl.guide.length?pl.guide:pl.story)||[];}
function guideCount(pl,id){return pl.guideToc?pl.guideToc.length:guideChaps(pl,id).length;}
/* reading time: about 400 Chinese characters or 220 English words a minute */
function readMins(chaps){
  var t=chaps.map(function(c){return L(c[0])+" "+L(c[1]);}).join(" ");
  return Math.round(en()?t.split(/\s+/).length/220:t.replace(/\s/g,"").length/400);
}

/* highlights the contents entry of the chapter being read: the last chapter whose top has passed the top fifth of the window */
var gdSpyRaf=0;
function gdSpy(){
  if(gdSpyRaf)return;
  gdSpyRaf=requestAnimationFrame(function(){
    gdSpyRaf=0;
    var box=$("guideView");if(!box||box.hidden||!state.guideId)return;
    var links=box.querySelectorAll(".gd-toc a[data-gd-ch]");if(!links.length)return;
    var line=window.innerHeight*0.22,cur=1;
    box.querySelectorAll(".gd-chap").forEach(function(c,k){if(c.getBoundingClientRect().top<=line)cur=k+1;});
    links.forEach(function(a){
      var on=+a.dataset.gdCh===cur;
      if(on===a.classList.contains("on"))return;
      a.classList.toggle("on",on);
      if(on){a.setAttribute("aria-current","true");
        /* the phone's chip row scrolls sideways to keep the current chip in view, without moving the page */
        var ol=a.closest("ol");if(ol&&ol.scrollWidth>ol.clientWidth+4)ol.scrollLeft=a.parentNode.offsetLeft-ol.clientWidth/2+a.parentNode.offsetWidth/2;
      }else a.removeAttribute("aria-current");
    });
  });
}
window.addEventListener("scroll",gdSpy,{passive:true});
window.addEventListener("resize",gdSpy,{passive:true});

function guidePlaceCard(x){
  var pl=T.places[x.id]||{};
  var col=(T.countries[x.c]||{}).color||"#1f5678";
  var ph=(photosOf(x.id))[0]||null;
  var sto=pl.story||[];
  var snip=sto.length?plain(L(sto[0][1])):"";
  var dTag=x.date?(en()?"DAY "+pad2(dayNum(x.date))+" · "+md(x.date):"第 "+pad2(dayNum(x.date))+" 天 · "+md(x.date)):"";
  return '<button type="button" class="gd-place-card'+(ph?"":" no-thumb")+'" style="--c:'+esc(col)+'" data-gd-open="'+esc(x.id)+'">'+
    (ph?'<div class="gd-place-thumb">'+img(ph,300)+'</div>':'')+
    '<div class="gd-place-info">'+
      '<div class="gd-place-top"><span>'+esc(pn(x.c,true))+'</span><span>'+esc(dTag)+'</span></div>'+
      '<div class="gd-place-name">'+pn(x.id)+'</div>'+
      '<div class="gd-place-snip">'+esc(snip)+'</div>'+
    '</div></button>';
}

if($("guideView"))$("guideView").addEventListener("click",function(e){
  var op=e.target.closest("[data-gd-open]");
  if(op){state.gdFrom=null;openGuide(op.dataset.gdOpen);return;}
  var ix=e.target.closest("[data-gd-index]");
  if(ix){morph(function(){state.guideId=null;setView("guide");renderGuide();window.scrollTo({top:0,behavior:"instant"});});return;}
  var bd=e.target.closest("[data-gd-back-day]");
  if(bd){goToPlace(bd.dataset.place,bd.dataset.gdBackDay);return;}
  var gt=e.target.closest("[data-gd-goto]");
  if(gt){goToPlace(gt.dataset.gdGoto,gt.dataset.date);return;}
  var tc=e.target.closest("[data-gd-ch]");
  if(tc){e.preventDefault();var ch=$("gd-ch-"+tc.dataset.gdCh);if(ch)ch.scrollIntoView({behavior:"instant",block:"start"});return;}
  var fc=e.target.closest("[data-gd-c]");
  if(fc){state.gdFilter=fc.dataset.gdC;renderGuide();return;}
  var lb=e.target.closest("[data-gd-lb]");
  if(lb&&GUIDE_HERO_LB.length){openLb(GUIDE_HERO_LB,+lb.dataset.gdLb||0);return;}
  var ak=e.target.closest("[data-gd-ask]");
  if(ak&&window.tripChat){
    var pid=ak.dataset.gdAsk,pl=T.places[pid]||{},st=guideChaps(pl,pid).map(function(s){return s[0]+"："+s[1];}).join("\n").slice(0,2400);
    window.tripChat.quote(quoteEvent("GUIDE [place="+pid+"]",function(){
      return {meta:U("风物"),title:plain("[["+pid+"]]"),sub:plain((pl.story&&pl.story[0]&&pl.story[0][1])||"").slice(0,180),full:st};
    }));
  }
});

/* ---------- View 3: Photographic Archive (#photosView) ---------- */
var UTIL_CACHE=null;
function buildUtilCache(){
  var map={},scenicSeen={};
  if(!T)return map;
  T.days.forEach(function(D){
    D.segs.forEach(function(s){
      if(s.t==="stop"&&s.place&&SCENIC[s.kind])scenicSeen[s.place]=1;
      if(s.t==="move"&&s.mode==="flight"&&s.path){
        s.path.forEach(function(p){if(typeof p==="string")map[p]=1;});
      }
    });
  });
  Object.keys(T.places).forEach(function(pid){
    var pl=T.places[pid]||{};
    if(pl.utility===true){map[pid]=1;return;}
    if(pl.photos&&pl.photos.length){delete map[pid];return;}
    if(!scenicSeen[pid]&&(map[pid]||/(?:^|_)(airport|terminal|rental|car_rental)(?:_|$)/i.test(pid)))map[pid]=1;
    else delete map[pid];
  });
  return map;
}
function isUtilStop(pid){
  if(!UTIL_CACHE)UTIL_CACHE=buildUtilCache();
  return !!UTIL_CACHE[pid];
}
function archivePhotos(uniqueOnly){
  if(!T)return [];
  var out=[],seenPlace={},seenSrc={};
  T.days.forEach(function(D){
    D.segs.forEach(function(s){
      if(s.t!=="stop"||!s.place||isUtilStop(s.place)||!SCENIC[s.kind])return;
      var phs=photosOf(s.place);if(!phs.length)return;
      if(uniqueOnly&&seenPlace[s.place])return;
      seenPlace[s.place]=1;
      (uniqueOnly?[phs[0]]:phs).forEach(function(ph){
        if(seenSrc[ph.src])return;
        seenSrc[ph.src]=1;
        out.push({place:s.place,s:s,ph:ph,date:D.date,dayIdx:dayNum(D.date),c:D.c,kind:s.kind});
      });
    });
  });
  Object.keys(T.places).forEach(function(pid){
    if(isUtilStop(pid))return;
    var phs=photosOf(pid);if(!phs.length)return;
    if(uniqueOnly&&seenPlace[pid])return;
    seenPlace[pid]=1;
    var cGuess=guessPlaceCountry(pid);
    (uniqueOnly?[phs[0]]:phs).forEach(function(ph){
      if(seenSrc[ph.src])return;
      seenSrc[ph.src]=1;
      out.push({place:pid,s:{place:pid,kind:"visit"},ph:ph,date:null,dayIdx:null,c:cGuess,kind:"visit"});
    });
  });
  return out;
}

function guessPlaceCountry(pid){
  var pl=T&&T.places&&T.places[pid];
  if(pl&&pl.c)return pl.c;
  for(var i=0;i<T.days.length;i++){
    var D=T.days[i];
    if(D.stay===pid||D.wx===pid)return D.c;
    for(var j=0;j<D.segs.length;j++){if(D.segs[j].place===pid)return D.c;}
    var opts=D.options||[];
    for(var k=0;k<opts.length;k++){if(opts[k].place===pid)return D.c;}
  }
  var ll=N[pid];
  if(ll){
    var nearC="",nearD=1e9;
    T.days.forEach(function(D){
      D.segs.forEach(function(s){
        if(s.t==="stop"&&s.place&&N[s.place]){var d=hav(ll,N[s.place]);if(d<nearD){nearD=d;nearC=D.c;}}
      });
    });
    if(nearC&&nearD<300)return nearC;
    Object.keys(T.countries).forEach(function(ck){
      var ce=T.countries[ck]&&T.countries[ck].center;
      if(ce&&ce.length===2){var d2=hav(ll,ce);if(d2<nearD){nearD=d2;nearC=ck;}}
    });
    if(nearC)return nearC;
  }
  return (DATES.length&&cOf(DATES[0]))||Object.keys(T.countries)[0]||"";
}

function renderPhotos(){
  if(!T)return;
  var allPlates=archivePhotos(false),uniqPlates=archivePhotos(true);
  $("photosSub").textContent=allPlates.length;
  var d0=T.dates.start,d1=T.dates.end;
  var dSpanA=en()?(MON[+d0.slice(5,7)-1]+" "+(+d0.slice(8,10))):d0.replace(/-/g,".");
  var dSpanB=en()?(MON[+d1.slice(5,7)-1]+" "+(+d1.slice(8,10))+", "+d1.slice(0,4)):mdPad(d1).replace("/",".");
  $("photosDesc").textContent=U("{p} 张照片 · 覆盖 {s} 处地点 · {a} – {b}",{p:allPlates.length,s:uniqPlates.length,a:dSpanA,b:dSpanB});
  if(state.view!=="photos")return;

  var base=state.phUnique?uniqPlates:allPlates;
  var byC={},cOrder=(TRIP_STATS||calcTripStats()).countries;
  base.forEach(function(x){byC[x.c]=(byC[x.c]||0)+1;});

  var fHtml='<button type="button" role="tab" class="tab-btn" data-ph-c="all" aria-selected="'+(state.phFilter==="all")+'">'+esc(U("全部"))+' <small>'+base.length+'</small></button>';
  cOrder.forEach(function(c){
    if(!byC[c])return;
    var col=(T.countries[c]||{}).color||"#1f5678";
    var dot=state.phFilter===c?"":'<span class="dot" style="--c:'+esc(col)+'"></span>';
    fHtml+='<button type="button" role="tab" class="tab-btn" data-ph-c="'+c+'" aria-selected="'+(state.phFilter===c)+'">'+dot+esc(pn(c,true))+' <small>'+byC[c]+'</small></button>';
  });
  $("photoFilters").innerHTML=fHtml;

  $("photoMode").innerHTML=
    '<button type="button" class="seg-opt" aria-selected="'+state.phUnique+'" data-ph-u="1">'+esc(U("每处一张"))+' <small>'+uniqPlates.length+'</small></button>'+
    '<button type="button" class="seg-opt" aria-selected="'+(!state.phUnique)+'" data-ph-u="0">'+esc(U("全部照片"))+' <small>'+allPlates.length+'</small></button>';

  var shown=state.phFilter==="all"?base:base.filter(function(x){return x.c===state.phFilter;});
  ARCHIVE_CUR=shown;
  $("photoGrid").innerHTML=shown.map(function(x,k){
    var col=(T.countries[x.c]||{}).color||"#1f5678";
    var tag=x.dayIdx?(en()?"DAY "+pad2(x.dayIdx)+" · "+mdPad(x.date):"第 "+pad2(x.dayIdx)+" 天 · "+mdPad(x.date)):pn(x.c,true);
    var kindLbl=kindLabel(x.kind);
    return '<div class="plate" style="--c:'+esc(col)+'">'+
      '<figure class="img-frame" tabindex="0" role="button" data-arch-k="'+k+'"><span class="img-tag"><span class="dot" style="--c:'+esc(col)+'"></span>'+esc(tag)+'</span>'+img(x.ph,600)+'</figure>'+
      '<div class="plate-cap">'+
        '<div class="plate-top"><span class="plate-name">'+pn(x.place)+'</span>'+
          (x.date?'<button type="button" class="text-link" style="font-size:11.5px" data-arch-go="'+esc(x.place)+'" data-date="'+esc(x.date)+'">'+esc(U("第 {n} 天 →",{n:pad2(x.dayIdx)}))+'</button>':'')+
        '</div>'+
        '<span class="mono">'+esc([pn(x.c,true),kindLbl].filter(Boolean).join(" · "))+'</span>'+
      '</div></div>';
  }).join("");

  trackImages($("photoGrid"),"archivePhotoLoad",function(a,b){return U("正在载入影像 · {a} / {b}",{a:a,b:b});});
}
var ARCHIVE_CUR=[];
$("photosView").addEventListener("click",function(e){
  var fc=e.target.closest("[data-ph-c]");if(fc){state.phFilter=fc.dataset.phC;renderPhotos();return;}
  var fu=e.target.closest("[data-ph-u]");if(fu){state.phUnique=fu.dataset.phU==="1";renderPhotos();return;}
  var go=e.target.closest("[data-arch-go]");if(go){goToPlace(go.dataset.archGo,go.dataset.date);return;}
  var fig=e.target.closest("[data-arch-k]");
  if(fig){openLb(ARCHIVE_CUR,+fig.dataset.archK||0);}
});

/* Lightbox */
var LB={list:[],i:0,seq:0};
/* The lightbox shows at once: it starts from the copy of the photo already decoded on the page (a
   thumbnail or card image), at the right size, then swaps in the sharp one once that has loaded and
   decoded. The sharp one fits the screen (1200 on phones, which the offline download also keeps),
   and the photos either side are fetched while you look. */
function lbW(){
  var px=Math.min(window.innerWidth-128,(window.innerHeight-110)*1.6)*(window.devicePixelRatio||1);
  return px<=1200?1200:px<=1600?1600:2000;
}
function photoKey(u){return String(u||"").split("?")[0].replace(/\/\d+px-/,"/px-");}
function shownCopy(full){
  var key=photoKey(full),best=null;
  for(var i=0;i<document.images.length;i++){
    var m=document.images[i];if(m.id==="lbImg"||!m.complete||!m.naturalWidth)continue;
    var u=m.currentSrc||m.src;
    if(photoKey(u)===key&&(!best||m.naturalWidth>best.naturalWidth))best=m;
  }
  return best;
}
function preloadLb(j){
  var x=LB.list[(j+LB.list.length)%LB.list.length];if(!x)return;
  var p=new Image();p.decoding="async";p.src=sized(x.ph.src,lbW());
}
function openLb(list,i){
  if(!list||!list.length)return;
  if($("lb").hidden)LB.back=document.activeElement;
  LB.list=list;LB.i=i||0;showLb();
  $("lb").hidden=false;document.body.classList.add("lb-open");$("lbClose").focus();
}
/* Photos that open the lightbox are role=button figures: Enter or Space opens them too. */
document.addEventListener("keydown",function(e){
  if((e.key==="Enter"||e.key===" ")&&e.target.matches&&e.target.matches('figure.img-frame[role="button"]')){e.preventDefault();e.target.click();}
});
/* Closing puts keyboard focus back on the photo or button that opened it. */
function closeLb(){
  $("lb").hidden=true;document.body.classList.remove("lb-open");
  var b=LB.back;LB.back=null;if(b&&b.isConnected&&b.focus)b.focus({preventScroll:true});
}
function showLb(){
  var x=LB.list[LB.i];if(!x)return;
  var im=$("lbImg"),full=sized(x.ph.src,lbW()),seq=++LB.seq,have=shownCopy(full);
  var r=x.ph.w&&x.ph.h?x.ph.w/x.ph.h:have?have.naturalWidth/have.naturalHeight:0;
  im.style.width=r?"min(100%, calc((100dvh - 110px) * "+r.toFixed(4)+"))":"";
  im.alt=x.ph.alt||"";im.onload=null;
  function neighbours(){if(seq===LB.seq&&LB.list.length>1){preloadLb(LB.i+1);preloadLb(LB.i-1);}}
  if(have&&(have.currentSrc||have.src)===full){im.src=full;im.classList.add("ok");neighbours();}
  else{
    if(have){im.src=have.currentSrc||have.src;im.classList.add("ok");}
    else{im.classList.remove("ok");im.removeAttribute("src");}
    var pre=new Image();pre.decoding="async";
    pre.onload=function(){
      /* Swap once decoded, so the sharp photo lands without a flash; decode() can stall in some
         browsers, so swap after 200 ms regardless. */
      var done=false;
      function swap(){if(done||seq!==LB.seq)return;done=true;im.src=full;im.classList.add("ok");neighbours();}
      if(pre.decode)pre.decode().then(swap,swap);else swap();
      setTimeout(swap,200);
    };
    pre.onerror=function(){if(seq===LB.seq&&!have){im.src=full;im.onload=function(){im.classList.add("ok");};}};
    pre.src=full;
  }
  var pName=x.s?(x.s.name?tx(x.s.name):pn(x.s.place)):pn(x.place);
  var dt=x.date||null,dIdx=dt?dayNum(dt):null;
  $("lbCap").innerHTML='<b>'+pName+'</b>'+
    (LB.list.length>1?'<span class="lb-n">'+pad2(LB.i+1)+' / '+pad2(LB.list.length)+'</span>':'')+
    (dt?'<button type="button" class="text-link" style="color:#67c6eb" data-lb-go="'+esc((x.s&&x.s.place)||x.place||"")+'" data-date="'+esc(dt)+'">'+esc(U("第 {n} 天 →",{n:pad2(dIdx)}))+'</button>':'');
  $("lbPrev").hidden=$("lbNext").hidden=LB.list.length<2;
}
function stepLb(d){LB.i=(LB.i+d+LB.list.length)%LB.list.length;showLb();}
$("lbClose").addEventListener("click",closeLb);
/* On a phone, swipe sideways for the next or previous photo, and down to close. */
(function(){
  var x0=null,y0=0,t0=0;
  $("lb").addEventListener("touchstart",function(e){if(e.touches.length!==1){x0=null;return;}x0=e.touches[0].clientX;y0=e.touches[0].clientY;t0=Date.now();},{passive:true});
  $("lb").addEventListener("touchend",function(e){
    if(x0==null)return;var t=e.changedTouches[0],dx=t.clientX-x0,dy=t.clientY-y0;x0=null;
    if(Date.now()-t0>800)return;
    if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.5&&LB.list.length>1){stepLb(dx<0?1:-1);}
    else if(dy>90&&Math.abs(dy)>Math.abs(dx)*1.5){closeLb();}
  },{passive:true});
})();
$("lbPrev").addEventListener("click",function(){stepLb(-1);});
$("lbNext").addEventListener("click",function(){stepLb(1);});
$("lbCap").addEventListener("click",function(e){
  var g=e.target.closest("[data-lb-go]");
  if(g){closeLb();goToPlace(g.dataset.lbGo,g.dataset.date);}
});
$("lb").addEventListener("click",function(e){if(e.target===this||e.target.classList.contains("lb-fig"))closeLb();});
document.addEventListener("keydown",function(e){
  if($("lb").hidden)return;
  if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();closeLb();}
  else if(e.key==="ArrowLeft"){e.preventDefault();e.stopImmediatePropagation();stepLb(-1);}
  else if(e.key==="ArrowRight"){e.preventDefault();e.stopImmediatePropagation();stepLb(1);}
},true);

function placeOf(s){
  if(!s||!T)return null;if(s.place&&T.places[s.place])return s.place;
  var hits=[];
  if(s.ll&&s.ll.length===2)Object.keys(N).forEach(function(id){var p=N[id];if(p&&Math.abs(p[0]-s.ll[0])<2e-4&&Math.abs(p[1]-s.ll[1])<2e-4)hits.push(id);});
  return hits.filter(function(id){return photosOf(id).length;})[0]||hits[0]||null;
}
function placeVisits(id){
  var out=[];
  T.days.forEach(function(D){D.segs.forEach(function(s,i){if(s.t==="stop"&&s.place===id&&!out.some(function(v){return v.date===D.date;}))out.push({date:D.date,i:i,kind:s.kind});});});
  return out;
}
function mapPlace(s){
  var id=placeOf(s);if(!id)return null;var v=placeVisits(id),phs=photosOf(id),n=names(id);
  if(!phs.length&&!v.length)return null;
  var kind=v.map(function(x){return x.kind;}).filter(function(k){return k&&T.kinds[k]&&!/^(stay|start|food|shop)$/.test(k);})[0];
  return {id:id,name:pn(id,true),local:NM!=="local"&&n.lo!==n.zh?n.lo:"",kind:kind?L(T.kinds[kind]):"",
    days:v.map(function(x){return {date:x.date,label:md(x.date)};}),
    photos:phs.map(function(ph,k){return img(ph,k?500:960);}),thumb:phs.length?img(phs[0],500):""};
}
function goToPlace(id,date){
  if(DATES.indexOf(date)<0)return;
  setView("day",date);
  var D=day(),i=-1;
  if(D)D.segs.forEach(function(s,k){if(i<0&&s.t==="stop"&&s.place===id)i=k;});
  if(i>=0)select(i,false);
  else window.scrollTo({top:0,behavior:"instant"});
}

/* ---------- Pace, Bring & Day-at-a-Glance Card (#glance) ---------- */
var PACEM={drive:1.15,bus:.6,train:.6,metro:.4,tram:.4,ferry:.5,flight:.6,walk:1.1,bike:1.1},PACEK={hike:1.1,glacier:.7,city:.4,visit:.25,sight:.25,water:.3};
var PACEN=["","轻松","适中","很满"];
function pace(D){
  var p={drive:0,ride:0,foot:0,a:null,b:null,sc:0};
  D.segs.forEach(function(s){
    var m=dur(s);
    if(s.start){var a=mins(s.start),b=s.end?mins(s.end):a;if(b<a)b+=1440;if(p.a==null||a<p.a)p.a=a;if(p.b==null||b>p.b)p.b=b;}
    if(s.t==="move"){p.sc+=m/60*(PACEM[s.mode]||.6)+(s.mode==="flight"?1:0);if(s.mode==="drive")p.drive+=m;else if(s.mode==="walk"||s.mode==="bike")p.foot+=m;else p.ride+=m;}
    else if(s.t==="wander"){p.sc+=m/60*.7;p.foot+=m;}
    else{p.sc+=m/60*(PACEK[s.kind]||0);if(s.kind==="hike")p.foot+=m;}
  });
  p.span=p.a!=null?(p.b-p.a)/60:0;
  p.sc+=Math.max(0,p.span-10)*.5+(p.drive+p.ride>=360?1:0);
  if(p.a!=null){if(p.a<420)p.sc+=1;if(p.a<360)p.sc+=1;if(p.b>1260)p.sc+=.7;}
  p.lv=D.pace>=1&&D.pace<=3?Math.round(D.pace):p.sc<5.5?1:p.sc<9.5?2:3;
  return p;
}
function lvOf(d){return PACE[d]?PACE[d].lv:0;}
function paceWhy(d){
  var p=PACE[d],D=BYDATE[d],r=[];if(!p)return r;
  if(D.paceNote)r.push([99,plain(D.paceNote)]);
  if(p.drive>=90)r.push([p.drive/60,U("开车 {t}",{t:hmS(p.drive)})]);
  if(p.foot>=90)r.push([p.foot/60,U("走路 {t}",{t:hmS(p.foot)})]);
  if(p.ride>=150)r.push([p.ride/90,U("在路上 {t}",{t:hmS(p.ride)})]);
  if(p.a!=null&&p.a<420)r.push([5,U("{t} 出发",{t:fmt(p.a)})]);
  if(p.a!=null&&p.b>1260)r.push([3,U("{t} 结束",{t:fmt(p.b)})]);
  return r.sort(function(x,y){return y[0]-x[0];}).slice(0,3).map(function(x){return x[1];});
}
function fullRun(d){
  var i=DATES.indexOf(d),a=i,b=i;if(lvOf(d)!==3)return null;
  while(a>0&&lvOf(DATES[a-1])===3)a--;while(b<DATES.length-1&&lvOf(DATES[b+1])===3)b++;
  return {n:b-a+1,i:i-a+1,from:DATES[a],to:DATES[b]};
}
function paceMeter(d,tip){
  var lv=typeof d==="number"?d:lvOf(d);
  var t=tip&&typeof d==="string"?U(PACEN[lv])+(paceWhy(d).length?" · "+paceWhy(d).join(" · "):""):"";
  return '<span class="pm p'+lv+'"'+(t?' title="'+esc(t)+'"':' aria-hidden="true"')+'><i></i><i></i><i></i></span>';
}
function renderPaceSum(){
  var c=[0,0,0,0],best=null;
  DATES.forEach(function(d){c[lvOf(d)]++;var r=fullRun(d);if(r&&(!best||r.n>best.n))best=r;});
  var h='<span class="mono">'+esc(U("节奏"))+'</span>'+[1,2,3].map(function(lv){
    return '<span class="mono" style="display:inline-flex;align-items:center;gap:6px">'+paceMeter(lv)+' '+esc(U(PACEN[lv]))+' '+esc(dShort(c[lv]))+'</span>';
  }).join("");
  if(best&&best.n>=3)h+='<button type="button" class="text-link" data-date="'+best.from+'">'+esc(U("连续 {n} 天高强度（{a}–{b}）",{n:best.n,a:md(best.from),b:md(best.to)}))+' →</button>';
  $("paceSum").innerHTML=h;
}

/* Swimsuit only when the stop itself is a swim, hot pool or sauna: its name and verb, not a beach mentioned in passing. */
var SWIM=/温泉|浴场|泳|泡澡|桑拿|baths|hot ?spring|swim|sauna/i;
function swimText(s){var p=T.places[s.place]||{};return [s.name,s.verb,p.zh,p.en].join(" ");}
/* A waterproof only at falls you walk behind or that soak you: the stop says so (水帘, 水雾, 淋湿...). */
var SPRAY=/水帘|水雾|淋湿|雨衣|防水|behind the falls|spray/i;
function stopText(s){return [s.name,s.verb,s.body].concat(s.tips||[]).join(" ");}
function bringList(d){
  var D=BYDATE[d];if(!D)return [];
  var out=[],seen={},w=weather[d],c=T.countries[cOf(d)]||{},id=wxPlace(d),clim=(id&&T.places[id].climate)||c.climate;
  var BR_EN={"护照":"Passport","驾照和实体信用卡":"Licence & physical card","充电宝放随身行李":"Power bank in carry-on",
    "登山鞋":"Hiking boots","水和路上吃的":"Water & trail food","好走的鞋":"Walking shoes","泳衣和毛巾":"Swimsuit & towel",
    "防水外套":"Waterproof shell","手套和帽子":"Gloves & warm hat","墨镜和防晒":"Sunglasses & SPF","睡袋和防潮垫":"Sleeping bag & pad",
    "眼罩":"Sleep mask","晕船药":"Seasickness tablets","雨衣雨裤":"Rain shell","保暖层":"Thermal layer","防风外套":"Windproof layer"};
  function add(k,why){if(!seen[k]){seen[k]=1;out.push([k,esc(en()&&BR_EN[k]?BR_EN[k]:k),why||""]);}}
  function sum(f){return D.segs.reduce(function(a,s){return a+(f(s)?dur(s):0);},0);}
  function has(f){return D.segs.some(f);}
  var drives=function(X){return X&&X.segs.some(function(s){return s.mode==="drive";});};
  var flight=has(function(s){return s.mode==="flight";});
  if(drives(D)&&!drives(BYDATE[addDays(d,-1)]))add("驾照和实体信用卡","");
  if(flight)add("充电宝放随身行李","");
  var foot=sum(function(s){return s.kind==="hike"||s.kind==="glacier"&&dur(s)>=90||s.mode==="walk"&&dur(s)>=45;});
  if(foot>=60)add("登山鞋","");
  if(foot>=180)add("水和路上吃的","");
  var town=sum(function(s){return s.kind==="city";});
  if(foot<60&&town>=180)add("好走的鞋","");
  if(has(function(s){return s.t==="stop"&&SWIM.test(swimText(s));}))add("泳衣和毛巾","");
  if(has(function(s){return s.t==="stop"&&(/foss/.test(s.place||"")||/瀑布/.test(((T.places[s.place]||{}).zh)||""))&&SPRAY.test(stopText(s));}))add("防水外套","");
  if(has(function(s){return s.kind==="glacier"&&dur(s)>=90;})){add("手套和帽子","");add("墨镜和防晒","");}
  if(w&&w!=="loading"&&w.hi!=null){
    if(w.rain>=50)add("雨衣雨裤","");if(w.hi<=10)add("保暖层","");if(w.wind/3.6>=12)add("防风外套","");
  }else if(clim&&clim.hi<=10)add("保暖层","");
  (D.bring||[]).forEach(function(x){if(!seen[x]){seen[x]=1;out.push([x,tx(x),""]);}});
  /* What a tour says to bring (its stop's bring list) */
  D.segs.forEach(function(s){(s.t==="stop"&&s.bring||[]).forEach(function(x){if(!seen[x]){seen[x]=1;out.push([x,tx(x),plain(s.name||"[["+s.place+"]]")]);}});});
  return out;
}

function wxPlace(d){var D=BYDATE[d];var id=D&&(D.wx||D.stay);if(id&&T.places[id])return id;var l=legOf(d);return l&&l.wx;}
function loadWeather(d){
  var id=wxPlace(d);if(!id||weather[d]!==undefined)return;
  var dd=daysBetween(homeToday(),d);if(dd<0||dd>15){weather[d]=null;return;}
  weather[d]="loading";var ll=N[id];
  fetch("https://api.open-meteo.com/v1/forecast?latitude="+ll[0]+"&longitude="+ll[1]+"&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=auto&start_date="+d+"&end_date="+d)
    .then(function(r){return r.ok?r.json():Promise.reject(r.status);})
    .then(function(j){var x=j.daily;weather[d]={code:x.weather_code[0],hi:x.temperature_2m_max[0],lo:x.temperature_2m_min[0],rain:x.precipitation_probability_max[0],wind:x.wind_speed_10m_max[0]};})
    .catch(function(){weather[d]=null;})
    .then(function(){if(state.view==="day"&&state.date===d)renderGlance();});
}

function renderGlance(){
  var d=state.date,D=day(),id=wxPlace(d),c=T.countries[cOf(d)]||{};
  loadWeather(d);
  var w=weather[d],clim=(id&&T.places[id].climate)||c.climate,wxTemp="—",wxDesc="",wxMeta="",wxCode=null;
  var locName=id?pn(id,true):(en()?(c.en||""):(c.zh||""));
  if(w&&w!=="loading"&&w.hi!=null){
    wxCode=w.code;
    wxTemp=Math.round(w.hi)+"° <small>/ "+Math.round(w.lo)+"°C</small>";
    wxDesc=esc(wmo(w.code)+(locName?" · "+locName:""));
    wxMeta=[w.rain!=null?U("降水 {n}%",{n:w.rain}):"",U("风速 {n} m/s",{n:Math.round(w.wind/3.6)})].filter(Boolean).join(" · ");
  }else if(clim){
    var mIdx=(+d.slice(5,7)||1)-1;
    var climLbl=clim.label?L(clim.label):(en()?"Typical "+MON_FULL[mIdx]:(mIdx+1)+" 月常年");
    wxTemp=clim.hi+"° <small>/ "+clim.lo+"°C</small>";
    wxDesc=esc(climLbl+(locName?" · "+locName:""));
    wxMeta=clim.rain?U("约 {n} 天有雨",{n:clim.rain}):"";
  }

  var segs=D?D.segs:[],move=0,byMode={},out=0,stopCnt=0;
  segs.forEach(function(s){
    var m=dur(s);
    if(s.t==="move"){move+=m;byMode[s.mode]=(byMode[s.mode]||0)+m;}
    else if(s.t==="wander")out+=m;
    else{stopCnt++;if(OUTDOORS[s.kind])out+=m;}
  });
  var dk=D?dayDriveKm(D):0;
  var sortedModes=Object.keys(byMode).filter(function(k){return byMode[k]>0;}).sort(function(a,b){return byMode[b]-byMode[a];});
  var sun=id&&N[id]?sunTimes(d,N[id][0],N[id][1],tzOf(d)):null;
  var sunMain=sun?(sun.polar==="day"?esc(U("极昼")):sun.polar==="night"?esc(U("极夜")):esc(hmS(sun.len))):"—";
  var sunSub=sun&&sun.rise?sun.rise+"–"+sun.set:"";

  var h='<div class="gl-top">'+
    '<div class="wx-box">'+
      '<div class="wx-icon">'+wxIconFor(wxCode,clim)+'</div>'+
      '<div style="min-width:0"><div class="wx-temp">'+wxTemp+'</div>'+
        (wxDesc?'<div class="wx-desc">'+wxDesc+'</div>':'')+
        (wxMeta?'<div class="wx-meta">'+esc(wxMeta)+'</div>':'')+
      '</div>'+
    '</div>'+
    '<dl class="gl-nums">'+
      '<div><dt>'+esc(U("交通"))+'</dt><dd>'+(D?(move?esc(hmS(move)):'<span class="txt">'+esc(U("不挪地方"))+'</span>'):"—")+'</dd></div>'+
      '<div><dt>'+esc(U("户外"))+'</dt><dd>'+(D?esc(hmS(out)):"—")+(stopCnt?'<small>'+esc(U("{n} 站",{n:stopCnt}))+'</small>':'')+'</dd></div>'+
      '<div><dt>'+esc(U("日照"))+'</dt><dd>'+sunMain+(sunSub?'<small>'+esc(sunSub)+'</small>':'')+'</dd></div>'+
    '</dl>'+
  '</div>';

  if(sortedModes.length){
    h+='<div class="gl-modes"><div class="modebar" role="img" aria-label="'+esc(sortedModes.map(function(k){return mode(k)+" "+hmS(byMode[k]);}).join(", "))+'">'+
      sortedModes.map(function(k){return '<i class="mc-'+esc(k)+'" style="flex:'+byMode[k]+'"></i>';}).join("")+'</div>'+
      '<div class="mode-legend">'+sortedModes.map(function(k){
        return '<span class="mc-'+esc(k)+'"><i></i>'+esc(mode(k)+" "+hmS(byMode[k])+(k==="drive"&&dk?" · "+dk+" km":""))+'</span>';
      }).join("")+'</div></div>';
  }

  var stayId=stayOf(D),stayHtml,stayNote="";
  if(stayId){
    var i0=DATES.indexOf(d),a=i0,b=i0;
    while(a>0&&stayOf(BYDATE[DATES[a-1]])===stayId)a--;
    while(b<DATES.length-1&&stayOf(BYDATE[DATES[b+1]])===stayId)b++;
    var nN=b-a+1,nI=i0-a+1;
    stayNote=nN>1?(nI>1?U("连住第 {i} 晚",{i:nI}):U("连住 {n} 晚",{n:nN})):(D.stayNote?plain(D.stayNote):"");
    stayHtml=esc(U("住"))+' <b>'+pn(stayId)+'</b>'+(stayNote?' <em>· '+esc(stayNote)+'</em>':'');
  }else stayHtml=d===T.dates.end?esc(U("当日返程")):"";
  var rUrl=dayUrl(d);
  var hn=hotelsOn(d).length;
  h+='<div class="gl-stay"><span class="gl-stay-t">'+(stayHtml?ICON.bed+'<span>'+stayHtml+'</span>':'')+'</span>'+
    (hn?'<button type="button" class="btn-secondary" id="hotelsGo">'+ICON.bed+'<span>'+esc(U("{n} 个住宿候选",{n:hn}))+'</span></button>':'')+
    '<a class="btn-secondary" id="dayRoute" href="'+esc(rUrl)+'" target="_blank" rel="noopener">'+ICON.map+'<span>'+esc(U("在地图打开路线"))+'</span></a></div>';

  if(D&&PACE[d]){
    var run=fullRun(d);
    if(run&&run.n>=3)h+='<div class="glance-bar p3"><span class="glance-lbl">'+esc(U("节奏"))+'</span>'+paceMeter(d)+' <span>'+esc(U("连续 {n} 天高强度（{a}–{b}）",{n:run.n,a:md(run.from),b:md(run.to)}))+'</span></div>';
  }

  if(D&&D.tips&&D.tips.length){
    h+='<div class="glance-bar"><span class="glance-lbl">'+esc(U("注意"))+'</span><ul class="tips" style="flex:1 1 260px">'+D.tips.map(function(t){return '<li>'+tx(t)+'</li>';}).join("")+'</ul></div>';
  }

  var br=D?bringList(d):[],got=(store("nt-bring")||{})[d]||{};
  if(br.length){
    h+='<div class="glance-bar"><span class="glance-lbl">'+esc(U("带上"))+'</span>'+br.map(function(x){
      var on=!!got[x[0]];
      return '<button type="button" class="tag-chip'+(on?" got":"")+'" data-bring="'+esc(x[0])+'" aria-pressed="'+on+'"'+(x[2]?' title="'+esc(x[2])+'"':'')+'>'+
        (on?ICON.check:"")+'<span>'+x[1]+'</span></button>';
    }).join("")+'</div>';
  }

  var bk=D?dayBookings(d).filter(function(x){return shortLead(x.b);}):[];
  if(bk.length){
    h+='<div class="glance-bar"><span class="glance-lbl">'+esc(U("提前几天订"))+'</span>'+bk.map(function(x){
      var fullWhat=plain(x.b.what),shortWhat=bkShort(x.b.what);
      return '<button type="button" class="tag-chip '+(x.done?"ok":"warn")+'" data-booking="'+esc(x.b.id)+'" title="'+esc(fullWhat)+'">'+
        '<span class="dot '+(x.done?"emerald":"amber")+'"></span><span>'+esc(shortWhat)+' · '+esc(U(x.done?"已订":"待订"))+'</span></button>';
    }).join("")+'</div>';
  }

  $("glance").innerHTML=h;
}

$("glance").addEventListener("click",function(e){
  var b=e.target.closest("[data-booking]");if(b){openBooking(b.dataset.booking);return;}
  if(e.target.closest("#hotelsGo")){if(wide.matches)$("hotels").scrollIntoView({behavior:prefersStill()?"auto":"smooth"});else underPin($("hotels"));return;}
  var sg=e.target.closest("[data-seg-i]");if(sg){select(+sg.dataset.segI,false);return;}
  var br=e.target.closest("[data-bring]");
  if(br){
    var all=store("nt-bring")||{},mine=all[state.date]=all[state.date]||{},k=br.dataset.bring;
    if(mine[k])delete mine[k];else mine[k]=1;
    store("nt-bring",all);
    renderGlance();
  }
});

/* ---------- Hotel options ----------
   Places the group could book for a night, for members only: added with scripts/plan.sh add-hotels and kept in the
   trip's private folder on the server, never in the plan. */
var HOTELS=store("nt-hotels")||[],hotelsAt=0;
function hotelsOn(d){return isGuest()?[]:HOTELS.filter(function(h){return h.nights.indexOf(d)>=0;});}
function loadHotels(force){
  if(isGuest()||!backendAvailable()||!hasCreds()||(!force&&Date.now()-hotelsAt<60000))return;
  hotelsAt=Date.now();
  mApi("/api/hotels").then(function(j){
    var was=JSON.stringify(HOTELS);
    HOTELS=j.items;store("nt-hotels",HOTELS);
    if(JSON.stringify(HOTELS)!==was&&state.view==="day"){renderGlance();renderHotels();}
  }).catch(function(){});/* offline, or a server without hotels yet: the copy kept on this device stays */
}
function hotelCard(h){
  function bi(x){return esc(en()?x.en:x.zh);}
  function amt(v){var c=CUR!=="local"&&fxTo(v,h.currency,CUR)!=null?CUR:h.currency;return fmtC(Math.round(c===h.currency?v:fxTo(v,h.currency,c)),c,true);}
  return '<article class="hopt">'+
    (h.photo?'<img class="hopt-ph" src="'+esc(h.photo)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'')+
    '<div class="hopt-main"><h3>'+esc(h.name)+'</h3>'+
      '<p class="hopt-sub">'+(h.score?'<b>'+esc(h.score)+'</b> · ':'')+bi(h.area)+'</p>'+
      '<p>'+bi(h.rooms)+'</p>'+
      (h.note?'<p class="hopt-note">'+bi(h.note)+'</p>':'')+
    '</div>'+
    '<div class="hopt-side"><div class="hopt-price"><b>'+esc(amt(h.price))+'</b><small>'+esc(U("{n} 人共",{n:h.people})+" · "+U("{p}/人",{p:amt(h.price/h.people)}))+'</small></div>'+
      '<div class="hopt-terms"><span class="'+(h.cancelBy?"ok":"no")+'">'+esc(h.cancelBy?U("{d}及之前可免费取消",{d:cnDate(h.cancelBy)}):U("不可退款"))+'</span><small>'+esc(U("{d}查的价",{d:cnDate(h.checked)}))+'</small></div>'+
      '<a class="btn-secondary" href="'+esc(h.url)+'" target="_blank" rel="noopener noreferrer">'+esc(U("去 {s} 看",{s:h.site}))+'</a></div>'+
  '</article>';
}
function renderHotels(){
  var box=$("hotels"),list=hotelsOn(state.date);
  box.hidden=!list.length;
  box.innerHTML=list.length?'<div class="sec-head-row"><span class="eyebrow">'+esc(U("住宿候选"))+'</span><span class="mono">'+esc(U("仅同行人可见"))+'</span></div>'+list.map(hotelCard).join(""):"";
}

/* ---------- View 4: Prep — Visas, Bookings, Checklists, Offline ---------- */
var PASS=store("nt-passport")||{};
function hasEntry(){return !isGuest()&&!!(T&&T.entry&&T.entry.profiles&&Object.keys(T.entry.profiles).length);}
function profile(){
  if(!hasEntry())return null;
  var k=PASS.key||(PASS.p?(PASS.live?PASS.p+"-"+PASS.live:PASS.p):null);
  if(k&&T.entry.profiles[k])return k;
  if(PASS.p){
    var pfx=PASS.p+"-",hit=Object.keys(T.entry.profiles).filter(function(x){return x===PASS.p||x.indexOf(pfx)===0;})[0];
    if(hit)return hit;
  }
  return null;
}
function profileLabel(k){
  if(!hasEntry()||!k)return "";
  var E=T.entry,pf=E.profiles[k];
  if(pf&&(pf.label||pf.labelEn))return en()?(pf.labelEn||L(pf.label)):(pf.label||pf.labelEn);
  var parts=String(k).split("-"),p=parts[0],lv=parts.slice(1).join("-");
  var pRaw=(E.passports&&E.passports[p])?L(E.passports[p]):p.toUpperCase();
  var lvRaw=(lv&&E.live&&E.live[lv])?L(E.live[lv]):(lv?lv.toUpperCase():"");
  if(en()){
    var pShort=lvRaw?pRaw.replace(/\s*passport$/i,""):pRaw.replace(/\s*passport$/i,"");
    var lvShort=lvRaw.replace(/^the\s+/i,"");
    return lvShort?(pShort+" · "+lvShort):pShort;
  }
  return lvRaw?(pRaw+" · "+lvRaw):pRaw;
}
function forMe(b){var pr=profile();return !b.who||!pr||b.who.indexOf(pr)>=0||b.who.indexOf(pr.split("-")[0])>=0;}
function shownBookings(){return isGuest()?[]:(T.bookings||[]).filter(forMe);}
function passportText(){
  var pr=profile();if(!pr||!hasEntry())return "";
  return inLang("local",function(){
    var E=T.entry,pf=E.profiles[pr]||{};
    if(pf.labelEn||pf.label)return pf.labelEn||L(pf.label);
    var parts=pr.split("-"),p=parts[0],lv=parts.slice(1).join("-");
    var pTxt=(E.passports&&E.passports[p])?L(E.passports[p]):(p.toUpperCase()+" passport");
    var lvTxt=(lv&&E.live&&E.live[lv])?L(E.live[lv]):lv;
    return lvTxt?(pTxt+", lives in "+lvTxt):pTxt;
  });
}

function setProfileKey(k){
  if(k==="all")PASS={};
  else if(k.indexOf("-")>0){var ps=k.split("-");PASS={key:k,p:ps[0],live:ps.slice(1).join("-")};}
  else PASS={key:k,p:k};
  store("nt-passport",PASS);
  renderPrep();renderHeader();renderReady();
}

function renderEntry(){
  if(!hasEntry())return "";
  var E=T.entry,pr=profile(),checked=store("nt-check")||{},shown=shownBookings();
  var profTabs=[["all",U("全部同行人")]].concat(Object.keys(E.profiles).map(function(k){
    return [k,profileLabel(k)];
  }));
  var curKey=pr||"all";
  var h='<div class="sec-head"><span class="eyebrow">'+esc(U("01 / 签证与入境"))+'</span><h2>'+esc(U("签证与入境"))+'</h2></div>';
  h+='<div class="entry-box"><div class="tab-row" role="tablist">'+profTabs.map(function(pt){
    var ic=pt[0]!=="all"?ICON.passport:"";
    return '<button type="button" role="tab" class="tab-btn" data-prof-tab="'+esc(pt[0])+'" aria-selected="'+(curKey===pt[0])+'">'+ic+'<span>'+esc(pt[1])+'</span></button>';
  }).join("")+'</div>';

  if(!pr){
    h+='<div class="entry-top"><span class="entry-ic">'+ICON.passport+'</span><div class="entry-top-txt"><b>'+esc(U("选择护照以查看对应的签证与入境步骤"))+'</b></div></div>';
    h+='<div class="entry-opts">'+profTabs.slice(1).map(function(pt){
      var pf=E.profiles[pt[0]];if(!pf)return "";
      var tone=pf.visa?"visa":"free";
      return '<button type="button" class="entry-opt '+tone+'" data-prof-tab="'+esc(pt[0])+'">'+
        '<span class="entry-opt-ic">'+ICON.passport+'</span>'+
        '<span class="entry-opt-body"><b>'+esc(pt[1])+'</b><span>'+tx(pf.head)+'</span></span>'+
      '</button>';
    }).join("")+'</div></div>';
    return h;
  }
  var P=E.profiles[pr];
  h+='<div class="entry-top"><span class="entry-ic '+(P.visa?"visa":"free")+'">'+ICON.passport+'</span><div class="entry-top-txt"><b>'+tx(P.head)+'</b><p>'+tx(P.sub)+'</p></div></div>';
  h+='<ol class="entry-steps">'+(P.steps||[]).map(function(st,i){
    var id="entry-"+pr+"-"+st.id,more=st.more?plain(st.more):"",long=more.length>150;
    var li='<li class="citem estep'+(st.hot?" hot":"")+'"><div class="citem-row"><label class="echeck"><input type="checkbox" data-id="'+esc(id)+'"'+(checked[id]?" checked":"")+'>';
    li+='<span class="et">'+pad2(i+1)+'. '+tx(st.t)+'</span><span class="ewhen">'+tx(st.when)+'</span></label>';
    if(long)li+='<button class="more-btn" type="button" aria-expanded="false" aria-label="Details">'+ICON.chev.replace(' class="chev"',"")+'</button>';
    li+='</div>';
    if(more||st.booking){
      li+='<div class="ebody"'+(long&&!st.booking?" hidden":"")+'>';
      if(more)li+='<div class="more-txt"'+(long?" hidden":"")+'>'+txBlock(st.more)+'</div>';
      if(st.booking&&shown.some(function(b){return b.id===st.booking;}))li+='<div><button type="button" class="text-link" data-open-booking="'+esc(st.booking)+'">'+esc(U("查看对应预订 →"))+'</button></div>';
      li+='</div>';
    }
    return li+'</li>';
  }).join("")+'</ol></div>';
  return h;
}

function dayBookings(d){
  if(isGuest())return [];
  var done=bookedIds();
  return (T.bookings||[]).filter(function(b){return forMe(b)&&b.days&&b.days.indexOf(d)>=0;}).map(function(b){return {b:b,done:!!done[b.id]};});
}

/* Booking groups: when to act, from each booking's opens date and badge */
function bkGroupOf(b,today){
  var bd=String(b.badge||"");
  if(b.opens&&b.opens.slice(0,10)>today)return "open";
  if(/开放|开售|on sale|opens/i.test(bd))return "open";
  if(b.hot||/^(现在|最先|尽早|签证前|now|asap)/i.test(bd))return "now";
  var m=bd.match(/提前\s*(\d+)\s*(个)?月/);
  if(m&&+m[1]>=2)return "months";
  return "close";
}
/* Booked only a few days ahead (badge 提前几天 / N 天 / 1–2 周), so it can wait until the trip: the day card lists just these. */
function shortLead(b){var m=String(b.badge||"").match(/提前\s*(几|\d+)\s*(天|日|周)/);return !!m&&(m[2]!=="周"||+m[1]<=2);}
/* A booking's short name: the part before its first "：" or ": ", never a time such as 20:05. */
function bkShort(what){return plain(what).split(/：|:(?!\d)/)[0].trim();}
function bkMonths(b){var m=String(b.badge||"").match(/提前\s*(\d+)\s*(个)?月/);return m?+m[1]:0;}
function bkWhen(b){
  var f=plain(b.for||"");if(!f)return "";
  if(/^全程/.test(f))return U("全程");
  var m=f.match(/\d{1,2}\/\d{1,2}(?:\s*[–-]\s*\d{1,2}(?:\/\d{1,2})?)?/g);
  if(!m)return f.length>12?"":f;
  return m.map(function(x){return x.replace(/\s+/g,"").replace(/^(\d+)\/(\d+)[–-]\1\/(\d+)$/,"$1/$2–$3").replace("-","–");}).join(" · ");
}
function bkGroups(shown,today){
  var by={now:[],open:[],months:[],close:[]},done=bookedIds(),next=null;
  shown.forEach(function(b){by[bkGroupOf(b,today)].push(b);});
  by.open.sort(function(a,b){return (a.opens||"9")<(b.opens||"9")?-1:1;});
  by.open.forEach(function(b){if(!next&&!done[b.id]&&b.opens&&b.opens.slice(0,10)>today)next=b;});
  var ms=by.months.map(bkMonths),lo=Math.min.apply(null,ms),hi=Math.max.apply(null,ms),mHint="";
  if(by.months.length){
    var s0=T.dates.start,y=+s0.slice(0,4),mo=+s0.slice(5,7);
    var mA=(mo-hi+11)%12+1,mB=(mo-lo+11)%12+1,yA=mo-hi<1?y-1:y;
    mHint=en()?MON[mA-1]+(mA!==mB?"–"+MON[mB-1]:"")+" "+yA:yA+" 年 "+mA+(mA!==mB?"–"+mB:"")+" 月";
  }
  var list=[
    {k:"now",t:U("现在就办"),h:U("越早订越便宜，或者名额少")},
    {k:"open",t:U("开放后马上订"),h:U("一开放就抢")},
    {k:"months",t:lo===hi?U("出发前 {a} 个月",{a:lo}):U("出发前 {a}–{b} 个月",{a:lo,b:hi}),h:mHint},
    {k:"close",t:U("临近再订"),h:U("出发前 1 个月内")}
  ].filter(function(g){g.items=by[g.k];return g.items.length;});
  return {list:list,next:next};
}

var OPEN_BK_ID="";
var VAULT=store("nt-bk-vault")||{},VAULT_EDIT="",VAULT_DRAFT={},VAULT_BUSY={},VAULT_ERR={},vaultLoaded=false;
var VAULT_FIELDS=[
  ["ref","确认号 / PNR","text","ABC123"],
  ["provider","预订平台 / 供应商","text","Booking.com"],
  ["paid","实付金额","text","€240"],
  ["cancel","免费取消截止","text","YYYY-MM-DD"],
  ["address","准确地址","text","1 Main Street, City"],
  ["checkin","入住 / 取车 / 门禁说明","text","15:00 · 1234#"]
];
function vaultTyped(f){
  var v={notes:f.elements.notes.value};
  VAULT_FIELDS.forEach(function(k){v[k[0]]=f.elements[k[0]].value;});
  return v;
}
document.addEventListener("input",function(e){var f=e.target.closest&&e.target.closest("[data-v-form]");if(f)VAULT_DRAFT[f.dataset.vForm]=vaultTyped(f);});
function vaultHasContent(v){
  if(!v)return false;
  if(v.files&&v.files.length)return true;
  return VAULT_FIELDS.some(function(f){return !!(v[f[0]]&&String(v[f[0]]).trim());})||!!(v.notes&&String(v.notes).trim());
}
function fmtSize(n){
  if(!n)return "";
  return n>=1048576?(n/1048576).toFixed(1)+" MB":Math.max(1,Math.round(n/1024))+" KB";
}
function loadVault(){
  if(isGuest()||!backendAvailable()||!hasCreds())return;
  fetch(planApi()+"/api/bookings/details",{cache:"no-store",headers:authHeaders()}).then(function(r){
    return r.ok?r.json():null;
  }).then(function(j){
    if(j&&j.items){VAULT=j.items;vaultLoaded=true;store("nt-bk-vault",VAULT);if(T)renderPrep();}
  }).catch(function(){});
}
function saveVaultDetails(bid,payload){
  VAULT_BUSY[bid]="save";VAULT_ERR[bid]="";OPEN_BK_ID=bid;renderPrep();
  fetch(planApi()+"/api/bookings/"+encodeURIComponent(bid)+"/details",{
    method:"POST",headers:Object.assign({"Content-Type":"application/json"},authHeaders()),
    body:JSON.stringify(payload)
  }).then(function(r){
    return r.json().catch(function(){return {};}).then(function(j){
      if(!r.ok)throw new Error(j.detail||U("保存失败，请检查网络连接。"));
      return j;
    });
  }).then(function(j){
    VAULT=j.items||{};store("nt-bk-vault",VAULT);
    delete VAULT_BUSY[bid];delete VAULT_ERR[bid];delete VAULT_DRAFT[bid];VAULT_EDIT="";OPEN_BK_ID=bid;
    renderPrep();infoToast(U("已保存私密预订详情"));
  }).catch(function(e){
    delete VAULT_BUSY[bid];VAULT_ERR[bid]=(e&&e.message)||U("保存失败，请检查网络连接。");OPEN_BK_ID=bid;renderPrep();
  });
}
function uploadVaultFiles(bid,fileList){
  var arr=[].slice.call(fileList||[]);if(!arr.length)return;
  VAULT_ERR[bid]="";OPEN_BK_ID=bid;
  function next(i){
    if(i>=arr.length){delete VAULT_BUSY[bid];renderPrep();return;}
    var f=arr[i],mime=(f.type||"").toLowerCase();
    if(!mime&&/\.pdf$/i.test(f.name))mime="application/pdf";
    if(!/^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(mime)){
      delete VAULT_BUSY[bid];VAULT_ERR[bid]=U("仅支持 PDF 或图片文件。");renderPrep();return;
    }
    if(f.size>10*1024*1024){
      delete VAULT_BUSY[bid];VAULT_ERR[bid]=U("文件不能超过 10 MB。");renderPrep();return;
    }
    VAULT_BUSY[bid]="upload";renderPrep();
    var rd=new FileReader();
    rd.onload=function(){
      fetch(planApi()+"/api/bookings/"+encodeURIComponent(bid)+"/files",{
        method:"POST",headers:Object.assign({"Content-Type":"application/json"},authHeaders()),
        body:JSON.stringify({name:f.name,mime:mime,data:String(rd.result||"")})
      }).then(function(r){
        return r.json().catch(function(){return {};}).then(function(j){
          if(!r.ok)throw new Error(j.detail||U("上传失败，请稍后重试。"));
          return j;
        });
      }).then(function(j){
        VAULT=j.items||{};store("nt-bk-vault",VAULT);next(i+1);
      }).catch(function(e){
        delete VAULT_BUSY[bid];VAULT_ERR[bid]=(e&&e.message)||U("上传失败，请稍后重试。");renderPrep();
      });
    };
    rd.onerror=function(){delete VAULT_BUSY[bid];VAULT_ERR[bid]=U("上传失败，请稍后重试。");renderPrep();};
    rd.readAsDataURL(f);
  }
  next(0);
}
function deleteVaultFile(bid,fid,name){
  if(!confirm(U("确定删除凭证「{n}」？",{n:name})))return;
  VAULT_BUSY[bid]="del";VAULT_ERR[bid]="";OPEN_BK_ID=bid;renderPrep();
  fetch(planApi()+"/api/bookings/"+encodeURIComponent(bid)+"/files/"+encodeURIComponent(fid)+"/delete",{
    method:"POST",headers:authHeaders()
  }).then(function(r){
    return r.json().catch(function(){return {};}).then(function(j){
      if(!r.ok)throw new Error(j.detail||U("保存失败，请检查网络连接。"));
      return j;
    });
  }).then(function(j){
    VAULT=j.items||{};store("nt-bk-vault",VAULT);delete VAULT_BUSY[bid];OPEN_BK_ID=bid;renderPrep();
  }).catch(function(e){
    delete VAULT_BUSY[bid];VAULT_ERR[bid]=(e&&e.message)||U("保存失败，请检查网络连接。");OPEN_BK_ID=bid;renderPrep();
  });
}
function openVaultFile(fid,name,mime){
  fetch(planApi()+"/api/bookings/files/"+encodeURIComponent(fid),{headers:authHeaders()}).then(function(r){
    if(!r.ok)throw new Error(U("打开凭证失败。"));
    return r.blob();
  }).then(function(blob){
    var url=URL.createObjectURL(blob);
    if(/^image\//.test(mime||blob.type||"")){
      openLb([{ph:{src:url,alt:name||"",author:U("私密预订凭证")}}],0);
      return;
    }
    var w=window.open(url,"_blank");/* with "noopener" it always returns null, as if it was blocked */
    if(w)w.opener=null;
    else{
      var a=document.createElement("a");a.href=url;a.download=name||fid;a.target="_blank";a.rel="noopener";
      document.body.appendChild(a);a.click();a.remove();
    }
    setTimeout(function(){URL.revokeObjectURL(url);},120000);
  }).catch(function(e){
    infoToast((e&&e.message)||U("打开凭证失败。"));
  });
}
function renderBookingVault(bid){
  if(isGuest()||(!backendAvailable()&&!vaultHasContent(VAULT[bid])))return "";
  var v=VAULT[bid]||{},has=vaultHasContent(v),editing=VAULT_EDIT===bid,busy=VAULT_BUSY[bid],err=VAULT_ERR[bid];
  var canEdit=!!(backendAvailable()&&hasCreds());
  var lockSvg='<svg class="v-ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  var h='<div class="bk-vault'+(has?" has":"")+'" data-vault="'+esc(bid)+'">';
  h+='<div class="bk-vault-head"><span class="bk-vault-title">'+lockSvg+'<b>'+esc(U("私密预订详情"))+'</b><small>'+esc(U("仅同行人可见"))+'</small></span>';
  if(canEdit){
    h+='<button type="button" class="btn-secondary bk-v-toggle" data-v-edit="'+esc(bid)+'">'+esc(editing?U("取消"):has?U("编辑"):U("+ 添加确认号 / 凭证"))+'</button>';
  }
  h+='</div>';

  if(editing){
    var saved=v;v=Object.assign({},saved,VAULT_DRAFT[bid]);/* typed but not saved yet: a redraw keeps it */
    h+='<form class="bk-v-form" data-v-form="'+esc(bid)+'">';
    h+='<div class="bk-v-grid">'+VAULT_FIELDS.map(function(f){
      return '<label class="bk-v-fld"><span>'+esc(U(f[1]))+'</span><input class="field" name="'+f[0]+'" type="'+f[2]+'" value="'+esc(v[f[0]]||"")+'" placeholder="'+esc(f[3])+'"></label>';
    }).join("")+'</div>';
    h+='<label class="bk-v-fld"><span>'+esc(U("私密备注"))+'</span><textarea class="field" name="notes" rows="2" maxlength="2000">'+esc(v.notes||"")+'</textarea></label>';
    h+='<div class="bk-v-fbar"><button type="submit" class="btn-primary"'+(busy?" disabled":"")+'>'+esc(busy==="save"?U("保存中…"):U("保存"))+'</button>'+
      '<button type="button" class="btn-secondary" data-v-edit="'+esc(bid)+'">'+esc(U("取消"))+'</button>'+
      '<label class="btn-secondary bk-v-up'+(busy?" disabled":"")+'"><span>'+esc(busy==="upload"?U("上传中…"):U("上传 PDF / 截图"))+'</span><input type="file" data-v-file="'+esc(bid)+'" accept="application/pdf,image/jpeg,image/png,image/webp,image/gif" multiple hidden'+(busy?" disabled":"")+'></label>'+
    '</div></form>';
    v=saved;
  }else if(has){
    var rows=[];
    VAULT_FIELDS.forEach(function(f){
      var val=v[f[0]];if(!val)return;
      var cp=f[0]==="ref"?'<button type="button" class="bk-v-cp" data-v-copy="'+esc(val)+'">'+esc(U("复制"))+'</button>':"";
      rows.push('<div class="bk-v-row"><dt>'+esc(U(f[1]))+'</dt><dd><span class="'+(f[0]==="ref"?"mono":"")+'">'+esc(val)+'</span>'+cp+'</dd></div>');
    });
    if(v.notes)rows.push('<div class="bk-v-row"><dt>'+esc(U("私密备注"))+'</dt><dd class="bk-v-notes">'+esc(v.notes)+'</dd></div>');
    if(rows.length)h+='<dl class="bk-v-dl">'+rows.join("")+'</dl>';
  }

  var files=v.files||[];
  if(files.length||(canEdit&&has&&!editing)){
    h+='<div class="bk-v-files">';
    files.forEach(function(f){
      var isPdf=(f.mime==="application/pdf");
      h+='<span class="bk-v-chip">'+
        '<button type="button" class="bk-v-open" data-v-open="'+esc(f.id)+'" data-v-name="'+esc(f.name)+'" data-v-mime="'+esc(f.mime)+'">'+
          '<span class="bk-v-ext">'+(isPdf?"PDF":"IMG")+'</span>'+
          '<span class="bk-v-fn">'+esc(f.name)+'</span>'+
          (f.size?'<small class="mono">'+esc(fmtSize(f.size))+'</small>':'')+
        '</button>'+
        (canEdit?'<button type="button" class="bk-v-del" data-v-del="'+esc(f.id)+'" data-v-bid="'+esc(bid)+'" data-v-name="'+esc(f.name)+'" aria-label="Delete" title="'+esc(U("关闭"))+'">×</button>':'')+
      '</span>';
    });
    if(canEdit&&has&&!editing){
      h+='<label class="btn-secondary bk-v-up'+(busy?" disabled":"")+'"><span>'+esc(busy==="upload"?U("上传中…"):"+ "+U("上传 PDF / 截图"))+'</span><input type="file" data-v-file="'+esc(bid)+'" accept="application/pdf,image/jpeg,image/png,image/webp,image/gif" multiple hidden'+(busy?" disabled":"")+'></label>';
    }
    h+='</div>';
  }
  if(err)h+='<p class="bk-v-err" role="alert">'+esc(err)+'</p>';
  h+='</div>';
  return h;
}

function renderPrep(){
  var today=homeToday(),done=bookedIds(),shown=shownBookings();
  var entryHtml=renderEntry();
  $("entry").hidden=!entryHtml;
  $("entry").innerHTML=entryHtml;
  if($("bookingsSec"))$("bookingsSec").hidden=!(T.bookings&&T.bookings.length);
  if($("listsSec"))$("listsSec").hidden=!(T.prep&&T.prep.length);

  var nDone=shown.filter(function(b){return done[b.id];}).length,pct=shown.length?Math.round(nDone/shown.length*100):0;
  $("bookedCount").textContent=U("已订 {a} / {b}",{a:nDone,b:shown.length});
  $("prepCount").textContent=nDone+"/"+shown.length;

  var G=bkGroups(shown,today);

  function rowHtml(b){
    var isDone=!!done[b.id],isOpen=OPEN_BK_ID===b.id,g=bkGroupOf(b,today);
    var tag="";
    if(g==="open"&&!isDone)tag=b.opens&&b.opens.slice(0,10)>today?U("{d} 开放",{d:md(b.opens.slice(0,10))}):(b.badge?L(b.badge):"");
    var when=bkWhen(b);
    var vlt=VAULT[b.id],vTag="";
    if(!isGuest()&&vlt){
      var fCnt=(vlt.files||[]).length;
      if(vlt.ref)vTag+='<span class="b-vtag mono">'+esc(vlt.ref)+'</span>';
      if(fCnt)vTag+='<span class="b-vtag">'+esc(U("{n} 份凭证",{n:fCnt}))+'</span>';
    }
    var h='<li class="bk-row'+(isDone?" done":"")+'">';
    h+=b.booked
      ?'<span class="bk-ck on" title="'+esc(U("全员已订"))+'">'+ICON.check+'</span>'
      :'<button type="button" class="bk-ck'+(isDone?" on":"")+'" data-tick="'+esc(b.id)+'" aria-pressed="'+isDone+'" aria-label="'+esc(U(isDone?"取消已订":"标记已订")+"："+plain(b.what))+'">'+ICON.check+'</button>';
    h+='<details class="booking" id="bk-'+esc(b.id)+'"'+(isOpen?" open":"")+'>';
    h+='<summary><span class="b-main"><span class="b-title">'+tx(b.what)+(tag?'<span class="b-opens">'+esc(tag)+'</span>':'')+vTag+'</span>'+(b.cost?'<span class="b-line">'+tx(b.cost)+'</span>':'')+'</span>';
    h+=(when?'<span class="b-when">'+esc(when)+'</span>':'')+'<svg class="b-chev" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5"/></svg></summary>';
    h+='<div class="b-body">';
    /* The ask button sits at the end of the first line of the body, so a booking with no links
       doesn't spend a whole row on one icon. */
    var askBtn='<button type="button" class="btn-secondary b-ask" data-ask="'+esc(b.id)+'" title="'+esc(U("询问助手"))+'">'+ICON.ask+'<span>'+esc(U("问助手"))+'</span></button>';
    h+='<div class="b-top">'+(b.when?'<p class="b-howsoon"><b>'+esc(U("何时订"))+'</b>'+tx(b.when)+'</p>':'<span></span>')+askBtn+'</div>';
    if(b.summary)h+='<p>'+tx(b.summary)+'</p>';
    if(b.select&&b.select.length)h+='<ol class="select">'+b.select.map(function(x){return '<li><small>'+esc(L(x[0]))+'</small><b>'+tx(x[1])+'</b></li>';}).join("")+'</ol>';
    var bFl=[],bRest=[];(b.key||[]).forEach(function(f){var fl=parseFlightFact(f);if(fl)bFl.push(fl);else bRest.push(f);});
    if(bFl.length)h+=flightCards(bFl);
    if(bRest.length)h+='<dl class="facts">'+bRest.map(factRow).join("")+'</dl>';
    if(b.tip)h+='<p>'+tx(b.tip)+'</p>';

    var link=(b.links||[])[0],extraLinks=(b.links||[]).slice(1);
    var acts='';
    if(link)acts+='<a class="btn-primary" target="_blank" rel="noopener" href="'+esc(link[1])+'">'+esc(U("打开 {w}",{w:L(link[0])}))+' ↗</a>';
    if(b.booked)acts+='<span class="tag-chip ok">'+esc(U("全员已订"))+'</span>';
    extraLinks.forEach(function(l){acts+='<a class="btn-secondary" target="_blank" rel="noopener" href="'+esc(l[1])+'">'+esc(L(l[0]))+' ↗</a>';});
    if(acts)h+='<div class="b-acts">'+acts+'</div>';
    h+=renderBookingVault(b.id);
    if(b.steps&&b.steps.length)h+='<details class="allsteps"><summary>'+esc(U("展开步骤"))+' ('+b.steps.length+') ▾</summary><ol class="steps-ol">'+b.steps.map(function(s){return '<li>'+tx(s)+'</li>';}).join("")+'</ol></details>';
    h+='</div></details></li>';
    return h;
  }

  var nx=G.next,nxHtml="";
  if(nx){
    var od=nx.opens.slice(0,10),left=daysBetween(today,od);
    nxHtml='<button type="button" class="bk-next" data-open-booking="'+esc(nx.id)+'">'+
      '<span class="bk-cal"><small>'+esc(en()?MON[+od.slice(5,7)-1]:(+od.slice(5,7))+" 月")+'</small><b>'+(+od.slice(8,10))+'</b></span>'+
      '<span class="bk-next-t"><b>'+esc(bkShort(nx.what))+' · '+esc(U("{d} 开放",{d:cnDate(od)}))+'</b>'+(nx.when?'<small>'+tx(nx.when)+'</small>':'')+'</span>'+
      '<span class="bk-left">'+esc(left>1?U("还有 {n} 天",{n:left}):left===1?U("明天"):U("今天"))+'</span></button>';
  }

  $("bookings").innerHTML=
    '<div class="progress-line" role="progressbar" aria-valuemin="0" aria-valuemax="'+shown.length+'" aria-valuenow="'+nDone+'"><span style="width:'+pct+'%"></span></div>'+
    nxHtml+
    '<div class="bk-list" id="bkList">'+G.list.map(function(g){
      var n=g.items.filter(function(b){return done[b.id];}).length;
      return '<section class="bk-grp"><header><h3>'+esc(g.t)+'</h3>'+(g.h?'<span>'+esc(g.h)+'</span>':'')+'<span class="bk-gc">'+n+'/'+g.items.length+'</span></header>'+
        '<ul>'+g.items.map(rowHtml).join("")+'</ul></section>';
    }).join("")+'</div>';

  /* Packing & Prep Checklists */
  var checked=store("nt-check")||{};
  $("prepLists").innerHTML=T.prep.map(function(card,ci){
    var items=card.items.map(function(it,ii){
      var id=it.id||(card.id||ci)+"-"+ii;
      var h='<li class="citem"><div class="citem-row"><label class="check"><input type="checkbox" data-id="'+esc(id)+'"'+(checked[id]?" checked":"")+'><span>'+tx(it.t)+'</span></label>';
      if(it.more)h+='<button class="more-btn" type="button" aria-expanded="false" aria-label="Details">'+ICON.chev.replace(' class="chev"',"")+'</button>';
      h+='</div>';
      if(it.more)h+='<div class="more" hidden>'+tx(it.more)+'</div>';
      return h+'</li>';
    }).join("");
    return '<div class="prep-card"><div class="list-head"><h3>'+esc(L(card.title))+'</h3><span class="mono" data-count="'+ci+'"></span></div><ul class="checklist" data-card="'+ci+'">'+items+'</ul></div>';
  }).join("");

  $("footnote").innerHTML=tx(T.footnote);
  renderOffline();
  $("sources").innerHTML=esc(U("资料来源："))+T.sources.concat([[U("天气数据：Open-Meteo"),"https://open-meteo.com/"]]).map(function(s){
    return '<a href="'+esc(s[1])+'" target="_blank" rel="noopener">'+esc(L(s[0]))+'</a>';
  }).join(" · ");
  countPrep();
}

function countPrep(){
  T.prep.forEach(function(card,ci){
    var c=0,list=document.querySelector('[data-card="'+ci+'"]');
    if(list)list.querySelectorAll("input").forEach(function(el){if(el.checked)c++;});
    var lab=document.querySelector('[data-count="'+ci+'"]');
    if(lab)lab.textContent=c+" / "+card.items.length;
  });
  var done=bookedIds(),shown=shownBookings(),b=shown.filter(function(x){return done[x.id];}).length;
  $("prepCount").textContent=b+"/"+shown.length;
  renderReady();
}

$("prepView").addEventListener("change",function(e){
  var vf=e.target.dataset&&e.target.dataset.vFile;
  if(vf){uploadVaultFiles(vf,e.target.files);e.target.value="";return;}
  var id=e.target.dataset&&e.target.dataset.id;if(!id)return;
  var d=store("nt-check")||{};d[id]=e.target.checked;store("nt-check",d);countPrep();
});
$("prepView").addEventListener("submit",function(e){
  var f=e.target.closest("[data-v-form]");if(!f)return;
  e.preventDefault();
  var bid=f.dataset.vForm,payload=vaultTyped(f);
  Object.keys(payload).forEach(function(k){payload[k]=payload[k].trim();});
  saveVaultDetails(bid,payload);
});
$("prepView").addEventListener("click",function(e){
  var ve=e.target.closest("[data-v-edit]");
  if(ve){
    var bid=ve.dataset.vEdit;
    delete VAULT_DRAFT[bid];VAULT_EDIT=VAULT_EDIT===bid?"":bid;
    OPEN_BK_ID=bid;delete VAULT_ERR[bid];renderPrep();return;
  }
  var vc=e.target.closest("[data-v-copy]");
  if(vc){
    copyText(vc.dataset.vCopy,function(ok){if(ok)infoToast(U("已复制确认号"));});return;
  }
  var vo=e.target.closest("[data-v-open]");
  if(vo){openVaultFile(vo.dataset.vOpen,vo.dataset.vName,vo.dataset.vMime);return;}
  var vd=e.target.closest("[data-v-del]");
  if(vd){deleteVaultFile(vd.dataset.vBid,vd.dataset.vDel,vd.dataset.vName);return;}
  var pt=e.target.closest("[data-prof-tab]");if(pt){setProfileKey(pt.dataset.profTab);return;}
  var tk=e.target.closest("[data-tick]");
  if(tk){
    var bd=store("nt-booked")||{},tid=tk.dataset.tick;bd[tid]=!bd[tid];store("nt-booked",bd);
    renderPrep();renderHeader();renderAll();
    var again=document.querySelector('[data-tick="'+tid+'"]');if(again)again.focus();
    return;
  }
  var ob=e.target.closest("[data-open-booking]");if(ob){openBooking(ob.dataset.openBooking);return;}
  var mb=e.target.closest(".more-btn");
  if(mb){
    var ci=mb.closest(".citem"),p=ci.querySelector(".more")||ci.querySelector(".more-txt"),eb=ci.querySelector(".ebody");
    var on=mb.getAttribute("aria-expanded")!=="true";mb.setAttribute("aria-expanded",on);
    if(p)p.hidden=!on;if(eb&&!ci.querySelector("[data-open-booking]"))eb.hidden=!on;
    return;
  }
  var ak=e.target.closest("[data-ask]");
  if(ak){
    var b=T.bookings.filter(function(x){return x.id===ak.dataset.ask;})[0];
    if(b&&window.tripChat)window.tripChat.ask(plain(b.what));
  }
});

function openBooking(id){
  OPEN_BK_ID=id;
  setView("prep");
  renderPrep();
  var el=$("bk-"+id);
  if(el)setTimeout(function(){el.scrollIntoView({block:"center",behavior:"smooth"});},40);
}

/* ---------- Map Engine (Country-Colored Route Polylines & Color-Coded Stop Badges) ---------- */
var G=null,map=null,Marker=null,lines=[],markers=[],you=null,embed=null,lMap=null,lLayer=null;
function driveOf(D){return D.segs.reduce(function(a,s){return a+(s.t==="move"&&s.mode==="drive"?dur(s):0);},0);}

function caption(){
  var S=TRIP_STATS||calcTripStats();
  var D=day(),s=state.view==="day"&&D&&state.sel!=null?D.segs[state.sel]:null;
  if(s)setCaption(s.t==="move"?moveLabel(s,true):s.num+" · "+plain(s.name||"[["+s.place+"]]"),s.t==="move"&&dur(s)?rideWord(s)+" "+hmS(dur(s)):"");
  else if(state.view==="day")setCaption(mdPad(state.date)+" · "+(D?plain(D.short||D.title):U("规划中")),D&&driveOf(D)?hmS(driveOf(D)):"");
  else setCaption(en()?(S.countries.length+" COUNTRIES · "+S.days+" DAYS"):(S.countries.length+" 国全程路线 · "+S.days+" 天"));
}
/* The day's route in Google Maps; a day without one opens its country. */
function dayUrl(d){
  var D=BYDATE[d],rt=D?(D.route||embedDayRoute(D)):null;
  if(rt&&rt.length>1)return gRoute(rt,D.routeMode||(D.route||driveOf(D)?"driving":"walking"));
  return "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(((T.countries[cOf(d)]||{}).en)||T.titleEn||T.title||"");
}
var GMODE={drive:"driving",walk:"walking",bike:"bicycling"};
/* The same thing the map is showing, in Google Maps: the opened place, ride or walk, else the whole day or trip. */
function mapUrl(){
  if(state.view!=="day"){
    var pts=allPts();
    return pts.length>1?gRoute([pts[0],pts[pts.length-1]],(TRIP_STATS||calcTripStats()).driveCnt?"driving":"transit"):"https://www.google.com/maps";
  }
  var D=day(),F=mapFocus(),s=D&&state.sel!=null?D.segs[state.sel]:null,ids=[];
  function add(x){if(typeof x==="string"&&N[x]&&ids[ids.length-1]!==x)ids.push(x);}
  if(s&&s.t==="stop"&&N[s.place])return gPlace(s.place);
  if(s&&s.t==="move"){
    (s.path||[]).forEach(add);
    /* Directions can't ask for a flight or a ferry, so those open the place you leave from. */
    if(ids.length&&(ids.length<2||s.mode==="flight"||s.mode==="ferry"))return gPlace(ids[0]);
    if(ids.length)return gRoute(ids,GMODE[s.mode]||"transit");
  }else if(!s&&F){
    if(FOCUS_GRP.wd)wanderRoute(D,FOCUS_GRP.wd).stops.forEach(function(x){add(x.place);});
    else F.segs.forEach(function(x){if(x.t==="move")(x.path||[]).forEach(add);else add(x.place);});
    if(ids.length)return ids.length>1?gRoute(ids,"walking"):gPlace(ids[0]);
  }
  return dayUrl(state.date);
}
function setCaption(label,t,url){
  $("mapDirBtn").href=url||mapUrl();
  var c=$("mapCaption");if(!c)return;
  c.innerHTML='<span class="cap-l">'+esc(label)+'</span>'+(t?'<span class="cap-t">'+esc(t)+'</span>':'');
  $("pinLabel").textContent=U("显示地图")+" · "+label;
}

function initialCenter(){
  var pts=allPts();
  if(pts.length){
    var la=0,lo=0;pts.forEach(function(p){la+=p[0];lo+=p[1];});
    return [la/pts.length,lo/pts.length];
  }
  var cks=T&&T.countries?Object.keys(T.countries):[];
  for(var i=0;i<cks.length;i++){
    var ce=T.countries[cks[i]]&&T.countries[cks[i]].center;
    if(ce&&ce.length===2)return ce;
  }
  return [20,0];
}
window.gm_authFailure=function(){useLeaflet();};
function useLeaflet(){
  if(lMap||embed)return;map=null;you=null;markers=[];lines=[];
  ensureLeaflet().then(function(Lf){
    if(lMap||map)return;
    var box=$("map");box.innerHTML="";
    lMap=Lf.map(box,{center:initialCenter(),zoom:4,minZoom:2,maxZoom:21,zoomSnap:0,zoomDelta:.75,scrollWheelZoom:false,zoomControl:false,attributionControl:true});
    Lf.control.zoom({position:"bottomright"}).addTo(lMap);
    Lf.tileLayer("https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",{maxNativeZoom:20,maxZoom:21,attribution:"Map data &copy; Google"}).addTo(lMap);
    box.addEventListener("wheel",function(e){
      if(!lMap)return;
      e.preventDefault();e.stopPropagation();
      var dy=e.deltaMode===1?e.deltaY*24:e.deltaY;
      var k=e.ctrlKey?.018:(Math.abs(dy)>=40&&dy%1===0?.004:.0055);
      var dz=Math.max(-.45,Math.min(.45,-dy*k));if(!dz)return;
      var z=Math.max(lMap.getMinZoom(),Math.min(lMap.getMaxZoom(),lMap.getZoom()+dz));
      lMap.setZoomAround(lMap.mouseEventToContainerPoint(e),z,{animate:false});
    },{passive:false});
    lLayer=Lf.layerGroup().addTo(lMap);
    /* the rest of the day, under the opened card's route: one opacity for all of it, so crossing lines don't add up */
    lMap.createPane("far");lMap.createPane("farMarks");
    drawnFor=null;redrawMap();
    var D=day();if(state.view==="day"&&D&&state.sel!=null)frame(D.segs[state.sel]);else fitFocus();
  }).catch(function(){useEmbed();});
}

function useEmbed(){
  if(embed)return;map=null;lMap=null;you=null;markers=[];lines=[];
  var box=$("map");box.innerHTML="";
  embed=document.createElement("iframe");embed.title=U("行程地图");embed.setAttribute("allowfullscreen","");box.appendChild(embed);
  var D=day();if(state.view==="day"&&D&&state.sel!=null)frame(D.segs[state.sel]);else fitFocus();
}
var reloadEmbed=false;
function embedTo(src){if(embed&&(reloadEmbed||embed.getAttribute("src")!==src))embed.setAttribute("src",src);reloadEmbed=false;}
function ll2(p){return p[0]+","+p[1];}
function embedTail(){return "&t=k&hl="+(NM==="zh"?"zh-CN":"en")+"&output=embed";}
function embedPlace(ll,z){embedTo("https://maps.google.com/maps?q="+ll2(ll)+"&z="+z+embedTail());}
function embedRoute(stops,walk){embedTo("https://maps.google.com/maps?saddr="+ll2(stops[0])+"&daddr="+stops.slice(1).map(ll2).join("+to:")+(walk?"&dirflg=w":"")+embedTail());}
function embedArea(q,z){embedTo("https://maps.google.com/maps?q="+encodeURIComponent(q)+"&z="+z+embedTail());}

function loadMap(){
  caption();
  if(!CFG.googleMapsKey){useLeaflet();return;}
  var params={v:"weekly",key:CFG.googleMapsKey,language:"zh-CN"};
  (function(g){var h,a,k,p="The Google Maps JavaScript API",c="google",l="importLibrary",q="__ib__",m=document,b=window;b=b[c]||(b[c]={});var d=b[c].maps||(b[c].maps={}),r=new Set,e=new URLSearchParams,u=function(){return h||(h=new Promise(function(f,n){a=m.createElement("script");e.set("libraries",Array.from(r)+"");for(k in g)e.set(k.replace(/[A-Z]/g,function(t){return "_"+t[0].toLowerCase();}),g[k]);e.set("callback",c+".maps."+q);a.src="https://maps."+c+"apis.com/maps/api/js?"+e;d[q]=f;a.onerror=function(){h=n(Error(p+" could not load."));};m.head.append(a);}));};d[l]?console.warn(p+" only loads once."):d[l]=function(f){var rest=Array.from(arguments).slice(1);return r.add(f)&&u().then(function(){return d[l].apply(d,[f].concat(rest));});};})(params);
  Promise.all([google.maps.importLibrary("maps"),google.maps.importLibrary("marker"),google.maps.importLibrary("core")]).then(function(libs){
    if(embed||lMap)return;
    G=google.maps;Marker=libs[1].AdvancedMarkerElement;
    var ic=initialCenter();
    map=new libs[0].Map($("map"),{
      center:{lat:ic[0],lng:ic[1]},zoom:4,mapId:CFG.googleMapId||"DEMO_MAP_ID",mapTypeId:"hybrid",
      disableDefaultUI:true,zoomControl:true,zoomControlOptions:{position:G.ControlPosition.RIGHT_BOTTOM},
      clickableIcons:false,gestureHandling:wide.matches||state.view==="day"?"greedy":"cooperative"
    });
    redrawMap();
    var D=day();if(state.view==="day"&&D&&state.sel!=null)frame(D.segs[state.sel]);else fitFocus();
  }).catch(function(){useLeaflet();});
}

function bounds(pts){var b=new G.LatLngBounds();pts.forEach(function(p){b.extend({lat:p[0],lng:p[1]});});return b;}
var FIT=null;
/* Back to what the map last framed, after its box changed size. */
function refitMap(){if(FIT)fitPts(FIT.pts,FIT.z,FIT.far);}
/* far: zoomed out to the whole day while a card stays open. */
function fitPts(pts,maxZoom,far){
  if(!pts.length)return;
  FIT={pts:pts,z:maxZoom,far:!!far};fitLbl();
  /* The pinned map is hidden: there's no box to fit into until it's shown again. */
  if(!STAGE.offsetHeight)return;
  /* pins stand up from their place, so the top edge needs room for them under the label */
  var short=STAGE.offsetHeight<300,low=short?24:42,top=short?64:76;
  if(lMap){
    lMap.invalidateSize();
    if(pts.length===1){lMap.setView(pts[0],maxZoom||13);return;}
    lMap.fitBounds(pts,{paddingTopLeft:[28,top],paddingBottomRight:[28,low],maxZoom:maxZoom||16});
    return;
  }
  if(!map)return;
  if(pts.length===1){map.panTo({lat:pts[0][0],lng:pts[0][1]});map.setZoom(maxZoom||13);return;}
  map.fitBounds(bounds(pts),{top:top,right:28,bottom:low,left:28});
  if(maxZoom)G.event.addListenerOnce(map,"idle",function(){if(map.getZoom()>maxZoom)map.setZoom(maxZoom);});
}
function dayPts(D){var a=[];D.segs.forEach(function(s){if(s.t==="move"&&s.mode==="flight")return;if(s.t==="wander")a=a.concat(wanderPts(s));else if(s.pts)a=a.concat(s.pts);else if(s.place)a.push(LL(s.place));});return a;}
function allPts(){var a=[];T.days.forEach(function(D){a=a.concat(dayPts(D));});T.legs.forEach(function(l){if(l.wx&&N[l.wx])a.push(N[l.wx]);});return a;}

var ROADS={drive:1,walk:1,bike:1};
function embedDayRoute(D){
  if(D.route)return D.route.map(LL);
  var groups=[[]],vias={};
  D.segs.forEach(function(s){
    var g=groups[groups.length-1];
    if(s.t==="move"&&!ROADS[s.mode]){groups.push([]);g=groups[groups.length-1];add(g,s.path[s.path.length-1]);return;}
    if(s.t==="move"){add(g,s.path[0]);if(s.mode==="drive")s.path.slice(1,-1).forEach(function(x){add(g,x,1);});add(g,s.path[s.path.length-1]);}
    else add(g,s.place);
  });
  function add(g,x,via){if(typeof x==="string"&&g[g.length-1]!==x){g.push(x);if(via)vias[x]=1;}}
  var best=groups.reduce(function(a,g){return g.length>a.length?g:a;},[]);
  for(var j=best.length-2;best.length>10&&j>0;j--)if(vias[best[j]])best.splice(j,1);
  if(best.length>10){var keep=[best[0]],n=best.length-1;for(var k=1;k<9;k++)keep.push(best[Math.round(k*n/9)]);keep.push(best[n]);best=keep;}
  return best.map(LL);
}

function isFar(){return !!(FIT&&FIT.far&&mapFocus());}
function fitLbl(){
  var d=state.view==="day",f=isFar();
  $("fitLabel").textContent=en()?(f?"Back to card":d?"Whole day":"Whole route"):(f?"回到本段":d?"全天":"全程");
}
function fitView(){
  if(state.view!=="all"&&state.view!=="day")return;
  hideHikeMap();caption();redrawMap();
  var D=day();
  if(embed){
    if(state.view!=="day"){var l=legOf(state.date)||T.legs[0]||{},c=T.countries[l.c]||{};embedArea(c.en||T.titleEn||T.title||"",c.zoom||5);return;}
    if(!D){var lw=wxPlace(state.date);if(lw)embedPlace(N[lw],7);return;}
    var r=embedDayRoute(D);if(r.length>1)embedRoute(r);else embedPlace(LL(D.stay||D.wx||(D.segs[0]||{}).place),10);
    return;
  }
  if(state.view!=="day"){fitPts(allPts());return;}
  if(!D){var p=wxPlace(state.date);fitPts(p?[N[p]]:allPts(),7);return;}
  fitPts(dayPts(D),13);
}

function stopOnRoute(s){
  var D=day();if(!D||s.t!=="stop"||!s.place)return null;
  var r=embedDayRoute(D),at=LL(s.place),i=-1;
  r.forEach(function(p,k){if(i<0&&p[0]===at[0]&&p[1]===at[1])i=k;});
  return r.length>1&&i>=0?{route:r,i:i,at:at}:null;
}
function optRoute(o){
  var D=day(),m=(o["in"]||{}).mode||"drive",at=o.after&&N[o.after];
  if(!D||!o.place||!N[o.place]||!ROADS[m]||!at)return null;
  var r=m==="walk"?[]:embedDayRoute(D),i=-1;
  r.forEach(function(p,k){if(i<0&&p[0]===at[0]&&p[1]===at[1])i=k;});
  return {pts:(i>=0?r.slice(0,i+1):[at]).concat([N[o.place]]).slice(-10),walk:m==="walk"};
}
function putOptMark(o){
  if(!o||!o.place||!N[o.place])return;
  var el=document.createElement("div");el.className="mk sel";
  el.style.setProperty("--k",KCOL[o.kind]||"#1f5678");
  var b=document.createElement("span");b.className="mk-badge";b.textContent="+";
  var nm=document.createElement("span");nm.className="mk-name";nm.textContent=plain(o.name||"[["+o.place+"]]");
  el.append(b,nm);
  if(lMap&&window.L){var w=document.createElement("div");w.appendChild(el);
    optMark=window.L.marker(N[o.place],{icon:window.L.divIcon({className:"l-mk",html:w,iconSize:[0,0],iconAnchor:[0,0]}),zIndexOffset:1000,interactive:false}).addTo(lMap);}
  else if(map&&Marker){optMark=new Marker({map:map,position:{lat:N[o.place][0],lng:N[o.place][1]},content:el,zIndex:1000});}
}
function frameOpt(o){
  var r=optRoute(o);if(!r)frameGroup([o.place]);
  else{hideHikeMap();if(embed)embedRoute(r.pts,r.walk);else if(map||lMap)fitPts(r.pts,14);}
  putOptMark(o);
  var m=o["in"]||{};setCaption(U("可选")+" · "+plain(o.name||"[["+o.place+"]]"),m.mins&&m.mode?mode(m.mode)+" "+hmS(m.mins):"",o.place&&N[o.place]?gPlace(o.place):"");
}
function frameOptHike(o){
  showHikeMap(o.pts,o.place&&N[o.place],16);
  putOptMark(o);
  var m=o["in"]||{};setCaption(U("可选")+" · "+plain(o.name||"[["+o.place+"]]"),m.mins&&m.mode?mode(m.mode)+" "+hmS(m.mins):"",o.place&&N[o.place]?gPlace(o.place):"");
}
function frame(s){
  if(s&&s.t==="stop"&&(s.kind==="hike"||(s.pts&&s.pts.length>1))){caption();showHikeMap(s.pts,LL(s.place),s.zoom||16);return;}
  hideHikeMap();
  var on=stopOnRoute(s);caption();
  if(embed){
    if(on&&on.i>0){embedRoute(on.route.slice(0,on.i+1));return;}
    if(s.t==="move"){var ids=s.path.filter(function(x){return typeof x==="string";});if(s.mode==="drive"&&ids.length>1)embedRoute(ids.map(LL));else embedPlace(LL(ids[ids.length-1]),s.mode==="flight"?6:9);}
    else embedPlace(LL(s.place),s.zoom||14);
    return;
  }
  if(!map&&!lMap)return;
  redrawMap();
  var fp=focusPts(mapFocus());
  if(fp.length>1)fitPts(fp,16);
  else if(s.pts&&s.pts.length>1)fitPts(s.pts,s.t==="move"?13:15);else fitPts([LL(s.place)],s.zoom||14);
}

var tLoadP=null,gHikeLines=[],lHikeLines=[],optMark=null;
function hideHikeMap(){
  gHikeLines.forEach(function(l){l.setMap(null);});gHikeLines=[];
  lHikeLines.forEach(function(l){l.remove();});lHikeLines=[];
  if(optMark){if(optMark.remove)optMark.remove();else optMark.map=null;optMark=null;}
}
function ensureLeaflet(){
  if(window.L)return Promise.resolve(window.L);
  if(tLoadP)return tLoadP;
  tLoadP=new Promise(function(ok,err){
    var css=document.createElement("link");css.rel="stylesheet";css.href="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.css";document.head.appendChild(css);
    var js=document.createElement("script");js.src="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.js";
    js.onload=function(){ok(window.L);};
    js.onerror=function(){
      var js2=document.createElement("script");js2.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      js2.onload=function(){ok(window.L);};js2.onerror=err;document.head.appendChild(js2);
    };
    document.head.appendChild(js);
  });
  return tLoadP;
}
function showHikeMap(pts,center,zoom){
  hideHikeMap();
  if(embed){embedPlace(center||(pts&&pts[0]),zoom||14);return;}
  if(pts&&pts.length>1){
    if(lMap&&window.L){
      lHikeLines.push(window.L.polyline(pts,{color:"#ffffff",weight:6.5,opacity:.92,interactive:false,lineCap:"round",lineJoin:"round"}).addTo(lMap));
      lHikeLines.push(window.L.polyline(pts,{color:"#16a34a",weight:3.5,opacity:1,dashArray:"2,7",interactive:false,lineCap:"round",lineJoin:"round"}).addTo(lMap));
    }else if(map){
      gHikeLines.push(new G.Polyline({map:map,path:pts.map(function(p){return {lat:p[0],lng:p[1]};}),strokeColor:"#ffffff",strokeOpacity:.92,strokeWeight:6,clickable:false,zIndex:900}));
    }
    fitPts(pts,zoom||16);
  }else if(center)fitPts([center],zoom||15);
}

/* With a card open: out to the whole day with its route still lit, then back to it. */
$("fitBtn").addEventListener("click",function(){
  var D=day(),F=mapFocus();
  if(lMap&&F){
    if(isFar()){if(state.sel!=null)frame(D.segs[state.sel]);else fitGroup(FOCUS_GRP);}
    else{fitPts(dayPts(D),16,true);$("mapDirBtn").href=dayUrl(D.date);}
    return;
  }
  if(state.view==="day"&&state.sel!=null){state.sel=null;paintOpen();markSel();}
  fitView();
});

var drawnFor=null,FOCUS_GRP=null;
/* What the map lights up in the day view: the whole day, or the opened event over a faint rest of the
   day. A move shows its own line and the stops at its ends; a stop shows the move that gets you there and where that move starts; an open
   walking route shows its walks and stops. */
function mapFocus(){
  var D=state.view==="day"?day():null;if(!D)return null;
  if(state.sel!=null&&D.segs[state.sel])return focusOf(D,state.sel);
  if(FOCUS_GRP&&FOCUS_GRP.date===state.date)return {key:"g"+FOCUS_GRP.run[0].i,segs:FOCUS_GRP.run};
  return null;
}
/* The stop a move leaves from: the day's latest stop at that place. Usually the item just before, but a walk can
   lead back there first (a city loop back to the car). */
function fromStop(D,mi){
  var p=D.segs[mi].path||[];
  for(var j=mi-1;j>=0;j--){var q=D.segs[j];if(q.t==="stop"&&q.place===p[0])return q;}
  return null;
}
/* How you get to stop i: {segs, hops, from}. Usually the move before it and the stop that starts from. With no move
   (it follows free time or another stop, or the ride ends a short walk away) a hop, a line, joins it to the place
   before. from: where you set out, when that isn't one of the day's stops: {place, tag: its letter, bed}. */
var HOP_MIN=0.03,HOP_MAX=3;
function arrival(D,i){
  var s=D.segs[i],at=LL(s.place),j=i,segs=[],hops=[],from=null;
  function hop(pts){
    var d=km(pts[0],at);if(d<HOP_MIN||d>HOP_MAX)return false;
    hops.push(pts);return true;
  }
  function letter(w,id){var n=(w.picks||[]).filter(function(q){return N[q.place];}).map(function(q){return q.place;}).indexOf(id);return n<0?"":pickTag(n+1);}
  var pd=T.days[T.days.indexOf(D)-1],bed=(lastBed(D)||{}).place||(pd&&pd.stay);
  if(!at)return {segs:segs,hops:hops,from:from};
  /* lunch where you already are: how you got to that place */
  while(j&&D.segs[j-1].t==="stop"&&D.segs[j-1].place===s.place)j--;
  var pv=D.segs[j-1],ib=inboundMove(D,j);
  if(ib){
    var o=ib.date===D.date?fromStop(D,j-1):null,p=ib.seg.path||[];
    if(o)segs.push(o);
    else if(ib.date===D.date&&ib.seg.mode!=="flight"&&typeof p[0]==="string"&&N[p[0]]){
      var w=D.segs[j-2];
      from={place:p[0],tag:w&&w.t==="wander"?letter(w,p[0]):"",bed:p[0]===bed};
    }
    segs.push(ib.seg);
    if(p.length)hop([LL(p[p.length-1]),at]);
  }else if(pv&&pv.t==="stop"){
    if(hop([LL(pv.place),at]))segs.push(pv);
  }else if(pv&&pv.t==="wander"){
    var st=wanderRoute(D,pv).stops.filter(function(x){return x.place!==s.place&&km(N[x.place],at)>=HOP_MIN;}),last=st[st.length-1];
    if(last){
      var same=D.segs.slice(0,j).filter(function(x){return x.t==="stop"&&x.place===last.place;}).pop();
      if(hop(tailFrom(loopLine(D,pv),N[last.place],at))){if(same)segs.push(same);else from={place:last.place,tag:letter(pv,last.place),bed:last.place===bed};}
    }
  }else if(!pv){
    if(bed&&N[bed]&&bed!==s.place&&hop([N[bed],at]))from={place:bed,tag:"",bed:true};
  }
  return {segs:segs,hops:hops,from:from};
}
/* The end of a walked line, from where it last passes a place. */
function tailFrom(g,from,to){
  var best=Infinity,k=0;
  g.forEach(function(q){best=Math.min(best,km(q,from));});
  g.forEach(function(q,n){if(n<g.length-1&&km(q,from)<=best+.02)k=n;});
  return g.length>1&&best<=LOOP_END?[from].concat(g.slice(k),[to]):[from,to];
}
function focusOf(D,i){
  var s=D.segs[i],out=[s];
  if(s.t==="move"){
    var pv=fromStop(D,i),nx=D.segs[i+1],p=s.path||[];
    if(pv)out.unshift(pv);
    if(nx&&nx.t==="stop"&&nx.place===p[p.length-1])out.push(nx);
  }else{
    var a=arrival(D,i);
    return {key:"s"+i,segs:a.segs.concat(out),hops:a.hops,from:a.from};
  }
  return {key:"s"+i,segs:out};
}
function focusPts(F){
  var a=[];if(!F)return a;
  F.segs.forEach(function(s){
    if(s.t==="move"){if(s.mode==="flight"&&s.pts&&s.pts.length>1)a.push(s.pts[0],s.pts[s.pts.length-1]);else if(s.pts)a=a.concat(s.pts);}
    else if(s.t==="wander")a=a.concat(loopLine(day(),s));
    else if(s.pts&&s.pts.length>1)a=a.concat(s.pts);
    else if(s.place)a.push(LL(s.place));
  });
  (F.hops||[]).forEach(function(x){a=a.concat(x);});
  return a;
}
function mapKey(){var F=mapFocus();return (state.view==="day"?state.date:"all")+NM+(F?"|"+F.key:"");}
function gc(a,b,n){
  var r=Math.PI/180,la1=a[0]*r,lo1=a[1]*r,la2=b[0]*r,lo2=b[1]*r,out=[];
  var d=2*Math.asin(Math.sqrt(Math.pow(Math.sin((la2-la1)/2),2)+Math.cos(la1)*Math.cos(la2)*Math.pow(Math.sin((lo2-lo1)/2),2)));if(!d)return [a,b];
  for(var i=0;i<=n;i++){var f=i/n,A=Math.sin((1-f)*d)/Math.sin(d),B=Math.sin(f*d)/Math.sin(d);
    var x=A*Math.cos(la1)*Math.cos(lo1)+B*Math.cos(la2)*Math.cos(lo2),y=A*Math.cos(la1)*Math.sin(lo1)+B*Math.cos(la2)*Math.sin(lo2),z=A*Math.sin(la1)+B*Math.sin(la2);
    out.push([Math.atan2(z,Math.sqrt(x*x+y*y))/r,Math.atan2(y,x)/r]);}
  return out;
}
function bindTip(pl,tp){if(tp&&pl&&pl.bindTooltip)pl.bindTooltip(tp,{sticky:true,className:"rt-tip",direction:"top",offset:[0,-8]});return pl;}
var OPEN_WALK="#ea6a0a";
/* A walk: green on the whole day; the opened one is bold orange, like any opened route. */
function walkLine(pts,open){
  var Lf=window.L;
  Lf.polyline(pts,{color:"#ffffff",weight:open?8:5,opacity:open?.95:.85,interactive:false,lineCap:"round",lineJoin:"round"}).addTo(lLayer);
  return Lf.polyline(pts,{color:open?OPEN_WALK:"#16a34a",weight:open?4.6:3,opacity:1,dashArray:open?"1,8":"2,6",lineCap:"round",lineJoin:"round"}).addTo(lLayer);
}
function moveLine(s,col,strong,casingW,pick,tp,open){
  var pts=s.mode==="flight"?gc(s.pts[0],s.pts[s.pts.length-1],48):s.pts;
  var walk=s.mode==="walk"||s.mode==="bike";
  if(lMap){
    var Lf=window.L;
    if(walk){
      var lw=walkLine(pts,open);
      if(pick)lw.on("click",pick);return;
    }
    if(s.mode==="flight"||s.mode==="ferry"){
      if(strong&&s.mode==="ferry")Lf.polyline(pts,{color:"rgba(255,255,255,0.7)",weight:4.2,opacity:.75,interactive:false,lineCap:"round"}).addTo(lLayer);
      var lf=bindTip(Lf.polyline(pts,{color:col,weight:strong?2.5:1.5,opacity:strong?.92:.42,dashArray:s.mode==="flight"?"6,7":"4,6",lineCap:"round"}).addTo(lLayer),tp);
      if(pick)lf.on("click",pick);return;
    }
    if(strong&&casingW){
      Lf.polyline(pts,{color:"#ffffff",weight:casingW,opacity:.9,interactive:false,lineCap:"round",lineJoin:"round"}).addTo(lLayer);
    }
    var lr=bindTip(Lf.polyline(pts,{color:col,weight:strong?3.4:1.8,opacity:strong?1:.4,interactive:!!pick,lineCap:"round",lineJoin:"round"}).addTo(lLayer),tp);
    if(pick)lr.on("click",pick);
  }
}

/* A line of the day outside the opened card: small faint dots (styles.css, the far panes) in ice blue, which neither
   the card's orange nor Google's roads use, with a wide unseen line over it that's easy to hover and tap. */
function farLine(pts,tip,pick){
  var Lf=window.L;
  function add(o){return Lf.polyline(pts,Object.assign({pane:"far",interactive:false,lineCap:"round",lineJoin:"round"},o)).addTo(lLayer);}
  add({color:"#0e1822",weight:4.2,opacity:.6,dashArray:"0.1,7"});
  add({color:"#6fd6ff",weight:2.6,dashArray:"0.1,7"});
  bindTip(add({color:"#000000",weight:16,opacity:0,interactive:true}),tip).on("click",pick);
}
/* A walk beside a hike is part of that hike's own line. */
function inHike(X,si){
  function trail(s){return s&&s.t==="stop"&&s.pts&&s.pts.length>1;}
  return X.segs[si].mode==="walk"&&(trail(X.segs[si-1])||trail(X.segs[si+1]));
}
function drawFar(D,F){
  D.segs.forEach(function(s,si){
    if(F.segs.indexOf(s)>=0)return;
    if(s.t==="wander"){
      var lp=loopLine(D,s);
      if(lp.length>1)farLine(lp,esc(plain(s.name)),function(){openWander(s);});
      return;
    }
    if(!s.pts||s.pts.length<2||(s.t==="move"&&inHike(D,si)))return;
    farLine(s.mode==="flight"?gc(s.pts[0],s.pts[s.pts.length-1],48):s.pts,
      esc(s.t==="move"?moveLabel(s,true):plain(s.name||"[["+s.place+"]]")),function(){select(s.i);});
  });
}

function redrawMap(){
  if(!map&&!lMap)return;
  var key=mapKey();if(drawnFor===key)return;drawnFor=key;
  if(lMap){lLayer.clearLayers();markers=[];you=null;}
  else{lines.forEach(function(l){l.setMap(null);});lines=[];markers.forEach(function(m){m.map=null;});markers=[];}

  var D=state.view==="day"?day():null,F=D?mapFocus():null;
  function ofDay(s){return D&&D.segs[s.i]===s;}
  $("map").classList.toggle("focused",!!F);
  if(F&&lMap)drawFar(D,F);
  if(F)F.segs.forEach(function(s){
    if(s.t==="move"&&s.pts&&s.pts.length>1)moveLine(s,"#f59e0b",true,6.5,ofDay(s)?function(){select(s.i);}:null,"",true);
    else if(s.t==="stop"&&s.pts&&s.pts.length>1&&lMap){
      window.L.polyline(s.pts,{color:"#ffffff",weight:5.8,opacity:.88,interactive:false,lineCap:"round",lineJoin:"round"}).addTo(lLayer);
      window.L.polyline(s.pts,{color:"#16a34a",weight:3.5,opacity:1,dashArray:"2,7",lineCap:"round",lineJoin:"round"}).addTo(lLayer).on("click",function(){select(s.i);});
    }
  });
  if(F&&lMap)(F.hops||[]).forEach(function(x){walkLine(x,true);});
  if(!F)T.days.forEach(function(X){
    var mine=D===X;
    var cCol=(T.countries[X.c]||{}).color||"#2F6C8F";
    var col=!D?cCol:(mine?"#f59e0b":"rgba(255,255,255,0.42)");
    var casingW=!D?5.2:(mine?6.5:0);
    var tp=!D?mdPad(X.date)+" · "+plain(X.short||X.title):"";
    X.segs.forEach(function(s,si){
      if(s.t!=="move"||!s.pts||s.pts.length<2)return;
      if(s.mode==="walk"||s.mode==="bike"){
        if(!mine)return;
        if(inHike(X,si))return;
      }
      moveLine(s,col,mine||!D,casingW,mine?function(){select(s.i);}:function(){setView("day",X.date);},tp);
    });
    if(mine)X.segs.forEach(function(s){
      if(s.t==="stop"&&s.pts&&s.pts.length>1&&lMap){
        window.L.polyline(s.pts,{color:"#ffffff",weight:5.8,opacity:.88,interactive:false,lineCap:"round",lineJoin:"round"}).addTo(lLayer);
        window.L.polyline(s.pts,{color:"#16a34a",weight:3.5,opacity:1,dashArray:"2,7",lineCap:"round",lineJoin:"round"}).addTo(lLayer).on("click",function(){select(s.i);});
      }
    });
  });

  if(D&&!F)D.segs.forEach(function(s){if(s.t==="wander")drawLoop(s,false);});
  if(D){
    var groups={},inF={};
    if(F)F.segs.forEach(function(s){if(s.t==="stop"&&ofDay(s))inF[s.place]=1;});
    if(F&&F.from)inF[F.from.place]=1;
    D.segs.forEach(function(s){
      if(s.t!=="stop"||(F&&(inF[s.place]?F.segs.indexOf(s)<0:!lMap)))return;
      (groups[s.place]=groups[s.place]||[]).push(s);
    });
    Object.keys(groups).forEach(function(pl){
      var stops=groups[pl];
      /* a place you also sleep at is marked, named and coloured as the stay */
      var bed=stops.filter(function(s){return s.kind==="stay";})[0],lead=bed||stops[0];
      var mCol=KCOL[lead.kind]||colorOf(D.date);
      addMarker(N[pl],stops.map(function(s){return s.num;}).join("·"),plain(lead.name||"[["+pl+"]]"),mCol,function(){
        var cur=state.sel!=null?D.segs[state.sel]:null,idx=stops.indexOf(cur),next=stops[(idx+1)%stops.length];
        select(next.i);var li=wide.matches&&document.querySelector('#rows li[data-i="'+next.i+'"]');if(li)li.scrollIntoView({block:"nearest",behavior:"smooth"});
      },F&&!inF[pl]?"far":bed?"statue":"wp").stops=stops;
    });
  }
  if(F&&F.from){
    var fr=F.from,fm=addMarker(N[fr.place],fr.tag,plain("[["+fr.place+"]]"),PICK_COL,function(){},fr.bed?"statue":"wp");
    if(!fr.tag)fm.el.querySelector(".mk-badge").remove();
  }
  if(D&&F)F.segs.forEach(function(s){if(s.t==="wander"&&ofDay(s)){drawLoop(s,true);pickMarkers(s);}});
  if(D)gpsMarker();
  if(you&&!lMap){you.map=null;you=null;}
  if(D&&liveDate()===state.date){
    var curNow=nowSeg();
    if(curNow){
      var tn=nowIn(tzOf(state.date)).mins,a0=mins(curNow.start),b0=mins(curNow.end||curNow.start);
      var pos=curNow.t!=="wander"&&curNow.pts&&curNow.pts.length>1?along(curNow.pts,b0>a0?(tn-a0)/(b0-a0):1):LL(curNow.place);
      if(pos){
        var yel=document.createElement("div");yel.className="you";yel.innerHTML='<span class="you-tag">'+esc(U("现在"))+'</span>';
        if(lMap){var yw=document.createElement("div");yw.appendChild(yel);you=window.L.marker(pos,{icon:window.L.divIcon({className:"l-mk",html:yw,iconSize:[0,0],iconAnchor:[0,0]}),zIndexOffset:1000,interactive:false}).addTo(lLayer);}
        else if(map&&Marker)you=new Marker({map:map,position:{lat:pos[0],lng:pos[1]},content:yel,zIndex:1000});
      }
    }
  }
  markSel();
}

/* Day-map pins drawn after Genshin's own map marks: a stop is a Teleport Waypoint, the night's stay a Statue of
   The Seven. Both stand on their tip at the place; the stop number rides on the pin's lower right in the kind's colour. */
var PIN_SVG={
  wp:'<svg class="mk-pin" viewBox="6 1.5 64 87" aria-hidden="true">'+
    '<path d="M38.1 9.1 C47.51 13.93 62.07 24.47 62.07 37.25 C62.07 40.06 62.07 41.36 59.17 46.73 L38.1 78.1 L17.03 46.73 C14.13 41.36 14.13 40.06 14.13 37.25 C14.13 24.47 28.69 13.93 38.1 9.1 Z" fill="#f7f7f7"/>'+
    '<path d="M37.1 3.12 Q38.1 2.64 39.1 3.12 C48.4 7.56 67.16 21.79 67.16 37.25 C67.16 40.84 66.81 43.18 62.84 49.17 L62.84 49.17 L38.1 86.51 L13.36 49.17 C9.39 43.18 9.05 40.84 9.05 37.25 C9.05 21.79 27.8 7.56 37.1 3.12 Z M38.1 9.1 C47.51 13.93 62.07 24.47 62.07 37.25 C62.07 40.06 62.07 41.36 59.17 46.73 L38.1 78.1 L17.03 46.73 C14.13 41.36 14.13 40.06 14.13 37.25 C14.13 24.47 28.69 13.93 38.1 9.1 Z" fill="#3b3b3b" fill-rule="evenodd"/>'+
    '<path d="M38.25 16.3 C39.75 16.3 55.9 27.5 56.25 37.6 Q56.25 38 55.85 38 H20.65 Q20.25 38 20.25 37.6 C20.6 27.5 36.75 16.3 38.25 16.3 Z" fill="#5f5e58"/><path d="M37.55 24.6 L48.1 37.6 L37.55 50.62 L27 37.6 Z" fill="#3594d4"/>'+
    '<path d="M27 37.6L37.55 24.6L48.1 37.6H44.3L37.55 29.3L30.8 37.6Z" fill="#1ee6f2"/></svg>',
  statue:'<svg class="mk-pin" viewBox="58 20 198 270" aria-hidden="true">'+
    '<path d="M157 36L181 60A85 85 0 0 1 213 200H234L157 276L80 200H101A85 85 0 0 1 133 60Z" fill="#f7f7f7" stroke="#3b3b3b" stroke-width="26" stroke-linejoin="round" paint-order="stroke"/>'+
    '<circle cx="157" cy="138" r="61" fill="#98ebf5" stroke="#1f80dc" stroke-width="13"/><circle cx="128" cy="112" r="10" fill="#fff"/>'+
    '<path d="M157 188L179 221L157 254L135 221Z" fill="#2c2c2e"/></svg>'
};
function addMarker(ll,badgeTxt,nameTxt,col,onClick,pin){
  var far=pin==="far",el=document.createElement("div");
  if(far){pin=null;col="#1f6a8c";}
  el.className="mk"+(far?" mk-far":pin?" mk-gi mk-"+pin:"");
  el.style.setProperty("--k",col||"#1f5678");
  if(pin)el.insertAdjacentHTML("beforeend",PIN_SVG[pin]);
  var badge=document.createElement("span");badge.className="mk-badge";badge.textContent=badgeTxt;
  var name=document.createElement("span");name.className="mk-name";name.textContent=nameTxt;
  el.append(badge,name);
  if(lMap){
    var w=document.createElement("div");w.appendChild(el);
    var lm=window.L.marker(ll,{pane:far?"farMarks":"markerPane",icon:window.L.divIcon({className:"l-mk",html:w,iconSize:[0,0],iconAnchor:[0,0]}),title:nameTxt}).addTo(lLayer);
    lm.el=el;lm.nameEl=name;el.addEventListener("click",function(e){e.stopPropagation();onClick(lm);});markers.push(lm);return lm;
  }
  var m=new Marker({map:map,position:{lat:ll[0],lng:ll[1]},content:el,title:nameTxt,gmpClickable:true});
  m.el=el;m.nameEl=name;m.addEventListener("gmp-click",function(){onClick(m);});markers.push(m);return m;
}
function markSel(){
  if((map||lMap)&&drawnFor!==mapKey()){redrawMap();return;}
  var D=day(),sel=state.view==="day"&&D&&state.sel!=null&&D.segs[state.sel];
  markers.forEach(function(m){
    var on=!!(sel&&m.stops&&m.stops.indexOf(sel)>=0);
    m.el.classList.toggle("sel",on);
    if(on)m.nameEl.textContent=plain(sel.name||"[["+sel.place+"]]");
    if(m.setZIndexOffset)m.setZIndexOffset(on?999:0);else m.zIndex=on?999:null;
  });
}

/* ---------- Static UI, Language & Currency Switchers ---------- */
function applyStatic(){
  document.querySelectorAll("[data-i18n]").forEach(function(el){el.textContent=U(el.dataset.i18n);});
  ["placeholder","title","aria-label"].forEach(function(at){
    document.querySelectorAll("[data-i18n-"+at+"]").forEach(function(el){el.setAttribute(at,U(el.getAttribute("data-i18n-"+at)));});
  });
  document.querySelectorAll(".nav-tab").forEach(function(t){var l=t.querySelector(".lbl");if(l)t.title=l.textContent;});
}
function applyNames(){
  document.querySelectorAll(".names button").forEach(function(b){b.setAttribute("aria-checked",b.dataset.nm===NM);});
}
document.querySelectorAll(".names button").forEach(function(b){
  b.addEventListener("click",function(){
    if(NM===b.dataset.nm)return;
    var nm=b.dataset.nm;
    langMorph(function(){NM=nm;store("nt-names",NM);applyNames();applyTheme();rerender(true);});
    ensureEn();
  });
});
/* Switching language changes every label's width at once: cross-fade the old page into the new one instead of a
   jump (View Transitions; a short fade of the content where they're missing; nothing for reduced motion). */
function langMorph(fn){
  var root=document.documentElement;
  if(prefersStill()||document.hidden){fn();return;}
  if(!document.startViewTransition){
    fn();var c=document.querySelector(".content");
    if(c){c.classList.remove("lang-fade");void c.offsetWidth;c.classList.add("lang-fade");}
    return;
  }
  root.classList.add("vt-lang");
  var t=document.startViewTransition(fn),done=function(){root.classList.remove("vt-lang");};
  t.ready.catch(function(){});t.finished.then(done,done);
}

function rerender(lang){
  applyStatic();
  if(CFG.mode==="gate"||!T){if(CFG.mode==="gate")showTripGate();return;}
  var sel=state.sel;
  renderCur();renderHeader();renderAll();renderStrip();markStrip();renderGuide();renderPhotos();renderPrep();renderMoney();
  fitLbl();
  if(state.view==="day"){renderDay();if(sel!=null&&day()){state.sel=sel;paintOpen();}}
  if(lang){redrawMap();caption();if(isFar())$("mapDirBtn").href=dayUrl(state.date);document.dispatchEvent(new CustomEvent("trip:lang"));}
}

var CUR_NAMES={CAD:["加元","Canadian dollar"],CNY:["人民币","Chinese yuan"],USD:["美元","US dollar"],EUR:["欧元","Euro"],
  GBP:["英镑","British pound"],JPY:["日元","Japanese yen"],AUD:["澳元","Australian dollar"],NZD:["新西兰元","New Zealand dollar"],
  CHF:["瑞士法郎","Swiss franc"],HKD:["港币","Hong Kong dollar"],SGD:["新加坡元","Singapore dollar"],KRW:["韩元","Korean won"],TWD:["新台币","New Taiwan dollar"]};
/* The currencies the group thinks in (the plan's "currencies"), then US dollars and euros:
   the choices for showing prices converted, and for settling the shared ledger. */
function homeCurrencies(){
  var out=[];
  ((T&&T.currencies)||[]).concat(["USD","EUR"]).forEach(function(c){if(/^[A-Z]{3}$/.test(c)&&out.indexOf(c)<0)out.push(c);});
  return out;
}
function curChoices(){
  return [["local","LOC","当地货币","Local currency"]].concat(homeCurrencies().map(function(c){var n=CUR_NAMES[c]||[c,c];return [c,(CSYM[c]||c+" ").trim(),n[0],n[1]];}));
}
function renderCur(){
  $("curLabel").textContent=CUR==="local"?"":CUR;
  $("curBtn").title=U("价格换算")+" · "+(CUR==="local"?U("当地货币"):CUR);
  var tcs=tripCurrencies();
  var localBadge=tcs.length===1?tcs[0]:"LOC";
  var h=curChoices().map(function(c){
    var code=c[0],badge=code==="local"?localBadge:c[1];
    var refCur=tcs.filter(function(k){return k!==code&&FX&&FX[k];})[0];
    var sub="";
    if(code==="local")sub=U("按原价显示，不换算");
    else if(refCur&&FX&&FX[code]&&FX[refCur]){
      var r=FX[refCur]/FX[code];
      sub="1 "+c[1]+" ≈ "+r.toFixed(r>=20?0:r>=2?2:3)+" "+refCur;
    }
    var on=code===CUR;
    return '<button type="button" class="cur-opt" role="option" data-cur="'+code+'" aria-selected="'+on+'">'+
      '<span class="cur-badge">'+esc(badge)+'</span>'+
      '<span class="cur-txt"><b>'+esc(en()?c[3]:c[2])+(code!=="local"?'<small>'+code+'</small>':'')+'</b><small>'+esc(sub)+'</small></span>'+
      '<svg class="cur-check" viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg></button>';
  }).join("");
  var when=FXAT?new Date(FXAT):null;
  h+='<div class="cur-foot">'+esc(when?U("汇率约数 · {d}",{d:when.getFullYear()+"-"+pad2(when.getMonth()+1)+"-"+pad2(when.getDate())}):U("汇率为约数"))+'</div>';
  $("curMenu").innerHTML=h;
}
function curOpen(on){
  var m=$("curMenu"),b=$("curBtn");if(on===!m.hidden)return;
  if(on&&typeof accOpen==="function")accOpen(false);
  b.setAttribute("aria-expanded",on);$("curBox").classList.toggle("open",on);
  m.hidden=!on;
  if(on){var sel=m.querySelector('[aria-selected="true"]');(sel||m).focus({preventScroll:true});}
}
$("curBtn").addEventListener("click",function(){curOpen($("curMenu").hidden);});
$("curMenu").addEventListener("click",function(e){var o=e.target.closest(".cur-opt");if(o){if(o.dataset.cur!==CUR){CUR=o.dataset.cur;store("nt-cur",CUR);rerender(false);}renderCur();curOpen(false);$("curBtn").focus();}});
document.addEventListener("pointerdown",function(e){if(!$("curBox").contains(e.target))curOpen(false);});
document.addEventListener("keydown",function(e){if(e.key==="Escape"&&!$("curMenu").hidden)curOpen(false);});

/* ---------- View 5: Shared Expense Ledger ---------- */
var MCAT=[
  ["food","餐饮","Dining","#c46816"],
  ["groceries","超市","Groceries","#2b7a52"],
  ["fuel","油费","Fuel","#1f5678"],
  ["transport","交通","Transit","#2492b8"],
  ["stay","住宿","Lodging","#6f4e96"],
  ["tickets","门票","Tickets","#b83b4a"],
  ["other","其他","Other","#647684"]
];
function ledgerCurrencies(){
  var out=[],seen={};
  tripCurrencies().concat([settleCur()],homeCurrencies()).forEach(function(c){
    if(c&&!seen[c]){seen[c]=1;out.push(c);}
  });
  return out;
}
var MNY=store("nt-money")||{people:[],items:[]},OUT=store("nt-money-out")||[],mState={status:"",err:""},mTimer=null,flushing=null,inFlight=null,formKey=null;
/* OUT: changes waiting to be sent, each `by` the account that made it, so another login on this device never sends or
   sees them. `fail`: why the server refused one; it stays listed for its author to delete, and is tried again next load. */
OUT.forEach(function(o){delete o.fail;});
function myOut(){var u=(sessionUser()||{}).id;return OUT.filter(function(o){return !o.by||o.by===u;});}
function outDone(o){var i=OUT.indexOf(o);if(i>=0)OUT.splice(i,1);store("nt-money-out",OUT);}
function settleCur(){return CUR==="local"?homeCurrencies()[0]:CUR;}
function fxTo(v,from,to){return FX&&FX[from]&&FX[to]?v/FX[from]*FX[to]:null;}
function fmtC(v,code,typed){
  var dec=ZERO_DEC[code]?0:typed?(Math.round(v*100)%100?2:0):Math.abs(v)<1000?2:0;
  var t=(Math.round(v*Math.pow(10,dec))/Math.pow(10,dec)).toLocaleString("en-US",{minimumFractionDigits:dec,maximumFractionDigits:dec});
  return MSYM[code]?MSYM[code]+t:t+" "+code;
}
function mcat(k){return MCAT.filter(function(c){return c[0]===k;})[0]||MCAT[MCAT.length-1];}
function mDay(){return liveDate()||homeToday();}
function mItems(){
  var del={},have={},out=myOut();out.forEach(function(o){if(o.op==="del")del[o.id]=1;});
  var list=MNY.items.filter(function(x){have[x.id]=1;return !del[x.id];});
  out.forEach(function(o){if(o.op==="add"&&!have[o.item.id]&&!del[o.item.id])list.push(Object.assign({pending:true,fail:o.fail},o.item));});
  return list;
}
function balances(items){
  var sc=settleCur(),ppl={},total=0,byCat={};
  MNY.people.forEach(function(p){ppl[p]={paid:0,share:0};});
  items.forEach(function(x){
    var v=fxTo(x.amount,x.currency,sc);if(v==null)return;
    total+=v;byCat[x.cat]=(byCat[x.cat]||0)+v;
    (ppl[x.paidBy]=ppl[x.paidBy]||{paid:0,share:0}).paid+=v;
    x.split.forEach(function(p){(ppl[p]=ppl[p]||{paid:0,share:0}).share+=v/x.split.length;});
  });
  return {total:total,byCat:byCat,people:ppl};
}
function settleUp(ppl){
  var cr=[],dr=[],out=[],i=0,j=0;
  Object.keys(ppl).forEach(function(p){var n=ppl[p].paid-ppl[p].share;if(n>.01)cr.push([p,n]);else if(n<-.01)dr.push([p,-n]);});
  cr.sort(function(a,b){return b[1]-a[1];});dr.sort(function(a,b){return b[1]-a[1];});
  while(i<dr.length&&j<cr.length){var v=Math.min(dr[i][1],cr[j][1]);if(v>=.5)out.push([dr[i][0],cr[j][0],v]);dr[i][1]-=v;cr[j][1]-=v;if(dr[i][1]<.01)i++;if(cr[j][1]<.01)j++;}
  return out;
}

function mApi(path,opts){
  opts=opts||{};var h=authHeaders();if(opts.body)h["Content-Type"]="application/json";
  return fetch(planApi()+path,{method:opts.body||opts.post?"POST":"GET",headers:h,body:opts.body?JSON.stringify(opts.body):undefined}).then(function(r){
    return r.json().catch(function(){return {};}).then(function(j){
      if(r.ok)return j;
      if(r.status===401){setSession(null);applyAccessUI();}
      var e=new Error(j.detail||String(r.status));e.code=r.status;throw e;
    });
  });
}
function gotLedger(j){MNY={people:j.people||[],items:j.items||[],linked:j.linked||[],pictures:j.pictures||{}};store("nt-money",MNY);}
function offlineLedger(e){mState.status=e&&e.code===401?"signin":"off";}

function loadMoney(){
  clearInterval(mTimer);
  mTimer=setInterval(function(){if(state.view==="money"&&document.visibilityState==="visible"&&backendAvailable())loadMoney();},60000);
  if(!hasCreds()){mState.status="signin";renderMoney();return;}
  if(!backendAvailable()){mState.status="off";renderMoney();return;}
  if(mState.status!=="ok")mState.status="loading";renderMoney();
  mApi("/api/expenses").then(function(j){gotLedger(j);mState.status="ok";return flush();}).catch(offlineLedger).then(renderMoney);
}
function flush(){
  if(flushing||!backendAvailable())return flushing||Promise.resolve();
  flushing=(function step(){
    var o=inFlight=myOut().filter(function(x){return !x.fail;})[0]||null;
    if(!o)return Promise.resolve();
    var p=o.op==="add"?mApi("/api/expenses",{body:o.item}):mApi("/api/expenses/"+encodeURIComponent(o.id)+"/delete",{post:true});
    return p.then(function(j){gotLedger(j);outDone(o);return step();},function(e){
      if(e.code&&e.code!==401&&e.code!==429&&e.code<500){
        if(o.op==="add"&&!OUT.some(function(x){return x.op==="del"&&x.id===o.item.id;})){o.fail=e.message;store("nt-money-out",OUT);}else outDone(o);
        mState.err=e.message;return step();
      }throw e;
    });
  })().then(function(){mState.status="ok";},offlineLedger).then(function(){flushing=inFlight=null;renderMoney();});
  return flushing;
}
document.addEventListener("trip:money",function(){if(hasCreds())loadMoney();});
addEventListener("online",function(){
  if(!T||!hasCreds())return;
  if(myOut().length)flush();
  if(SEENQ.length&&seenSync())flushSeen().catch(function(){});
});

function addExpense(item){mState.err="";OUT.push({op:"add",item:item,by:(sessionUser()||{}).id});store("nt-money-out",OUT);renderMoney();if(hasCreds())flush();}
function delExpense(id){
  mState.err="";var i=-1;OUT.forEach(function(o,k){if(o.op==="add"&&o.item.id===id)i=k;});
  /* one being sent right now may already be saved: delete it after */
  if(i>=0&&OUT[i]!==inFlight)OUT.splice(i,1);else OUT.push({op:"del",id:id,by:(sessionUser()||{}).id});
  store("nt-money-out",OUT);renderMoney();if(hasCreds())flush();
}

function renderMoney(){
  if(!T)return;
  var items=mItems(),sc=settleCur(),B=balances(items),st=mState.status,P=MNY.people,pend=myOut().filter(function(o){return !o.fail;}).length;
  $("moneySub").textContent=items.length?items.length:"";
  renderBudget();
  $("moneyHint").textContent=U("按 {c} 折算结算",{c:sc});

  var g="";
  if(st==="signin"){
    g='<div class="mny-gate">'+
      '<p style="color:var(--text-dim);font-size:13.5px">'+esc(U("共享账本只给同行人看。登录后就能看到和记下大家的开销。"))+'</p>'+
      '<div class="mny-row"><button class="btn-primary" type="button" data-mny-signin>'+esc(U("登录"))+'</button></div></div>';
  }else if(st==="off"){
    g='<p class="mny-note warn" style="margin-bottom:12px">'+esc(U("离线模式：显示上次同步记录；新记账目将在联网后自动同步。"))+'</p>';
  }
  if(pend&&st!=="signin")g+='<p class="mny-note" style="margin-bottom:10px">'+esc(U("{n} 笔改动等待同步",{n:pend}))+'</p>';
  if(mState.err)g+='<p class="mny-note warn" style="margin-bottom:10px">'+esc(mState.err)+'</p>';
  $("moneyGate").innerHTML=g;

  var locked=st==="signin"&&!P.length;
  $("moneySum").hidden=locked;
  $("moneyAdd").hidden=locked||!P.length;
  $("moneyList").hidden=locked;
  $("moneyEstFallback").hidden=!locked;
  if(locked)return;

  /* the ledger's people are the trip's members (a Splitwise-style group), managed in the account menu, not here */
  var h='<div class="mny-box">';
  if(!P.length){
    h+='<p class="mny-note">'+esc(U("先在右上角的成员菜单里邀请同行人，他们会自动出现在账本里。"))+'</p>';
  }else if(items.length){
    h+='<div class="mny-total-row"><span>'+esc(U("累计支出"))+' · '+esc(U("{n} 笔记录",{n:items.length}))+'</span><b class="tabular">'+esc(fmtC(B.total,sc))+'</b></div>';
    h+='<ul class="mny-legend">'+MCAT.filter(function(c){return B.byCat[c[0]];}).map(function(c){
      return '<li>'+mCatIcon(c)+'<span>'+esc(en()?c[2]:c[1])+'</span><b class="tabular">'+esc(fmtC(B.byCat[c[0]],sc))+'</b></li>';
    }).join("")+'</ul>';
    /* alone on the trip there's no one to settle with, so the totals say it all */
    if(Object.keys(B.people).length>1){
    h+='<table class="mny-tbl"><thead><tr><th>'+esc(U("成员"))+'</th><th>'+esc(U("已付"))+'</th><th>'+esc(U("应摊"))+'</th><th>'+esc(U("差额"))+'</th></tr></thead><tbody>'+Object.keys(B.people).map(function(p){
      var x=B.people[p],n=x.paid-x.share;
      return '<tr><td><span class="mny-nm">'+mFace(p)+esc(p)+'</span></td><td>'+esc(fmtC(x.paid,sc))+'</td><td>'+esc(fmtC(x.share,sc))+'</td><td class="'+(n>.5?"pos":n<-.5?"neg":"")+'">'+(n>.5?"+":n<-.5?"−":"")+esc(fmtC(Math.abs(n),sc))+'</td></tr>';
    }).join("")+'</tbody></table>';
    var tr=settleUp(B.people);
    h+='<div class="mny-settle"><span class="mny-lbl">'+esc(U("结清方案"))+'</span>'+(tr.length?'<ul>'+tr.map(function(t){
      return '<li>'+U("{a} 支付给 {b}",{a:'<b class="mny-nm">'+mFace(t[0])+esc(t[0])+'</b>',b:'<b class="mny-nm">'+mFace(t[1])+esc(t[1])+'</b>'})+'<span class="tabular">'+esc(fmtC(t[2],sc))+'</span></li>';
    }).join("")+'</ul>':'<p style="font-size:13px;color:var(--text-dim)">'+esc(U("账目已平，无需转账。"))+'</p>')+'</div>';
    }
  }
  h+='</div>';
  $("moneySum").hidden=!!P.length&&!items.length;
  $("moneySum").innerHTML=h;
  renderMoneyForm();

  var byDay={};items.forEach(function(x){(byDay[x.date]=byDay[x.date]||[]).push(x);});
  $("moneyList").innerHTML=Object.keys(byDay).sort().reverse().map(function(d){
    var list=byDay[d].sort(function(a,b){return (b.ts||9e15)-(a.ts||9e15);}),D=BYDATE[d];
    var sum=list.reduce(function(a,x){return a+(fxTo(x.amount,x.currency,sc)||0);},0);
    return '<div class="mny-day"><div class="mny-dh"><b>'+esc(mDateTxt(d))+'</b>'+(D?'<span>'+esc(plain(D.short||D.title))+'</span>':'')+'<small class="tabular">'+esc(fmtC(sum,sc))+'</small></div><ul>'+list.map(function(x){
      var c=mcat(x.cat),v=fxTo(x.amount,x.currency,sc),all=x.split.length===P.length&&P.every(function(p){return x.split.indexOf(p)>=0;});
      var who=U("{p} 付款",{p:esc(x.paidBy)})+" · "+(all?U("全员平摊"):x.split.length===1&&x.split[0]===x.paidBy?U("个人消费"):U("{n} 人平摊（{w}）",{n:x.split.length,w:x.split.join(", ")}));
      return '<li class="mny-it">'+mCatIcon(c,en()?c[2]:c[1])+
        '<div class="mny-w"><b>'+esc(x.what)+'</b><small>'+esc(who)+(x.fail?' · <span class="mny-fail" title="'+esc(x.fail)+'">'+esc(U("没存上"))+'</span>':x.pending?' · '+esc(U("待同步")):"")+'</small></div>'+
        '<div class="mny-amt"><b>'+esc(fmtC(x.amount,x.currency,true))+'</b>'+(x.currency!==sc&&v!=null?'<small>≈ '+esc(fmtC(v,sc))+'</small>':'')+'</div>'+
        '<button type="button" class="mny-del" data-del="'+esc(x.id)+'" aria-label="'+esc(U("删除"))+'">'+MNY_SVG.x+'</button></li>';
    }).join("")+'</ul></div>';
  }).join("")||(P.length?'<p class="mny-empty">'+esc(U("暂无开销记录。"))+'</p>':"");
}

var MNY_SVG={
  down:'<svg class="mny-chev" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 8l4 4 4-4"/></svg>',
  left:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12 5l-5 5 5 5"/></svg>',
  right:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 5l5 5-5 5"/></svg>',
  cal:'<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4.5" width="14" height="12.5" rx="2.5"/><path d="M3 8.5h14M7 2.8v3M13 2.8v3"/></svg>',
  spark:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 4.9L19 9.7l-5.2 1.8L12 16.4l-1.8-4.9L5 9.7l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
  cam:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  check:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>',
  x:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>'
};
var MCAT_SVG={
  food:'<path d="M7 3v6.5a2.5 2.5 0 0 0 5 0V3M9.5 3v18M17.5 21V3c-2 1.4-3 4-3 7v3.5h3"/>',
  groceries:'<path d="M3 4h2.2l2.4 11h10l2-8H6"/><circle cx="9" cy="19.2" r="1.3"/><circle cx="16.4" cy="19.2" r="1.3"/>',
  fuel:'<path d="M5 20V6a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v14M3.5 20h12M7.8 8.5h3.4M14 12h1a1.6 1.6 0 0 1 1.6 1.6v2.2a1.6 1.6 0 0 0 3.2 0V9.4L16.8 6.5"/>',
  transport:'<rect x="6" y="3" width="12" height="13.5" rx="3"/><path d="M6 10h12M9.2 13.3h.01M14.8 13.3h.01M9 16.5L7 20.5M15 16.5l2 4"/>',
  stay:'<path d="M3 19V6M3 15.5h18V19M21 15.5V13a3 3 0 0 0-3-3h-7v5.5"/><circle cx="7" cy="11.5" r="1.8"/>',
  tickets:'<path d="M4 6.5h16v3.7a1.9 1.9 0 0 0 0 3.6v3.7H4v-3.7a1.9 1.9 0 0 0 0-3.6zM14.5 9.5v.01M14.5 12v.01M14.5 14.5v.01"/>',
  other:'<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="2.6"/>'
};
function mCatIcon(c,title){return '<span class="mny-ic" style="--c:'+c[3]+'"'+(title?' title="'+esc(title)+'"':' aria-hidden="true"')+'><svg viewBox="0 0 24 24" aria-hidden="true">'+MCAT_SVG[c[0]]+'</svg></span>';}
var mAi={pic:null,busy:false,msg:"",warn:false};
function mFace(p){
  var pic=(MNY.pictures||{})[p];
  return '<span class="mny-face" aria-hidden="true">'+(pic?'<img src="'+esc(pic)+'" alt="" referrerpolicy="no-referrer">':esc((String(p).trim().charAt(0)||"?").toUpperCase()))+'</span>';
}
function mMe(P){
  /* whoever is signed in usually paid; the last payer picked on this device is the fallback */
  return (ME&&ME.ledgerName&&P.indexOf(ME.ledgerName)>=0?ME.ledgerName:null)||(ME&&ME.name&&P.indexOf(ME.name)>=0?ME.name:null)||(P.indexOf(store("nt-me"))>=0?store("nt-me"):null)||P[0];
}
/* ---- the form's two menus: currency and date ----
   Each is a .mny-pick: a button, the menu it opens and a hidden input holding the value. */
var mCalM="";/* the month on show, "YYYY-MM" */
function mDateTxt(d){
  var y=d.slice(0,4),same=y===mDay().slice(0,4);
  return en()?wk(d)+", "+cnDate(d)+(same?"":", "+y):(same?"":y+"年")+cnDate(d)+" "+wk(d);
}
function mCurName(c){
  if(CUR_NAMES[c])return CUR_NAMES[c][en()?1:0];
  try{return new Intl.DisplayNames([en()?"en":"zh-CN"],{type:"currency"}).of(c);}catch(e){return c;}
}
function mPickPaint(){
  var f=$("moneyAdd");
  $("mnyCurTxt").textContent=f.currency.value;$("mnyDateTxt").textContent=mDateTxt(f.date.value);
}
function mPick(id){/* open one menu ("" closes both) */
  ["mnyCur","mnyDate"].forEach(function(k){var b=$(k+"Btn"),m=$(k+"Pop");if(b){m.hidden=k!==id;b.setAttribute("aria-expanded",String(k===id));}});
  var f=$("moneyAdd");
  if(id==="mnyCur"){
    var cs=ledgerCurrencies(),v=f.currency.value;if(cs.indexOf(v)<0)cs.unshift(v);
    $("mnyCurPop").innerHTML=cs.map(function(c){
      return '<button type="button" class="mny-opt" role="option" tabindex="-1" data-mny-cur="'+esc(c)+'" aria-selected="'+(c===v)+'"><b>'+esc(c)+'</b><span>'+esc(mCurName(c))+'</span>'+MNY_SVG.check+'</button>';
    }).join("");
    $("mnyCurPop").querySelector('[aria-selected="true"]').focus();
  }else if(id==="mnyDate")mCalGo(f.date.value,true);
}
function mSetCur(c){var f=$("moneyAdd");f.currency.value=c;mPickPaint();mShare();}
function mSetDate(d){$("moneyAdd").date.value=d;mPickPaint();}
/* Show the month of day d; with focus, put the keyboard on that day. */
function mCalGo(d,focus){
  mCalM=d.slice(0,7);
  var sel=$("moneyAdd").date.value,today=mLocalDay(),first=mCalM+"-01",y=mCalM.slice(0,4),m=+mCalM.slice(5),
    start=addDays(first,-((wkday(first)+6)%7)),cells="",i,x;
  for(i=0;i<42;i++){
    x=addDays(start,i);if(i===35&&x.slice(0,7)!==mCalM)break;
    cells+='<button type="button" class="mny-cd'+(x.slice(0,7)!==mCalM?" out":"")+(BYDATE[x]?" trip":"")+(x===today?" now":"")+'" data-mny-day="'+x+'" tabindex="'+(x===d?0:-1)+'" aria-pressed="'+(x===sel)+'" aria-label="'+esc(mDateTxt(x))+'">'+(+x.slice(8))+'</button>';
  }
  $("mnyDatePop").innerHTML='<div class="mny-cal-h"><button type="button" data-mny-mon="-1" aria-label="'+esc(U("上个月"))+'">'+MNY_SVG.left+'</button>'+
      '<b aria-live="polite">'+(en()?MON[m-1]+" "+y:y+"年"+m+"月")+'</b>'+
      '<button type="button" data-mny-mon="1" aria-label="'+esc(U("下个月"))+'">'+MNY_SVG.right+'</button></div>'+
    '<div class="mny-cal">'+[1,2,3,4,5,6,0].map(function(k){return '<span aria-hidden="true">'+(en()?WKEN[k].slice(0,2):WK[k].slice(1))+'</span>';}).join("")+cells+'</div>'+
    '<div class="mny-cal-f">'+(DATES.length?'<button type="button" data-mny-trip><i></i>'+esc(U("行程日"))+'</button>':'<span></span>')+
      '<button type="button" data-mny-day="'+today+'">'+esc(U("今天"))+'</button></div>';
  if(focus){var c=$("mnyDatePop").querySelector('.mny-cal [data-mny-day="'+d+'"]');if(c)c.focus();}
}
function mAddMonth(d,n){
  var y=+d.slice(0,4),m=+d.slice(5,7)-1+n,last;y+=Math.floor(m/12);m=(m%12+12)%12;last=new Date(Date.UTC(y,m+1,0)).getUTCDate();
  return y+"-"+pad2(m+1)+"-"+pad2(Math.min(last,+d.slice(8)));
}

function renderMoneyForm(){
  var P=MNY.people,f=$("moneyAdd"),own=!!(ME&&ME.tripRole==="owner"),
    key=P.join("\u0001")+"|"+NM+"|"+ledgerCurrencies().join(",")+"|"+JSON.stringify(MNY.pictures||{})+"|"+(ME?ME.ledgerName+"/"+ME.name:"")+"|"+own+"|"+mDay();if(!P.length||key===formKey)return;
  var typed=formKey&&JSON.stringify(mForm())!==f._clean?mForm():null;formKey=key;/* a rebuild keeps an unsaved expense */
  var me=mMe(P),day0=mDay(),cur=countryCur(cOf(day0))||settleCur(),solo=P.length<2;
  var quiet=' data-1p-ignore data-lpignore="true" data-form-type="other"';/* keep password managers' icons out of the fields */
  function lbl(t,id){return id?'<label class="mny-lbl" for="'+id+'">'+esc(U(t))+'</label>':'<span class="mny-lbl">'+esc(U(t))+'</span>';}
  f.innerHTML='<div class="mny-fh"><h2>'+esc(U("记一笔开销"))+'</h2>'+
      '<button type="button" class="mny-faces" data-mny-members title="'+esc(U("在右上角的成员菜单里管理同行人"))+'">'+P.slice(0,6).map(mFace).join("")+'<small>'+esc(solo&&own?U("邀请同行人"):U("{n} 人",{n:P.length}))+'</small></button></div>'+
    /* AI fill: a sentence or a receipt photo fills the fields below; nothing is saved until Save */
    '<div class="mny-ai" id="mnyAi">'+
      '<span class="mny-ai-ic">'+MNY_SVG.spark+'</span>'+
      '<input class="mny-ai-in" id="mnyAiIn" maxlength="600" enterkeyhint="go"'+quiet+' placeholder="'+esc(U(solo?"说一句或拍张小票，例：昨晚晚餐 86 欧":"说一句或拍张小票，例：昨晚晚餐 86 欧，我付的，大家平摊"))+'" aria-label="'+esc(U("让 AI 帮你填"))+'">'+
      '<span class="mny-ai-pic" id="mnyAiPic" hidden></span>'+
      '<button type="button" class="mny-ai-cam" data-mny-cam aria-label="'+esc(U("拍小票或选照片"))+'" title="'+esc(U("拍小票或选照片"))+'">'+MNY_SVG.cam+'</button>'+
      '<button type="button" class="mny-ai-go" data-mny-fill>'+esc(U("自动填写"))+'</button>'+
      '<input type="file" accept="image/*" id="mnyAiFile" hidden>'+
    '</div>'+
    '<p class="mny-ai-msg" id="mnyAiMsg" role="status"></p>'+
    '<div class="mny-top">'+
      '<div class="mny-f">'+lbl("金额","mnyAmt")+
        '<div class="mny-amtbox"><div class="mny-pick">'+
            '<button type="button" class="mny-curbtn" id="mnyCurBtn" aria-haspopup="listbox" aria-expanded="false" aria-label="'+esc(U("货币"))+'" aria-describedby="mnyCurTxt"><span id="mnyCurTxt"></span>'+MNY_SVG.down+'</button>'+
            '<div class="mny-pop mny-curpop" id="mnyCurPop" role="listbox" aria-label="'+esc(U("货币"))+'" hidden></div></div>'+
          '<input class="tabular" id="mnyAmt" name="amount" required inputmode="decimal" placeholder="0.00"'+quiet+'></div>'+
        '<input type="hidden" name="currency" value="'+esc(cur)+'"></div>'+
      '<div class="mny-f">'+lbl("项目","mnyWhat")+
        '<input class="field" id="mnyWhat" name="what" required maxlength="80"'+quiet+' placeholder="'+esc(U("例：超市采购、加油、晚餐"))+'"></div>'+
      '<div class="mny-f">'+lbl("日期")+
        '<div class="mny-pick"><button type="button" class="field mny-datebtn" id="mnyDateBtn" aria-haspopup="dialog" aria-expanded="false" aria-label="'+esc(U("日期"))+'" aria-describedby="mnyDateTxt">'+MNY_SVG.cal+'<span id="mnyDateTxt"></span>'+MNY_SVG.down+'</button>'+
          '<div class="mny-pop mny-datepop" id="mnyDatePop" role="dialog" aria-label="'+esc(U("日期"))+'" hidden></div></div>'+
        '<input type="hidden" name="date" value="'+esc(day0)+'"></div>'+
    '</div>'+
    '<div class="mny-f">'+lbl("类别")+
      '<div class="mny-cats" role="radiogroup" aria-label="'+esc(U("类别"))+'">'+MCAT.map(function(c,i){
        return '<label style="--c:'+c[3]+'"><input type="radio" name="cat" value="'+c[0]+'"'+(i===0?' checked':'')+'><span class="mny-cat">'+mCatIcon(c)+esc(en()?c[2]:c[1])+'</span></label>';
      }).join("")+'</div></div>'+
    /* alone on the trip: you paid and it's yours, so there's nothing to ask */
    '<div class="mny-who"'+(solo?' hidden':'')+'>'+
      '<div class="mny-f">'+lbl("谁付的")+
        '<div class="mny-ppl" role="radiogroup" aria-label="'+esc(U("谁付的"))+'">'+P.map(function(p){
          return '<label><input type="radio" name="paidBy" value="'+esc(p)+'"'+(p===me?' checked':'')+'><span class="mny-p">'+mFace(p)+esc(p)+'</span></label>';
        }).join("")+'</div></div>'+
      '<div class="mny-f"><div class="mny-lblrow">'+lbl("平摊给")+(P.length>2?'<button type="button" class="text-link mny-all" data-mny-all>'+esc(U("全选"))+'</button>':'')+'</div>'+
        '<div class="mny-ppl multi" role="group" aria-label="'+esc(U("平摊给"))+'">'+P.map(function(p){
          return '<label><input type="checkbox" name="split" value="'+esc(p)+'" checked><span class="mny-p">'+mFace(p)+esc(p)+'<i class="mny-tick">'+MNY_SVG.check+'</i></span></label>';
        }).join("")+'</div></div>'+
    '</div>'+
    '<div class="mny-foot"><span class="mny-sum tabular" id="mnyShare"></span><span class="mny-err" id="mnyAddErr" role="alert"></span><button class="btn-primary" type="submit">'+esc(U("保存记录"))+'</button></div>';
  f._clean=JSON.stringify(mForm());
  if(typed)mForm(typed);
  mPickPaint();mAiPaint();mShare();
}
/* What the form holds; with `v`, puts it back (someone new on the trip stays ticked). */
function mForm(v){
  var f=$("moneyAdd"),one=function(n,x){return [].slice.call(f.querySelectorAll("[name="+n+"]")).filter(function(e){return x==null?e.checked:e.value===x;})[0];},
    split=[].slice.call(f.querySelectorAll("[name=split]"));
  if(!v)return {ai:$("mnyAiIn").value,what:f.what.value,amount:f.amount.value,currency:f.currency.value,date:f.date.value,
    cat:(one("cat")||{}).value,paidBy:(one("paidBy")||{}).value,off:split.filter(function(x){return !x.checked;}).map(function(x){return x.value;})};
  $("mnyAiIn").value=v.ai;["what","amount","currency","date"].forEach(function(k){f[k].value=v[k];});
  ["cat","paidBy"].forEach(function(k){var e=v[k]&&one(k,v[k]);if(e)e.checked=true;});
  split.forEach(function(x){x.checked=v.off.indexOf(x.value)<0;});
}
/* A typed amount: 1,250.50 and 1.250,50 both work, and a comma before one or two last digits is a decimal comma. */
function mAmt(s){
  s=String(s).replace(/[\s']/g,"");
  return +(/^\d+(\.\d{3})*,\d{1,2}$/.test(s)?s.replace(/\./g,"").replace(",","."):s.replace(/,/g,""));
}
/* "each pays X" under the form, so a split is easy to check */
function mShare(){
  var f=$("moneyAdd"),o=$("mnyShare");if(!f||!o||!f.amount)return;
  var amt=mAmt(f.amount.value),n=f.querySelectorAll("[name=split]:checked").length,c=f.currency.value;
  o.textContent=amt>0&&n>1&&c?U("每人 {v}",{v:fmtC(amt/n,c,true)}):"";
}
function mAiPaint(){
  var m=$("mnyAiMsg"),pic=$("mnyAiPic"),go=document.querySelector("[data-mny-fill]"),box=$("mnyAi");if(!m)return;
  m.textContent=mAi.msg;m.classList.toggle("warn",!!mAi.warn);
  pic.hidden=!mAi.pic;pic.innerHTML=mAi.pic?'<img src="'+mAi.pic+'" alt=""><button type="button" data-mny-unpic aria-label="'+esc(U("移除"))+'">'+MNY_SVG.x+'</button>':"";
  box.classList.toggle("busy",mAi.busy);go.disabled=mAi.busy;go.textContent=mAi.busy?U("识别中…"):U("自动填写");
}
function mShrink(file){return new Promise(function(ok,no){
  var url=URL.createObjectURL(file),img=new Image();
  img.onload=function(){URL.revokeObjectURL(url);
    var k=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement("canvas");
    c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));
    var g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
    try{ok(c.toDataURL("image/jpeg",.85));}catch(e){no(e);}};
  img.onerror=function(){URL.revokeObjectURL(url);no();};img.src=url;});}
function mAiTake(file){
  if(!file||!/^image\//.test(file.type))return;
  mShrink(file).then(function(u){mAi.pic=u;mAi.msg="";mAiPaint();mAiFill();},function(){mAi.msg=U("这张图片打不开。");mAi.warn=true;mAiPaint();});
}
function mLocalDay(){var d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function mAiFill(){
  var f=$("moneyAdd"),inp=$("mnyAiIn"),text=inp.value.trim();
  if(mAi.busy)return;
  if(!text&&!mAi.pic){mAi.msg=U("写一句话或者拍张小票。");mAi.warn=true;mAiPaint();inp.focus();return;}
  if(!backendAvailable()){mAi.msg=U("离线时不能自动填写，请手动填。");mAi.warn=true;mAiPaint();return;}
  mAi.busy=true;mAi.msg="";mAi.warn=false;mAiPaint();
  mApi("/api/expenses/draft",{body:{text:text,images:mAi.pic?[mAi.pic]:[],today:mLocalDay(),lang:en()?"en":"zh"}}).then(function(d){
    mAiApply(f,d);inp.value="";mAi.pic=null;
    mAi.msg=d.missing?U("已填好，请核对：")+" "+d.missing:U("已填好，核对一下再保存。");mAi.warn=!!d.missing;
  },function(e){mAi.msg=U(e.message)||U("无法连接行程服务器。");mAi.warn=true;}).then(function(){mAi.busy=false;mAiPaint();mShare();});
}
function mAiApply(f,d){
  var lit=[];
  function set(el,v){if(el&&v!=null&&v!==""){el.value=v;lit.push(el);}}
  set(f.what,d.what);
  if(d.amount!=null)set(f.amount,String(d.amount));
  if(d.date){mSetDate(d.date);lit.push($("mnyDateBtn"));}
  if(d.currency){mSetCur(d.currency);lit.push($("mnyCurBtn"));}
  if(d.cat){var c=f.querySelector('[name=cat][value="'+d.cat+'"]');if(c){c.checked=true;lit.push(c.closest(".mny-cats"));}}
  if(d.paidBy){var pb=[].slice.call(f.querySelectorAll("[name=paidBy]")).filter(function(x){return x.value===d.paidBy;})[0];if(pb){pb.checked=true;lit.push(pb.closest(".mny-ppl"));}}
  if(d.split&&d.split.length){[].forEach.call(f.querySelectorAll("[name=split]"),function(x){x.checked=d.split.indexOf(x.value)>=0;});lit.push(f.querySelector(".mny-ppl.multi"));}
  lit.forEach(function(el){el.classList.remove("ai-lit");void el.offsetWidth;el.classList.add("ai-lit");});
  (d.amount==null?f.amount:f.querySelector("[type=submit]")).focus({preventScroll:true});
}

$("moneyAdd").addEventListener("submit",function(e){
  e.preventDefault();var f=this,err=$("mnyAddErr");
  var amt=mAmt(f.amount.value),split=[].slice.call(f.querySelectorAll("[name=split]:checked")).map(function(x){return x.value;});
  var pb=(f.querySelector("[name=paidBy]:checked")||{}).value,cur=f.currency.value;
  if(!f.what.value.trim()){err.textContent=U("写一下这笔是什么。");f.what.focus();return;}
  if(!(amt>0)){err.textContent=U("请输入大于 0 的金额。");f.amount.focus();return;}
  if(!pb){err.textContent=U("选一下谁付的。");return;}
  if(!split.length){err.textContent=U("请至少选择一人分摊。");return;}
  err.textContent="";store("nt-me",pb);
  addExpense({id:Date.now().toString(36)+Math.random().toString(36).slice(2,8),date:f.date.value||mDay(),what:f.what.value.trim(),amount:amt,currency:cur||settleCur(),
    cat:(f.querySelector("[name=cat]:checked")||{}).value||"other",paidBy:pb,split:split,ts:Date.now()});
  /* back to the usual: me paying, everyone sharing */
  var me=mMe(MNY.people);f.what.value="";f.amount.value="";
  [].forEach.call(f.querySelectorAll("[name=paidBy]"),function(x){x.checked=x.value===me;});
  [].forEach.call(f.querySelectorAll("[name=split]"),function(x){x.checked=true;});
  f._clean=JSON.stringify(mForm());mAi.msg="";mAiPaint();mShare();$("mnyAiIn").focus();
});
$("moneyAdd").addEventListener("input",function(e){if(e.target.name==="amount")mShare();});
$("moneyAdd").addEventListener("change",function(e){
  if(e.target.name==="split")mShare();
  if(e.target.id==="mnyAiFile"){mAiTake(e.target.files[0]);e.target.value="";}
});
$("moneyAdd").addEventListener("keydown",function(e){
  if(e.target.id==="mnyAiIn"&&e.key==="Enter"&&!e.isComposing){e.preventDefault();mAiFill();return;}
  var pk=e.target.closest(".mny-pick"),pop=pk&&pk.querySelector(".mny-pop");if(!pop||pop.hidden)return;
  if(e.key==="Escape"){e.preventDefault();e.stopPropagation();mPick("");pk.querySelector("button").focus();return;}
  var op=e.target.closest("[data-mny-cur]");
  if(op&&(e.key==="ArrowDown"||e.key==="ArrowUp")){e.preventDefault();var nx=e.key==="ArrowDown"?op.nextElementSibling:op.previousElementSibling;if(nx)nx.focus();return;}
  var cd=e.target.closest(".mny-cd"),dy=cd&&cd.dataset.mnyDay,by={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
  if(dy&&(by||e.key==="PageUp"||e.key==="PageDown")){e.preventDefault();mCalGo(by?addDays(dy,by):mAddMonth(dy,e.key==="PageUp"?-1:1),true);}
});
/* Tab or a click elsewhere closes an open menu */
$("moneyAdd").addEventListener("focusout",function(e){
  var pk=e.target.closest(".mny-pick");if(pk&&e.relatedTarget&&!pk.contains(e.relatedTarget))mPick("");
});
document.addEventListener("pointerdown",function(e){if(!e.target.closest(".mny-pick"))mPick("");});
$("moneyAdd").addEventListener("paste",function(e){
  var it=[].slice.call((e.clipboardData||{}).items||[]).filter(function(x){return x.kind==="file"&&/^image\//.test(x.type);})[0];
  if(it){e.preventDefault();mAiTake(it.getAsFile());}
});
$("moneyAdd").addEventListener("dragover",function(e){if(e.target.closest("#mnyAi")){e.preventDefault();}});
$("moneyAdd").addEventListener("drop",function(e){if(e.target.closest("#mnyAi")&&e.dataTransfer.files[0]){e.preventDefault();mAiTake(e.dataTransfer.files[0]);}});
$("moneyView").addEventListener("click",function(e){
  if(e.target.closest("[data-mny-signin]")){window.tripSignIn();return;}
  if(e.target.closest("[data-mny-fill]")){mAiFill();return;}
  if(e.target.closest("[data-mny-cam]")){$("mnyAiFile").click();return;}
  if(e.target.closest("[data-mny-unpic]")){mAi.pic=null;mAiPaint();return;}
  var pb=e.target.closest("#mnyCurBtn,#mnyDateBtn");if(pb){mPick(pb.getAttribute("aria-expanded")==="true"?"":pb.id.replace("Btn",""));return;}
  var co=e.target.closest("[data-mny-cur]");if(co){mSetCur(co.dataset.mnyCur);mPick("");$("mnyAmt").focus();return;}
  var cy=e.target.closest("[data-mny-day]");if(cy){mSetDate(cy.dataset.mnyDay);mPick("");$("mnyDateBtn").focus();return;}
  var cm=e.target.closest("[data-mny-mon]");if(cm){var by=cm.dataset.mnyMon;mCalGo(mAddMonth(mCalM+"-01",+by));$("mnyDatePop").querySelector('[data-mny-mon="'+by+'"]').focus();return;}
  if(e.target.closest("[data-mny-trip]")){var t0=mLocalDay();mCalGo(DATES.filter(function(d){return d>=t0;})[0]||DATES[DATES.length-1],true);return;}
  if(e.target.closest("[data-mny-members]")){accOpen(true);return;}
  if(e.target.closest("[data-mny-all]")){var bx=$("moneyAdd").querySelectorAll("[name=split]"),all=[].every.call(bx,function(x){return x.checked;});[].forEach.call(bx,function(x){x.checked=!all;});mShare();return;}
  var bn=e.target.closest("[data-bgt-n]");if(bn){store("nt-bgt-n",+bn.dataset.bgtN);renderBudget();return;}
  var bc=e.target.closest("[data-bgt-cat]");if(bc){state.bgtFocus=state.bgtFocus===bc.dataset.bgtCat?null:bc.dataset.bgtCat;renderBudget();return;}
  var d=e.target.closest("[data-del]");if(d){var x=mItems().filter(function(i){return i.id===d.dataset.del;})[0];if(x&&confirm(U("确定删除「{w}」？",{w:x.what})))delExpense(x.id);return;}
});

/* ---------- Offline Photo Cache (#offline on Prep) ---------- */
var PHOTOC="nt-photos",OFF={busy:false,have:null,done:0,todo:0,fail:0},GOFF={busy:false,have:null};
/* the deep-dive articles kept for offline use (fetchGuide) */
function guideIds(){return Object.keys(T.places).filter(function(k){return T.places[k].guideV;});}
function countGuides(){
  if(!window.caches)return Promise.resolve(null);
  return caches.open("nt-guides").then(savedUrls).then(function(have){
    return guideIds().filter(function(k){return have[new URL(guideUrl(k),location.href).href];}).length;
  }).catch(function(){return null;});
}
function getGuides(){
  if(GOFF.busy)return;GOFF.busy=true;renderOffline();
  var list=guideIds(),i=0;
  function next(){if(i>=list.length)return Promise.resolve();var k=list[i++];return fetchGuide(k).catch(function(){}).then(next);}
  Promise.all([next(),next(),next()]).then(countGuides).then(function(n){GOFF.busy=false;GOFF.have=n;renderOffline();});
}
function allPhotos(){
  var seen={},out=[];
  Object.keys(T.places).forEach(function(k){
    photosOf(k).forEach(function(ph){var u=new URL(sized(ph.src,1200)).href;if(!seen[u]){seen[u]=1;out.push(u);}});
  });
  return out;
}
function savedUrls(c){return c.keys().then(function(ks){var have={};ks.forEach(function(r){have[r.url]=1;});return have;});}
function countPhotos(){
  if(!window.caches)return Promise.resolve(null);
  return caches.open(PHOTOC).then(savedUrls).then(function(have){return allPhotos().filter(function(u){return have[u];}).length;}).catch(function(){return null;});
}
function getPhotos(){
  if(OFF.busy)return;OFF.busy=true;OFF.done=OFF.fail=0;renderOffline();
  caches.open(PHOTOC).then(function(c){return savedUrls(c).then(function(have){
    var list=allPhotos().filter(function(u){return !have[u];}),i=0;OFF.todo=list.length;
    function next(){if(i>=list.length)return Promise.resolve();var u=list[i++];
      return fetch(u,{mode:"cors",credentials:"omit"}).then(function(r){if(!r.ok)throw new Error(r.status);return c.put(u,r);})
        .catch(function(){OFF.fail++;}).then(function(){OFF.done++;renderOffline();return next();});}
    return Promise.all([next(),next(),next(),next()]);
  });}).catch(function(){}).then(function(){OFF.busy=false;return countPhotos();}).then(function(n){OFF.have=n;renderOffline();});
}
function renderOffline(){
  var box=$("offline");if(!box||!T)return;
  var h='<div class="sec-head"><span class="eyebrow">'+esc(U("04 / 离线缓存"))+'</span><h2>'+esc(U("离线使用"))+'</h2></div>';
  if(!("serviceWorker" in navigator)||!window.caches){box.innerHTML=h;return;}
  var gn=T?guideIds().length:0;
  if(gn&&GOFF.have==null&&!GOFF.busy)countGuides().then(function(n){if(n!=null&&GOFF.have!==n){GOFF.have=n;renderOffline();}});
  if(OFF.have==null&&!OFF.busy)countPhotos().then(function(n){if(n!=null&&OFF.have!==n){OFF.have=n;renderOffline();}});
  var n=allPhotos().length,all=OFF.have===n;
  var pct=OFF.busy&&OFF.todo?Math.round(OFF.done/OFF.todo*100):(OFF.have!=null&&n?Math.round(OFF.have/n*100):0);

  h+='<div class="off-card">';
  if(OFF.busy){
    h+='<div class="load-bar" style="margin-top:6px"><div class="load-bar-head"><span class="mono">'+esc(U("正在下载 {a} / {b}…",{a:OFF.done,b:OFF.todo}))+'</span><span class="mono">'+pct+'%</span></div><div class="progress-line"><span style="width:'+pct+'%"></span></div></div>';
  }
  h+='<ul class="off-list">'+
    '<li><span class="off-item-l"><span class="dot emerald"></span><span>'+esc(U("行程已保存在本设备"))+'</span></span></li>'+
    '<li><span class="off-item-l"><span class="dot '+(all?"emerald":"sky")+'"></span><span>'+esc(U("已缓存 {a} / {b} 张高清照片",{a:OFF.have==null?"0":OFF.have,b:n}))+
      (OFF.fail&&!OFF.busy?' · <span style="color:var(--rose)">'+esc(U("{n} 张下载失败，联网后可重试",{n:OFF.fail}))+'</span>':'')+'</span></span>'+
      (all?'':'<button type="button" class="btn-secondary" id="offGet"'+(OFF.busy?" disabled":"")+'>'+esc(OFF.busy?U("正在下载 {a} / {b}…",{a:OFF.done,b:OFF.todo}):U("下载离线照片（约 {m} MB）",{m:Math.max(1,Math.round((n-(OFF.have||0))*0.27))}))+'</button>')+
    '</li>'+
    (gn?'<li><span class="off-item-l"><span class="dot '+(GOFF.have===gn?"emerald":"sky")+'"></span><span>'+esc(U("已缓存 {a} / {b} 篇深度专页",{a:GOFF.have||0,b:gn}))+'</span></span>'+
      (GOFF.have===gn?'':'<button type="button" class="btn-secondary" id="offGuides"'+(GOFF.busy?" disabled":"")+'>'+esc(GOFF.busy?U("正在下载…"):U("下载全部深度专页"))+'</button>')+'</li>':'')+
  '</ul></div>';
  box.innerHTML=h;
}
$("offline").addEventListener("click",function(e){if(e.target.closest("#offGet"))getPhotos();if(e.target.closest("#offGuides"))getGuides();});

function paintOnline(){$("offlineBar").hidden=navigator.onLine!==false;}
addEventListener("offline",paintOnline);
addEventListener("online",paintOnline);
if("serviceWorker" in navigator&&/^https?:$/.test(location.protocol)){
  navigator.serviceWorker.register("sw.js").then(function(reg){reg.update();}).catch(function(){});
}

/* ---------- Live Plan Loading & Two-Tier Access (Public Itinerary + Inner Circle) ---------- */
var PLAN={rev:null,last:null,access:null,visibility:null},planTimer=null;
var ACCESS={role:"member",visibility:"private"};
function isGuest(){return ACCESS.role==="public";}
/* ---------- Accounts (Google Sign-In) ----------
   One login for every trip on the server: the backend's login token and the account it belongs to are kept in
   "nt-session" (a global key, not per trip) and sent as `Authorization: Bearer …`. ME is what the server says about
   this trip: {access, tripRole, name, ledgerName, user}. */
var ME=null,AUTHOPT=null,PENDING_INVITE="";
function sessionTok(){var s=store("nt-session");return (s&&s.token)||"";}
function sessionUser(){var s=store("nt-session");return (s&&s.user)||null;}
function setSession(tok,user){
  if(tok){store("nt-session",{token:tok,user:user||null});return;}
  try{localStorage.removeItem("nt-session");}catch(e){}
  ME=null;
}
function hasCreds(){return !!sessionTok();}
/* anon asks without the login (the guest retry after a refused one). */
function authHeaders(anon){var t=!anon&&sessionTok();return t?{Authorization:"Bearer "+t}:{};}
/* For chat.js, which sends the same credentials. */
window.tripSession={token:sessionTok,user:sessionUser,headers:function(){return authHeaders();},me:function(){return ME;}};
function firstName(){
  var u=sessionUser()||{};
  return (ME&&ME.name)||u.given||String(u.name||"").split(" ")[0]||String(u.email||"").split("@")[0]||"";
}
function avatarHtml(u,cls){
  u=u||{};var ini=(String(u.given||u.name||u.email||"?").trim().charAt(0)||"?").toUpperCase();
  return '<span class="'+(cls||"acc-av")+'" aria-hidden="true">'+(u.picture?'<img src="'+esc(u.picture)+'" alt="" referrerpolicy="no-referrer">':esc(ini))+'</span>';
}
function refreshMe(){
  if(!sessionTok()||!backendAvailable())return Promise.resolve(ME);
  return fetch(planApi()+"/api/me",{cache:"no-store",headers:authHeaders()}).then(function(r){
    if(r.status===401){setSession(null);applyAccessUI();return null;}
    return r.ok?r.json():null;
  }).then(function(j){
    if(!j)return ME;
    ME=j;if(j.auth)AUTHOPT=j.auth;
    if(j.user)store("nt-session",{token:sessionTok(),user:j.user});
    applyAccessUI();if(state.view==="money")renderMoney();
    return ME;
  }).catch(function(){return ME;});
}
function applyAccessUI(){
  var guest=isGuest();
  document.documentElement.classList.toggle("guest-mode",guest);
  if($("moneyTab"))$("moneyTab").hidden=guest;
  if($("askBtn"))$("askBtn").hidden=guest;
  if($("logSec"))$("logSec").hidden=guest;
  var hasPrepData=!!(T&&((T.bookings&&T.bookings.length)||(T.prep&&T.prep.length)||hasEntry()));
  if($("prepTab"))$("prepTab").hidden=guest||!hasPrepData;
  var box=$("accessBox"),ab=$("accessBtn");
  if(box&&ab){
    box.hidden=!(planApi()&&CFG.mode!=="gate");
    var u=sessionUser(),tip;
    ab.classList.toggle("signed",!!u);
    if(u){ab.innerHTML=avatarHtml(u,"acc-av top");tip=u.name||u.email||firstName();}
    else{ab.innerHTML='<span class="acc-name">'+esc(U("登录"))+'</span>';tip=U("登录");}
    ab.title=tip;ab.setAttribute("aria-label",tip);
  }
  if(guest&&(state.view==="prep"||state.view==="money")&&T)setView("all");
}
function shareUrl(){return location.origin+location.pathname+location.search+"#all";}
function inviteUrl(tok){return shareUrl().replace(/#all$/,"")+"#invite="+encodeURIComponent(tok);}
/* cb(false) when the browser refuses (no permission, not a secure page): callers then show the text to copy by hand. */
function copyText(txt,cb){
  if(!navigator.clipboard){cb(false);return;}
  navigator.clipboard.writeText(txt).then(function(){cb(true);},function(){cb(false);});
}
var ACC_SVG={
  invite:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>',
  people:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  copy:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  check:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>',
  x:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>',
  link:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/></svg>'
};
/* someone who joined with a personal invite link, not Google: no email, and only a new link signs them in again */
function linkUser(u){return /^l:/.test((u&&u.id)||"");}
function accRow(attr,ic,title,sub){
  return '<button type="button" class="acc-row" '+attr+'><span class="acc-ic">'+ic+'</span>'+
    '<span class="acc-txt"><b>'+esc(title)+'</b>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</span><span class="acc-end">'+ACC_SVG.copy+'</span></button>';
}
function renderAccessMenu(){
  var m=$("accessMenu");if(!m)return;
  var u=sessionUser(),member=ACCESS.role==="member",owner=!!(ME&&ME.tripRole==="owner");
  var h="";
  if(u){
    h+='<div class="acc-who">'+avatarHtml(u,"acc-av lg")+'<span class="acc-txt" title="'+esc(u.email||"")+'"><b>'+esc(u.name||firstName())+'</b><small>'+esc(u.email||(linkUser(u)?U("通过邀请链接加入"):""))+'</small></span>'+
      '<span class="acc-role'+(member?"":" off")+'">'+esc(owner?U("管理员"):member?U("同行人"):U("不在本行程"))+'</span></div>';
  }
  if(owner){
    h+='<button type="button" class="acc-row" data-acc-invite="1" aria-expanded="false" aria-controls="accInvite"><span class="acc-ic">'+ACC_SVG.invite+'</span>'+
      '<span class="acc-txt"><b>'+esc(U("邀请同行人"))+'</b></span><span class="acc-end">›</span></button>'+
      '<div class="acc-inv" id="accInvite" hidden></div>';
    h+='<button type="button" class="acc-row" data-acc-members="1"><span class="acc-ic">'+ACC_SVG.people+'</span>'+
      '<span class="acc-txt"><b>'+esc(U("成员"))+'</b></span><span class="acc-end">›</span></button>'+
      '<div class="acc-members" id="accMembers" hidden></div>';
  }
  if(member&&linkUser(u))h+=accRow('data-acc-relink="'+esc(u.id)+'"',ACC_SVG.link,U("在另一台设备登录"),U("复制链接，1 天内有效"));
  h+='<p class="acc-manual" id="accManual" hidden></p>';
  if(u)h+='<div class="acc-foot"><button type="button" class="acc-foot-btn" data-acc-signout="1">'+esc(U("退出登录"))+'</button></div>';
  m.innerHTML=h;
}
/* Copying after a network round trip can be refused (Safari): show the link to copy by hand. */
function accByHand(url){
  var mm=$("accManual");if(!mm)return;
  mm.hidden=false;mm.innerHTML='<input class="field" readonly value="'+esc(url)+'" aria-label="'+esc(U("链接"))+'">';var i=mm.querySelector("input");i.focus();i.select();
}
function accCopied(row,ok,url){
  var end=row.querySelector(".acc-end");
  if(!ok){accByHand(url);return;}
  row.classList.add("copied");
  if(end)end.innerHTML=ACC_SVG.check+'<span>'+esc(U("已复制"))+'</span>';
  clearTimeout(row._t);
  row._t=setTimeout(function(){row.classList.remove("copied");if(end)end.innerHTML=ACC_SVG.copy;},1800);
}
function apiJson(path,body){
  return fetch(planApi()+path,{method:body?"POST":"GET",cache:"no-store",headers:Object.assign(body?{"Content-Type":"application/json"}:{},authHeaders()),body:body?JSON.stringify(body):undefined})
    .then(function(r){return r.json().catch(function(){return {};}).then(function(j){if(r.ok)return j;var e=httpErr(r.status);e.detail=j.detail;throw e;});});
}
/* The invite panel: a link per friend (they open it anywhere, WeChat included, and join with just their name), one
   group link, and every link still open, to copy again or turn off. */
function renderInvite(){
  var box=$("accInvite");if(!box)return;
  box.innerHTML='<form class="acc-in-row" id="accInvForm"><input class="field" id="accInvName" maxlength="24" autocomplete="off" required placeholder="'+esc(U("朋友的名字"))+'" aria-label="'+esc(U("朋友的名字"))+'">'+
    '<button type="submit" class="btn-primary">'+esc(U("生成链接"))+'</button></form><p class="acc-err" id="accInvErr" role="alert"></p><div class="acc-links" id="accLinks"></div>';
}
function renderLinks(list){
  var box=$("accLinks");if(!box)return;
  var now=Date.now()/1000,all=(list.invites||[]).filter(function(i){return !i.uid;}).reverse();
  var group=all.filter(function(i){return !i.personal&&i.token&&i.role!=="owner";})[0];
  function row(i,nm,sub){
    return '<div class="acc-mem inv"><span class="acc-av" aria-hidden="true">'+(i&&i.personal?ACC_SVG.link:ACC_SVG.people)+'</span>'+
      '<span class="acc-txt"><b>'+esc(nm)+'</b><small>'+esc(sub+(i?" · "+U("剩 {n} 天",{n:Math.max(1,Math.ceil((i.exp-now)/86400))}):""))+'</small></span>'+
      (!i?'<button type="button" class="acc-cp" data-inv-group>'+esc(U("复制"))+'</button>'
        :i.token?'<button type="button" class="acc-cp" data-inv-copy="'+esc(inviteUrl(i.token))+'">'+esc(U("复制"))+'</button>':'<span></span>')+
      (i?'<button type="button" class="acc-x" data-inv-cancel="'+esc(i.id)+'" aria-label="'+esc(U("停用 {n}",{n:nm}))+'" title="'+esc(U("停用"))+'">'+ACC_SVG.x+'</button>':'<span></span>')+'</div>';
  }
  box.innerHTML=row(group,U("群链接"),group?U("需要 Google"):U("需要 Google · 最多 10 人"))+
    all.filter(function(i){return i!==group;}).map(function(i){
      return i.personal?row(i,i.name||U("邀请链接"),U("还没用")):row(i,i.token?U("群链接"):U("旧群链接"),U("需要 Google"));
    }).join("");
}
function loadLinks(){return apiJson("/api/members").then(renderLinks);}
/* Makes a link (or gets the open one again), copies it, and shows it in the list. */
function makeLink(body){
  return apiJson("/api/invites",Object.assign({role:"member",days:14},body)).then(function(j){
    var url=inviteUrl(j.token);
    copyText(url,function(ok){
      loadLinks().catch(function(){}).then(function(){
        var b=document.querySelector('#accLinks [data-inv-copy="'+url+'"]');
        if(b&&ok)saidCopied(b);else if(!b)accByHand(url);
      });
    });
  });
}
function saidCopied(b){b.textContent=U("已复制");b.classList.add("ok");clearTimeout(b._t);b._t=setTimeout(function(){b.textContent=U("复制");b.classList.remove("ok");},1800);}
/* Asks on the button itself: the first click turns it into `label`, and only a second one (not a double click) goes
   ahead. True on that one. It turns back after a few seconds, unless `stay`. */
function sure(b,label,stay){
  if(b._sure)return Date.now()-b._sure>400;
  var was=b.innerHTML,aria=b.getAttribute("aria-label");
  b._sure=Date.now();b.classList.add("sure");b.textContent=label;if(aria)b.setAttribute("aria-label",label+" · "+aria);
  if(!stay)setTimeout(function(){b._sure=0;b.classList.remove("sure");b.innerHTML=was;if(aria)b.setAttribute("aria-label",aria);},4000);
  return false;
}
function renderMembers(list){
  var box=$("accMembers");if(!box)return;
  var me=sessionUser()||{};
  box.innerHTML=(list.members||[]).map(function(x){
    var a=x.account||{},nm=x.name||a.name||x.email,mine=a.id===me.id,sub=x.link?U("通过邀请链接加入"):x.email;
    return '<div class="acc-mem">'+avatarHtml(a.id?a:{email:x.email},"acc-av")+
      '<span class="acc-txt" title="'+esc(sub)+'"><b>'+esc(nm)+'</b><small>'+esc(sub+(x.joined?"":" · "+U("待加入")))+'</small></span>'+
      (x.link&&!mine?'<button type="button" class="acc-x" data-acc-relink="'+esc(x.key)+'" aria-label="'+esc(U("给 {n} 新的登录链接",{n:nm}))+'" title="'+esc(U("给 {n} 新的登录链接",{n:nm}))+'">'+ACC_SVG.link+'</button>':'<span class="acc-role">'+esc(x.role==="owner"?U("管理员"):U("同行人"))+'</span>')+
      (mine?'':'<button type="button" class="acc-x" data-acc-rm="'+esc(x.key)+'" aria-label="'+esc(U("移除"))+'" title="'+esc(U("移除"))+'">'+ACC_SVG.x+'</button>')+
    '</div>';
  }).join("")+
  '<form class="acc-in-row" id="accAdd"><input class="field" id="accAddIn" type="email" autocomplete="off" spellcheck="false" autocapitalize="none" placeholder="'+esc(U("添加邮箱"))+'" aria-label="'+esc(U("邮箱"))+'" required>'+
  '<button type="submit" class="btn-secondary">'+esc(U("添加"))+'</button></form><p class="acc-err" id="accErr" role="alert"></p>';
}
/* the ledger's people are the trip's members, so a change here shows on 账本 too */
function membersChanged(j){renderMembers(j);if(state.view==="money"&&hasCreds())loadMoney();}
function loadMembers(){
  var box=$("accMembers");if(!box)return;
  box.hidden=false;box.innerHTML='<p class="acc-note">'+esc(U("载入中…"))+'</p>';
  apiJson("/api/members").then(renderMembers,function(e){box.innerHTML='<p class="acc-err">'+esc(e.detail||U("无法连接行程服务器。"))+'</p>';});
}
function accOpen(on){
  var m=$("accessMenu"),b=$("accessBtn"),box=$("accessBox");
  if(!m||!b||!box||on===!m.hidden)return;
  if(on){curOpen(false);renderAccessMenu();refreshMe().then(function(){if(!m.hidden&&!m.contains(document.activeElement))renderAccessMenu();});}
  b.setAttribute("aria-expanded",on);box.classList.toggle("open",on);m.hidden=!on;
}
/* Ends the login on the server too (waits up to 2 s for it, since lockOut reloads the page). */
function serverLogout(){
  var t=sessionTok();if(!t)return Promise.resolve();
  var req=fetch(planApi()+"/api/auth/logout",{method:"POST",keepalive:true,headers:{Authorization:"Bearer "+t}}).catch(function(){});
  return Promise.race([req,new Promise(function(ok){setTimeout(ok,2000);})]);
}
function signOut(){serverLogout().then(function(){setSession(null);lockOut();});}
if($("accessBtn"))$("accessBtn").addEventListener("click",function(){
  if(!hasCreds()){showSignIn({dismissable:true});return;}
  accOpen($("accessMenu").hidden);
});
if($("accessMenu"))$("accessMenu").addEventListener("click",function(e){
  var iv=e.target.closest("[data-acc-invite]"),cp=e.target.closest("[data-inv-copy]"),gp=e.target.closest("[data-inv-group]"),
    rl=e.target.closest("[data-acc-relink]"),cx=e.target.closest("[data-inv-cancel]");
  function oops(er){infoToast((typeof er.detail==="string"&&U(er.detail))||U("无法连接行程服务器。"));}
  if(iv){
    var ib=$("accInvite"),open=ib.hidden;ib.hidden=!open;iv.setAttribute("aria-expanded",String(open));
    if(open){renderInvite();$("accInvName").focus();loadLinks().catch(oops);}
    return;
  }
  if(cp){copyText(cp.dataset.invCopy,function(ok){if(ok)saidCopied(cp);else accByHand(cp.dataset.invCopy);});return;}
  if(gp){
    if(gp._busy)return;gp._busy=true;
    makeLink({uses:10}).catch(oops).then(function(){gp._busy=false;});
    return;
  }
  if(rl){
    if(rl._busy)return;rl._busy=true;
    apiJson("/api/invites/relink",{key:rl.dataset.accRelink}).then(function(j){
      var url=inviteUrl(j.token),row=rl.classList.contains("acc-row");
      copyText(url,function(ok){
        if(row){accCopied(rl,ok,url);return;}
        if(ok)infoToast(U("登录链接已复制，只能用一次，14 天内有效。"));else accByHand(url);
      });
    },oops).then(function(){rl._busy=false;});
    return;
  }
  if(cx){
    if(!sure(cx,U("停用")))return;
    apiJson("/api/invites/cancel",{id:cx.dataset.invCancel}).then(renderLinks,function(er){oops(er);loadLinks().catch(function(){});});
    return;
  }
  if(e.target.closest("[data-acc-members]")){var mb=$("accMembers");if(mb&&!mb.hidden){mb.hidden=true;}else loadMembers();return;}
  var rm=e.target.closest("[data-acc-rm]");
  if(rm){
    if(!sure(rm,U("移除")))return;
    apiJson("/api/members/remove",{key:rm.dataset.accRm}).then(membersChanged,function(er){var x=$("accErr");if(x)x.textContent=er.detail||U("无法连接行程服务器。");});
    return;
  }
  var so=e.target.closest("[data-acc-signout]");
  if(so){
    var left=myOut().length,why=[left?U("还有 {n} 笔账没同步，退出会丢失。",{n:left}):"",linkUser(sessionUser())?U("退出后需要新链接才能再登录。"):""].filter(Boolean);
    if(why.length&&!sure(so,why.concat(U("仍要退出")).join(en()?" ":""),true))return;
    OUT=OUT.filter(function(o){return myOut().indexOf(o)<0;});store("nt-money-out",OUT);
    accOpen(false);signOut();
  }
});
if($("accessMenu"))$("accessMenu").addEventListener("submit",function(e){
  if(e.target.id==="accInvForm"){
    e.preventDefault();var ni=$("accInvName"),nm=ni.value.trim(),sb=e.target.querySelector("button");if(!nm||sb.disabled)return;
    sb.disabled=true;
    $("accInvErr").textContent="";
    makeLink({uses:1,personal:true,name:nm}).then(function(){sb.disabled=false;ni.value="";},
      function(x){sb.disabled=false;$("accInvErr").textContent=x.detail||U("无法连接行程服务器。");});
    return;
  }
  if(e.target.id!=="accAdd")return;
  e.preventDefault();var inp=$("accAddIn"),er=$("accErr"),v=inp.value.trim();if(!v)return;
  apiJson("/api/members",{email:v,role:"member"}).then(function(j){membersChanged(j);var i2=$("accAddIn");if(i2)i2.focus();},function(x){if(er)er.textContent=x.detail||U("无法连接行程服务器。");});
});
document.addEventListener("pointerdown",function(e){var box=$("accessBox");if(box&&!box.contains(e.target))accOpen(false);});
document.addEventListener("keydown",function(e){var m=$("accessMenu");if(e.key==="Escape"&&m&&!m.hidden)accOpen(false);});

/* ---------- Sign-In Card ----------
   Shown for a private trip, an invite link, or the top bar's 登录 button. Google's own button signs in, or, from a
   personal invite link, a name does (signLink). For Google, inside in-app browsers (WeChat, Instagram, …) Google refuses, so the card says to open the page in a real browser. */
var IN_APP=/MicroMessenger|WeChat|Instagram|FBAN|FBAV|FB_IAB|FBIOS|\bLine\/|KAKAOTALK|Snapchat|TikTok|musical_ly|BytedanceWebview|Twitter|LinkedInApp|Weibo|\bQQ\/|DingTalk|Lark\/|Feishu/i.test(navigator.userAgent||"");
function authOptions(){
  if(AUTHOPT)return Promise.resolve(AUTHOPT);
  return fetch(planApi()+"/api/health",{cache:"no-store"}).then(function(r){return r.ok?r.json():{};}).then(function(j){AUTHOPT=j.auth||{};return AUTHOPT;},function(){return {};});
}
var GSI_P=null;
function loadGsi(){
  if(window.google&&google.accounts&&google.accounts.id)return Promise.resolve();
  if(GSI_P)return GSI_P;
  GSI_P=new Promise(function(ok,no){
    var s=document.createElement("script");s.src="https://accounts.google.com/gsi/client";s.async=true;
    s.onload=function(){ok();};s.onerror=function(){GSI_P=null;no(new Error("gsi"));};document.head.appendChild(s);
  });
  return GSI_P;
}
function closeSignIn(){
  var box=$("lock");if(box&&box.classList.contains("signin"))box.remove();
  if(T)document.documentElement.classList.remove("locked");
}
function signInErr(msg){var er=$("signErr");if(er)er.textContent=msg||"";}
function signInBusy(on){var c=$("signCard");if(c)c.classList.toggle("busy",!!on);}
function showSignIn(o){
  o=o||{};
  var invite=!!(o.invite||PENDING_INVITE);
  var box=$("lock");if(!box){box=document.createElement("div");box.id="lock";document.body.appendChild(box);}
  box.className="lock signin"+(o.dismissable&&T?" overlay":"");
  if(!(o.dismissable&&T))document.documentElement.classList.add("locked");
  var ttl=(T&&(en()&&T.titleEn?T.titleEn:T.title))||(CFG.activeSlug?CFG.activeSlug.toUpperCase():U("私享行程"));
  var u=sessionUser();
  box.innerHTML='<div class="lock-card sign-card" id="signCard" role="dialog" aria-modal="true" aria-labelledby="signTtl">'+
    '<div class="card-top"><span class="eyebrow">'+esc(invite?U("邀请"):U("登录"))+'</span>'+cardLang()+'</div>'+
    '<h1 id="signTtl">'+esc(invite?U("加入「{t}」",{t:ttl}):ttl)+'</h1>'+
    (u?'<p class="sign-as">'+avatarHtml(u,"acc-av")+'<span>'+esc(U("已登录：{e}",{e:u.email||u.name||""}))+'</span><button type="button" class="link-btn" data-sign-out>'+esc(U("换个账号"))+'</button></p>':'')+
    '<div id="signLink"></div>'+
    (IN_APP?'<div class="sign-inapp"'+(invite?' hidden':'')+'><b>'+esc(U("请在 Safari 或 Chrome 中打开"))+'</b>'+
      '<button type="button" class="btn-secondary" data-sign-copy>'+esc(U("复制链接"))+'</button></div>':'')+
    '<div class="sign-google" id="signGoogle"'+(IN_APP?' hidden':'')+'></div>'+
    '<form class="lock-row" id="signDev" hidden><input class="field" id="signDevIn" type="email" placeholder="test@example.com" aria-label="Email" autocomplete="off"><button type="submit" class="btn-secondary">'+esc(U("测试登录"))+'</button></form>'+
    '<div class="load-bar" id="lockLoad" hidden><div class="load-bar-head"><span class="mono" id="lockProgTxt"></span></div><div class="progress-line"><span id="lockProgBar" style="width:15%"></span></div></div>'+
    '<p class="lock-err" id="signErr" role="alert">'+esc(o.msg||"")+'</p>'+
    (o.dismissable&&T?'<button type="button" class="link-btn sign-later" data-sign-later>'+esc(invite?U("先看看公开行程"):U("先不登录"))+'</button>':'')+
    '<a class="sign-priv" href="privacy.html" target="_blank" rel="noopener">'+esc(U("隐私说明"))+'</a>'+
  '</div>';
  box.onclick=function(e){
    if(e.target===box&&o.dismissable&&T){closeSignIn();return;}
    if(e.target.closest("[data-sign-later]")){closeSignIn();return;}
    if(e.target.closest("[data-sign-out]")){serverLogout();setSession(null);wipeLocal();showSignIn(o);return;}
    var cpb=e.target.closest("[data-sign-copy]");
    if(cpb){var url=PENDING_INVITE?inviteUrl(PENDING_INVITE):shareUrl();copyText(url,function(ok){cpb.textContent=ok?U("已复制"):url;});}
  };
  if(invite&&PENDING_INVITE)signLink(box);
  authOptions().then(function(opt){
    var g=$("signGoogle"),dv=$("signDev");
    if(dv&&opt.dev)dv.hidden=false;
    if(!g||IN_APP)return;
    if(!opt.google){g.hidden=true;if(!opt.dev)signInErr(U("这个服务器还没有开启 Google 登录。"));return;}
    loadGsi().then(function(){
      google.accounts.id.initialize({client_id:opt.google,callback:function(r){signInWith("/api/auth/google",{credential:r.credential});},ux_mode:"popup",itp_support:true,use_fedcm_for_button:true});
      google.accounts.id.renderButton(g,{theme:"outline",size:"large",shape:"pill",text:"continue_with",locale:en()?"en":"zh_CN",width:Math.max(220,Math.min(340,(g.clientWidth||300)))});
    },function(){signInErr(U("无法载入 Google 登录，请检查网络后重试。"));});
  });
  var dvf=$("signDev");
  dvf.addEventListener("submit",function(e){e.preventDefault();var v=$("signDevIn").value.trim();if(v)signInWith("/api/auth/dev",{email:v});});
  if(!o.dismissable){var fi=box.querySelector("button,input");if(fi)fi.focus({preventScroll:true});}
}
/* What the invite link in hand allows: join with a name, sign back in as the member it was made for, or (a group
   link, or a server that doesn't know personal links yet) Google only. */
function signLink(box){
  var tok=PENDING_INVITE;
  apiJson("/api/invites/info",{token:tok}).then(function(v){return v;},function(e){return {gone:e.code===410};}).then(function(v){
    var at=$("signLink"),wall=box.querySelector(".sign-inapp"),g=$("signGoogle");
    if(!at||!box.contains(at)||PENDING_INVITE!==tok)return;
    if(v.gone){
      PENDING_INVITE="";
      at.innerHTML='<p class="sign-lede">'+esc(U("这个邀请链接已经用过或过期了。请向行程管理员要一个新的。"))+'</p>';
      if(wall)wall.hidden=true;return;
    }
    if(!v.personal&&!v.relink){if(wall)wall.hidden=false;return;}
    if(v.relink){
      $("signTtl").textContent=U("欢迎回来，{n}",{n:v.name});if(g)g.hidden=true;
      at.innerHTML='<form class="sign-name" id="signName"><button type="submit" class="btn-primary">'+esc(U("进入"))+'</button></form>';
    }else{
      at.innerHTML='<form class="sign-name" id="signName"><label for="signNameIn">'+esc(U("你的名字"))+'</label>'+
        '<input class="field" id="signNameIn" maxlength="24" autocomplete="given-name" required value="'+esc(v.name||"")+'">'+
        '<button type="submit" class="btn-primary">'+esc(U("加入行程"))+'</button></form>'+
        (IN_APP?'':'<div class="sign-or">'+esc(U("或"))+'</div>');
    }
    $("signName").addEventListener("submit",function(e){
      e.preventDefault();var i=$("signNameIn"),n=i?i.value.trim():"";if(i&&!n){i.focus();return;}
      signInWith("/api/auth/link",{name:n});
    });
    (at.querySelector("input")||at.querySelector("button")).focus({preventScroll:true});
  });
}
function signInWith(path,body){
  signInErr("");signInBusy(true);
  if(PENDING_INVITE)body.invite=PENDING_INVITE;
  fetch(planApi()+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}).then(function(r){
    return r.json().catch(function(){return {};}).then(function(j){if(!r.ok){var e=httpErr(r.status);e.detail=j.detail;throw e;}return j;});
  }).then(function(j){
    setSession(j.token,j.user);ME=j;
    if(path==="/api/auth/link")PENDING_INVITE="";/* signing in used the link up */
    return PENDING_INVITE?acceptInvite():j;
  }).then(enterTrip,function(e){
    signInBusy(false);
    var d=e&&e.detail;
    if(d&&d.code==="not_listed"){showNotOnTrip({email:d.email,picture:d.picture});return;}
    signInErr((typeof d==="string"&&U(d))||U("无法连接行程服务器。"));
  });
}
function acceptInvite(){
  var tok=PENDING_INVITE;PENDING_INVITE="";
  return apiJson("/api/invites/accept",{token:tok}).catch(function(e){
    if(!e.code)PENDING_INVITE=tok;/* never reached the server: still good */
    if(e.code===410)infoToast(U("邀请链接已失效，请向行程管理员要新的。"));
    else if(e.code!==401)infoToast((typeof e.detail==="string"&&U(e.detail))||U("无法连接行程服务器。"));
    if(e.code===401)throw e;
    return apiJson("/api/me");
  });
}
/* Someone not on this trip: refused at sign-in (o: {email, picture}), or signed in for another trip (o.signedIn). A trip
   whose itinerary is public lets them carry on as a guest. */
function showNotOnTrip(o){
  var canView=!!T&&ACCESS.visibility==="public-itinerary";
  var box=$("lock");if(!box){box=document.createElement("div");box.id="lock";document.body.appendChild(box);}
  box.className="lock signin"+(canView?" overlay":"");
  document.documentElement.classList.toggle("locked",!canView);
  var ttl=(T&&(en()&&T.titleEn?T.titleEn:T.title))||(CFG.activeSlug?CFG.activeSlug.toUpperCase():"");
  box.innerHTML='<div class="lock-card sign-card not-on" role="dialog" aria-modal="true" aria-labelledby="notTtl">'+
    '<div class="card-top"><span class="eyebrow">'+esc(ttl)+'</span>'+cardLang()+'</div>'+
    '<div class="not-who">'+avatarHtml({email:o.email,picture:o.picture,name:o.name},"acc-av xl")+'<span class="mono">'+esc(o.email||o.name||"")+'</span></div>'+
    '<h1 id="notTtl">'+esc(U("这个账号不在本行程中"))+'</h1>'+
    '<p class="sign-lede">'+esc(o.email?U("请行程管理员添加这个邮箱。"):U("请向行程管理员要邀请链接。"))+'</p>'+
    '<button type="button" class="btn-primary" data-not-switch>'+esc(U("换个账号"))+'</button>'+
    (canView?'<button type="button" class="link-btn sign-later" data-sign-later>'+esc(U("看公开行程"))+'</button>':'')+
    '<a class="sign-priv" href="privacy.html" target="_blank" rel="noopener">'+esc(U("隐私说明"))+'</a>'+
  '</div>';
  box.onclick=function(e){
    if((e.target===box&&canView)||e.target.closest("[data-sign-later]")){closeSignIn();return;}
    if(e.target.closest("[data-not-switch]")){
      if(o.signedIn){serverLogout();setSession(null);wipeLocal();applyAccessUI();}
      if(window.google&&google.accounts&&google.accounts.id)google.accounts.id.disableAutoSelect();
      showSignIn({dismissable:canView});
    }
  };
  var b=box.querySelector("[data-not-switch]");if(b)b.focus({preventScroll:true});
}
/* After signing in (and joining): load what this account may see. */
function enterTrip(j){
  ME=j;if(j.auth)AUTHOPT=j.auth;
  if(j.access!=="member"){
    applyAccessUI();
    var su=j.user||sessionUser()||{};
    showNotOnTrip({email:su.email,picture:su.picture,name:su.name,signedIn:true});return;
  }
  window.__NT_BACKEND_UP=true;
  var ll=$("lockLoad"),lt=$("lockProgTxt"),lb=$("lockProgBar");
  if(ll){ll.hidden=false;lt.textContent=U("正在载入行程…");}
  return fetchPlan(0,function(g,n){if(lt)lt.textContent=U("正在载入行程…")+" "+kb(g,n);if(lb&&n)lb.style.width=Math.min(98,Math.round(g/n*100))+"%";}).then(function(p){
    var wasUp=!!T;
    closeSignIn();
    document.documentElement.classList.remove("locked");
    if(wasUp){
      GINFO_OFF=false;GPHOTOS_OFF=false;
      Object.keys(GINFO).forEach(function(k){if(!GINFO[k]||!Object.keys(GINFO[k]).length)delete GINFO[k];});
      Object.keys(GPHOTOS).forEach(function(k){if(!GPHOTOS[k]||!GPHOTOS[k].length)delete GPHOTOS[k];});
      /* All inside: a view transition runs this later, and until applyPlan the page still counts as a guest's. */
      morph(function(){
        applyPlan(p);
        applyAccessUI();
        if(p.access==="member"){loadVault();loadHotels(true);}
        document.dispatchEvent(new CustomEvent("trip:auth"));
      });
    }else{keepPlan(p);start(p);}
    infoToast(U("欢迎，{n}",{n:firstName()}));
  },function(){signInBusy(false);if(ll)ll.hidden=true;signInErr(U("无法连接行程服务器。"));});
}
window.tripSignIn=function(){showSignIn({dismissable:true});};
var LOCALDEV=/^(\[::1\]|::1|localhost|127\.0\.0\.1)$/.test(location.hostname);
var HAS_API_PARAM=!!new URLSearchParams(location.search).get("api");
function planApi(){
  var a=(CFG.apiBase||"").replace(/\/$/,""),o=new URLSearchParams(location.search).get("api");
  if(o&&/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[\w/-]*)?$/.test(o)){
    var base=o.replace(/\/$/,"");
    if(CFG.activeSlug&&!/\/t\/[^/]+$/.test(base))base+="/t/"+CFG.activeSlug;
    return base;
  }
  return a;
}

var STALL=15000;
function httpErr(n){var e=new Error(n);e.code=n;return e;}
function fetchPlan(stall,progress,path,anon){
  var c=window.AbortController?new AbortController():null,t=null;
  function wait(ms){clearTimeout(t);if(c)t=setTimeout(function(){c.abort();},ms||stall||STALL);}
  wait();
  var url=planApi()+(path||"/api/plan"+(en()?"":"?en=0")),early=window.__PLAN;window.__PLAN=null;
  if(early&&early.url===url&&early.token===(anon?"":sessionTok()))c=early.stop;else early=null;/* index.html asked for it already */
  return (early?early.reply:fetch(url,{cache:"no-cache",signal:c&&c.signal,headers:authHeaders(anon)})).then(function(r){
    if(!r.ok)throw httpErr(r.status);
    var total=+r.headers.get("X-Raw-Length")||0;
    if(!r.body||!r.body.getReader||!window.TextDecoder){wait(60000);return r.json();}
    var rd=r.body.getReader(),dec=new TextDecoder(),txt="",got=0;wait();
    function pump(){return rd.read().then(function(x){
      if(x.done)return JSON.parse(txt+dec.decode());
      got+=x.value.length;txt+=dec.decode(x.value,{stream:true});wait();if(progress)progress(got,total);return pump();
    });}
    return pump();
  }).then(function(p){clearTimeout(t);if(!p||!p.rev||!(path?p.en:p.trip))throw new Error("no plan");window.__NT_BACKEND_UP=true;return p;},function(e){clearTimeout(t);throw e;});
}
function kb(got,total){return Math.round(got/1024)+(total?" / "+Math.round(total/1024):"")+" KB";}

var ENREV=null,enBusy=false;
function keepPlan(p){
  var acc=p.access||ACCESS.role||"member",vis=p.visibility||ACCESS.visibility||"private";
  PLAN={rev:p.rev,last:p.last,access:acc,visibility:vis};
  ACCESS={role:acc,visibility:vis};
  if(p.en){EN=p.en;ENREV=p.rev;}
  storeKept({rev:p.rev,last:p.last,access:acc,visibility:vis,trip:p.trip,en:EN,enRev:ENREV},p.trip);
}
function keepEn(){
  try{var k=JSON.parse(localStorage.getItem(sk("nt-plan")));if(k&&k.rev===PLAN.rev){k.en=EN;k.enRev=ENREV;delete k.lean;storeKept(k,T||k.trip);}}catch(e){}
}
/* The offline copy. With the long guide articles inline (a local preview of trip.json) the plan can pass the browser's storage quota (about 5 MB in Safari):
   then keep it without them (marked lean), so the itinerary still opens offline and the guide falls back to the short
   stories; a lean copy is replaced by the full plan as soon as the backend answers. */
function storeKept(o,full){
  try{localStorage.setItem(sk("nt-plan"),JSON.stringify(o));return;}catch(e){}
  try{
    var drop={},trip={},places={};
    Object.keys((full&&full.places)||{}).forEach(function(id){(full.places[id].guide||[]).forEach(function(g){drop[g[1]]=1;});});
    Object.keys(o.trip.places||{}).forEach(function(id){var x=o.trip.places[id],y={};
      Object.keys(x).forEach(function(k){if(k!=="guide"&&k!=="guideSrc")y[k]=x[k];});places[id]=y;});
    Object.keys(o.trip).forEach(function(k){trip[k]=o.trip[k];});trip.places=places;
    var en={};Object.keys(o.en||{}).forEach(function(k){if(!drop[k])en[k]=o.en[k];});
    localStorage.setItem(sk("nt-plan"),JSON.stringify({rev:o.rev,last:o.last,access:o.access,visibility:o.visibility,trip:trip,en:en,enRev:o.enRev,lean:1}));
  }catch(e){}
}
function ensureEn(later){
  if(!PLAN.rev||ENREV===PLAN.rev||enBusy||!backendAvailable())return;
  if(later&&!en()){setTimeout(function(){ensureEn();},5000);return;}
  enBusy=true;
  fetchPlan(0,null,"/api/plan/en").then(function(j){EN=j.en;ENREV=j.rev;keepEn();if(en())langMorph(function(){rerender(true);});})
    .catch(function(){}).then(function(){enBusy=false;});
}
function staticPlanUrls(){
  var qPlan=LOCALDEV?new URLSearchParams(location.search).get("plan"):null;
  var pUrl=(qPlan&&/^[\w./-]+\.json$/.test(qPlan)&&qPlan.indexOf("..")<0)?qPlan:CFG.planUrl;
  var qEn=LOCALDEV?new URLSearchParams(location.search).get("i18n"):null;
  var eUrl=(qEn&&/^[\w./-]+\.json$/.test(qEn)&&qEn.indexOf("..")<0)?qEn:CFG.i18nUrl;
  return {plan:pUrl,en:eUrl};
}
function fetchJsonPair(pUrl,eUrl){
  return Promise.all([
    fetch(pUrl,{cache:"no-cache"}).then(function(r){if(!r.ok)throw httpErr(r.status);return r.json();}),
    fetch(eUrl,{cache:"no-cache"}).then(function(r){return r.ok?r.json():{};}).catch(function(){return {};})
  ]).then(function(x){return {trip:x[0],en:x[1]||{}};});
}
function publishedPlan(){
  if(!LOCALDEV&&planApi())return Promise.reject(new Error("offline"));
  var bar=$("bootBar"),bytes=$("bootBytes"),urls=staticPlanUrls();
  if(bar)bar.style.width="65%";
  return fetchJsonPair(urls.plan,urls.en).then(function(res){
    if(bar)bar.style.width="100%";if(bytes)bytes.textContent="READY";
    return res;
  });
}

function checkPlan(){
  if(navigator.onLine===false||!backendAvailable())return;
  fetch(planApi()+"/api/plan/rev",{cache:"no-store",headers:authHeaders()}).then(function(r){
    if(r.status===401){if(!LOCALDEV||HAS_API_PARAM)lockOut(true);return null;}
    return r.ok?r.json():null;
  }).then(function(j){
    if(!j||!j.rev)return;
    var tierChanged=(j.access&&j.access!==ACCESS.role)||(j.visibility&&j.visibility!==ACCESS.visibility);
    if(j.rev!==PLAN.rev||PLAN.lean||tierChanged)return fetchPlan().then(applyPlan);
  }).catch(function(){});
}
function applyPlan(p){
  if(!p)return;
  var nextAcc=p.access||ACCESS.role||"member",nextVis=p.visibility||ACCESS.visibility||"private";
  var tierChanged=nextAcc!==ACCESS.role||nextVis!==ACCESS.visibility;
  if(p.rev===PLAN.rev&&!PLAN.lean&&!tierChanged)return;
  var quiet=!PLAN.rev||p.rev===PLAN.rev||tierChanged;
  if(tierChanged)ENREV=null;
  keepPlan(p);
  index(p.trip);
  if(DATES.indexOf(state.date)<0)state.date=DATES[0];
  var D=day();if(state.sel!=null&&(!D||state.sel>=D.segs.length))state.sel=null;
  applyAccessUI();
  rerender();redrawMap();caption();
  ensureEn(true);
  if(!quiet&&!isGuest())planToast(p.last);
}
function infoToast(msg){
  var t=$("planToast");
  if(!t){t=document.createElement("button");t.type="button";t.id="planToast";t.className="plan-toast";document.body.appendChild(t);t.addEventListener("click",function(){t.classList.remove("show");});}
  t.innerHTML=ICON.check+'<span><b>'+esc(msg)+'</b></span>';
  t.classList.add("show");clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove("show");},4500);
}
function planToast(last){
  var t=$("planToast");
  if(!t){t=document.createElement("button");t.type="button";t.id="planToast";t.className="plan-toast";document.body.appendChild(t);t.addEventListener("click",function(){t.classList.remove("show");});}
  t.innerHTML=ICON.check+'<span><b>'+esc(last&&last.by?U("{n} 改了行程",{n:last.by}):U("行程已更新"))+'</b>'+(last&&last.summary?' · <span class="mono">'+esc(last.summary)+'</span>':'')+'</span>';
  t.classList.add("show");clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove("show");},6000);
}
function watchPlan(){
  if(!backendAvailable())return;
  clearInterval(planTimer);planTimer=setInterval(function(){if(document.visibilityState==="visible")checkPlan();},60000);checkPlan();
}
document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible"&&T&&backendAvailable())checkPlan();});
addEventListener("online",function(){if(T&&backendAvailable())checkPlan();});
document.addEventListener("trip:plan",function(){if(T&&backendAvailable())fetchPlan().then(applyPlan).catch(function(){});});

/* Everything of this trip's that only its members may see, off this device. Expenses not sent yet stay (see OUT),
   and so do the assistant's chats when a login merely ran out: chat.js shows them only to whoever had them. */
function wipeLocal(expired){
  ["nt-plan","nt-money","nt-bk-vault","nt-hotels"].concat(expired?[]:"chat-v1").forEach(function(k){try{localStorage.removeItem(sk(k));}catch(e){}});
}
function lockOut(expired){
  VAULT={};VAULT_EDIT="";HOTELS=[];
  setSession(null);
  document.dispatchEvent(new CustomEvent("trip:auth"));
  wipeLocal(expired);location.reload();
}
/* The header (and its 中/EN switch) is hidden behind the trip list and the sign-in card, so their cards
   carry their own switch. The choice is saved like the header's and the page reloads in that language. */
function cardLang(){return '<button type="button" class="card-lang" data-card-lang lang="'+(en()?"zh-Hans":"en")+'">'+(en()?"中文":"English")+'</button>';}
document.addEventListener("click",function(e){
  if(!e.target.closest("[data-card-lang]"))return;
  store("nt-names",en()?"zh":"local");restoreInvite();location.reload();
});
function showLock(msg){showSignIn({msg:msg});}

function start(p){
  ACCESS={role:p.access||"member",visibility:p.visibility||"private"};
  if(p.en&&Object.keys(p.en).length){EN=p.en;ENREV=p.lean?null:"enRev" in p?p.enRev:p.rev;}
  if(p.rev)PLAN={rev:p.rev,last:p.last,access:ACCESS.role,visibility:ACCESS.visibility,lean:!!p.lean};
  boot(p.trip);watchPlan();ensureEn(true);
  document.dispatchEvent(new CustomEvent("trip:auth"));
  refreshMe();
  if(PENDING_INVITE)showSignIn({invite:true,dismissable:true});
}

/* ---------- Trip List (Shown When `?trip=` Is Omitted) ----------
   The bare page lists the trips on the backend (GET <apiRoot>/api/trips: title, dates and countries only)
   and asks for nothing: access codes belong to each trip, asked when one is opened. A hidden trip opens
   only from its own link. */
function gateApiRoot(){
  var o=new URLSearchParams(location.search).get("api");
  if(o&&/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[\w/-]*)?$/.test(o))return o.replace(/\/$/,"");
  return (CFG.apiRoot||"").replace(/\/t\/[^/]+\/?$/,"").replace(/\/$/,"");
}
function tripHref(slug){
  var qApi=new URLSearchParams(location.search).get("api");
  return "?trip="+encodeURIComponent(slug)+(qApi?"&api="+encodeURIComponent(qApi):"")+"#all";
}
function gateTrip(t,today){
  var a=t.dates.start,b=t.dates.end,when="",tag="";
  if(a&&b){
    var n=daysBetween(a,b)+1;
    when=a.slice(0,4)+"/"+md(a)+" – "+(a.slice(0,4)===b.slice(0,4)?"":b.slice(0,4)+"/")+md(b)+" · "+U("{n} 天",{n:n});
    if(today>b)tag=U("已结束");else if(today>=a)tag=U("进行中");else tag=U("还有 {n} 天",{n:daysBetween(today,a)});
  }
  var cc=(t.countries||[]).map(function(c){return en()?(c.en||c.zh):(c.zh||c.en);}).filter(Boolean).join(" · ");
  return '<a class="gate-trip'+(today>b?" past":"")+'" href="'+esc(tripHref(t.slug))+'">'+
    '<span class="gate-main"><b>'+esc(en()&&t.titleEn?t.titleEn:t.title)+'</b>'+
      (when?'<span class="gate-when m-num">'+esc(when)+'</span>':'')+
      (cc?'<span class="gate-cc">'+esc(cc)+'</span>':'')+'</span>'+
    (tag?'<span class="gate-tag">'+esc(tag)+'</span>':'')+ICON.chev+'</a>';
}
function showTripGate(){
  document.title=U("我们的旅行");
  document.documentElement.lang=en()?"en":"zh-Hans";
  if($("brandName"))$("brandName").textContent="Trip";
  if($("bootState"))$("bootState").hidden=true;
  if($("mapCol"))$("mapCol").hidden=true;
  if($("stripWrap"))$("stripWrap").hidden=true;
  if($("curBox"))$("curBox").hidden=true;
  if($("askBtn"))$("askBtn").hidden=true;
  var nt=document.querySelector(".nav-tabs");if(nt)nt.hidden=true;

  var box=$("lock");if(!box){box=document.createElement("div");box.id="lock";box.className="lock";document.body.appendChild(box);}
  document.documentElement.classList.add("locked");
  box.innerHTML='<div class="lock-card gate-card">'+
    '<div class="card-top"><span class="eyebrow">'+esc(U("全部行程"))+'</span>'+cardLang()+'</div>'+
    '<h1>'+esc(U("我们的旅行"))+'</h1>'+
    '<div class="gate-list" id="gateList"><p class="gate-note">'+esc(U("载入中…"))+'</p></div>'+
  '</div>';
  var list=$("gateList");
  var root=gateApiRoot();
  function none(msg){list.innerHTML='<p class="gate-note">'+esc(msg)+'</p>';}
  if(!root){none(U("请打开同行人分享的行程链接。"));return;}
  fetch(root+"/api/trips").then(function(r){if(!r.ok)throw httpErr(r.status);return r.json();}).then(function(j){
    var trips=(j&&j.trips)||[],today=homeToday();
    if(!trips.length){none(U("暂时还没有行程。"));return;}
    /* Upcoming and current trips first (soonest on top), finished ones after (latest on top). */
    var live=trips.filter(function(t){return !(t.dates.end&&today>t.dates.end);}),past=trips.filter(function(t){return t.dates.end&&today>t.dates.end;}).reverse();
    list.innerHTML=live.concat(past).map(function(t){return gateTrip(t,today);}).join("");
  }).catch(function(){none(U("无法连接行程服务器。")+" "+U("请打开同行人分享的行程链接。"));});
}

applyTheme();
applyNames();
applyStatic();
paintOnline();

if(CFG.mode==="gate"){
  showTripGate();
  return;
}

/* The token goes back into the address before a reload, or the reload would lose the invite. */
function restoreInvite(){
  if(!PENDING_INVITE||/[#&]invite=/i.test(location.hash))return;
  try{history.replaceState(null,"",location.pathname+location.search+(location.hash?location.hash+"&":"#")+"invite="+encodeURIComponent(PENDING_INVITE));}catch(e){}
}
/* Invite link (`#invite=<token>`, also after other hash parts): take the token and remove it from the address at
   once, so sharing the page's URL later never passes the invite on. */
(function extractInvite(){
  var raw=(location.hash||"").replace(/^#/,"");
  if(!raw)return;
  var parts=raw.split("&"),keep=[];
  parts.forEach(function(seg){
    if(/^invite=/i.test(seg)){
      try{PENDING_INVITE=decodeURIComponent(seg.slice(7)).trim();}catch(e){PENDING_INVITE=seg.slice(7).trim();}
    }else if(seg){
      keep.push(seg);
    }
  });
  if(PENDING_INVITE){
    var cleanHash=keep.length?("#"+keep.join("&")):"";
    try{history.replaceState(null,"",location.pathname+location.search+cleanHash);}catch(e){}
  }
})();

function fetchProgress(g,n){
  var bb=$("bootBytes"),br=$("bootBar");
  if(bb)bb.textContent=kb(g,n);
  if(br&&n)br.style.width=Math.min(96,Math.max(20,Math.round(g/n*100)))+"%";
}
/* The trip couldn't load at all (no saved copy to fall back on): replace the loading bar and skeletons with a
   plain explanation and a way out, so it doesn't look like it's still loading. Offline, it reloads by itself
   once the connection is back. */
/* On a device in the server's own Tailscale network the server has a private address, and Chrome lets a public
   page reach one only with the person's permission. Resolves to the permission when they (or Chrome) said no. */
function lanDenied(){
  if(!navigator.permissions||!navigator.permissions.query)return Promise.resolve(null);
  return navigator.permissions.query({name:"local-network-access"}).then(function(p){return p.state==="denied"?p:null;},function(){return null;});
}
function bootFail(code,blocked){
  var bs=$("bootState");if(!bs)return;
  restoreInvite();
  var offline=navigator.onLine===false,missing=code===404;
  var kind=missing?"missing":offline?"offline":blocked?"blocked":"down";
  document.documentElement.classList.add("boot-failed");
  var why=kind==="down"?'<ul class="bf-why">'+
      '<li>'+esc(U("服务器可能在重启或更新，通常一两分钟就好。"))+'</li>'+
      '<li>'+esc(U("浏览器插件（比如广告拦截）或 App 内置浏览器可能拦住了连接，换 Safari 或 Chrome 打开试试。"))+'</li>'+
      '<li>'+esc(U("网络可能不稳定，换个网络或稍后再试。"))+'</li>'+
    '</ul>':'';
  var t={
    down:[U("连接失败"),U("暂时连不上行程服务器"),U("行程放在我们自己的小服务器上，这次没能连上。可能是：")],
    blocked:[U("连接失败"),U("浏览器拦住了连接"),U("点地址栏左边的图标，允许访问本地网络，页面会自动重新载入。")],
    offline:[U("离线"),U("没信号……派蒙先吃会儿零食"),U("这台设备上还没有保存过这个行程。联网后页面会自动重新载入。")],
    missing:[U("找不到行程"),U("咦？这里什么都没有！"),U("链接可能不完整，或者行程已经改名。请检查链接，或向发链接的人要一个新的。")]
  }[kind];
  var pm={down:"paimon-dizzy",blocked:"paimon-dizzy",offline:"paimon-snack",missing:"paimon-shock"}[kind];
  bs.innerHTML='<div class="boot-fail bf-'+kind+'" role="alert">'+
    /* Paimon stands in for the icon: snacking while there's no signal, startled at a missing trip, dizzy when the server is down */
    '<picture><source srcset="img/genshin/'+pm+'-still.webp" media="(prefers-reduced-motion: reduce)"><img class="bf-paimon" src="img/genshin/'+pm+'.webp" alt=""></picture>'+
    '<span class="eyebrow">'+esc(t[0])+'</span>'+
    '<h2>'+esc(t[1])+'</h2>'+
    '<p>'+esc(t[2])+'</p>'+why+
    '<div class="bf-acts">'+
      (missing?'<a class="btn-primary" href="./">'+esc(U("查看全部行程"))+'</a>'
        :'<button type="button" class="btn-primary" data-bf-retry>'+esc(U("重试"))+'</button>')+
      (kind==="down"?'<button type="button" class="btn-secondary" data-bf-copy>'+esc(U("复制链接"))+'</button>':'')+
    '</div></div>';
  bs.hidden=false;
  bs.onclick=function(e){
    if(e.target.closest("[data-bf-retry]")){var b=e.target.closest("[data-bf-retry]");b.disabled=true;b.textContent=U("载入中…");location.reload();return;}
    var cp=e.target.closest("[data-bf-copy]");
    if(cp)copyText(location.href,function(ok){cp.textContent=ok?U("已复制"):location.href;});
  };
  if(offline)addEventListener("online",function(){location.reload();},{once:true});
  if(kind==="down")lanDenied().then(function(p){
    if(!p)return;
    bootFail(code,true);
    p.onchange=function(){if(p.state!=="denied")location.reload();};
  });
}
function loadFromBackend(inviteExpired){
  var hadLogin=hasCreds();
  return fetchPlan(LOCALDEV?3500:0,fetchProgress).then(function(p){
    keepPlan(p);
    start(p);
    if(inviteExpired&&isGuest())infoToast(U("邀请链接已失效，当前以访客视图浏览"));
  }).catch(function(e){
    var strictAuth=!LOCALDEV||HAS_API_PARAM;
    if(e.code===403&&sessionTok()&&strictAuth){
      /* Signed in, but not on this private trip's member list. */
      window.__NT_BACKEND_UP=false;
      var su=sessionUser()||{},notOn=function(){showNotOnTrip({email:su.email,picture:su.picture,name:su.name,signedIn:true});};
      if(PENDING_INVITE)return acceptInvite().then(function(j){return j.access==="member"?loadFromBackend(false):notOn();},function(){showLock("");});
      notOn();return;
    }
    if((e.code===401||e.code===403)&&hadLogin&&strictAuth){
      infoToast(U("登录已过期，请重新登录。"));
      setSession(null);
      return fetchPlan(0,fetchProgress,"",true).then(function(p){
        keepPlan(p);start(p);
      },function(e2){
        window.__NT_BACKEND_UP=false;
        if(e2.code===401||e2.code===403){showLock("");return;}
        bootFail(e2&&e2.code);
      });
    }
    window.__NT_BACKEND_UP=false;
    if((e.code===401||e.code===403)&&strictAuth){showLock("");return;}
    if(e.code===404&&strictAuth){showLock(U("找不到该行程，请检查链接或行程代号。"));return;}
    return publishedPlan().then(start).catch(function(e3){
      console.error(e3);
      bootFail(e3&&e3.code);
    });
  });
}

var kept=null;try{kept=JSON.parse(localStorage.getItem(sk("nt-plan")));}catch(e){}
var HAS_CUSTOM_PLAN=!!(LOCALDEV&&new URLSearchParams(location.search).get("plan"));
var signedInHere=hasCreds();
var cacheMatchesTier=!!(kept&&kept.trip&&(signedInHere?kept.access!=="public":kept.access==="public"));

if(!planApi()||(LOCALDEV&&!HAS_API_PARAM&&(!signedInHere&&!PENDING_INVITE||HAS_CUSTOM_PLAN))){
  /* Standalone static JSON mode or local preview */
  window.__NT_BACKEND_UP=false;
  publishedPlan().then(start).catch(function(e){
    console.error(e);
    bootFail(e&&e.code);
  });
}else if(PENDING_INVITE&&sessionTok()){
  /* Already signed in on this device: join straight away, then load what the trip now shows. */
  acceptInvite().then(function(){return loadFromBackend(false);},function(){return loadFromBackend(false);});
}else if(cacheMatchesTier){
  start(kept);
}else{
  loadFromBackend(false);
}
})();
