import { describe, expect, it } from "vitest";
import {
  countSentences,
  filterMessages,
  MAX_MESSAGE_CHARS,
  MessageSchema,
  stripQuotes,
} from "./message-rules.js";

const valid = "Wishing you a wonderful birthday.";
const other = "Have a great year ahead, my friend!";

describe("countSentences", () => {
  it.each([
    ["No punctuation at all", 0],
    ["One. Two! Three?", 3],
    ["Wow!! That is great...", 2],
    ["Version 2.5 is out.", 1],
    ["First line.\nSecond line.", 2],
  ])("counts %j as %i", (text, expected) => {
    expect(countSentences(text)).toBe(expected);
  });
});

describe("MessageSchema", () => {
  it("accepts one or two sentences within the length limits", () => {
    expect(MessageSchema.safeParse(valid).success).toBe(true);
    expect(MessageSchema.safeParse("Happy day. Enjoy it!").success).toBe(true);
    expect(MessageSchema.safeParse("a".repeat(10)).success).toBe(true);
    expect(MessageSchema.safeParse("a".repeat(MAX_MESSAGE_CHARS)).success).toBe(true);
  });

  it.each([
    ["too short", "Too short"],
    ["too long", "a".repeat(MAX_MESSAGE_CHARS + 1)],
    ["short after trimming", "   Hi there    "],
    ["three sentences", "One is here. Two is here. Three is here."],
    ["a square placeholder", "Happy birthday, [Name]!"],
    ["a curly placeholder", "Happy birthday, {name}!"],
    ["angle brackets", "Happy birthday, <friend>!"],
    ["a hashtag", "Happy birthday! #party"],
    ["markdown emphasis", "Happy **birthday** to you!"],
    ["backticks", "Happy `birthday` to you!"],
  ])("rejects %s", (_label, message) => {
    expect(MessageSchema.safeParse(message).success).toBe(false);
  });
});

describe("stripQuotes", () => {
  it.each([
    [`"${valid}"`, valid],
    [`'${valid}'`, valid],
    [`“${valid}”`, valid],
    [`  "${valid}"  `, valid],
    ["It's your day, friend.", "It's your day, friend."],
  ])("turns %j into %j", (input, expected) => {
    expect(stripQuotes(input)).toBe(expected);
  });
});

describe("filterMessages", () => {
  it("drops invalid messages and keeps the order of the valid ones", () => {
    expect(filterMessages([valid, "a".repeat(181), "Happy birthday, [Name]!", other])).toEqual([
      valid,
      other,
    ]);
  });

  it("strips quotes before validating", () => {
    const longest = "a".repeat(MAX_MESSAGE_CHARS);
    expect(filterMessages([`"${longest}"`])).toEqual([longest]);
  });

  it("dedupes ignoring case and whitespace, keeping the first one", () => {
    expect(
      filterMessages([valid, `  ${valid.toUpperCase()} `, valid.replace(" a ", "  a\n"), other]),
    ).toEqual([valid, other]);
  });
});
