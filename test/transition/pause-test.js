import assert from "node:assert";
import {afterEach, it} from "vitest";
import {select} from "d3-selection";
import {pauseTransitions, resumeTransitions, transitionsPaused} from "d3-transition";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

afterEach(() => {
  resumeTransitions();
});

it("pauseTransitions/resumeTransitions are idempotent and expose the paused state", () => {
  assert.strictEqual(transitionsPaused(), false);
  pauseTransitions();
  pauseTransitions();
  assert.strictEqual(transitionsPaused(), true);
  resumeTransitions();
  resumeTransitions();
  assert.strictEqual(transitionsPaused(), false);
});

it("freezes elapsed time while paused and resumes without a position jump", async () => {
  const root = document.documentElement;
  const values = [];
  const t = select(root).transition().duration(1000)
      .tween("foo", () => value => values.push(value));
  const ended = t.end();
  await sleep(150);
  pauseTransitions();
  const boundary = values.length;
  assert(boundary > 0, "expected the transition to be running before pause");
  await sleep(2000);
  assert.strictEqual(values.length, boundary, "ticks must stop while paused");
  resumeTransitions();
  await ended;
  const across = values[boundary] - values[boundary - 1];
  assert(across >= -1e-9, `position jumped backwards across resume: ${across}`);
  assert(across < 0.1, `position jumped forwards across resume: ${across}`);
  for (let i = 1; i < values.length; ++i) {
    assert(values[i] >= values[i - 1] - 1e-9, `non-monotonic position at ${i}`);
  }
  assert.strictEqual(values[values.length - 1], 1);
});

it("stops ticking within a frame of pause and resumes within a frame of resume", async () => {
  const root = document.documentElement;
  const values = [];
  const t = select(root).transition().duration(1000)
      .tween("foo", () => value => values.push(value));
  const ended = t.end();
  await sleep(100);
  pauseTransitions();
  await sleep(40);
  const frozen = values.length;
  await sleep(100);
  assert.strictEqual(values.length, frozen);
  resumeTransitions();
  await sleep(60);
  assert(values.length > frozen, "expected ticks to resume");
  await ended;
});

it("dispatches the end event exactly once across a pause", async () => {
  const root = document.documentElement;
  let ends = 0;
  const t = select(root).transition().duration(80)
      .on("end", () => ++ends);
  const ended = t.end();
  await sleep(30);
  pauseTransitions();
  await sleep(200);
  resumeTransitions();
  await ended;
  await sleep(100);
  assert.strictEqual(ends, 1);
});

it("does not start delayed transitions while paused", async () => {
  const root = document.documentElement;
  let starts = 0, startWall = 0;
  const t = select(root).transition().delay(150).duration(50)
      .on("start", () => { ++starts; startWall = performance.now(); });
  const ended = t.end();
  pauseTransitions();
  await sleep(400);
  assert.strictEqual(starts, 0, "delayed transition started during pause");
  resumeTransitions();
  const resumed = performance.now();
  await ended;
  assert.strictEqual(starts, 1);
  assert(startWall - resumed > 100, `started too early after resume: ${startWall - resumed}`);
  assert(startWall - resumed < 400, `started too late after resume: ${startWall - resumed}`);
});

it("keeps chained transitions aligned across a pause", async () => {
  const root = document.documentElement;
  let t1End = 0, t2Start = 0, t2First;
  const t1 = select(root).transition().duration(100)
      .on("end", () => { t1End = performance.now(); });
  const t2 = t1.transition().duration(100)
      .on("start", () => { t2Start = performance.now(); })
      .tween("foo", () => value => { if (t2First === undefined) t2First = value; });
  const ended = t2.end();
  await sleep(30);
  pauseTransitions();
  await sleep(300);
  resumeTransitions();
  await ended;
  assert(t2Start >= t1End - 40, `chained transition started before its predecessor ended: ${t1End - t2Start}`);
  assert(t2First === undefined || t2First < 0.3, `chained transition skipped ahead: ${t2First}`);
});

it("keeps transition.end() pending while paused and resolves it after resume", async () => {
  const root = document.documentElement;
  const t = select(root).transition().duration(100);
  let settled = 0;
  const promise = t.end().then(() => settled = 1, () => settled = -1);
  await sleep(30);
  pauseTransitions();
  await sleep(200);
  assert.strictEqual(settled, 0, "end() settled while paused");
  resumeTransitions();
  await promise;
  assert.strictEqual(settled, 1);
});

it("settles transition.end() when interrupted during a pause", async () => {
  const root = document.documentElement;
  const s = select(root);
  let interrupts = 0;
  const t = s.transition().duration(1000)
      .on("interrupt", () => ++interrupts);
  let settled = 0;
  const promise = t.end().then(() => settled = 1, () => settled = -1);
  await sleep(50);
  pauseTransitions();
  s.interrupt();
  await promise;
  assert.strictEqual(settled, -1);
  assert.strictEqual(interrupts, 1);
  resumeTransitions();
});

it("preserves interrupt dispatch for preempting transitions across a pause", async () => {
  const root = document.documentElement;
  const s = select(root);
  let interrupts = 0;
  s.transition().duration(1000).on("interrupt", () => ++interrupts);
  await sleep(50);
  pauseTransitions();
  const t2 = s.transition().duration(50);
  const ended = t2.end();
  await sleep(100);
  assert.strictEqual(interrupts, 0, "interrupt dispatched while paused");
  resumeTransitions();
  await ended;
  assert.strictEqual(interrupts, 1);
});

it("500 pause/resume cycles: no position jumps and exactly-once end", {timeout: 60000}, async () => {
  document.body.innerHTML = "<div></div><div></div><div></div><div></div>";
  const divs = Array.from(document.querySelectorAll("div"));
  const records = [];
  const promises = [];

  divs.slice(0, 3).forEach((div, i) => {
    const record = {values: [], ends: 0, duration: 900 + i * 150, delay: i * 40};
    records.push(record);
    const t = select(div).transition().delay(record.delay).duration(record.duration)
        .on("start", () => { record.startWall = performance.now(); })
        .on("end", () => { ++record.ends; record.endWall = performance.now(); })
        .tween("foo", () => value => record.values.push(value));
    promises.push(t.end());
  });

  const chain = {head: {values: [], ends: 0}, tail: {values: [], ends: 0}};
  const t1 = select(divs[3]).transition().duration(400)
      .on("end", () => { ++chain.head.ends; chain.head.endWall = performance.now(); })
      .tween("foo", () => value => chain.head.values.push(value));
  const t2 = t1.transition().duration(400)
      .on("start", () => { chain.tail.startWall = performance.now(); })
      .on("end", () => { ++chain.tail.ends; })
      .tween("foo", () => value => chain.tail.values.push(value));
  promises.push(t1.end(), t2.end());

  let pausedTotal = 0;
  for (let i = 0; i < 500; ++i) {
    pauseTransitions();
    const p0 = performance.now();
    await sleep(i % 25 === 0 ? 25 : i % 2);
    pausedTotal += performance.now() - p0;
    resumeTransitions();
  }

  await Promise.all(promises);
  await sleep(100);

  for (const record of records) {
    assert.strictEqual(record.ends, 1, "end must be dispatched exactly once");
    assert.strictEqual(record.values[record.values.length - 1], 1);
    for (let i = 1; i < record.values.length; ++i) {
      assert(record.values[i] >= record.values[i - 1] - 1e-9, "position jumped backwards");
    }
    const ran = record.endWall - record.startWall;
    assert(ran >= record.duration - 50, `transition finished ${record.duration - ran}ms early`);
    assert(ran <= record.duration + pausedTotal + 1000, `transition finished late: ${ran}`);
  }

  assert.strictEqual(chain.head.ends, 1);
  assert.strictEqual(chain.tail.ends, 1);
  assert(chain.tail.startWall >= chain.head.endWall - 40, "chained transition overlapped its predecessor");
  for (const record of [chain.head, chain.tail]) {
    assert.strictEqual(record.values[record.values.length - 1], 1);
    for (let i = 1; i < record.values.length; ++i) {
      assert(record.values[i] >= record.values[i - 1] - 1e-9, "position jumped backwards");
    }
  }
});
