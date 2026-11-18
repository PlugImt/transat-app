import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  autoScrollStep,
  dragRangeUpdate,
  imageIndexAt,
} from "./photos.dragSelect.ts";

const tile = (id: string, x: number, media_type = "image") => ({
  x,
  y: 0,
  width: 100,
  height: 100,
  photo: { id, media_type },
});

// header (40) + two rows of three 100px tiles with 2px gaps, starting at 200 in the scroll content.
const rows = [
  { type: "header" as const, offset: 0, height: 40 },
  {
    type: "row" as const,
    offset: 40,
    height: 102,
    tiles: [tile("a", 0), tile("b", 102), tile("v", 204, "video")],
  },
  {
    type: "row" as const,
    offset: 142,
    height: 102,
    tiles: [tile("c", 0), tile("d", 102), tile("e", 204)],
  },
];
const index = new Map([
  ["a", 0],
  ["b", 1],
  ["c", 2],
  ["d", 3],
  ["e", 4],
]);

describe("imageIndexAt", () => {
  it("finds the image under the finger", () => {
    assert.equal(imageIndexAt(rows, 200, index, 150, 200 + 40 + 50), 1);
    assert.equal(imageIndexAt(rows, 200, index, 250, 200 + 142 + 10), 4);
  });
  it("ignores headers, gaps, videos and points outside the rows", () => {
    assert.equal(imageIndexAt(rows, 200, index, 50, 200 + 10), null);
    assert.equal(imageIndexAt(rows, 200, index, 101, 200 + 60), null);
    assert.equal(imageIndexAt(rows, 200, index, 250, 200 + 60), null);
    assert.equal(imageIndexAt(rows, 200, index, 50, 100), null);
    assert.equal(imageIndexAt(rows, 200, index, 50, 5000), null);
  });
});

const ids = ["a", "b", "c", "d", "e", "f"];

describe("dragRangeUpdate", () => {
  it("selects from the anchor to the finger", () => {
    const { toSelect, toDeselect } = dragRangeUpdate({
      ids,
      anchor: 1,
      from: 1,
      to: 3,
      select: true,
      selectedBefore: () => false,
    });
    assert.deepEqual(toSelect, ["b", "c", "d"]);
    assert.deepEqual(toDeselect, []);
  });

  it("restores what the range leaves when the finger comes back", () => {
    const before = new Set(["d"]);
    const { toSelect, toDeselect } = dragRangeUpdate({
      ids,
      anchor: 1,
      from: 4,
      to: 2,
      select: true,
      selectedBefore: (id) => before.has(id),
    });
    assert.deepEqual(toSelect, ["b", "c", "d"]);
    assert.deepEqual(toDeselect, ["e"]);
  });

  it("works backwards and crossing the anchor", () => {
    const { toSelect, toDeselect } = dragRangeUpdate({
      ids,
      anchor: 3,
      from: 5,
      to: 1,
      select: true,
      selectedBefore: () => false,
    });
    assert.deepEqual(toSelect, ["b", "c", "d"]);
    assert.deepEqual(toDeselect, ["e", "f"]);
  });

  it("deselects when the drag started on a selected photo", () => {
    const { toSelect, toDeselect } = dragRangeUpdate({
      ids,
      anchor: 0,
      from: 0,
      to: 2,
      select: false,
      selectedBefore: () => true,
    });
    assert.deepEqual(toSelect, []);
    assert.deepEqual(toDeselect, ["a", "b", "c"]);
  });
});

describe("autoScrollStep", () => {
  it("is 0 in the middle", () => {
    assert.equal(autoScrollStep(400, 60, 800), 0);
  });
  it("scrolls up near the top and down near the bottom, faster deeper", () => {
    assert.ok(autoScrollStep(130, 60, 800) < 0);
    assert.ok(autoScrollStep(70, 60, 800) < autoScrollStep(130, 60, 800));
    assert.ok(autoScrollStep(790, 60, 800) > autoScrollStep(730, 60, 800));
    assert.equal(autoScrollStep(2000, 60, 800), 22);
  });
});
