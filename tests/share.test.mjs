// Unit tests for worker/share.js guard rails (share-card short links). Run: node --test tests/
// Standard library only (node:test), no packages.
import test from "node:test";
import assert from "node:assert/strict";
import { jpegSize, siteUrl } from "../worker/share.js";

// Minimal JPEG header: SOI, an APP0 segment, then SOF0 with height/width
function jpeg(w, h, sof = 0xC0) {
  return new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x04, 0x00, 0x00,
    0xFF, sof, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 0, 0, 0, 0]);
}

test("reads the size from baseline and progressive JPEGs", () => {
  assert.deepEqual(jpegSize(jpeg(1200, 630)), { w: 1200, h: 630 });
  assert.deepEqual(jpegSize(jpeg(1200, 630, 0xC2)), { w: 1200, h: 630 });
  assert.deepEqual(jpegSize(jpeg(600, 315)), { w: 600, h: 315 });
});

test("refuses anything that isn't a JPEG", () => {
  assert.equal(jpegSize(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0, 0, 0, 0, 0, 0, 0, 0])), null);   // PNG
  assert.equal(jpegSize(new Uint8Array([0xFF, 0xD8])), null);
  assert.equal(jpegSize(new Uint8Array([0xFF, 0xD8, 0xFF, 0xDA, 0, 2, 0, 0, 0, 0, 0, 0])), null);   // scan before frame
});

test("links must point at the site's own pages", () => {
  assert.equal(siteUrl("https://sreekeyyunni.github.io/nba-ledger-se/sim.html#team=WAS"), "https://sreekeyyunni.github.io/nba-ledger-se/sim.html#team=WAS");
  assert.equal(siteUrl("https://sreekeyyunni.github.io/other-repo/x.html"), null);
  assert.equal(siteUrl("https://sreekeyyunni.github.io.evil.example/nba-ledger-se/"), null);
  assert.equal(siteUrl("https://user:pw@sreekeyyunni.github.io/nba-ledger-se/"), null);
  assert.equal(siteUrl("javascript:alert(1)//https://sreekeyyunni.github.io/nba-ledger-se/"), null);
  assert.equal(siteUrl("http://sreekeyyunni.github.io/nba-ledger-se/"), null);
  assert.equal(siteUrl("not a url"), null);
  assert.equal(siteUrl("https://secondapron.com/gm.html", { SHARE_SITES: "https://secondapron.com/" }), "https://secondapron.com/gm.html");
});
