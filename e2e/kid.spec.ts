import { test, expect } from '@playwright/test';

type OK = { useApp: { getState: () => { settingsLoaded: boolean; updateSettings: (p: object) => void; settings: { kidMode: boolean } } } };

// Computer keys for the C4 octave (virtual input).
const KEY: Record<number, string> = { 60: 'KeyA', 62: 'KeyS', 64: 'KeyD', 65: 'KeyF', 67: 'KeyG', 69: 'KeyH', 71: 'KeyJ' };

test('kid mode: pick a song, start it from the piano, follow the lit keys, earn stars, leave by holding', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual' }));
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  // Grown-up screens are out of reach.
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
  await page.getByRole('button', { name: /Mary Had a Little Lamb/ }).click();
  await expect(page.getByRole('button', { name: /Play/ })).toBeVisible();
  // Any piano key starts the song.
  await page.keyboard.press('KeyJ');
  // Mary, right hand: 26 notes. Play each key when it lights up.
  for (let i = 0; i < 26; i++) {
    const midi = await page.waitForFunction(() => {
      const el = document.querySelector('.keyboard.kid .key.up-R');
      return el ? Number((el as HTMLElement).dataset.midi) : false;
    }, undefined, { timeout: 15_000 });
    const k = KEY[(await midi.jsonValue()) as number];
    await page.keyboard.down(k);
    await page.waitForTimeout(50);
    await page.keyboard.up(k);
    await page.waitForTimeout(50);
  }
  const done = page.getByRole('dialog', { name: 'Song finished' });
  await expect(done).toBeVisible({ timeout: 15_000 });
  await expect(done.getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
  await done.getByRole('button', { name: /Songs/ }).click();
  await expect(page.getByRole('button', { name: /Mary Had a Little Lamb/ }).getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
  // A tap on the grown-up button does nothing; holding it leaves kid mode.
  const exit = page.getByRole('button', { name: 'Grown-ups: hold to leave kid mode' });
  await exit.click();
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  await exit.hover();
  await page.mouse.down();
  await page.waitForTimeout(2300);
  await page.mouse.up();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  expect(await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settings.kidMode)).toBe(false);
});
