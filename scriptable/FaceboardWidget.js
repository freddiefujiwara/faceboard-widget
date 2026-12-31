// FaceboardWidget: Scriptable client for the version 1 feed.
const KEY = "FACEBOARD_WIDGET_FEED_URL";
const CACHE = "faceboard-widget-last.json";
const SETUP_URL = "scriptable:///run/FaceboardWidgetSetup";
const LOADER_URL = "scriptable:///run/FaceboardWidgetLoader";

function httpsUrl(value, fragments = false) {
  if (typeof value !== "string" || /[\s\\]/.test(value)) return false;
  const base = fragments ? value.split("#")[0] : value;
  return /^https:\/\/(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::[0-9]+)?(?:[/?][^\s#\\]*)?$/i.test(base);
}
function validTarget(type, url) {
  if (type === "web") return httpsUrl(url,true);
  if (typeof url !== "string" || url.length > 2048 || /[\s\\]/.test(url)) return false;
  if (type === "shortcut") return /^shortcuts:\/\/run-shortcut\?name=[^&#?]+$/i.test(url);
  if (type !== "app") return false;
  // Allow only the root Settings launcher, never a settings deep link.
  if (/^(?:app-)?prefs:root$/i.test(url)) return true;
  // No arbitrary script execution, local files, or system payment/call schemes.
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(url);
  return !!scheme && !["http","https","javascript","file","data","scriptable","shortcuts","tel","sms","facetime","itms-services","prefs","app-prefs"].includes(scheme[1].toLowerCase());
}
function validBoard(board) {
  if (!board || ![1,2].includes(board.schema) || board.demo !== true ||
      ![undefined,"landscape","portrait"].includes(board.orientation) ||
      !Array.isArray(board.objects) || board.objects.length > 50) return false;
  const ids = new Set();
  for (const o of board.objects) {
    if (!o || typeof o.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(o.id) || ids.has(o.id)) return false;
    ids.add(o.id);
    if (!["rect","ellipse","polygon","line","text","image"].includes(o.type)) return false;
    if (board.schema === 1 && ["ellipse","polygon"].includes(o.type)) return false;
    if (![o.x,o.y,o.w,o.h].every(n => typeof n === "number" && Number.isFinite(n) && n >= -1800 && n <= 1800) ||
        o.x < 0 || o.y < 0 ||
        (o.type === "line" && board.schema === 2 ? o.w === 0 && o.h === 0 : o.w <= 0 || o.h <= 0)) return false;
    if (o.color !== undefined && (typeof o.color !== "string" || !/^#[0-9a-f]{6}$/i.test(o.color))) return false;
    if (o.type === "text" && o.text !== undefined && (typeof o.text !== "string" || o.text.length > 200)) return false;
    if (o.type === "image" && (typeof o.src !== "string" || o.src.length > 120000 || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(o.src))) return false;
    if (o.type === "polygon" && (!Array.isArray(o.points) || o.points.length < 3 || o.points.length > 128 ||
        !o.points.every(p => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1)))) return false;
  }
  return true;
}
function validFeed(feed) {
  return !!feed && feed.version === 1 && validBoard(feed.board) &&
    (feed.boardUrl === undefined || httpsUrl(feed.boardUrl,true)) &&
    (feed.widgetUrl === undefined || httpsUrl(feed.widgetUrl,true)) &&
    Array.isArray(feed.launchers) && feed.launchers.length === 16 &&
    feed.launchers.every(l => !!l && typeof l.name === "string" && l.name.length > 0 && l.name.length <= 40 &&
      httpsUrl(l.icon) && validTarget(l.type, l.url));
}
function boardSize(board) {
  return board.orientation === "portrait" ? { width:675,height:1200 } : { width:1200,height:675 };
}
function fitBoard(board, width, height) {
  const size=boardSize(board), scale=Math.min(width/size.width,height/size.height);
  return new Size(size.width*scale,size.height*scale);
}
function drawBoard(board) {
  const size=boardSize(board), ctx=new DrawContext();
  ctx.size=new Size(size.width,size.height);
  ctx.opaque=false;
  ctx.respectScreenScale=false;
  for (const o of board.objects) {
    const color=new Color(o.color || "#214267");
    const rect=()=>new Rect(o.x,o.y,o.w,o.h);
    ctx.setFillColor(color);
    switch (o.type) {
      case "rect": ctx.fillRect(rect()); break;
      case "ellipse": ctx.fillEllipse(rect()); break;
      case "polygon": {
        const path=new Path();
        path.addLines(o.points.map(p=>new Point(o.x+p[0]*o.w,o.y+p[1]*o.h)));
        path.closeSubpath();
        ctx.addPath(path);
        ctx.fillPath();
        break;
      }
      case "line": {
        const path=new Path();
        path.addLines([new Point(o.x,o.y),new Point(o.x+o.w,o.y+o.h)]);
        ctx.addPath(path);
        ctx.setStrokeColor(color); ctx.setLineWidth(2); ctx.strokePath(); break;
      }
      case "text":
        ctx.setTextColor(color);
        ctx.setFont(Font.systemFont(o.h));
        ctx.drawTextInRect(o.text || "",new Rect(o.x,o.y,o.w,Math.max(o.h,size.height-o.y)));
        break;
      case "image": {
        try {
          const data=Data.fromBase64String(o.src.split(",")[1]);
          ctx.drawImageInRect(Image.fromData(data),rect());
        } catch (_) { /* invalid image does not blank the board */ }
        break;
      }
    }
  }
  return ctx.getImage();
}
function layoutFor(family, screenWidth) {
  // Extra-tall iPhone widget: fill the available area without adding a fifth row.
  // Scale the larger layout down on smaller screens, retaining four columns.
  if (family === "extraLargePortrait") {
    const width=Math.min(360,Math.max(180,screenWidth-80)), scale=width/360;
    return {width,boardHeight:210*scale,cellHeight:Math.round(88*scale),iconSize:Math.round(52*scale),font:Math.round(12*scale),gap:6,boardGap:12,padding:6};
  }
  // Keep the compact widget layout unchanged.
  const width=Math.min(344,Math.max(180,screenWidth-96));
  if (family === "large" || family === "extraLarge") return {width,boardHeight:113,cellHeight:43,iconSize:25,font:9,gap:4,boardGap:4,padding:10};
  return null;
}
function cachePath(fm) { return fm.joinPath(fm.cacheDirectory(),CACHE); }
function readFeedUrl() {
  try {
    if (!Keychain.contains(KEY)) return null;
    const url=Keychain.get(KEY);
    return httpsUrl(url) ? url : null;
  } catch (_) { return null; }
}
function readCache() {
  try {
    const fm=FileManager.local(), path=cachePath(fm);
    if (!fm.fileExists(path)) return null;
    const cached=JSON.parse(fm.readString(path));
    return validFeed(cached) ? cached : null;
  } catch (_) { return null; }
}
function writeCache(feed) {
  try { const fm=FileManager.local(); fm.writeString(cachePath(fm),JSON.stringify(feed)); }
  catch (_) { /* cache is best effort */ }
}
async function loadFeed(url) {
  try {
    const req=new Request(url);
    req.timeoutInterval=8; req.headers={"Cache-Control":"no-cache"};
    const feed=await req.loadJSON();
    if (validFeed(feed)) { writeCache(feed); return feed; }
  } catch (_) { /* use last good feed */ }
  return readCache();
}
function iconKey(url) {
  let h=2166136261;
  for(let i=0;i<url.length;i++) h=Math.imul(h^url.charCodeAt(i),16777619);
  return "faceboard-icon-"+(h>>>0).toString(16)+"-"+url.length+".png";
}
async function loadIcon(url) {
  let fm,path;
  try {
    fm=FileManager.local(); path=fm.joinPath(fm.cacheDirectory(),iconKey(url));
    if(fm.fileExists(path)) { const image=fm.readImage(path); if(image) return image; }
  } catch (_) { /* retry network */ }
  try {
    const req=new Request(url); req.timeoutInterval=5;
    const image=await req.loadImage();
    try { fm.writeImage(path,image); } catch (_) { /* display anyway */ }
    return image;
  } catch (_) { return null; }
}
function webTap(url) { return LOADER_URL+"?web="+encodeURIComponent(url); }
function tapUrl(launcher) {
  // Only fragment-bearing web targets (magic links) go through the Loader,
  // which opens the cached URL in Safari; plain web targets open directly.
  if (launcher.type==="web" && launcher.url.includes("#")) return webTap(launcher.url);
  // Scriptable opens Settings via "App-prefs:" (capital A); the feed's
  // "prefs:root" form often fails and the tap falls through to the widget URL.
  if (/^(?:app-)?prefs:root$/i.test(launcher.url)) return "App-prefs:";
  return launcher.url;
}
// Only the widget chrome follows the system. Board JSON is drawn as supplied.
function iconBackground(image,width,height) {
  // Compose the icon onto a transparent canvas with the icon row's aspect
  // ratio, centered at the usual icon size. Used as the row's
  // backgroundImage so no WidgetImage sits in the tap path: on extra-large
  // portrait an image element absorbed center taps and they fell through to
  // the whole-widget URL, while the label (WidgetText) worked.
  const scale=3,ctx=new DrawContext();
  ctx.size=new Size(width*scale,height*scale);
  ctx.opaque=false;
  ctx.respectScreenScale=false;
  ctx.drawImageInRect(image,new Rect((width-height)/2*scale,0,height*scale,height*scale));
  return ctx.getImage();
}
function themeColor(light,dark) {
  return Color.dynamic(new Color(light),new Color(dark));
}
function makeWidget() {
  const w=new ListWidget();
  w.backgroundColor=themeColor("#E4EBEF","#172833");
  w.setPadding(10,10,10,10);
  w.spacing=0;
  w.refreshAfterDate=new Date(Date.now()+15*60*1000);
  return w;
}
function notice(message) {
  const w=makeWidget();
  w.url=SETUP_URL;
  w.addSpacer();
  const text=w.addText(message); text.font=Font.mediumSystemFont(14); text.textColor=themeColor("#314D60","#D6E5EC"); text.centerAlignText();
  w.addSpacer();
  return w;
}
async function buildWidget(feed,layout) {
  if(!layout) return notice("大きいウィジェットを選択してください");
  const w=makeWidget();
  // Whole-widget tap target comes from the feed; unset means no target.
  if(feed.widgetUrl) w.url=feed.widgetUrl;
  w.setPadding(layout.padding,layout.padding,layout.padding,layout.padding);
  const top=w.addImage(drawBoard(feed.board));
  top.imageSize=fitBoard(feed.board,layout.width,layout.boardHeight);
  top.centerAlignImage();
  if(feed.boardUrl) top.url=webTap(feed.boardUrl);
  w.addSpacer(layout.boardGap);
  const icons=await Promise.all(feed.launchers.map(l=>loadIcon(l.icon)));
  // Cover the whole grid rectangle with cells: absorb the inter-cell and
  // inter-row gaps into the cells and paint each cell with the widget
  // background color. Transparent stacks and spacers are not reliable tap
  // targets, so taps on cell margins fell through to the widget URL.
  const cellWidth=layout.width/4;
  const contentHeight=layout.iconSize+4+layout.font+4;
  const topPad=Math.max(0,(layout.cellHeight-contentHeight)/2);
  for(let row=0;row<4;row++){
    const rowGap=row<3?layout.gap:0;
    const r=w.addStack();r.layoutHorizontally();r.centerAlignContent();r.spacing=0;
    for(let col=0;col<4;col++){
      const idx=row*4+col,l=feed.launchers[idx];
      const cell=r.addStack();cell.layoutVertically();cell.centerAlignContent();cell.size=new Size(cellWidth,layout.cellHeight+rowGap);
      const target=tapUrl(l);
      cell.url=target;cell.spacing=0;
      cell.backgroundColor=themeColor("#E4EBEF","#172833");
      cell.addSpacer(topPad);
      const iconRow=cell.addStack();
      iconRow.url=target;
      iconRow.backgroundColor=themeColor("#E4EBEF","#172833");
      iconRow.layoutHorizontally();iconRow.centerAlignContent();iconRow.spacing=0;
      iconRow.size=new Size(cellWidth,layout.iconSize);
      if(icons[idx]){
        // Background image, not a WidgetImage element: the image element
        // absorbed taps at the icon center even without a url of its own.
        iconRow.backgroundImage=iconBackground(icons[idx],cellWidth,layout.iconSize);
        iconRow.addSpacer();
      }else{
        iconRow.addSpacer();
        const fallback=iconRow.addText("●");fallback.url=target;fallback.font=Font.systemFont(layout.iconSize-5);fallback.textColor=themeColor("#6C899B","#A9C3D2");fallback.centerAlignText();
        iconRow.addSpacer();
      }
      cell.addSpacer(4);
      const labelRow=cell.addStack();
      labelRow.url=target;
      labelRow.backgroundColor=themeColor("#E4EBEF","#172833");
      labelRow.layoutHorizontally();labelRow.centerAlignContent();labelRow.spacing=0;
      labelRow.size=new Size(cellWidth,layout.font+4);
      labelRow.addSpacer();
      const label=labelRow.addText(l.name);label.url=target;label.font=Font.systemFont(layout.font);label.textColor=themeColor("#314D60","#D6E5EC");label.lineLimit=1;label.minimumScaleFactor=0.6;label.centerAlignText();
      labelRow.addSpacer();
      cell.addSpacer(layout.cellHeight-contentHeight-topPad+rowGap);
    }
  }
  return w;
}
async function main() {
  if(!config.runsInWidget && args.queryParameters.web !== undefined){
    const url=args.queryParameters.web;
    // Open only a known web target from the last displayed feed.
    const cached=readCache();
    if(httpsUrl(url,true)&&cached&&(cached.boardUrl===url||cached.launchers.some(l=>l.type==="web"&&l.url===url))) Safari.open(url);
    Script.complete();return;
  }
  const url=readFeedUrl();
  const feed=url ? await loadFeed(url) : null;
  const width=Device.screenSize().width;
  const family=config.runsInWidget ? config.widgetFamily : "extraLargePortrait";
  const widget=feed ? await buildWidget(feed,layoutFor(family,width)) : notice(url ? "配信データを取得できません" : "配信URLを設定");
  if(config.runsInWidget) Script.setWidget(widget);
  else {
    try { await widget.presentExtraLargePortrait(); }
    catch (_) {
      const fallback=feed ? await buildWidget(feed,layoutFor("large",width)) : widget;
      await fallback.presentLarge();
    }
  }
  Script.complete();
}
module.exports={httpsUrl,validTarget,validBoard,validFeed,boardSize,fitBoard,drawBoard,layoutFor,readFeedUrl,readCache,writeCache,loadFeed,iconKey,loadIcon,webTap,tapUrl,themeColor,iconBackground,buildWidget,main};
