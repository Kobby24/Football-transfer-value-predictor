import { expect, test } from "@playwright/test";

const HAALAND = 418560;

test.beforeEach(({ page }) => {
  // Any console error fails the test, except where a test expects one.
  page.on("console", (message) => {
    if (message.type() === "error" && !test.info().tags.includes("@expects-errors"))
      expect.soft(message.text(), "console error").toBe("");
  });
  page.on("pageerror", (error) => expect.soft(error.message, "page error").toBe(""));
});

test("search, player page, move a slider, reset, compare", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search for a player" });
  await expect(search).toBeFocused();
  await search.fill("mbappe");
  await expect(page.getByRole("option").first()).toContainText("Kylian Mbappé");
  await search.press("Enter");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kylian Mbappé");
  const original = await page.getByTestId("predicted-value").innerText();
  const value = page.getByTestId("what-if-value");
  await expect(value).toHaveText(original);

  const slider = page.getByRole("slider", { name: "Goals slider" });
  await slider.focus();
  await slider.press("Home");
  await expect(page.getByRole("textbox", { name: "Goals" })).toHaveValue("0");
  await expect(page.getByText("0.00 per 90 minutes")).toBeVisible();
  await expect(value).not.toHaveText(original);
  await expect(page.getByTestId("what-if-change")).toContainText("▼ −€");

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(value).toHaveText(original);
  await expect(page.getByTestId("what-if-change")).toHaveText("No change yet");

  await page.getByRole("link", { name: "Compare", exact: true }).first().scrollIntoViewIfNeeded();
  await page.locator("article").getByRole("link", { name: "Compare" }).click();
  await page.getByRole("combobox", { name: "Choose second player" }).fill("haaland erling");
  await page.getByRole("option", { name: /Erling Haaland/ }).click();
  await expect(page).toHaveURL(new RegExp(`a=\\d+&b=${HAALAND}`));
  await expect(page.getByRole("heading", { name: "Erling Haaland" })).toBeVisible();

  await page.getByRole("button", { name: "Swap" }).click();
  await expect(page).toHaveURL(new RegExp(`a=${HAALAND}&b=\\d+`));
  await page.reload();
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("Erling Haaland");
});

test("search works with the keyboard", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox");
  await search.fill("silva");
  const options = page.getByRole("option");
  await expect(options).toHaveCount(8);
  await search.press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await search.press("ArrowUp");
  await search.press("ArrowUp");
  await expect(options.nth(7)).toHaveAttribute("aria-selected", "true");
  await search.press("Escape");
  await expect(options.first()).toBeHidden();
  await search.fill("zzzzqqq");
  await expect(page.getByText("No player found for")).toBeVisible();
});

test("a slow, older search answer never replaces a newer one", async ({ page }) => {
  await page.route("**/api/players/search?q=har*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 900));
    await route.continue().catch(() => {});
  });
  await page.goto("/");
  const search = page.getByRole("combobox");
  await search.fill("harr");
  await page.waitForTimeout(300);
  await search.fill("odegaard");
  await expect(page.getByRole("option").first()).toContainText("Ødegaard");
  await page.waitForTimeout(1000);
  await expect(page.getByRole("option").first()).toContainText("Ødegaard");
});

test("explore keeps its filters in the address", async ({ page }) => {
  await page.goto("/explore");
  await page.getByLabel("Position").selectOption("Goalkeeper");
  await page.getByLabel("League").selectOption({ label: "LaLiga" });
  await page.getByLabel("Oldest").selectOption("25");
  await expect(page).toHaveURL(/position=Goalkeeper&league=ES1&max_age=25/);
  const count = page.getByText(/^\d+ players?$/);
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0); // the old list stays up while loading
  const filtered = await count.innerText();
  await page.reload();
  await expect(count).toHaveText(filtered);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/explore$/);
  await expect(page.getByText("Page 1 of")).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
});

test("goalkeepers can't change goals or assists", async ({ page, request }) => {
  const list = await (await request.get("/api/players?position=Goalkeeper")).json();
  await page.goto(`/player/${list.players[0].player_id}`);
  await expect(page.getByRole("slider", { name: "Goals slider" })).toBeDisabled();
  await expect(page.getByRole("slider", { name: "Assists slider" })).toBeDisabled();
  await expect(page.getByRole("slider", { name: "Age slider" })).toBeEnabled();
  await expect(page.getByText("The model doesn’t use them for goalkeepers.").first()).toBeVisible();
});

test("a low-minutes player gets a warning and no What if?", async ({ page, request }) => {
  const list = await (await request.get("/api/players?include_low_minutes=true")).json();
  const player = list.players.find((p: { enough_minutes: boolean }) => !p.enough_minutes);
  await page.goto(`/player/${player.player_id}`);
  await expect(page.getByRole("note")).toContainText("treat this as a rough guess");
  await expect(page.getByText("Not available for this player.")).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
});

test(
  "a photo that fails to load becomes initials",
  { tag: "@expects-errors" },
  async ({ page }) => {
    await page.route(`**/api/players/${HAALAND}`, async (route) => {
      const body = await (await route.fetch()).json();
      const image_url = "https://upload.wikimedia.org/missing.jpg";
      const photo = {
        image_url,
        author: "Ann",
        license: "CC BY 4.0",
        license_url: null,
        source_url: null,
      };
      await route.fulfill({ json: { ...body, photo_url: image_url, photo } });
    });
    await page.route("https://upload.wikimedia.org/**", (route) => route.abort());
    await page.goto(`/player/${HAALAND}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Erling Haaland");
    await expect(page.locator("header").getByText("EH", { exact: true })).toBeVisible();
    await expect(page.getByAltText("Photo of Erling Haaland")).toHaveCount(0);
  },
);

test(
  "missing players and server errors are explained",
  { tag: "@expects-errors" },
  async ({ page }) => {
    await page.goto("/player/1");
    await expect(page.getByRole("heading", { name: "Player not found" })).toBeVisible();
    let broken = true;
    await page.route("**/api/players?*", (route) =>
      broken ? route.fulfill({ status: 500, body: "{}" }) : route.continue(),
    );
    await page.goto("/explore");
    await expect(page.getByRole("alert")).toContainText("We couldn’t load the players");
    broken = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("Page 1 of")).toBeVisible();
  },
);

test("dark mode follows the system and can be switched", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/about");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("no page scrolls sideways", async ({ page }) => {
  for (const path of [
    "/",
    `/player/${HAALAND}`,
    `/compare?a=${HAALAND}&b=132098`,
    "/explore",
    "/about",
  ]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const spare = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(spare, path).toBeLessThanOrEqual(0);
  }
});

test("the What if? value keeps moving during a drag, even on a slow connection", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "dragging with the mouse");
  await page.route("**/what-if", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 250));
    await route.continue();
  });
  await page.goto(`/player/${HAALAND}`);
  const slider = page.getByRole("slider", { name: "Goals slider" });
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  const value = page.getByTestId("what-if-value");
  const original = await value.innerText();
  const seen = new Set<string>();
  await page.mouse.move(box.x + box.width * 0.54, box.y + box.height / 2);
  await page.mouse.down();
  for (let step = 0; step < 60; step++) {
    await page.mouse.move(box.x + box.width * (0.54 - step * 0.006), box.y + box.height / 2);
    await page.waitForTimeout(25);
    seen.add(await value.innerText());
  }
  expect(seen.size).toBeGreaterThan(3);
  await page.mouse.up();

  // The last answer shown belongs to the last position.
  const goals = Number(await page.getByRole("textbox", { name: "Goals" }).inputValue());
  await expect(page.getByText(`${((goals / 4325) * 90).toFixed(2)} per 90 minutes`)).toBeVisible();

  // Reset wins over an answer that is still on its way.
  await slider.press("End");
  await page.waitForTimeout(170);
  await page.getByRole("button", { name: "Reset" }).click();
  await page.waitForTimeout(600);
  await expect(value).toHaveText(original);
});

test("Back returns to the same place in Explore", async ({ page }) => {
  await page.goto("/explore?position=Defender");
  await expect(page.getByText("Page 1 of")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(100);
  // Click through the page itself, so the test doesn't scroll first.
  const before = await page.evaluate(() => {
    const links = [...document.querySelectorAll<HTMLElement>("main a[href^='/player/']")];
    links.find((link) => link.getBoundingClientRect().top > 100)!.click();
    return window.scrollY;
  });
  await expect(page.getByTestId("predicted-value")).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.goBack();
  await expect(page.getByText("Page 1 of")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
});

test("the header fits on one line on a phone", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  expect((await page.getByRole("banner").boundingBox())!.height).toBeLessThan(70);
});

test("nothing is cut off with text at 200%", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  for (const path of [
    "/",
    `/player/${HAALAND}`,
    `/compare?a=${HAALAND}&b=132098`,
    "/explore",
    "/about",
  ]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    const cut = await page.evaluate(() => {
      const visible = (e: HTMLElement) => e.offsetParent && !e.closest(".sr-only, [role=listbox]");
      const found: string[] = [];
      for (const e of document.querySelectorAll<HTMLElement>("body *")) {
        if (visible(e) && e.getBoundingClientRect().right > 361)
          found.push(e.outerHTML.slice(0, 80));
      }
      // Measure the text too: it can spill out of a box that fits.
      const texts = document.createTreeWalker(
        document.getElementById("root")!,
        NodeFilter.SHOW_TEXT,
      );
      while (texts.nextNode()) {
        const range = document.createRange();
        range.selectNode(texts.currentNode);
        const parent = texts.currentNode.parentElement!;
        if (
          visible(parent) &&
          parent.tagName !== "OPTION" &&
          range.getBoundingClientRect().right > 361
        )
          found.push(`text: ${texts.currentNode.textContent}`);
      }
      return found;
    });
    expect(cut, path).toEqual([]);
  }
});
