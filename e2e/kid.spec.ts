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
  // The same three octaves for every song: C3 to B5.
  await expect(page.locator('.keyboard.kid .key.white')).toHaveCount(21);
  await expect(page.locator('.keyboard.kid [data-midi="48"]')).toHaveCount(1);
  await expect(page.locator('.keyboard.kid [data-midi="83"]')).toHaveCount(1);
  // Two note views: falling notes (default) and the music staff; the rest of the test plays on the staff.
  await expect(page.getByRole('img', { name: 'Falling notes' })).toBeVisible();
  await page.getByRole('button', { name: 'Music staff' }).click();
  await expect(page.getByRole('button', { name: 'Music staff' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('img', { name: 'Notes on a music staff' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Falling notes' })).toHaveCount(0);
  // Listen plays the song without waiting: melody keys go down by themselves.
  await page.getByRole('button', { name: /Listen/ }).click();
  await expect(page.locator('.keyboard.kid .key.play-R').first()).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /Stop/ }).click();
  await expect(page.getByRole('button', { name: /Listen/ })).toBeVisible();
  await page.waitForTimeout(2600); // a song that just ended waits a moment before a key restarts it
  // Count the backing notes the app plays (bass and chords sit below middle C).
  await page.evaluate(() => {
    const g = globalThis as unknown as { __openkeys: { runtime: { engine: { player: { playNow: (n: { midi: number }[], d?: number) => void } } } }; __backing: number };
    const player = g.__openkeys.runtime.engine.player;
    const orig = player.playNow.bind(player);
    g.__backing = 0;
    player.playNow = (notes, d) => {
      g.__backing += notes.filter((n) => n.midi < 60).length;
      orig(notes, d);
    };
  });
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
  // Mary has 8 bars of bass and chords: the backing played along with the child.
  expect(await page.evaluate(() => (globalThis as unknown as { __backing: number }).__backing)).toBeGreaterThan(40);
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

test('kid mode: the music switch turns the backing music off and on', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual' }));
  await page.getByRole('button', { name: /Mary Had a Little Lamb/ }).click();
  const music = page.getByRole('radiogroup', { name: 'Background music' });
  // On by default.
  await expect(music.getByRole('radio', { name: 'On' })).toHaveAttribute('aria-checked', 'true');
  await music.getByRole('radio', { name: 'Off' }).click();
  await expect(music.getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
  // Count the backing notes the app plays (bass and chords sit below middle C).
  await page.evaluate(() => {
    const g = globalThis as unknown as { __openkeys: { runtime: { engine: { player: { playNow: (n: { midi: number }[], d?: number) => void } } } }; __backing: number };
    const player = g.__openkeys.runtime.engine.player;
    const orig = player.playNow.bind(player);
    g.__backing = 0;
    player.playNow = (notes, d) => {
      g.__backing += notes.filter((n) => n.midi < 60).length;
      orig(notes, d);
    };
  });
  await page.getByRole('button', { name: /Play/ }).click();
  // The switch can't change mid-song.
  await expect(music.getByRole('radio', { name: 'On' })).toBeDisabled();
  for (let i = 0; i < 8; i++) {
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
  expect(await page.evaluate(() => (globalThis as unknown as { __backing: number }).__backing)).toBe(0);
  await page.getByRole('button', { name: /Stop/ }).click();
  // The choice is remembered.
  await page.reload();
  await page.getByRole('button', { name: /Mary Had a Little Lamb/ }).click();
  await expect(page.getByRole('radiogroup', { name: 'Background music' }).getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
});
