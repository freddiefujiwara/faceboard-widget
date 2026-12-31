import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
const require=createRequire(import.meta.url);
const W=require("../scriptable/FaceboardWidget.js");
const feed=JSON.parse(readFileSync(new URL("../protocol/sample.json",import.meta.url)));
const clone=()=>structuredClone(feed);
const base=(type,more={})=>({id:"extra",type,x:10,y:10,w:60,h:20,...more});
const board=(o,other={})=>({schema:2,demo:true,objects:[o],...other});
test("three launcher types, URL security and magic-link fragments",()=>{
  assert.equal(W.validFeed(feed),true);
  for(const v of [null,{}, {...feed,version:2},{...feed,slots:null},{...feed,slots:[]},
    // Legacy top-level form is rejected, with or without slots.
    {version:1,board:feed.slots[0].board,launchers:feed.slots[1].launchers},
    {...feed,board:feed.slots[0].board},{...feed,boardUrl:"https://example.com/board"},
    {...feed,launchers:feed.slots[1].launchers},{...feed,mode:"grid"},{...feed,columns:4}])assert.equal(W.validFeed(v),false);
  for(const l of [{name:""},{name:42},{name:"x".repeat(41)},{icon:"http://x"},{type:"bogus"},{url:"javascript://x"}]){
    const f=clone();Object.assign(f.slots[1].launchers[0],l);assert.equal(W.validFeed(f),false);
  }
  for(const u of [null,"http://example.com","https://","https://a/b c","https://a\\b","https://u:p@a","https://a/#magic"])assert.equal(W.httpsUrl(u),false);
  assert.ok(W.httpsUrl("https://[::1]:443/a?x=y"));
  assert.ok(W.validTarget("web","https://a/#magic=abc"));
  assert.equal(W.validTarget("web","file://x"),false);
  for(const u of ["scriptable:///run/evil","shortcuts://run-shortcut?name=x","file://x","https://a","tel://1","no-scheme","comgooglemaps:// x",null,"x".repeat(2049)])assert.equal(W.validTarget("app",u),false);
  assert.ok(W.validTarget("app","comgooglemaps://"));
  assert.ok(W.validTarget("app","prefs:root"));
  assert.ok(W.validTarget("app","app-prefs:root"));
  for(const u of ["app-prefs://","prefs:root=General","prefs:root&path=Privacy","app-prefs:root=General","app-prefs://root=General","app-prefs://?root=General","prefs://","app-prefs://privacy","app-prefs:root=General"])assert.equal(W.validTarget("app",u),false);
  assert.ok(W.validTarget("shortcut","shortcuts://run-shortcut?name=Demo%20Menu"));
  assert.equal(W.validTarget("shortcut","shortcuts://run-shortcut?name=x&input=y"),false);
  assert.equal(W.validTarget("other","comgooglemaps://"),false);
  assert.equal(W.tapUrl({type:"app",url:"comgooglemaps://"}),"comgooglemaps://");
  assert.equal(W.tapUrl({type:"shortcut",url:"shortcuts://run-shortcut?name=Demo"}),"shortcuts://run-shortcut?name=Demo");
  assert.equal(W.tapUrl({type:"web",url:"https://a/#magic=x"}),W.webTap("https://a/#magic=x"));
  assert.equal(W.tapUrl({type:"web",url:"https://a/"}),"https://a/");
  assert.equal(W.tapUrl({type:"app",url:"prefs:root"}),"App-prefs:");
  assert.equal(W.tapUrl({type:"app",url:"app-prefs:root"}),"App-prefs:");
});
test("board validation rejects malformed content and supports static shapes",()=>{
  for(const b of [null,{schema:9},{schema:2,demo:false},{schema:2,demo:true,orientation:"other",objects:[]},{schema:2,demo:true,objects:null},{schema:2,demo:true,objects:Array(51).fill(base("rect"))},board(null),board(base("rect",{id:42})),board(base("rect",{id:"bad id"})),{schema:2,demo:true,objects:[base("rect"),base("ellipse")]},board(base("unknown")),board(base("ellipse"),{schema:1}),board(base("rect",{x:NaN})),board(base("rect",{x:-3})),board(base("rect",{y:-3})),board(base("rect",{w:0})),board(base("rect",{h:0})),board(base("line",{w:0,h:0})),board(base("rect",{color:42})),board(base("rect",{color:"red"})),board(base("text",{text:42})),board(base("text",{text:"x".repeat(201)})),board(base("image")),board(base("image",{src:"x".repeat(120001)})),board(base("image",{src:"https://x"})),board(base("polygon",{points:null})),board(base("polygon",{points:[]})),board(base("polygon",{points:Array(129).fill([0,0])})),board(base("polygon",{points:[[0,0],[0,1],null]})),board(base("polygon",{points:[[0,0],[1,1],[0]]})),board(base("polygon",{points:[[0,0],[1,1],[0,NaN]]})),board(base("polygon",{points:[[0,0],[1,1],[0,-1]]})),board(base("polygon",{points:[[0,0],[1,1],[0,2]]}))])assert.equal(W.validBoard(b),false);
  assert.equal(W.validBoard(board(base("line",{w:0,h:20}))),true);
  assert.equal(W.validBoard(board(base("line",{w:-10,h:0}))),true);
  assert.equal(W.validBoard(board(base("rect"),{schema:1})),true);
  assert.equal(W.validBoard(board(base("text"))),true);
  mocks();assert.equal(W.drawBoard(board(base("text"))).ops[0][1],"");
  assert.equal(W.validBoard(board(base("image",{src:"data:image/png;base64,aA=="}))),true);
  assert.equal(W.validBoard(board(base("polygon",{points:[[0,0],[0,1],[1,1]]}))),true);
  const f=clone();delete f.slots[0].url;assert.equal(W.validFeed(f),true);
  const noIcon=clone();delete noIcon.slots[1].launchers[0].icon;assert.equal(W.validFeed(noIcon),true);
  assert.equal(W.feedTheme(feed),"muted");
  const grid=clone();grid.slots[1].type="icon-grid";assert.equal(W.validFeed(grid),false);
  grid.slots[1].launchers.forEach(l=>l.icon="https://example.com/i.png");assert.equal(W.validFeed(grid),true);
  for(const c of [0,9,2.5,"4"]){const f=clone();f.slots[1].columns=c;assert.equal(W.validFeed(f),false);}
  const few=clone();few.slots[1].launchers=few.slots[1].launchers.slice(0,5);few.slots[1].columns=2;assert.equal(W.validFeed(few),true);
  const many=clone();many.slots[1].launchers=Array(65).fill(many.slots[1].launchers[0]);assert.equal(W.validFeed(many),false);
  const slotFeed={version:1,theme:"muted",slots:[
    {type:"board",board:feed.slots[0].board,url:"https://example.com/board",weight:430},
    {type:"text-grid",launchers:feed.slots[1].launchers,columns:4,weight:770}]};
  assert.equal(W.validFeed(slotFeed),true);
  assert.equal(W.feedSlots(slotFeed),slotFeed.slots);
  assert.equal(W.feedTheme(slotFeed),"muted");assert.equal(W.feedDirection(slotFeed),"vertical");
  assert.deepEqual(W.feedWebTargets(slotFeed).slice(0,2),["https://example.com/board",feed.slots[1].launchers[0].url]);
  for(const bad of [{slots:[]},{slots:Array(9).fill({type:"text",text:"x"})},{slots:[null]},
    {slots:[{type:"bogus"}]},{slots:[{type:"text",text:42}]},{slots:[{type:"text",text:"x".repeat(201)}]},
    {slots:[{type:"board",board:null}]},{slots:[{type:"icon-grid",launchers:feed.slots[1].launchers}]},{slots:[{type:"icon-grid",launchers:feed.slots[1].launchers,columns:0}]},
    {slots:[{type:"text-grid",launchers:[],columns:4}]},{slots:[{type:"text-grid",launchers:feed.slots[1].launchers,columns:9}]},
    {slots:[{type:"text",text:"x",weight:0}]},{slots:[{type:"text",text:"x",weight:"1"}]},
    {slots:[{type:"text",text:"x",url:"http://x"}]},{theme:"bogus",slots:slotFeed.slots},
    {direction:"diagonal",slots:slotFeed.slots},{widgetUrl:"http://x",slots:slotFeed.slots}]){
    assert.equal(W.validFeed({version:1,...bad}),false);
  }
  const badIcon=clone();badIcon.slots[1].launchers[0].icon="http://x";assert.equal(W.validFeed(badIcon),false);
  const g=clone();delete g.widgetUrl;assert.equal(W.validFeed(g),true);
  const h=clone();h.widgetUrl="http://x";assert.equal(W.validFeed(h),false);
});
class Size{constructor(width,height){Object.assign(this,{width,height})}}
class Rect{constructor(x,y,width,height){Object.assign(this,{x,y,width,height})}}
class Point{constructor(x,y){Object.assign(this,{x,y})}}
class Color{constructor(hex){this.hex=hex}static dynamic(light,dark){return {light,dark}}}
class Path{addLines(p){this.points=p}closeSubpath(){this.closed=true}}
class DrawContext{
  constructor(){this.ops=[]}
  setFillColor(c){this.color=c}fillRect(r){this.ops.push(["rect",r])}fillEllipse(r){this.ops.push(["ellipse",r])}
  addPath(p){this.path=p}fillPath(){this.ops.push(["polygon",this.path])}
  setStrokeColor(){}setLineWidth(){}strokePath(){this.ops.push(["line",this.path])}
  setTextColor(){}setFont(){}setTextAlignedCenter(){this.align="center"}setTextAlignedLeft(){this.align="left"}
  drawTextInRect(t,r){this.ops.push(["text",t,r,this.align])}
  drawImageInRect(i,r){this.ops.push(["image",i,r])}getImage(){return {ops:this.ops,size:this.size}}
}
class Stack{
  constructor(){this.children=[]}
  addStack(){const s=new Stack();this.children.push(s);return s}
  layoutHorizontally(){this.axis="h"}layoutVertically(){this.axis="v"}centerAlignContent(){}setPadding(...p){this.padding=p}
  addSpacer(n){this.children.push({gap:n})}
  addImage(i){const o={image:i,centerAlignImage(){}};this.children.push(o);return o}
  addText(t){const o={text:t,centerAlignText(){}};this.children.push(o);return o}
  async presentExtraLargePortrait(){events.push("preview");if(failPreview)throw Error("unsupported")}
  async presentLarge(){events.push("large-preview")}
}
let files,events,failPreview,fetchFail,iconFail,fsFail,writeFail,keyFail,requests;
function mocks(){
  files=new Map();events=[];failPreview=fetchFail=iconFail=fsFail=writeFail=keyFail=false;requests=[];
  globalThis.Size=Size;globalThis.Rect=Rect;globalThis.Point=Point;globalThis.Color=Color;globalThis.Path=Path;globalThis.DrawContext=DrawContext;globalThis.ListWidget=Stack;
  globalThis.Font={systemFont:n=>n,mediumSystemFont:n=>n};
  globalThis.Data={fromBase64String:x=>x};globalThis.Image={fromData:x=>x};
  globalThis.FileManager={local:()=>{
    if(fsFail)throw Error("cache unavailable");
    return {cacheDirectory:()=>"/c",joinPath:(a,b)=>a+"/"+b,fileExists:p=>files.has(p),readString:p=>files.get(p),writeString:(p,v)=>{if(writeFail)throw Error("disk");files.set(p,v)},readImage:p=>files.get(p),writeImage:(p,v)=>{if(writeFail)throw Error("disk");files.set(p,v)}};
  }};
  globalThis.Keychain={contains:()=>{if(keyFail)throw Error("keychain");return true},get:()=>"https://example.com/feed?token=demo"};
  globalThis.Request=class{constructor(url){this.url=url;requests.push(url)}async loadJSON(){if(fetchFail)throw Error("offline");return feed}async loadImage(){if(iconFail)throw Error("offline");return {bitmap:this.url}}};
  globalThis.Device={screenSize:()=>({width:440,height:956})};
  globalThis.config={runsInWidget:true,widgetFamily:"extraLargePortrait"};
  globalThis.args={queryParameters:{}};
  globalThis.Script={setWidget:w=>events.push(w),complete:()=>events.push("complete")};
  globalThis.Safari={open:url=>events.push(url)};
}
test("real Board JSON sample renders plus all static shapes at scale",()=>{
  mocks();
  const art=W.drawBoard(feed.slots[0].board);
  assert.equal(art.size.width,1200);
  assert.equal(art.ops.length,feed.slots[0].board.objects.length);
  assert.ok(art.ops.some(x=>x[0]==="polygon"));
  const b=board(base("rect"),{orientation:"portrait"});
  b.objects.push(base("line",{id:"line",w:0,h:20}),base("text",{id:"text"}),base("image",{id:"image",src:"data:image/png;base64,aA=="}));
  assert.deepEqual(W.drawBoard(b).ops.map(x=>x[0]),["rect","line","text","image"]);
  assert.equal(W.fitBoard(b,200,200).height,200);
  globalThis.Image.fromData=()=>{throw Error("bad image")};assert.deepEqual(W.drawBoard(b).ops.map(x=>x[0]),["rect","line","text"]);
  assert.equal(W.fitBoard(feed.slots[0].board,200,200).width,200);
  assert.equal(W.layoutFor("medium",440),null);
  assert.equal(W.layoutFor("extraLargePortrait",1000).width,360);
  assert.equal(W.layoutFor("large",100).width,180);
  assert.ok(W.layoutFor("extraLarge",440));
  const smaller=W.layoutFor("extraLargePortrait",402);
  assert.equal(smaller.width,322);
  assert.ok(smaller.height<600&&smaller.portrait&&smaller.canvas.h===1200);
  const compact=W.layoutFor("large",440);
  assert.equal(compact.width,344);
  assert.deepEqual(compact.canvas,{w:1000,h:1000});assert.deepEqual(W.layoutFor("extraLarge",440).canvas,{w:1200,h:675});
  
  
});
test("cache, data and icons handle offline or invalid sources",async()=>{
  mocks();assert.equal(W.readFeedUrl(),"https://example.com/feed?token=demo");
  assert.equal(W.readCache(),null);assert.equal(await W.loadFeed(W.readFeedUrl()),feed);
  assert.equal(requests[0],"https://example.com/feed?token=demo");
  assert.deepEqual(W.readCache(),feed);
  fetchFail=true;assert.deepEqual(await W.loadFeed(W.readFeedUrl()),feed);
  fetchFail=false;globalThis.Request=class{async loadJSON(){return {version:9}}};assert.deepEqual(await W.loadFeed(W.readFeedUrl()),feed);
  files.set("/c/faceboard-widget-last.json","{}");assert.equal(W.readCache(),null);
  files.set("/c/faceboard-widget-last.json","{");assert.equal(W.readCache(),null);
  globalThis.Keychain.contains=()=>false;assert.equal(W.readFeedUrl(),null);
  globalThis.Keychain.contains=()=>true;globalThis.Keychain.get=()=>"http://x";assert.equal(W.readFeedUrl(),null);
  keyFail=true;globalThis.Keychain.contains=()=>{throw Error("locked")};assert.equal(W.readFeedUrl(),null);
  mocks();const u="https://example.com/icon.png";
  assert.match(W.iconKey(u),/^faceboard-icon-[a-f0-9]+-\d+\.png$/);
  assert.ok(await W.loadIcon(u));assert.equal(requests.length,1);assert.ok(await W.loadIcon(u));assert.equal(requests.length,1);
  files.set("/c/"+W.iconKey(u),null);assert.ok(await W.loadIcon(u));
  iconFail=true;assert.equal(await W.loadIcon("https://example.com/no.png"),null);
  fsFail=true;iconFail=false;assert.ok(await W.loadIcon(u));assert.equal(W.readCache(),null);W.writeCache(feed);
  fsFail=false;writeFail=true;assert.ok(await W.loadIcon("https://example.com/new.png"));
});
test("entry point constructs portrait Board JSON slices with each tap target; no auto launches",async()=>{
  mocks();await W.main();const widget=events[0];
  assert.equal(events[1],"complete");assert.equal(widget.url,undefined); // cell links win over whole-widget target
  const layout=W.layoutFor("extraLargePortrait",440);
  assert.equal(layout.width,360);assert.equal(layout.height,600);assert.equal(layout.portrait,true);
  assert.deepEqual(widget.padding,[0,0,0,0]);
  const outer=widget.children[0].children[1];
  assert.equal(outer.axis,"v");assert.equal(outer.children.length,2);
  const top=outer.children[0];
  assert.equal(top.url,W.webTap(feed.slots[0].url));
  assert.equal(top.size.width,337.5);assert.equal(top.size.height,215);
  assert.equal(top.backgroundImage.size.width,675);assert.equal(top.backgroundImage.size.height,430);
  assert.equal(top.backgroundColor.hex,"#121A20");
  const cells=outer.children[1].children.flatMap(r=>r.children.filter(c=>c instanceof Stack));
  assert.equal(cells.length,16);
  assert.deepEqual(cells.map(x=>x.url),feed.slots[1].launchers.map(W.tapUrl));
  for(const [index,cell] of cells.entries()){
    assert.equal(cell.size.width,84.375);assert.ok(Math.abs(cell.size.height-96.25)<0.001);
    assert.equal(cell.backgroundColor.hex,"#121A20");
    // Slice is a background image, not an image element in the tap path.
    assert.ok(cell.children.every(c=>!("image" in c)));
    assert.equal(cell.backgroundImage.size.width,168.75);
    assert.ok(Math.abs(cell.backgroundImage.size.height-192.5)<0.001);
    const texts=cell.backgroundImage.ops.filter(x=>x[0]==="text").map(x=>x[1]);
    assert.ok(texts.includes(feed.slots[1].launchers[index].name));
  }
  const total=top.size.height+4*cells[0].size.height;
  assert.ok(total>=590&&total<=610);
  const count=requests.length;assert.equal(count,1);
  events=[];await W.main();assert.equal(requests.length,count+1);
  mocks();globalThis.Keychain.contains=()=>false;await W.main();assert.equal(events[0].url,"scriptable:///run/FaceboardWidgetSetup");assert.equal(requests.length,0);
  mocks();fetchFail=true;await W.main();assert.equal(events[0].url,"scriptable:///run/FaceboardWidgetSetup");
  mocks();globalThis.config.widgetFamily="small";await W.main();assert.equal(events[0].url,"scriptable:///run/FaceboardWidgetSetup");
});
test("composeSlots builds portrait canvas, text-only launchers, dimmed board",()=>{
  mocks();
  const f=clone();f.slots[1].launchers[0].name="カメラ設定画面";
  const layout=W.layoutFor("extraLargePortrait",440);
  const {board,regions,palette}=W.composeSlots(f,layout,[]);
  assert.equal(board.orientation,"portrait");
  assert.equal(W.drawBoard(board).size.width,675);assert.equal(W.drawBoard(board).size.height,1200);
  assert.equal(regions.length,2);assert.equal(regions[0].h,430);assert.equal(regions[1].y,430);
  const names=board.objects.filter(o=>o.id.includes("launcher"));
  assert.deepEqual(names.map(o=>o.text),f.slots[1].launchers.map(l=>l.name));
  assert.ok(names.every(o=>o.type==="text"&&o.color==="#A8BCC6"));
  assert.ok(names[0].h<34);
  assert.equal(board.objects[0].color,"#121A20");assert.equal(palette.dim,true);
  assert.ok(board.objects.some(o=>o.id.endsWith("dim")&&o.alpha===0.28));
  const slice=W.drawBoard(board,{x:0,y:430,w:168.75,h:192.5});
  assert.equal(slice.size.width,168.75);assert.equal(slice.size.height,192.5);
  const portraitFeed=clone();portraitFeed.slots[0].board={schema:2,demo:true,orientation:"portrait",objects:[{id:"b",type:"rect",x:0,y:0,w:675,h:1200,color:"#334455"}]};
  assert.equal(W.composeSlots(portraitFeed,layout,[]).board.objects[1].h,430);
});
test("slot patterns: two boards, horizontal, grid only, text only",async()=>{
  mocks();
  const layout=W.layoutFor("extraLargePortrait",440);
  const twoBoards={version:1,slots:[
    {type:"board",board:feed.slots[0].board,weight:1},
    {type:"board",board:feed.slots[0].board,url:"https://example.com/two",weight:2}]};
  const w=await W.buildWidget(twoBoards,layout);
  const outer=w.children[0].children[1];
  assert.equal(outer.children.length,2);
  assert.equal(outer.children[0].size.height,200);
  assert.equal(outer.children[1].size.height,400);
  assert.equal(outer.children[1].url,W.webTap("https://example.com/two"));
  const horizontal={version:1,direction:"horizontal",slots:[
    {type:"text",text:"左",weight:1},
    {type:"text-grid",launchers:feed.slots[1].launchers.slice(0,4),columns:2,weight:1}]};
  const hw=await W.buildWidget(horizontal,W.layoutFor("extraLarge",440));
  const houter=hw.children[0].children[1];
  assert.equal(houter.axis,"h");assert.equal(houter.children.length,2);
  assert.ok(houter.children[0].backgroundImage.ops.some(x=>x[0]==="text"&&x[1]==="左"));
  const gridOnly={version:1,slots:[{type:"icon-grid",launchers:feed.slots[1].launchers.map(l=>({...l,icon:"https://example.com/i.png"}))}]};
  const gw=await W.buildWidget(gridOnly,layout);
  const gcells=gw.children[0].children[1].children[0].children.flatMap(r=>r.children.filter(c=>c instanceof Stack));
  assert.deepEqual(gcells.map(x=>x.url),feed.slots[1].launchers.map(W.tapUrl));
  assert.ok(gcells[0].backgroundImage.ops.some(x=>x[0]==="image"));
  const textOnly={version:1,theme:"muted",slots:[{type:"text",text:"おやすみなさい"}]};
  const tw=await W.buildWidget(textOnly,layout);
  assert.equal(tw.backgroundColor.hex,"#121A20");
  assert.ok(tw.children[0].children[1].children[0].backgroundImage.ops.some(x=>x[0]==="text"&&x[1]==="おやすみなさい"));
});
test("board plus icon-grid keeps Board JSON plus icon launchers, any count and columns",async()=>{
  mocks();
  const f=clone();f.theme="system";f.slots[1].type="icon-grid";
  f.slots[1].launchers.forEach(l=>l.icon="https://example.com/i.png");
  const layout=W.layoutFor("extraLargePortrait",440);
  const w=await W.buildWidget(f,layout);
  // System in a widget: dark fallback, fixed chrome (no mixing).
  assert.equal(w.backgroundColor.hex,"#172833");
  const outer=w.children[0].children[1];
  assert.equal(outer.children[0].url,W.webTap(feed.slots[0].url));
  const cells=outer.children[1].children.flatMap(r=>r.children.filter(c=>c instanceof Stack));
  assert.deepEqual(cells.map(x=>x.url),f.slots[1].launchers.map(W.tapUrl));
  for(const [index,cell] of cells.entries()){
    assert.equal(cell.size.width,84.375);
    assert.ok(Math.abs(cell.size.height-96.25)<0.001);
    assert.ok(cell.children.every(c=>!("image" in c)));
    assert.ok(cell.backgroundImage.ops.some(x=>x[0]==="image"));
    assert.ok(cell.backgroundImage.ops.some(x=>x[0]==="text"&&x[1]===f.slots[1].launchers[index].name));
  }
  // Generic count/columns with an incomplete last row and missing icons.
  mocks();iconFail=true;
  const few=clone();few.theme="system";few.slots[1].type="icon-grid";few.slots[1].columns=2;few.slots[1].launchers=few.slots[1].launchers.slice(0,5);
  few.slots[1].launchers.forEach(l=>l.icon="https://example.com/i.png");
  delete few.slots[0].url;
  const gw=await W.buildWidget(few,W.layoutFor("large",440));
  const gouter=gw.children[0].children[1];
  assert.equal(gouter.children[0].url,undefined);
  const gcells=gouter.children[1].children.flatMap(r=>r.children.filter(c=>c instanceof Stack));
  assert.equal(gcells.length,6);
  assert.equal(gcells[5].url,undefined);
  assert.ok(gcells[0].backgroundImage.ops.some(x=>x[0]==="text"&&x[1]==="●"));
  const portraitNoBoardUrl=clone();delete portraitNoBoardUrl.slots[0].url;
  const pw=await W.buildWidget(portraitNoBoardUrl,layout);
  assert.equal(pw.children[0].children[1].children[0].url,undefined);
  // Text-grid with generic count/columns and incomplete last row.
  const bf=clone();bf.slots[1].columns=3;bf.slots[1].launchers=bf.slots[1].launchers.slice(0,5);
  const bw=await W.buildWidget(bf,layout);
  const bouter=bw.children[0].children[1];assert.equal(bouter.children.length,2);
  const bcells=bouter.children[1].children.flatMap(r=>r.children.filter(c=>c instanceof Stack));
  assert.equal(bcells.length,6);
  assert.equal(bcells[5].url,undefined);
  assert.equal(bcells[5].backgroundImage,undefined);
  assert.deepEqual(bcells.slice(0,5).map(x=>x.url),bf.slots[1].launchers.map(W.tapUrl));
  const single=clone();single.slots[1].columns=1;single.slots[1].launchers=single.slots[1].launchers.slice(0,1);
  const sw=await W.buildWidget(single,layout);
  assert.equal(sw.children[0].children[1].children.length,2);
});
test("Safari callback only opens cached web targets, and preview falls back",async()=>{
  mocks();W.writeCache(feed);globalThis.config.runsInWidget=false;globalThis.args.queryParameters.web=feed.slots[1].launchers[0].url;await W.main();assert.deepEqual(events,[feed.slots[1].launchers[0].url,"complete"]);
  events=[];globalThis.args.queryParameters.web=feed.slots[0].url;await W.main();assert.deepEqual(events,[feed.slots[0].url,"complete"]);
  events=[];globalThis.args.queryParameters.web="https://untrusted.example/";await W.main();assert.deepEqual(events,["complete"]);
  events=[];globalThis.args.queryParameters.web="file://x";await W.main();assert.deepEqual(events,["complete"]);
  files.clear();events=[];globalThis.args.queryParameters.web=feed.slots[0].url;await W.main();assert.deepEqual(events,["complete"]);
  mocks();globalThis.config.runsInWidget=false;await W.main();assert.deepEqual(events,["preview","complete"]);
  mocks();globalThis.config.runsInWidget=false;failPreview=true;await W.main();assert.deepEqual(events,["preview","large-preview","complete"]);
  mocks();globalThis.config.runsInWidget=false;failPreview=true;globalThis.Keychain.contains=()=>false;await W.main();assert.deepEqual(events,["preview","large-preview","complete"]);
});

test("low-stimulation palette does not alter the supplied Board JSON",async()=>{
  mocks();
  const f=clone();
  const original=structuredClone(f.slots[0].board);
  const layout=W.layoutFor("extraLargePortrait",440);
  const w=await W.buildWidget(f,layout);
  assert.equal(w.backgroundColor.hex,"#121A20");
  assert.deepEqual(f.slots[0].board,original);
  f.darkBoard={...f.slots[0].board,objects:[]};
  const next=await W.buildWidget(f,layout);
  assert.deepEqual(next.children[0].children[1].children[0].backgroundImage,w.children[0].children[1].children[0].backgroundImage);
  delete f.widgetUrl;
  const untargeted=await W.buildWidget(f,layout);
  assert.equal(untargeted.url,undefined);
});

test("explicit slot combinations: board only, horizontal boards, board+icon-grid, text-grid only, system theme",async()=>{
  mocks();
  const layout=W.layoutFor("extraLargePortrait",440);

  // A single board slot fills the whole widget.
  const boardOnly={version:1,slots:[{type:"board",board:feed.slots[0].board,url:"https://example.com/board"}]};
  assert.equal(W.validFeed(boardOnly),true);
  const bw=await W.buildWidget(boardOnly,layout);
  const bOuter=bw.children[0].children[1];
  assert.equal(bOuter.axis,"v");assert.equal(bOuter.children.length,1);
  assert.equal(bOuter.children[0].size.width,337.5);
  assert.equal(bOuter.children[0].size.height,600);
  assert.equal(bOuter.children[0].backgroundImage.size.width,675);
  assert.equal(bOuter.children[0].backgroundImage.size.height,1200);
  assert.equal(bOuter.children[0].url,W.webTap("https://example.com/board"));
  assert.deepEqual(W.composeSlots(boardOnly,layout,[]).regions.map(r=>[r.x,r.y,r.w,r.h]),[[0,0,675,1200]]);

  // Two boards side by side with direction:"horizontal".
  const sideBoards={version:1,direction:"horizontal",slots:[
    {type:"board",board:feed.slots[0].board,weight:1},
    {type:"board",board:feed.slots[0].board,url:"https://example.com/right",weight:1}]};
  assert.equal(W.validFeed(sideBoards),true);
  assert.equal(W.feedDirection(sideBoards),"horizontal");
  const sw=await W.buildWidget(sideBoards,W.layoutFor("extraLarge",440));
  const sOuter=sw.children[0].children[1];
  assert.equal(sOuter.axis,"h");assert.equal(sOuter.children.length,2);
  assert.equal(sOuter.children[0].size.width,sOuter.children[1].size.width);
  assert.equal(sOuter.children[0].url,undefined);
  assert.equal(sOuter.children[1].url,W.webTap("https://example.com/right"));
  assert.deepEqual(
    W.composeSlots(sideBoards,W.layoutFor("extraLarge",440),[]).regions.map(r=>[r.x,r.y,r.w,r.h]),
    [[0,0,600,675],[600,0,600,675]]);

  // Slots form: board on top, icon-grid below.
  const boardIcons={version:1,slots:[
    {type:"board",board:feed.slots[0].board,weight:430},
    {type:"icon-grid",launchers:feed.slots[1].launchers.map(l=>({...l,icon:"https://example.com/i.png"})),columns:4,weight:770}]};
  assert.equal(W.validFeed(boardIcons),true);
  const iw=await W.buildWidget(boardIcons,layout);
  const iOuter=iw.children[0].children[1];
  assert.equal(iOuter.children.length,2);
  assert.equal(iOuter.children[0].size.height,215);
  const iCells=iOuter.children[1].children.flatMap(r=>r.children.filter(c=>c instanceof Stack));
  assert.equal(iCells.length,16);
  assert.deepEqual(iCells.map(x=>x.url),feed.slots[1].launchers.map(W.tapUrl));
  assert.ok(iCells.every(c=>c.backgroundImage.ops.some(x=>x[0]==="image")));

  // A text-grid alone, without any board.
  const textGridOnly={version:1,slots:[{type:"text-grid",launchers:feed.slots[1].launchers,columns:4}]};
  assert.equal(W.validFeed(textGridOnly),true);
  const tw=await W.buildWidget(textGridOnly,layout);
  const tOuter=tw.children[0].children[1];
  assert.equal(tOuter.children.length,1);
  const tCells=tOuter.children[0].children.flatMap(r=>r.children.filter(c=>c instanceof Stack));
  assert.equal(tCells.length,16);
  assert.deepEqual(tCells.map(x=>x.url),feed.slots[1].launchers.map(W.tapUrl));
  for(const [index,cell] of tCells.entries()){
    assert.ok(cell.backgroundImage.ops.some(x=>x[0]==="text"&&x[1]===feed.slots[1].launchers[index].name));
    assert.ok(cell.backgroundImage.ops.every(x=>x[0]!=="image"));
  }

  // Explicit theme:"system" in slots form: no dimming, and with no
  // readable appearance (widget) the baked slices fall back to dark.
  const systemFeed={version:1,theme:"system",slots:[
    {type:"board",board:feed.slots[0].board,weight:430},
    {type:"text-grid",launchers:feed.slots[1].launchers,columns:4,weight:770}]};
  assert.equal(W.validFeed(systemFeed),true);
  assert.equal(W.feedTheme(systemFeed),"system");
  const composed=W.composeSlots(systemFeed,layout,[]);
  assert.equal(composed.palette.dim,false);
  assert.equal(composed.board.objects[0].color,"#172833");
  assert.ok(composed.board.objects.every(o=>!o.id.endsWith("dim")));
  assert.ok(composed.board.objects.filter(o=>o.id.includes("launcher")).every(o=>o.color==="#D6E5EC"));
  const yw=await W.buildWidget(systemFeed,layout);
  assert.equal(yw.backgroundColor.hex,"#172833");
});

test("text-grid labels share one size and never wrap mid-word",()=>{
  mocks();
  // Dummy labels with lengths like real ones: short all-caps, mixed
  // case, dotted, and long. Short labels used to render at the 34pt
  // cap inside a too-narrow rect and wrap ("AAA" -> "AA/A").
  const names=["AAA","BBBBBBB","CCCC","DDDDDDDDDDD","EEE.fffff","Gggg.hhhh","Iiiiii","Jjjjjjjjjjj"];
  const f={version:1,theme:"muted",slots:[{type:"text-grid",columns:4,
    launchers:names.map(name=>({name,type:"app",url:"demoapp://"}))}]};
  assert.equal(W.validFeed(f),true);
  const layout=W.layoutFor("extraLargePortrait",440);
  const {board,palette}=W.composeSlots(f,layout,[]);
  const labels=board.objects.filter(o=>o.id.includes("launcher"));
  assert.deepEqual(labels.map(o=>o.text),names);
  // One shared size, set by the longest label, well under the old cap.
  assert.ok(labels.every(o=>o.h===labels[0].h));
  assert.ok(labels[0].h<34);
  // Every draw rect is wider than a conservative glyph estimate
  // (0.75em per ASCII char) so the text fits on one line.
  for(const o of labels) assert.ok(o.w>o.text.replace(/[^A-Z]/g,"").length*0.72*o.h);
  assert.equal(palette.bg,"#121A20");
  assert.ok(labels.every(o=>o.color==="#A8BCC6"));
  // Width estimation covers wide/narrow/digit/punctuation/CJK glyphs:
  // a grid of only short labels may use the cap, a long one may not.
  const short={version:1,slots:[{type:"text-grid",columns:4,launchers:
    ["MW","mw","ilj","123","a.b","設定"].map(name=>({name,type:"app",url:"demoapp://"}))}]};
  const shortLabels=W.composeSlots(short,layout,[]).board.objects
    .filter(o=>o.id.includes("launcher"));
  assert.ok(shortLabels.every(o=>o.h===shortLabels[0].h&&o.h<=34));
});

test("cell taps are not swallowed by the whole-widget target",async()=>{
  mocks();
  const layout=W.layoutFor("extraLargePortrait",440);
  const f={version:1,theme:"system",widgetUrl:"https://example.com/whole",slots:[
    {type:"board",board:feed.slots[0].board,url:"https://example.com/board",weight:430},
    {type:"icon-grid",columns:4,weight:770,launchers:
      ["One","Two"].map(name=>({name,type:"app",url:"demoapp://",icon:"https://example.com/i.png"}))}]};
  const w=await W.buildWidget(f,layout);
  assert.equal(w.url,undefined);
  const cells=w.children[0].children[1].children[1].children
    .flatMap(r=>r.children.filter(c=>c instanceof Stack));
  for(const cell of cells.slice(0,2)){
    assert.equal(cell.url,"demoapp://");
    const link=cell.children.find(c=>c instanceof Stack);
    assert.ok(link);assert.equal(link.url,"demoapp://");
    assert.equal(link.backgroundImage,cell.backgroundImage);
    assert.equal(link.size.width,cell.size.width);
  }
  // No slot targets: the whole-widget target still applies.
  const plain={version:1,widgetUrl:"https://example.com/whole",
    slots:[{type:"text",text:"hello"}]};
  assert.equal((await W.buildWidget(plain,layout)).url,"https://example.com/whole");
});

test("grid labels are center-aligned in their cells",()=>{
  mocks();
  const layout=W.layoutFor("extraLargePortrait",440);
  const names=["AAA","BBBBBBB","CCCC","DDDDDDDDDDD"];
  for(const type of ["icon-grid","text-grid"]){
    const f={version:1,slots:[{type,columns:4,launchers:
      names.map(name=>({name,type:"app",url:"demoapp://",icon:"https://example.com/i.png"}))}]};
    const {board}=W.composeSlots(f,layout,names.map(()=>({bitmap:"i"})));
    const labels=board.objects.filter(o=>o.id.includes("launcher"));
    assert.deepEqual(labels.map(o=>o.text),names);
    labels.forEach((o,index)=>{
      assert.equal(o.align,"center");
      // Draw rect spans the cell, so center alignment lands on the
      // cell center (under the icon), not left of it.
      assert.equal(o.x+o.w/2,(index%4+0.5)*(675/4));
    });
    // Drawing honors the alignment; board text stays left-aligned.
    const ops=W.drawBoard(board).ops.filter(x=>x[0]==="text");
    assert.ok(ops.every(x=>x[3]==="center"));
  }
  const boardOps=W.drawBoard(feed.slots[0].board).ops.filter(x=>x[0]==="text");
  assert.ok(boardOps.length>0&&boardOps.every(x=>x[3]==="left"));
});

test("board slot url takes web, shortcut and app targets and fills the slot",async()=>{
  mocks();
  const layout=W.layoutFor("extraLargePortrait",440);
  const targets=[
    ["https://example.com/board#magic=demo",W.webTap("https://example.com/board#magic=demo")],
    ["shortcuts://run-shortcut?name=Demo","shortcuts://run-shortcut?name=Demo"],
    ["demoapp://open","demoapp://open"],
    ["prefs:root","App-prefs:"],
  ];
  for(const [url,target] of targets){
    const f={version:1,slots:[
      {type:"board",board:feed.slots[0].board,url,weight:430},
      {type:"icon-grid",columns:4,weight:770,launchers:
        [{name:"One",type:"app",url:"demoapp://",icon:"https://example.com/i.png"}]}]};
    assert.equal(W.validFeed(f),true,url);
    assert.equal(W.slotTapUrl(url),target);
    const w=await W.buildWidget(f,layout);
    assert.equal(w.url,undefined);
    const top=w.children[0].children[1].children[0];
    assert.equal(top.url,target);
    // Inner link fills the whole board slot so the tap opens the
    // slot URL instead of falling through to the default action.
    const link=top.children.find(c=>c instanceof Stack);
    assert.ok(link);assert.equal(link.url,target);
    assert.equal(link.backgroundImage,top.backgroundImage);
    assert.equal(link.size.width,top.size.width);
    assert.equal(link.size.height,top.size.height);
    // Grid cells keep their own targets.
    const cell=w.children[0].children[1].children[1].children[0].children[0];
    assert.equal(cell.url,"demoapp://");
  }
  // Only HTTPS slot links are web targets for the Loader round trip.
  const mixed={version:1,slots:[
    {type:"board",board:feed.slots[0].board,url:"demoapp://open"},
    {type:"text",text:"x",url:"https://example.com/text"}]};
  assert.deepEqual(W.feedWebTargets(mixed),["https://example.com/text"]);
  // Dangerous schemes and slot-level grid urls are rejected.
  for(const url of ["http://x","javascript://x","file:///x","scriptable:///run/X",
    "shortcuts://run-shortcut","tel://123","https://exa mple.com"]){
    assert.equal(W.validFeed({version:1,slots:[{type:"board",board:feed.slots[0].board,url}]}),false,url);
  }
  assert.equal(W.validFeed({version:1,slots:[
    {type:"icon-grid",url:"https://example.com/grid",launchers:
      [{name:"One",type:"app",url:"demoapp://",icon:"https://example.com/i.png"}]}]}),false);
});

test("widgetUrl fallback takes web, shortcut, app and Settings targets",async()=>{
  mocks();
  const layout=W.layoutFor("extraLargePortrait",440);
  const targets=[
    ["https://example.com/whole","https://example.com/whole"],
    ["https://example.com/whole#magic=demo",W.webTap("https://example.com/whole#magic=demo")],
    ["shortcuts://run-shortcut?name=Demo","shortcuts://run-shortcut?name=Demo"],
    ["demoapp://open","demoapp://open"],
    ["prefs:root","App-prefs:"],
    ["app-prefs:root","App-prefs:"],
  ];
  for(const [url,target] of targets){
    const f={version:1,widgetUrl:url,slots:[{type:"text",text:"hello"}]};
    assert.equal(W.validFeed(f),true,url);
    assert.equal(W.widgetTapUrl(url),target);
    assert.equal((await W.buildWidget(f,layout)).url,target);
  }
  // Only the HTTPS form is a web target for the Loader round trip.
  assert.deepEqual(W.feedWebTargets({version:1,widgetUrl:"https://example.com/whole#magic=demo",
    slots:[{type:"text",text:"x"}]}),["https://example.com/whole#magic=demo"]);
  assert.deepEqual(W.feedWebTargets({version:1,widgetUrl:"prefs:root",
    slots:[{type:"text",text:"x"}]}),[]);
  // Dangerous schemes, Settings deep links and plain HTTP reject the feed.
  for(const url of ["http://x","javascript://x","file:///x","scriptable:///run/X",
    "shortcuts://run-shortcut","tel://123","prefs:root=General","app-prefs://privacy"]){
    assert.equal(W.validFeed({version:1,widgetUrl:url,
      slots:[{type:"text",text:"x"}]}),false,url);
  }
  // Slot targets still win: the fallback is not applied over them.
  const withSlot={version:1,widgetUrl:"prefs:root",slots:[
    {type:"board",board:feed.slots[0].board,url:"prefs:root"}]};
  assert.equal(W.validFeed(withSlot),true);
  const w=await W.buildWidget(withSlot,layout);
  assert.equal(w.url,undefined);
  assert.equal(w.children[0].children[1].children[0].url,"App-prefs:");
});

test("light/dark fixed themes and system appearance resolution",async()=>{
  mocks();
  const layout=W.layoutFor("extraLargePortrait",440);
  const grid={type:"text-grid",columns:2,launchers:
    ["One","Two"].map(name=>({name,type:"app",url:"demoapp://"}))};
  for(const theme of ["light","dark","muted","system"]){
    assert.equal(W.validFeed({version:1,theme,slots:[grid]}),true,theme);
  }
  // Fixed light: white canvas, near-black labels, no dimming.
  const light={version:1,theme:"light",slots:[grid]};
  const lc=W.composeSlots(light,layout,[]);
  assert.equal(lc.palette.name,"light");assert.equal(lc.palette.dim,false);
  assert.equal(lc.board.objects[0].color,"#FFFFFF");
  assert.ok(lc.board.objects.filter(o=>o.id.includes("launcher"))
    .every(o=>o.color==="#1A1A1A"));
  assert.ok(lc.board.objects.some(o=>o.color==="#D9D9D9")); // separator
  assert.ok(lc.board.objects.every(o=>!o.id.endsWith("dim")));
  assert.equal((await W.buildWidget(light,layout)).backgroundColor.hex,"#FFFFFF");
  // Fixed dark: the former system chrome palette, fixed.
  const dark={version:1,theme:"dark",slots:[grid]};
  const dc=W.composeSlots(dark,layout,[]);
  assert.equal(dc.palette.name,"dark");
  assert.equal(dc.board.objects[0].color,"#172833");
  assert.ok(dc.board.objects.filter(o=>o.id.includes("launcher"))
    .every(o=>o.color==="#D6E5EC"));
  assert.equal((await W.buildWidget(dark,layout)).backgroundColor.hex,"#172833");
  // Muted is unchanged.
  assert.equal(W.paletteFor({theme:"muted"}).bg,"#121A20");
  assert.equal(W.paletteFor({theme:"light"},true).name,"light");
  // System resolves by appearance when it is known.
  assert.equal(W.paletteFor({theme:"system"},true).name,"dark");
  assert.equal(W.paletteFor({theme:"system"},false).name,"light");
  const system={version:1,theme:"system",slots:[grid]};
  assert.equal(W.composeSlots(system,layout,[],false).board.objects[0].color,"#FFFFFF");
  assert.equal(W.composeSlots(system,layout,[],true).board.objects[0].color,"#172833");
  // Native chrome is fixed to the resolved palette, never dynamic:
  // the canvas slices are baked images, so a dynamic background
  // would drift to the other scheme and mix the screen (dark
  // board, white grid, white band on top).
  for(const [appearance,bg] of [[true,"#172833"],[false,"#FFFFFF"]]){
    const w=await W.buildWidget(system,layout,appearance);
    assert.equal(w.backgroundColor.hex,bg);
    assert.equal(w.backgroundColor.light,undefined);
    const slot=w.children[0].children[1].children[0];
    assert.equal(slot.backgroundColor,w.backgroundColor);
  }
  // Appearance detection: readable in-app, dark fallback otherwise.
  // In-app means config.runsInWidget is false; the mock default is
  // a widget, where the value must not be trusted (see below).
  globalThis.config.runsInWidget=false;
  globalThis.Device={screenSize:()=>({width:440}),isUsingDarkAppearance:()=>false};
  assert.equal(W.detectDarkAppearance(),false);
  assert.equal(W.paletteFor({theme:"system"}).name,"light");
  globalThis.Device.isUsingDarkAppearance=()=>true;
  assert.equal(W.detectDarkAppearance(),true);
  globalThis.Device.isUsingDarkAppearance=()=>{throw Error("unsupported")};
  assert.equal(W.detectDarkAppearance(),true);
  delete globalThis.Device.isUsingDarkAppearance;
  assert.equal(W.detectDarkAppearance(),true);
  delete globalThis.Device;
  assert.equal(W.detectDarkAppearance(),true);
  const savedConfig=globalThis.config;delete globalThis.config;
  assert.equal(W.detectDarkAppearance(),true);
  globalThis.config=savedConfig;
  // Regression (real device, dark appearance): inside a widget
  // isUsingDarkAppearance returns false instead of throwing, which
  // baked the light scheme while native chrome stayed dark. The
  // widget must ignore it and fall back to dark either way.
  globalThis.config.runsInWidget=true;
  for(const fn of [()=>false,()=>true,()=>{throw Error("unsupported")},undefined]){
    globalThis.Device={screenSize:()=>({width:440})};
    if(fn)globalThis.Device.isUsingDarkAppearance=fn;
    assert.equal(W.detectDarkAppearance(),true);
    assert.equal(W.paletteFor({theme:"system"}).name,"dark");
    assert.equal(W.composeSlots(system,layout,[]).board.objects[0].color,"#172833");
  }
  // Notice chrome follows the appearance too.
  mocks();globalThis.Keychain.contains=()=>false;await W.main();
  assert.equal(events[0].backgroundColor.light.hex,"#FFFFFF");
  assert.equal(events[0].backgroundColor.dark.hex,"#172833");
});

test("one board plus a palette mapping follows the resolved appearance",async()=>{
  mocks();
  const layout=W.layoutFor("extraLargePortrait",440);
  // One authored board; the palette recolors it per appearance.
  const board={schema:2,demo:true,orientation:"portrait",objects:[
    {id:"bg",type:"rect",x:0,y:0,w:675,h:1200,color:"#111111"},
    {id:"accent",type:"rect",x:10,y:10,w:100,h:40,color:"#336699"},
    {id:"label",type:"text",text:"Board",x:10,y:60,w:300,h:40,color:"#EEEEEE"},
    {id:"plain",type:"rect",x:10,y:110,w:50,h:20}]};
  const palette={light:{"#111111":"#FFFFFF","#eeeeee":"#1A1A1A","#336699":"#99CCFF"},
    dark:{"#111111":"#172833","#EEEEEE":"#D6E5EC","#336699":"#224466"}};
  const slot={type:"board",board,palette};
  const colors=c=>Object.fromEntries(c.board.objects
    .filter(o=>o.id.startsWith("slot0-")).map(o=>[o.id.slice(6),o.color]));
  // Fixed themes and system pick the table by resolved appearance;
  // muted uses the dark table, then dims full bg and text as before.
  for(const [theme,appearance,want] of [
    ["light",undefined,{bg:"#FFFFFF",accent:"#99CCFF",label:"#1A1A1A"}],
    ["dark",undefined,{bg:"#172833",accent:"#224466",label:"#D6E5EC"}],
    ["system",false,{bg:"#FFFFFF",accent:"#99CCFF",label:"#1A1A1A"}],
    ["system",true,{bg:"#172833",accent:"#224466",label:"#D6E5EC"}],
    // In a widget the appearance is unreadable: dark fallback.
    ["system",undefined,{bg:"#172833",accent:"#224466",label:"#D6E5EC"}],
    ["muted",undefined,{bg:"#121A20",accent:"#224466",label:"#A8BCC6"}]]){
    const f={version:1,theme,slots:[slot]};
    assert.equal(W.validFeed(f),true,theme);
    const c=W.composeSlots(f,layout,[],appearance);
    const got=colors(c);
    for(const [id,color] of Object.entries(want))
      assert.equal(got[id],color,theme+" "+appearance+" "+id);
    assert.equal(got.plain,undefined,theme); // colorless stays colorless
    assert.equal(c.board.objects.some(o=>o.id.endsWith("dim")),theme==="muted",theme);
  }
  // The authored board is not mutated by recoloring.
  assert.equal(board.objects[0].color,"#111111");
  // No palette, one-sided palette, and colors missing from the
  // table keep their authored colors (muted dimming aside).
  for(const [s,theme,want] of [
    [{type:"board",board},"light",{bg:"#111111",accent:"#336699",label:"#EEEEEE"}],
    [{type:"board",board},"dark",{bg:"#111111",accent:"#336699",label:"#EEEEEE"}],
    [{type:"board",board,palette:{light:palette.light}},"dark",
      {bg:"#111111",accent:"#336699",label:"#EEEEEE"}],
    [{type:"board",board,palette:{dark:palette.dark}},"light",
      {bg:"#111111",accent:"#336699",label:"#EEEEEE"}],
    [{type:"board",board,palette:{light:{"#111111":"#FFFFFF"},
      dark:{"#111111":"#172833"}}},"light",
      {bg:"#FFFFFF",accent:"#336699",label:"#EEEEEE"}],
    [{type:"board",board,palette:{}},"light",
      {bg:"#111111",accent:"#336699",label:"#EEEEEE"}]]){
    const f={version:1,theme,slots:[s]};
    assert.equal(W.validFeed(f),true);
    const got=colors(W.composeSlots(f,layout,[]));
    for(const [id,color] of Object.entries(want))assert.equal(got[id],color,id);
  }
  // mappedColor directly: no palette, no color, no table, hit, miss.
  const light={name:"light"},dark={name:"dark"},muted={name:"muted"};
  assert.equal(W.mappedColor({board},light,"#111111"),"#111111");
  assert.equal(W.mappedColor(slot,light,undefined),undefined);
  assert.equal(W.mappedColor({board,palette:{dark:palette.dark}},light,"#111111"),"#111111");
  assert.equal(W.mappedColor(slot,light,"#111111"),"#FFFFFF");
  assert.equal(W.mappedColor(slot,muted,"#111111"),"#172833");
  assert.equal(W.mappedColor(slot,dark,"#123456"),"#123456");
  // Validation: palette only on board slots, #RRGGBB keys/values,
  // light/dark sides only, bounded size.
  const big=Object.fromEntries(Array.from({length:65},
    (_,i)=>["#"+i.toString(16).padStart(6,"0"),"#FFFFFF"]));
  for(const s of [{type:"board",palette},
    {type:"board",board,palette:null},
    {type:"board",board,palette:[]},
    {type:"board",board,palette:{sepia:{}}},
    {type:"board",board,palette:{light:null}},
    {type:"board",board,palette:{light:[]}},
    {type:"board",board,palette:{light:big}},
    {type:"board",board,palette:{light:{red:"#FFFFFF"}}},
    {type:"board",board,palette:{light:{"#111111":42}}},
    {type:"board",board,palette:{dark:{"#111111":"white"}}},
    {type:"text",text:"x",palette}]){
    assert.equal(W.validFeed({version:1,slots:[s]}),false,JSON.stringify(s.palette));
  }
  // Slots are the only form: a top-level board/palette (legacy
  // shape) is rejected, palette lives on the board slot.
  assert.equal(W.validFeed({version:1,theme:"light",board,palette}),false);
  // The widget builds from a palette feed end to end.
  const w=await W.buildWidget({version:1,theme:"light",slots:[slot]},layout);
  assert.equal(w.backgroundColor.hex,"#FFFFFF");
});

test("theme x appearance x board-form matrix is fixed",()=>{
  mocks();
  const layout=W.layoutFor("extraLargePortrait",440);
  const board={schema:2,demo:true,orientation:"portrait",objects:[
    {id:"bg",type:"rect",x:0,y:0,w:675,h:1200,color:"#111111"},
    {id:"accent",type:"rect",x:10,y:10,w:100,h:40,color:"#336699"},
    {id:"label",type:"text",text:"Board",x:10,y:60,w:300,h:40,color:"#EEEEEE"}]};
  const full={light:{"#111111":"#FFFFFF","#336699":"#99CCFF","#EEEEEE":"#1A1A1A"},
    dark:{"#111111":"#172833","#336699":"#224466","#EEEEEE":"#D6E5EC"}};
  const forms={
    // Board form: palette table, no table, table missing a color.
    palette:{type:"board",board,palette:full},
    plain:{type:"board",board},
    partial:{type:"board",board,palette:{
      light:{"#111111":"#FFFFFF"},dark:{"#111111":"#172833"}}},
  };
  // Expected palette per theme x appearance. Appearance is injected
  // (false=light, true=dark, undefined=unreadable in a widget, where
  // the Device mock has no isUsingDarkAppearance and detection
  // falls back to dark). Fixed themes ignore the appearance.
  const palettes={
    light:{false:"light",true:"light",undefined:"light"},
    dark:{false:"dark",true:"dark",undefined:"dark"},
    muted:{false:"muted",true:"muted",undefined:"muted"},
    system:{false:"light",true:"dark",undefined:"dark"},
  };
  const paletteBg={light:"#FFFFFF",dark:"#172833",muted:"#121A20"};
  // Expected object colors per form x resolved palette. Muted uses
  // the dark table, then overrides the full-board bg and the text.
  const authored={bg:"#111111",accent:"#336699",label:"#EEEEEE"};
  const recolored={
    palette:{
      light:{bg:"#FFFFFF",accent:"#99CCFF",label:"#1A1A1A"},
      dark:{bg:"#172833",accent:"#224466",label:"#D6E5EC"},
      muted:{bg:"#121A20",accent:"#224466",label:"#A8BCC6"}},
    plain:{
      light:authored,dark:authored,
      muted:{bg:"#121A20",accent:"#336699",label:"#A8BCC6"}},
    partial:{
      light:{bg:"#FFFFFF",accent:"#336699",label:"#EEEEEE"},
      dark:{bg:"#172833",accent:"#336699",label:"#EEEEEE"},
      muted:{bg:"#121A20",accent:"#336699",label:"#A8BCC6"}},
  };
  let checked=0;
  for(const theme of ["system","light","dark","muted"])
  for(const appearance of [false,true,undefined])
  for(const [form,slot] of Object.entries(forms)){
    const feed={version:1,theme,slots:[slot]};
    assert.equal(W.validFeed(feed),true,theme+" "+form);
    const c=W.composeSlots(feed,layout,[],appearance);
    const palette=palettes[theme][String(appearance)];
    const label=theme+" appearance="+appearance+" "+form;
    assert.equal(c.palette.name,palette,label);
    assert.equal(c.palette.bg,paletteBg[palette],label);
    assert.equal(c.palette.dim,theme==="muted",label);
    assert.equal(c.board.objects[0].color,paletteBg[palette],label);
    const got=Object.fromEntries(c.board.objects
      .filter(o=>o.id.startsWith("slot0-")&&!o.id.endsWith("dim"))
      .map(o=>[o.id.slice(6),o.color]));
    assert.deepEqual(got,recolored[form][palette],label);
    assert.equal(c.board.objects.some(o=>o.id.endsWith("dim")),
      theme==="muted",label);
    checked++;
  }
  assert.equal(checked,36);
  // Appearance detection itself is mockable through the Device
  // global, so in-app readable values are fixed here too. In-app
  // is config.runsInWidget=false; in a widget the same false
  // return is the unsupported-appearance lie and means dark.
  for(const runsInWidget of [false,true])
  for(const [fn,want] of [[()=>false,false],[()=>true,true],
      [()=>{throw Error("unsupported")},true],[undefined,true]]){
    globalThis.config.runsInWidget=runsInWidget;
    globalThis.Device={screenSize:()=>({width:440})};
    if(fn)globalThis.Device.isUsingDarkAppearance=fn;
    const expected=runsInWidget?true:want;
    assert.equal(W.detectDarkAppearance(),expected);
    assert.equal(W.paletteFor({theme:"system"}).name,expected?"dark":"light");
  }
  delete globalThis.Device;
  assert.equal(W.detectDarkAppearance(),true);
});

test("no mixed scheme: board, grid, labels and native chrome agree",async()=>{
  mocks();
  const layout=W.layoutFor("extraLargePortrait",440);
  // Dark-authored board with a complete palette, as the generator
  // now ships for every pattern.
  const board={schema:2,demo:true,orientation:"landscape",objects:[
    {id:"base",type:"rect",x:0,y:0,w:1200,h:675,color:"#17242D"},
    {id:"label",type:"text",text:"Board",x:10,y:10,w:300,h:40,color:"#F2F5F5"}]};
  const palette={light:{"#17242D":"#FFFFFF","#F2F5F5":"#1A1A1A"},
    dark:{"#17242D":"#17242D","#F2F5F5":"#F2F5F5"}};
  const launchers=["One","Two"].map(name=>({name,type:"app",url:"demoapp://",
    icon:"https://example.com/i.png"}));
  const patterns={
    "board+icon-grid":[{type:"board",board,palette,weight:430},
      {type:"icon-grid",columns:2,launchers,weight:770}],
    "board+text-grid":[{type:"board",board,palette,weight:430},
      {type:"text-grid",columns:2,launchers,weight:770}],
    "full-board":[{type:"board",board,palette,weight:1200}],
    "board+text":[{type:"board",board,palette,weight:430},
      {type:"text",text:"Hello",weight:100}],
  };
  const schemes={light:{bg:"#FFFFFF",fg:"#1A1A1A",sep:"#D9D9D9",boardBg:"#FFFFFF",boardFg:"#1A1A1A"},
    dark:{bg:"#172833",fg:"#D6E5EC",sep:"#354953",boardBg:"#17242D",boardFg:"#F2F5F5"},
    muted:{bg:"#121A20",fg:"#A8BCC6",sep:"#24313A",boardBg:"#121A20",boardFg:"#A8BCC6"}};
  const resolved={light:"light",dark:"dark",muted:"muted"};
  let checked=0;
  for(const theme of ["system","light","dark","muted"])
  for(const appearance of [false,true,undefined])
  for(const [pattern,slots] of Object.entries(patterns)){
    const name=theme==="system"
      ? (appearance===false?"light":"dark") : resolved[theme];
    const want=schemes[name],label=theme+" "+appearance+" "+pattern;
    const feed={version:1,theme,slots};
    assert.equal(W.validFeed(feed),true,label);
    const c=W.composeSlots(feed,layout,[null,null],appearance);
    assert.equal(c.palette.name,name,label);
    // Canvas background, grid separators and grid/text labels.
    assert.equal(c.board.objects[0].color,want.bg,label);
    for(const o of c.board.objects){
      if(/sep\d+$/.test(o.id))assert.equal(o.color,want.sep,label);
      if(/launcher\d+$/.test(o.id)||o.id.endsWith("-text"))
        assert.equal(o.color,want.fg,label);
    }
    // Board objects recolored through the palette, same scheme.
    const boardColors=Object.fromEntries(c.board.objects
      .filter(o=>o.id.startsWith("slot0-")&&!o.id.endsWith("dim"))
      .map(o=>[o.id.slice(6),o.color]));
    assert.deepEqual(boardColors,{base:want.boardBg,label:want.boardFg},label);
    // Native chrome: widget, slot stacks and grid cells are the
    // same fixed background as the baked canvas, never dynamic.
    assert.equal(W.chromeColor(c.palette).hex,want.bg,label);
    const w=await W.buildWidget(feed,layout,appearance);
    assert.equal(w.backgroundColor.hex,want.bg,label);
    assert.equal(w.backgroundColor.light,undefined,label);
    const outer=w.children[0].children[1];
    for(const slotStack of outer.children){
      assert.equal(slotStack.backgroundColor.hex,want.bg,label);
      for(const row of slotStack.children)
        for(const cell of row.children||[])
          if(cell.backgroundColor)
            assert.equal(cell.backgroundColor.hex,want.bg,label);
    }
    checked++;
  }
  assert.equal(checked,48);
});

test("gridLines:false removes only the separator lines, from the feed",async()=>{
  mocks();
  const layout=W.layoutFor("extraLargePortrait",440);
  const launchers=["One","Two","Three","Four"].map(name=>(
    {name,type:"app",url:"demoapp://",icon:"https://example.com/i.png"}));
  for(const type of ["icon-grid","text-grid"]){
    const base={version:1,theme:"dark",slots:[
      {type,columns:2,weight:770,launchers}]};
    const explicit={version:1,theme:"dark",slots:[
      {type,columns:2,weight:770,gridLines:true,launchers}]};
    const off={version:1,theme:"dark",slots:[
      {type,columns:2,weight:770,gridLines:false,launchers}]};
    for(const f of [base,explicit,off])assert.equal(W.validFeed(f),true);
    const icons=launchers.map(()=>({bitmap:"i"}));
    const sepCount=f=>W.composeSlots(f,layout,icons).board.objects
      .filter(o=>/sep\d+$/.test(o.id)).length;
    // Omitted keeps the lines, as before; true is the same.
    assert.equal(sepCount(base),2,type);
    assert.equal(sepCount(explicit),2,type);
    assert.equal(sepCount(off),0,type);
    // Nothing else moves: same objects minus the separators, same
    // regions, same palette, same icon extras.
    const withLines=W.composeSlots(base,layout,icons);
    const without=W.composeSlots(off,layout,icons);
    assert.deepEqual(without.board.objects,
      withLines.board.objects.filter(o=>!/sep\d+$/.test(o.id)),type);
    assert.deepEqual(without.regions.map(r=>[r.x,r.y,r.w,r.h]),
      withLines.regions.map(r=>[r.x,r.y,r.w,r.h]),type);
    assert.deepEqual(without.extras,withLines.extras,type);
    assert.equal(without.palette,withLines.palette,type);
    // Cell tap targets and sizes are unchanged.
    const cellsOf=async f=>{
      const w=await W.buildWidget(f,layout);
      return w.children[0].children[1].children[0].children
        .flatMap(r=>r.children.filter(c=>c instanceof Stack));
    };
    const onCells=await cellsOf(base),offCells=await cellsOf(off);
    assert.deepEqual(offCells.map(c=>[c.url,c.size.width,c.size.height]),
      onCells.map(c=>[c.url,c.size.width,c.size.height]),type);
    assert.deepEqual(offCells.map(c=>c.url),
      launchers.map(()=>"demoapp://"),type);
  }
  // Malformed or misplaced gridLines rejects the feed.
  for(const slot of [
    {type:"icon-grid",columns:2,gridLines:"false",launchers},
    {type:"text-grid",columns:2,gridLines:0,launchers},
    {type:"board",board:feed.slots[0].board,gridLines:false},
    {type:"text",text:"x",gridLines:false}]){
    assert.equal(W.validFeed({version:1,slots:[slot]}),false,slot.type);
  }
});
