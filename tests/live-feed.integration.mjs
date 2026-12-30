import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const {validFeed}=createRequire(import.meta.url)("../scriptable/FaceboardWidget.js");
test("real HTTPS feed returns a valid 16-slot widget", async ()=>{
  const url=process.env.FEED_URL;
  assert.ok(url,"Set FEED_URL to your data source URL");
  const response=await fetch(url,{signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,200);
  assert.ok(response.headers.get("content-type").includes("application/json"));
  const feed=await response.json();
  assert.ok(validFeed(feed),"Feed does not match the protocol");
  assert.equal(feed.launchers.length,16);
});
