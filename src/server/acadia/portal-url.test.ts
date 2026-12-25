import { afterEach, expect, test } from "bun:test";

import { resolvePortalUrl } from "./portal-url";

const FAKE = "http://127.0.0.1:4321";
const previousEnvironment = process.env.NODE_ENV;

afterEach(() => {
  process.env.NODE_ENV = previousEnvironment;
});

test("requests go to Acadia unless a fake is named", () => {
  expect(resolvePortalUrl("")).toBe("https://collss.acadiau.ca");
  expect(resolvePortalUrl(FAKE)).toBe(FAKE);
});

test("production refuses the fake", () => {
  process.env.NODE_ENV = "production";

  expect(() => resolvePortalUrl(FAKE)).toThrow("not allowed in production");
});

test.each([
  "https://collss.acadiau.ca",
  "http://localhost:4321",
  "http://127.0.0.1.example.com:4321",
  "http://127.0.0.1:4321@example.com",
  "http://127.0.0.1:80/../example.com",
  "http://0.0.0.0:4321",
  "http://10.0.0.5:4321",
  "op://Private/Acadia/url",
])("refuses anything but a loopback address: %s", (address) => {
  expect(() => resolvePortalUrl(address)).toThrow("must look like");
});
