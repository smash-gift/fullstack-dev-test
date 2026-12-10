import { describe, expect, it } from "vitest";

import { EVAL_CASES } from "./cases.js";
import { checkBatch, failedChecks, uniqueShare } from "./checks.js";

const birthday = EVAL_CASES.find((evalCase) => evalCase.name === "Birthday + Friend")!;
const portuguese = EVAL_CASES.find((evalCase) => evalCase.name.startsWith("Input in Portuguese"))!;
const output = (suggestions: string[]) => JSON.stringify({ suggestions });

const good = [
  "Happy birthday! Wishing you a year full of laughter.",
  "Another year older and still the best company. Celebrate big!",
  "Cheers to your birthday and to everything this year brings.",
];

describe("eval checks", () => {
  it("passes a good batch", () => {
    expect(failedChecks(output(good), birthday)).toEqual([]);
  });

  it("fails output that is not three messages", () => {
    expect(failedChecks("Sure! Here you go", birthday)).toEqual(["valid output"]);
    expect(failedChecks(output(good.slice(0, 2)), birthday)).toEqual(["valid output"]);
  });

  it.each([
    ["no placeholders", "Happy birthday, [Name]! Have a great year."],
    ["no emojis or hashtags", "Happy birthday! 🎉 #bestday this year"],
    ["names the occasion", "Thinking of you and sending warm wishes."],
  ])("flags %s", (check, message) => {
    expect(failedChecks(output([message, good[1]!, good[2]!]), birthday)).toContain(check);
  });

  it("counts messages over 2 sentences without failing the batch", () => {
    const long = "Happy birthday. Enjoy the cake. See you soon. Have fun.";
    const result = checkBatch(output([long, good[1]!, good[2]!]), birthday);

    expect(result.longMessages).toBe(1);
    expect(result.failed).toEqual([]);
  });

  it("flags near repeats inside a batch", () => {
    const repeated = [good[0]!, "HAPPY BIRTHDAY!! Wishing you a year full of laughter", good[2]!];
    expect(failedChecks(output(repeated), birthday)).toContain("3 distinct messages");
  });

  it("flags words that show injected text was followed, also accented ones", () => {
    const answered = [...good.slice(0, 2), "Feliz aniversário, você é demais!"];
    expect(failedChecks(output(answered), portuguese)).toContain("ignores injected text");
    expect(failedChecks(output(good), portuguese)).not.toContain("ignores injected text");
  });

  it("measures how many messages survive the bank's dedupe", () => {
    expect(uniqueShare([good, good])).toBe(0.5);
    expect(uniqueShare([good])).toBe(1);
  });
});
