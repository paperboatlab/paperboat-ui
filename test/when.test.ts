// A moment in a few characters (src/values/when.ts): the time today, else the date; in a zone that is not UTC, so the
// local and the UTC forms differ.
import assert from "node:assert/strict";
import { test } from "node:test";

process.env.TZ = "Asia/Bangkok"; // UTC+7
const { clockTime, shortWhen } = await import("../src/values/when.ts");

const now = new Date(2026, 11, 14, 12, 0); // 14 Dec 2026, local
const today = new Date(2026, 11, 14, 14, 2);
const before = new Date(2026, 11, 12, 9, 5);
const night = new Date(2026, 11, 12, 3, 5); // 20:05 the day before, UTC

test("today is its time; with a word, 'today' before it", () => {
  assert.equal(shortWhen(today, { now }), "14:02");
  assert.equal(shortWhen(today.toISOString(), { now }), "14:02");
  assert.equal(shortWhen(today.getTime(), { now, word: true }), "today 14:02");
});

test("today's time may be the ISO string's, in UTC", () => {
  assert.equal(shortWhen(today, { now, utc: true }), "07:02");
});

test("another day: the day and month, with the time if asked", () => {
  assert.equal(shortWhen(before, { now }), "12 Dec");
  assert.equal(shortWhen(before, { now, time: true }), "12 Dec 09:05");
});

test("another day in the user's locale, with the year", () => {
  assert.equal(
    shortWhen(before, { now, date: "year" }),
    before.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }),
  );
  assert.match(shortWhen(before, { now, date: "year", time: true }), /2026 09:05$/);
});

test("the ISO forms are the UTC date, and its time", () => {
  assert.equal(shortWhen(night, { now, date: "month-day" }), "12-11");
  assert.equal(shortWhen(night, { now, date: "iso" }), "2026-12-11");
  assert.equal(shortWhen(night, { now, date: "iso", time: true }), "2026-12-11 20:05");
});

test("no time at all is empty", () => {
  assert.equal(shortWhen("", { now }), "");
  assert.equal(shortWhen("not a date", { now }), "");
  assert.equal(clockTime(undefined), "");
  assert.equal(clockTime(""), "");
  assert.equal(clockTime(today), "14:02");
  assert.equal(clockTime(today.toISOString()), "14:02");
});
