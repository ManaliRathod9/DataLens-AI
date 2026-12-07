import { test, expect } from "@playwright/test";
test("first-time setup, search, browse, compare, export and mobile navigation", async ({
  page,
}) => {
  const capture = (name: string) =>
    page.screenshot({
      path: "../docs/ui-preview/" + name + ".png",
      fullPage: ![
        "07-variable-details",
        "10-exports",
        "12-mobile-navigation",
        "14-comparison-details",
        "16-mobile-comparison",
      ].includes(name),
    });
  let releaseMaster!: () => void;
  const masterGate = new Promise<void>((resolve) => {
    releaseMaster = resolve;
  });
  await page.route("**/api/master", async (route) => {
    await masterGate;
    await route.continue();
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Find your research data." }),
  ).toBeVisible();
  await expect(
    page.getByText("Checking master dataset…", { exact: true }),
  ).toBeVisible();
  await capture("15-loading");
  releaseMaster();
  await page.unrouteAll({ behavior: "wait" });
  await expect(
    page.getByText("Status: missing", { exact: true }),
  ).toBeVisible();
  await capture("00-master-setup");
  await page.getByLabel("Select master CSV").setInputFiles({
    name: "SYNTHETIC_TDS_wide.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "TeacherEducationAge30,DoorOpeningAge36,Empty,Zero,CBCLFatherAge54\n12,0,NA,0,1\n,2,,0,NA\n18,4, ,0,2\n",
    ),
  });
  await page
    .getByRole("button", { name: "Use this file as the master" })
    .click();
  await expect(page.getByText("Status: ready", { exact: true })).toBeVisible();
  await capture("01-overview");
  await page.getByRole("link", { name: "Find Variables", exact: true }).click();
  await capture("02-find-variables");
  await page
    .getByRole("textbox", { name: "Search variables", exact: true })
    .fill("Teacher Demographics");
  await page
    .getByRole("button", { name: "Search variables", exact: true })
    .click();
  await expect(
    page.getByText("We found 1 variables.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^TeacherEducationAge30/ }),
  ).toBeVisible();
  await capture("03-search-results");
  await page.getByRole("button", { name: "Grouped view" }).click();
  await page.getByRole("button", { name: "Expand all" }).click();
  await expect(page.getByText(/1 found · 1 with data/)).toBeVisible();
  await capture("04-grouped-results");
  await page.getByRole("button", { name: "Table view" }).click();
  await page.getByRole("button", { name: /^TeacherEducationAge30/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await capture("07-variable-details");
  await page.keyboard.press("Escape");
  await page
    .getByRole("checkbox", { name: "Select TeacherEducationAge30, column 1" })
    .check();
  await page.getByRole("link", { name: "Exports", exact: true }).click();
  await page.getByRole("button", { name: "Review export" }).click();
  await capture("10-exports");
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download export", exact: true })
    .click();
  expect((await download).suggestedFilename()).toBe("datalens-export.xlsx");
  await page.keyboard.press("Escape");
  await page
    .getByRole("link", { name: "Browse Categories", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Teacher Demographics/ }),
  ).toBeVisible();
  await capture("05-categories");
  await page.getByRole("button", { name: /Teacher Demographics/ }).click();
  await expect(
    page.getByRole("button", { name: /^TeacherEducationAge30/ }),
  ).toBeVisible();
  await capture("06-expanded-category");
  await page.getByRole("link", { name: "Compare Files", exact: true }).click();
  await capture("08-upload");
  await page.getByLabel("Comparison dataset", { exact: true }).setInputFiles({
    name: "SYNTHETIC_invalid.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("invalid format"),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "Unsupported" }),
  ).toBeVisible();
  await capture("13-upload-error");

  await page.getByLabel("Comparison dataset", { exact: true }).setInputFiles({
    name: "SYNTHETIC_compare.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("TeacherEducationAge30,Absent\n0,1\n"),
  });
  await expect(
    page.getByText("We checked 2 requested variables.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "✕ Not Found", exact: true }).first(),
  ).toBeVisible();
  await capture("09-comparison");
  await page
    .getByRole("button", { name: "Details for TeacherEducationAge30" })
    .click();
  await expect(page.getByRole("dialog").getByText("Total records")).toHaveCount(
    2,
  );
  await capture("14-comparison-details");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(
    await page
      .locator(".comparison-columns")
      .evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
      ),
  ).toBe(1);
  await capture("16-mobile-comparison");
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.keyboard.press("Escape");
  await page.getByText("Or paste variable names", { exact: true }).click();
  await page.getByLabel("One exact name per line").fill("Zero\nAbsent");
  await page.getByRole("button", { name: "Check names against TDS" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Pasted variable names compared with SYNTHETIC_TDS_wide.csv",
    }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Active dataset")).toHaveValue(/.+/);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  await page
    .getByLabel("Comparison dataset", { exact: true })
    .setInputFiles("../data/samples/SYNTHETIC_multi_sheet.xlsx");
  await expect(page.getByRole("combobox", { name: /Worksheet/ })).toBeVisible();
  for (const [query, expected] of [
    ["Door Opening", "DoorOpeningAge36"],
    ["CBCL", "CBCLFatherAge54"],
    ["Father", "CBCLFatherAge54"],
  ]) {
    await page.goto("/search?q=" + encodeURIComponent(query));
    await expect(
      page.getByRole("button", { name: new RegExp("^" + expected) }),
    ).toBeVisible();
  }
  await page.goto("/search?q=UnmatchableZzz");
  await expect(page.getByText("No variables matched")).toBeVisible();
  await capture("11-empty-search");
  await page.goto("/");
  for (const width of [320, 375, 390, 768, 1024, 1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      `Overview at ${width}px`,
    ).toBeTruthy();
    if ([390, 768, 1440].includes(width)) await capture("overview-" + width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible();
  await capture("12-mobile-navigation");
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "Find Variables", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Find Variables", exact: true }),
  ).toBeVisible();
});
