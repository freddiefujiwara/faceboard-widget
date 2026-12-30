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
  for(const v of [null,{}, {...feed,version:2},{...feed,board:null},{...feed,boardUrl:"http://x"},{...feed,launchers:null},{...feed,launchers:[]},{...feed,launchers:Array(16).fill(null)}])assert.equal(W.validFeed(v),false);
  for(const l of [{name:""},{name:42},{name:"x".repeat(41)},{icon:"http://x"},{type:"bogus"},{url:"javascript://x"}]){
    const f=clone();Object.assign(f.launchers[0],l);assert.equal(W.validFeed(f),false);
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
});
test("board validation rejects malformed content and supports static shapes",()=>{
  for(const b of [null,{schema:9},{schema:2,demo:false},{schema:2,demo:true,orientation:"other",objects:[]},{schema:2,demo:true,objects:null},{schema:2,demo:true,objects:Array(51).fill(base("rect"))},board(null),board(base("rect",{id:42})),board(base("rect",{id:"bad id"})),{schema:2,demo:true,objects:[base("rect"),base("ellipse")]},board(base("unknown")),board(base("ellipse"),{schema:1}),board(base("rect",{x:NaN})),board(base("rect",{x:-3})),board(base("rect",{y:-3})),board(base("rect",{w:0})),board(base("rect",{h:0})),board(base("line",{w:0,h:0})),board(base("rect",{color:42})),board(base("rect",{color:"red"})),board(base("text",{text:42})),board(base("text",{text:"x".repeat(201)})),board(base("image")),board(base("image",{src:"x".repeat(120001)})),board(base("image",{src:"https://x"})),board(base("polygon",{points:null})),board(base("polygon",{points:[]})),board(base("polygon",{points:Array(129).fill([0,0])})),board(base("polygon",{points:[[0,0],[0,1],null]})),board(base("polygon",{points:[[0,0],[1,1],[0]]})),board(base("polygon",{points:[[0,0],[1,1],[0,NaN]]})),board(base("polygon",{points:[[0,0],[1,1],[0,-1]]})),board(base("polygon",{points:[[0,0],[1,1],[0,2]]}))])assert.equal(W.validBoard(b),false);
  assert.equal(W.validBoard(board(base("line",{w:0,h:20}))),true);
  assert.equal(W.validBoard(board(base("line",{w:-10,h:0}))),true);
  assert.equal(W.validBoard(board(base("rect"),{schema:1})),true);
  assert.equal(W.validBoard(board(base("text"))),true);
  assert.equal(W.validBoard(board(base("image",{src:"data:image/png;base64,aA=="}))),true);
  assert.equal(W.validBoard(board(base("polygon",{points:[[0,0],[0,1],[1,1]]}))),true);
  const f=clone();delete f.boardUrl;assert.equal(W.validFeed(f),true);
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
  setTextColor(){}setFont(){}drawTextInRect(t,r){this.ops.push(["text",t,r])}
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
  globalThis.Device={screenSize:()=>({width:440,height:956}),isUsingDarkAppearance:()=>false};
  globalThis.WebView=class{async loadHTML(){} async evaluateJavaScript(){return "light"}};
  globalThis.Timer={schedule:()=>({invalidate(){}})};
  globalThis.config={runsInWidget:true,widgetFamily:"extraLargePortrait"};
  globalThis.args={queryParameters:{}};
  globalThis.Script={setWidget:w=>events.push(w),complete:()=>events.push("complete")};
  globalThis.Safari={open:url=>events.push(url)};
}
test("real Board JSON sample renders plus all static shapes at scale",()=>{
  mocks();
  const art=W.drawBoard(feed.board);
  assert.equal(art.size.width,1200);
  assert.equal(art.ops.length,feed.board.objects.length);
  assert.ok(art.ops.some(x=>x[0]==="polygon"));
  const b=board(base("rect"),{orientation:"portrait"});
  b.objects.push(base("line",{id:"line",w:0,h:20}),base("text",{id:"text"}),base("image",{id:"image",src:"data:image/png;base64,aA=="}));
  assert.deepEqual(W.drawBoard(b).ops.map(x=>x[0]),["rect","line","text","image"]);
  assert.equal(W.fitBoard(b,200,200).height,200);
  globalThis.Image.fromData=()=>{throw Error("bad image")};assert.deepEqual(W.drawBoard(b).ops.map(x=>x[0]),["rect","line","text"]);
  assert.equal(W.fitBoard(feed.board,200,200).width,200);
  assert.equal(W.layoutFor("medium",440),null);
  assert.equal(W.layoutFor("extraLargePortrait",1000).width,360);
  assert.equal(W.layoutFor("large",100).width,180);
  assert.ok(W.layoutFor("extraLarge",440));
  const smaller=W.layoutFor("extraLargePortrait",402);
  assert.equal(smaller.width,322);
  assert.ok(smaller.cellHeight<88&&smaller.iconSize<52);
  const compact=W.layoutFor("large",440);
  assert.equal(compact.width,344);
  assert.equal(compact.cellHeight,43);
  assert.equal(compact.boardGap,4);
  assert.equal(compact.padding,10);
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
  mocks();const u=feed.launchers[0].icon;
  assert.match(W.iconKey(u),/^faceboard-icon-[a-f0-9]+-\d+\.png$/);
  assert.ok(await W.loadIcon(u));assert.equal(requests.length,1);assert.ok(await W.loadIcon(u));assert.equal(requests.length,1);
  files.set("/c/"+W.iconKey(u),null);assert.ok(await W.loadIcon(u));
  iconFail=true;assert.equal(await W.loadIcon("https://example.com/no.png"),null);
  fsFail=true;iconFail=false;assert.ok(await W.loadIcon(u));assert.equal(W.readCache(),null);W.writeCache(feed);
  fsFail=false;writeFail=true;assert.ok(await W.loadIcon("https://example.com/new.png"));
});
test("entry point constructs 4 by 4 with each tap target; no auto launches",async()=>{
  mocks();await W.main();const widget=events[0];
  assert.equal(events[1],"complete");assert.equal(widget.children[0].url,W.webTap(feed.boardUrl));
  const rows=widget.children.filter(x=>x instanceof Stack);assert.equal(rows.length,4);
  assert.equal(rows.flatMap(x=>x.children.filter(c=>c instanceof Stack)).length,16);
  const cells=rows.flatMap(x=>x.children.filter(c=>c instanceof Stack));
  assert.deepEqual(cells.map(x=>x.url),feed.launchers.map(W.tapUrl));
  const layout=W.layoutFor("extraLargePortrait",440);
  assert.equal(layout.width,360);
  assert.equal(layout.cellHeight,88);
  assert.equal(layout.iconSize,52);
  assert.equal(layout.font,12);
  assert.deepEqual(widget.padding,[6,6,6,6]);
  assert.equal(widget.children[1].gap,12);
  assert.equal(widget.children[0].imageSize.width,360);
  const total=widget.children[0].imageSize.height+layout.boardGap+4*layout.cellHeight+3*layout.gap+2*layout.padding;
  assert.ok(total>=590&&total<=610);
  for(const cell of cells) assert.equal(cell.size.height,88);
  for(const row of rows){
    assert.equal(row.spacing,0);
    assert.equal(row.children[0].gap,undefined);
    assert.equal(row.children.at(-1).gap,undefined);
  }
  for(const [index,cell] of cells.entries()){
    const [iconRow,labelRow]=cell.children.filter(x=>x instanceof Stack);
    assert.equal(iconRow.size.width,cell.size.width);
    assert.equal(labelRow.size.width,cell.size.width);
    assert.equal(iconRow.children[0].gap,undefined);
    assert.equal(iconRow.children.at(-1).gap,undefined);
    assert.equal(labelRow.children[1].text,feed.launchers[index].name);
    assert.equal(labelRow.children[0].gap,undefined);
    assert.equal(labelRow.children.at(-1).gap,undefined);
  }
  const count=requests.length;events=[];await W.main();assert.equal(requests.length,count+1);
  mocks();iconFail=true;await W.main();const missing=events[0].children.filter(x=>x instanceof Stack)[0].children.filter(x=>x instanceof Stack)[0];assert.ok(missing.children.some(x=>x instanceof Stack && x.children.some(c=>c.text==="●")));
  mocks();globalThis.Keychain.contains=()=>false;await W.main();assert.equal(events[0].url,"scriptable:///run/FaceboardWidgetSetup");assert.equal(requests.length,0);
  mocks();fetchFail=true;await W.main();assert.equal(events[0].url,"scriptable:///run/FaceboardWidgetSetup");
  mocks();globalThis.config.widgetFamily="small";await W.main();assert.equal(events[0].url,"scriptable:///run/FaceboardWidgetSetup");
});
test("Safari callback only opens cached web targets, and preview falls back",async()=>{
  mocks();W.writeCache(feed);globalThis.config.runsInWidget=false;globalThis.args.queryParameters.web=feed.launchers[0].url;await W.main();assert.deepEqual(events,[feed.launchers[0].url,"complete"]);
  events=[];globalThis.args.queryParameters.web=feed.boardUrl;await W.main();assert.deepEqual(events,[feed.boardUrl,"complete"]);
  events=[];globalThis.args.queryParameters.web="https://untrusted.example/";await W.main();assert.deepEqual(events,["complete"]);
  events=[];globalThis.args.queryParameters.web="file://x";await W.main();assert.deepEqual(events,["complete"]);
  files.clear();events=[];globalThis.args.queryParameters.web=feed.boardUrl;await W.main();assert.deepEqual(events,["complete"]);
  mocks();globalThis.config.runsInWidget=false;await W.main();assert.deepEqual(events,["preview","complete"]);
  mocks();globalThis.config.runsInWidget=false;failPreview=true;await W.main();assert.deepEqual(events,["preview","large-preview","complete"]);
  mocks();globalThis.config.runsInWidget=false;failPreview=true;globalThis.Keychain.contains=()=>false;await W.main();assert.deepEqual(events,["preview","large-preview","complete"]);
});

test("native appearance colors, optional boards, forced themes and safe detection fallback",async()=>{
  mocks();
  const f=clone();
  f.darkBoard=structuredClone(f.board); f.darkBoard.objects[0].color="#172833";
  f.darkBoard.objects.push(base("text",{id:"dark-indicator",text:"Dark"}));
  f.fallbackAppearance="dark";
  assert.ok(W.validFeed(f));
  assert.equal(W.validFeed({...f,darkBoard:null}),false);
  assert.equal(W.validFeed({...f,fallbackAppearance:"unknown"}),false);
  assert.equal(W.appearanceOverride(),null);
  globalThis.args.widgetParameter=" DARK ";
  assert.equal(W.appearanceOverride(),"dark");
  const layout=W.layoutFor("extraLargePortrait",440);
  let w=await W.buildWidget(f,layout);assert.equal(w.backgroundColor.hex,"#172833");
  assert.equal(w.children[0].image.ops.length,f.darkBoard.objects.length);
  w=await W.buildWidget(feed,layout);assert.equal(w.children[0].image.ops.length,feed.board.objects.length);
  globalThis.args.widgetParameter="light";
  w=await W.buildWidget(f,layout);assert.equal(w.backgroundColor.hex,"#E4EBEF");
  assert.equal(w.children[0].image.ops.length,f.board.objects.length);
  globalThis.args.widgetParameter="auto";
  assert.equal(W.appearanceOverride(),null);
  w=await W.buildWidget(f,layout);
  assert.equal(w.backgroundColor.light.hex,"#E4EBEF");
  assert.equal(w.backgroundColor.dark.hex,"#172833");
  assert.equal(await W.detectAppearance(),"light");
  globalThis.WebView=class{async loadHTML(){}async evaluateJavaScript(){return "dark"}};
  assert.equal(await W.detectAppearance(),"dark");
  w=await W.buildWidget(f,layout);
  assert.equal(w.children[0].image.ops.length,f.darkBoard.objects.length);
  globalThis.WebView=class{async loadHTML(){}async evaluateJavaScript(){return null}};
  assert.equal(await W.detectAppearance("dark"),"dark");
  globalThis.WebView=class{constructor(){throw Error("unavailable")}};
  assert.equal(await W.detectAppearance("dark"),"dark");
  globalThis.WebView=class{async loadHTML(){return new Promise(()=>{})}};
  globalThis.Timer={schedule:(_,__,cb)=>{cb();return {invalidate(){}}}};
  assert.equal(await W.detectAppearance("dark"),"dark");
  globalThis.Timer={schedule(){throw Error("unavailable")}};
  assert.equal(await W.detectAppearance("dark"),"dark");
  globalThis.config.runsInWidget=false;
  assert.equal(await W.detectAppearance(),"light");
  globalThis.Device.isUsingDarkAppearance=()=>true;
  assert.equal(await W.detectAppearance(),"dark");
  globalThis.Device.isUsingDarkAppearance=()=>{throw Error("unavailable")};
  assert.equal(await W.detectAppearance("dark"),"dark");
});
