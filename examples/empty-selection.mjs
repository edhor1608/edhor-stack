import assert from "node:assert/strict";

const render = colors => colors.join(", ") || "No colors";
const preview = saved => render(saved ?? ["red"]);
const mutant = saved => render(saved?.length ? saved : ["red"]);

const previewChecks = [
  { saved: ["blue"], expected: "blue" },
  { saved: undefined, expected: "red" },
];
const fromEarlierBug = { saved: [], expected: "No colors" };

function failures(implementation, checks) {
  return checks.flatMap(({ saved, expected }) => {
    const actual = implementation(saved);
    return actual === expected ? [] : [{ saved, expected, actual }];
  });
}

const extended = [...previewChecks, fromEarlierBug];
assert.deepEqual(failures(preview, extended), []);
assert.deepEqual(failures(mutant, previewChecks), []);
const caught = failures(mutant, extended);
assert.deepEqual(caught, [{ ...fromEarlierBug, actual: "red" }]);

console.log("Correct preview passes all three checks.");
console.log("Broken preview passes both original checks.");
console.log("The earlier example catches the regression.", caught[0]);
