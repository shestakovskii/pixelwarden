import assert from "node:assert/strict";
import { test } from "node:test";
import { ProfileStore } from "../web/ui/profile/store.js";

function memory(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test("a watched contract raises one alert per change until it is accepted", () => {
  const store = new ProfileStore(memory());
  store.watch("C1", "old");
  assert.equal(store.seen("C1", "old"), false);
  assert.equal(store.seen("C1", "new"), true);
  assert.equal(store.seen("C1", "new"), false);
  store.accept("C1");
  assert.equal(store.data.contracts[0].accepted, "new");
});

test("a change that happened while the page was closed is noticed", () => {
  const storage = memory();
  new ProfileStore(storage).watch("C1", "old");
  assert.equal(new ProfileStore(storage).seen("C1", "new"), true);
});

test("a contract that went back to the accepted code is not an alert", () => {
  const store = new ProfileStore(memory());
  store.watch("C1", "old");
  store.seen("C1", "new");
  assert.equal(store.seen("C1", "old"), false);
});

test("broken or unknown saved data is dropped", () => {
  assert.deepEqual(new ProfileStore(memory({ "pixelwarden.profile": "{" })).data.contracts, []);
  const saved = JSON.stringify({
    contracts: [{ id: "C1" }, null],
    color: "#ff0000",
    plate: "x".repeat(40),
    outfit: { hat: "crown", scarf: "knit" },
  });
  const { data } = new ProfileStore(memory({ "pixelwarden.profile": saved }));
  assert.deepEqual(data.contracts, []);
  assert.equal("color" in data, false);
  assert.equal(data.plate.length, 16);
  assert.equal(data.outfit.hat, null);
  assert.equal(data.outfit.scarf, "knit");
});

test("the profile works when the browser refuses to store anything", () => {
  const store = new ProfileStore({
    getItem: () => null,
    setItem: () => {
      throw new Error("denied");
    },
  });
  store.watch("C1", "old");
  assert.equal(store.isWatched("C1"), true);
});
