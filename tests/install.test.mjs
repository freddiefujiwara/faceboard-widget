import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import vm from "node:vm";

async function run(name,ctx){
  const url=new URL("../scriptable/"+name+".js",import.meta.url);
  const source=readFileSync(url,"utf8");
  await vm.runInNewContext("(async()=>{\n"+source+"\n})()",ctx,{filename:fileURLToPath(url)});
}
function loader({mode="widget",web=false,network="ok",exists=false,downloaded=true,clientFails=false}={}){
  const seen={calls:0,cache:null,downloaded:false,main:false,completed:false};
  class Widget {setPadding(){}addText(text){return {text}}addSpacer(){}async presentMedium(){seen.preview=true}}
  const fm={documentsDirectory:()=>"/docs",joinPath:(a,b)=>a+"/"+b,writeString:(p,v)=>{seen.cache={p,v}},fileExists:()=>exists,isFileDownloaded:()=>downloaded,downloadFileFromiCloud:async()=>{seen.downloaded=true}};
  const ctx={
    args:{queryParameters:web?{web:"https://example.com"}:{}},
    config:{runsInWidget:mode==="widget"},
    Request:class{constructor(url){seen.url=url;seen.calls++}async loadString(){if(network==="throw")throw Error("offline");return network==="ok"?"// FaceboardWidget client":network==="empty"?"":"invalid"}},
    FileManager:{iCloud:()=>fm},
    importModule:name=>{seen.module=name;return {main:async()=>{if(clientFails)throw Error("broken");seen.main=true}}},
    ListWidget:Widget,Color:class{static white(){return "white"}},Font:{mediumSystemFont:()=>1,systemFont:()=>1},
    Script:{complete:()=>{seen.completed=true},setWidget:w=>{seen.widget=w}}
  };
  return {seen,ctx};
}
test("loader downloads latest client from the platform directory and awaits main",async()=>{
 const {seen,ctx}=loader();await run("FaceboardWidgetLoader",ctx);
 assert.match(seen.url,/main\/scriptable\/FaceboardWidget\.js\?t=/);
 assert.equal(seen.cache.p,"/docs/FaceboardWidgetCached.js");
 assert.equal(seen.main,true);assert.equal(seen.module,"FaceboardWidgetCached");
});
test("loader uses downloaded or iCloud cache on failure, faster for Safari taps",async()=>{
 for(const options of [
  {network:"throw",exists:true,downloaded:true},
  {network:"invalid",exists:true,downloaded:false},
  {network:"empty",exists:true},
  {mode:"app",web:true,exists:true,downloaded:false},
  {mode:"app",web:true,exists:true,downloaded:true},
  {mode:"app",web:true,exists:false}
 ]){const {seen,ctx}=loader(options);await run("FaceboardWidgetLoader",ctx);assert.equal(seen.main,true);if(options.downloaded===false)assert.equal(seen.downloaded,true);if(options.web&&options.exists)assert.equal(seen.calls,0);}
});
test("loader shows error if the loaded client fails",async()=>{
 const {seen,ctx}=loader({clientFails:true});await run("FaceboardWidgetLoader",ctx);assert.ok(seen.widget);assert.equal(seen.completed,true);
});
test("loader shows error when both download and cache fail",async()=>{
 for(const mode of ["widget","app"]){const {seen,ctx}=loader({mode,network:"throw"});await run("FaceboardWidgetLoader",ctx);assert.equal(seen.main,false);assert.equal(seen.completed,true);assert.ok(seen.widget||seen.preview);}
});
function setup({alreadySet=false,choices=[0,0],value="https://example.com?key=demo",cache=true,removeFails=false}={}){
 const seen={alerts:[],saved:null,removed:null,completed:false};
 class Alert{
  constructor(){seen.alerts.push(this)}
  addSecureTextField(x){this.placeholder=x;this.secure=true}
  addAction(){}addCancelAction(){}async presentAlert(){return choices.shift()}textFieldValue(){return value}
 }
 return {seen,ctx:{Alert,Keychain:{contains:()=>alreadySet,set:(key,value)=>{seen.saved={key,value}}},FileManager:{local:()=>({cacheDirectory:()=>"/c",joinPath:(a,b)=>a+"/"+b,fileExists:()=>cache,remove:p=>{if(removeFails)throw Error("cache");seen.removed=p}})},Script:{complete:()=>{seen.completed=true}}}};
}
test("setup uses only HTTPS Keychain URL and clears stale feed cache",async()=>{
 for(const alreadySet of [true,false]){const {seen,ctx}=setup({alreadySet,value:"  https://example.com?key=demo  ",cache:alreadySet});await run("FaceboardWidgetSetup",ctx);assert.equal(seen.alerts[0].secure,true);assert.deepEqual(seen.saved,{key:"FACEBOARD_WIDGET_FEED_URL",value:"https://example.com?key=demo"});assert.equal(seen.removed,alreadySet?"/c/faceboard-widget-last.json":null);assert.equal(seen.completed,true);}
});
test("setup rejects invalid URL, cancel and failed cache clear",async()=>{
 for(const value of [null,"http://example.com","https://","https://u:p@a","https://a/#fragment"," "]){const {seen,ctx}=setup({value});await run("FaceboardWidgetSetup",ctx);assert.equal(seen.saved,null);assert.equal(seen.alerts[1].title,"保存しませんでした");}
 const cancel=setup({choices:[-1]});await run("FaceboardWidgetSetup",cancel.ctx);assert.equal(cancel.seen.saved,null);assert.equal(cancel.seen.alerts.length,1);
 const blocked=setup({removeFails:true});await run("FaceboardWidgetSetup",blocked.ctx);assert.equal(blocked.seen.saved,null);assert.equal(blocked.seen.alerts[1].title,"保存しませんでした");
});
