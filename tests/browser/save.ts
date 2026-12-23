import type { Locator } from "@playwright/test";
import { expect } from "./fixtures";

/** Confirm the online write before an offline test reloads or disconnects. */
export async function saveOnline(button: Locator) {
  // The pending banner can still be absent before Dexie publishes the edit.
  const [response] = await Promise.all([
    button
      .page()
      .waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          new URL(response.url()).pathname === "/api/data",
      ),
    button.click(),
  ]);
  expect(response.status()).toBe(200);
}
