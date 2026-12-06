import assert from "node:assert";
import {it} from "vitest";
import {selectAll} from "d3-selection";
import {timeout} from "d3-timer";
import "d3-transition";

function parseTranslate(value) {
  if (!value) return null;
  const match = value.match(/translate(?:3d)?\(\s*([-\d.]+)px?[,\s]+([-\d.]+)px?/);
  return match ? [+match[1], +match[2]] : null;
}

function currentPosition(node) {
  return parseTranslate(node.style.transform)
      || parseTranslate(window.getComputedStyle(node).transform)
      || [0, 0];
}

function targetFor(filter, index) {
  return [30 + (index % 4) * 40 + filter * 30, 30 + Math.floor(index / 4) * 40 + filter * 20];
}

function mountCards(count) {
  const style = document.createElement("style");
  style.textContent = `.rapid-card{position:absolute;left:0;top:0;width:24px;height:24px;transform:translate(0px,0px)}`;
  document.head.appendChild(style);
  const cards = [];
  for (let i = 0; i < count; ++i) {
    const card = document.createElement("div");
    card.className = "rapid-card";
    document.body.appendChild(card);
    cards.push(card);
  }
  const mask = document.createElement("div");
  mask.id = "rapid-mask";
  document.body.appendChild(mask);
  return {style, cards, mask};
}

it("rapid same-name retrigger advances from the current frame and settles the mask at the last end", async () => {
  const count = 4;
  const {style, cards, mask} = mountCards(count);
  const samples = cards.map(() => []);
  let generation = 0;
  let maskHidden = false;

  function click(filter) {
    const currentGeneration = ++generation;
    mask.style.display = "block";
    const transition = selectAll(cards)
        .transition("filter")
        .duration(80)
        .ease(t => t);

    // An explicit position tween models the card motion: each restart captures
    // the position currently on screen (inline value, else the stylesheet class
    // value) and interpolates toward the new target.
    transition.tween("card-position", function(_data, index) {
      const node = this;
      const start = currentPosition(node);
      const [endX, endY] = targetFor(filter, index);
      return function(t) {
        const x = start[0] + (endX - start[0]) * t;
        const y = start[1] + (endY - start[1]) * t;
        node.style.transform = `translate(${x}px, ${y}px)`;
        samples[index].push([x, y]);
      };
    });

    // The mask waits on every leg but only dismisses for the latest generation;
    // superseded legs settle through the interrupt/cancel channel (rejection).
    return transition.end().then(
      () => {
        if (currentGeneration === generation) {
          mask.style.display = "none";
          maskHidden = true;
        }
      },
      () => {}
    );
  }

  // Three filter clicks fired back-to-back in the same task.
  await Promise.all([click(1), click(2), click(3)]);
  await new Promise(resolve => timeout(resolve, 20));

  // Every card reaches the final filter target.
  for (let i = 0; i < count; ++i) {
    const position = parseTranslate(cards[i].style.transform);
    assert.ok(position, `card ${i} has an inline transform`);
    const expected = targetFor(3, i);
    assert.ok(Math.abs(position[0] - expected[0]) < 1, `card ${i} x ${position[0]} ~ ${expected[0]}`);
    assert.ok(Math.abs(position[1] - expected[1]) < 1, `card ${i} y ${position[1]} ~ ${expected[1]}`);
  }

  // Sampled positions never move backwards along either axis.
  for (let i = 0; i < count; ++i) {
    let previousX = -Infinity;
    let previousY = -Infinity;
    for (const [x, y] of samples[i]) {
      assert.ok(x + 0.5 >= previousX, `card ${i} x regressed ${previousX} -> ${x}`);
      assert.ok(y + 0.5 >= previousY, `card ${i} y regressed ${previousY} -> ${y}`);
      previousX = Math.max(previousX, x);
      previousY = Math.max(previousY, y);
    }
  }

  // The mask is dismissed exactly when the last leg finishes.
  assert.strictEqual(maskHidden, true);
  assert.strictEqual(mask.style.display, "none");

  // No transition records are left on the cards.
  for (const card of cards) {
    assert.strictEqual(card.__transition, undefined);
  }

  style.remove();
  mask.remove();
  cards.forEach(card => card.remove());
});
