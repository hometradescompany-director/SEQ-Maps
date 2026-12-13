import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const page = fs.readFileSync(
  new URL("../demo/logan-situational-awareness.html", import.meta.url),
  "utf8"
);

// These checks describe this fixed, hand-authored HTML fixture only.
// They are not a general HTML parser, sanitizer, or runtime network policy.
const officialLinks = new Set([
  "https://www.fire.qld.gov.au/Current-Incidents",
  "https://apps.des.qld.gov.au/air-quality/health/",
  "https://www.qld.gov.au/emergency/dealing-disasters/disaster-types/bushfires",
]);

function attributeValues(markup, name) {
  const pattern = new RegExp("\\s" + name + "\\s*=\\s*([\"'])(.*?)\\1", "gi");
  return Array.from(markup.matchAll(pattern), (match) => match[2]);
}

function checkLocalReferences(markup) {
  const ids = attributeValues(markup, "id");
  assert.ok(ids.length > 0, "fixture has named targets");
  assert.equal(new Set(ids).size, ids.length, "duplicate ID");
  const names = new Set(ids);
  for (const href of attributeValues(markup, "href")) {
    if (href.startsWith("#")) {
      assert.ok(names.has(href.slice(1)), "broken fragment: " + href);
    }
  }
  for (const label of attributeValues(markup, "aria-labelledby")) {
    const references = label.trim().split(/\s+/);
    for (const id of references) {
      assert.ok(names.has(id), "missing accessible label: " + id);
    }
  }
}

function checkGuidanceLinks(markup) {
  const observed = new Set();
  for (const match of markup.matchAll(/<a\b[^>]*>/gi)) {
    const hrefs = attributeValues(match[0], "href");
    assert.equal(hrefs.length, 1, "anchor must have a single quoted href");
    const href = hrefs[0];
    if (href.startsWith("#")) continue;
    assert.ok(officialLinks.has(href), "unreviewed external guidance destination");
    const rel = (attributeValues(match[0], "rel")[0] ?? "").split(/\s+/);
    assert.ok(rel.includes("noopener") && rel.includes("noreferrer"),
      "external guidance link must retain rel attributes");
    observed.add(href);
  }
  assert.deepEqual(observed, officialLinks, "official guidance coverage changed");
}

function checkPassiveFixture(markup) {
  assert.doesNotMatch(markup, /<(?:script|iframe|frame|img|video|audio|source|track|object|embed|link|form|base|portal)\b/i,
    "unexpected active or resource-loading element");
  assert.doesNotMatch(markup, /\b(?:src|srcset|action|formaction|ping|poster|http-equiv|on[a-z]+)\s*=/i,
    "unexpected active or resource-loading attribute");
  assert.doesNotMatch(markup, /@import\b|url\s*\(/i, "unexpected CSS resource reference");
}

test("demo IDs are unique and all local navigation and accessible labels resolve", () => {
  checkLocalReferences(page);
});

test("demo guidance links are limited to the previously reviewed official destinations", () => {
  checkGuidanceLinks(page);
});

test("demo retains passive offline fixture markup", () => {
  checkPassiveFixture(page);
});

test("fixture checks reject representative navigation and passive-markup regressions", () => {
  assert.throws(() => checkLocalReferences(page.replace('id="source-status-heading"', 'id="main"')), /duplicate ID/);
  assert.throws(() => checkLocalReferences(page.replace('href="#unverified-observation"', 'href="#missing"')), /broken fragment/);
  assert.throws(() => checkLocalReferences(page.replace('aria-labelledby="scope-heading"', 'aria-labelledby="missing"')), /missing accessible label/);
  assert.throws(() => checkGuidanceLinks(page.replace("https://www.fire.qld.gov.au/Current-Incidents", "https://example.invalid/")), /unreviewed external/);
  assert.throws(() => checkGuidanceLinks(page.replace('rel="noopener noreferrer"', 'rel="noopener"')), /rel attributes/);
  assert.throws(() => checkPassiveFixture(page.replace("</body>", '<img src="https://example.invalid/image.png"></body>')), /resource-loading element/);
  assert.throws(() => checkPassiveFixture(page.replace("<body>", '<body onload="void 0">')), /resource-loading attribute/);
  assert.throws(() => checkPassiveFixture(page.replace("</style>", 'body { background: url("https://example.invalid/image.png"); }</style>')), /CSS resource/);
});
