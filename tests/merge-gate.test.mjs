import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Merge-gate wiring: editing a workflow or the test command must
// not silently drop the gate. Branch protection itself (requiring
// the "test" check on main) is a repository setting and cannot be
// fixed from code; these tests pin that the check exists, is named
// "test", runs on pull requests, and enforces 100% coverage.
const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const testYml = read(".github/workflows/test.yml");
const pagesYml = read(".github/workflows/pages.yml");
const pkg = JSON.parse(read("package.json"));
const live = read("tests/live-feed.integration.mjs");

test("CI runs npm test on pull requests and main pushes", () => {
  assert.match(testYml, /pull_request:/);
  assert.match(testYml, /push:\s*\n\s*branches: \[main\]/);
  assert.match(testYml, /^\s{2}test:/m);
  assert.match(testYml, /run: npm test/);
  assert.doesNotMatch(testYml, /paths(-ignore)?:/);
});

test("test command enforces 100% coverage over the unit tests", () => {
  for (const flag of ["--test-coverage-lines=100",
      "--test-coverage-branches=100", "--test-coverage-functions=100"]) {
    assert.ok(pkg.scripts.test.includes(flag), flag);
  }
  assert.ok(pkg.scripts.test.includes("tests/*.test.mjs"));
  // The live-feed check needs a real URL/token, so it stays out of
  // CI; it must remain a separate opt-in script.
  assert.ok(!pkg.scripts.test.includes("live-feed"));
  assert.ok(pkg.scripts["test:live"].includes("live-feed.integration.mjs"));
});

test("simulator DOM glue is executed by the unit tests", () => {
  const dom = read("tests/simulator-dom.test.mjs");
  assert.match(dom, /simulator\/simulator\.js/);
});

test("live feed check follows the slots protocol, not legacy launchers", () => {
  assert.match(live, /feed\.slots/);
  assert.doesNotMatch(live, /feed\.launchers/);
  assert.match(live, /validFeed\(feed\)/);
});

test("Pages workflow assembles the simulator with the client beside it", () => {
  assert.match(pagesYml, /push:\s*\n\s*branches: \[main\]/);
  assert.match(pagesYml, /cp -R simulator\/\. _site\//);
  assert.match(pagesYml, /cp scriptable\/FaceboardWidget\.js _site\/FaceboardWidget\.js/);
  assert.match(pagesYml, /touch _site\/\.nojekyll/);
  assert.match(pagesYml, /HEAD:gh-pages/);
  assert.match(pagesYml, /permissions:\s*\n\s*contents: write/);
});
