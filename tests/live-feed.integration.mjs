import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const {validFeed}=createRequire(import.meta.url)("../scriptable/FaceboardWidget.js");
// Opt-in only (npm run test:live with FEED_URL set): it needs a real
// feed URL, which may carry a token, so it never runs in CI and no
// URL is stored in the repository.
test("real HTTPS feed returns a valid slots widget", async ()=>{
  const url=process.env.FEED_URL;
  assert.ok(url,"Set FEED_URL to your data source URL");
  const response=await fetch(url,{signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,200);
  assert.ok(response.headers.get("content-type").includes("application/json"));
  const feed=await response.json();
  assert.ok(validFeed(feed),"Feed does not match the protocol");
  assert.ok(Array.isArray(feed.slots)&&feed.slots.length>=1&&feed.slots.length<=8);
  for(const slot of feed.slots){
    assert.ok(["board","icon-grid","text-grid","text"].includes(slot.type));
    if(slot.launchers)assert.ok(slot.launchers.length>=1&&slot.launchers.length<=64);
  }
});
