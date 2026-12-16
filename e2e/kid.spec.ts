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

test('kid mode: a song imported in the Library shows under My songs and plays', async ({ page }) => {
  type W = { __openkeys: OK };
  const setKid = (on: boolean) => page.evaluate((v) => (globalThis as unknown as W).__openkeys.useApp.getState().updateSettings({ kidMode: v }), on);
  await page.goto('/?kid');
  await page.waitForFunction(() => (globalThis as unknown as W).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as W).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual' }));
  // No imported songs yet: kid mode has no My songs row.
  await expect(page.getByRole('heading', { name: 'Pick a song' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'My songs' })).toHaveCount(0);
  // A grown-up imports a two-hand ABC file in the Library.
  await setKid(false);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Library' }).or(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' })).first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Import a file/ }).click();
  const abc = 'X:1\nT:Test tune for kids\nM:4/4\nL:1/4\nQ:1/4=100\nK:C\nV:1 clef=treble\nE D C2 | E D C2 |]\nV:2 clef=bass\nC,4 | G,,2 C,2 |]\n';
  await (await chooser).setFiles({ name: 'test-tune.abc', mimeType: 'text/plain', buffer: Buffer.from(abc) });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  // Back in kid mode, the song is in its own row and opens like the built-in songs.
  await setKid(true);
  await expect(page.getByRole('heading', { name: 'My songs' })).toBeVisible();
  await page.getByRole('button', { name: /Test tune for kids/ }).click();
  await expect(page.locator('.kid-play-title')).toHaveText('Test tune for kids');
  await expect(page.getByRole('button', { name: /Play/ })).toBeVisible();
  await expect(page.locator('.keyboard.kid .key.white')).toHaveCount(21);
});
