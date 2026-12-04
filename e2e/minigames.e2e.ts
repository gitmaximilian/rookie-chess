import { expect, test, type Page } from '@playwright/test';

/** Mitte eines Feldes auf dem (weiß unten stehenden) Brett antippen */
async function tap(page: Page, sq: string) {
	const box = (await page.locator('cg-board').first().boundingBox())!;
	const s = box.width / 8;
	const f = sq.charCodeAt(0) - 97;
	const r = Number(sq[1]) - 1;
	await page.mouse.click(box.x + s * f + s / 2, box.y + s * (7 - r) + s / 2);
}

const visible = (page: Page, id: string) => page.getByTestId(id).locator('visible=true').first();

/** vorgerenderte Seite: erst klicken, wenn Svelte übernommen hat (sonst verpufft der Klick) */
async function choose(page: Page, name: string) {
	const radio = page.getByRole('radio', { name });
	await expect(async () => {
		await radio.click();
		await expect(radio).toHaveAttribute('aria-checked', 'true', { timeout: 500 });
	}).toPass({ timeout: 10_000 });
}

test('Puzzle-Übersicht zeigt nächstes Puzzle und alle Minispiele', async ({ page }) => {
	await page.goto('/puzzles');
	await expect(page.getByTestId('hub-next')).toBeVisible({ timeout: 15_000 });
	for (const id of ['tile-coords', 'tile-knight', 'tile-streak', 'chip-scan', 'chip-safety'])
		await expect(page.getByTestId(id)).toBeVisible();
	await page.getByTestId('tile-coords').click();
	await expect(page).toHaveURL(/puzzles\/coords/);
});

test('Koordinaten: Felder finden zählt Treffer, Fehltipp nennt das Feld', async ({ page }) => {
	await page.goto('/puzzles/coords');
	await choose(page, 'White');
	await visible(page, 'coords-start').click();
	for (let i = 1; i <= 3; i++) {
		const sq = (await page.getByTestId('coords-target').textContent())!.trim();
		await tap(page, sq);
		await expect(page.getByTestId('coords-score')).toHaveText(String(i));
	}
	const sq = (await page.getByTestId('coords-target').textContent())!.trim();
	const wrong = sq === 'e4' ? 'd4' : 'e4';
	await tap(page, wrong);
	await expect(page.locator('.sq-badge')).toContainText(wrong);
	await expect(page.getByTestId('coords-score')).toHaveText('3');
});

test('Koordinaten: Feld benennen mit dem Tastenfeld', async ({ page }) => {
	await page.goto('/puzzles/coords');
	await choose(page, 'Name the square');
	await visible(page, 'coords-start').click();
	await expect(visible(page, 'coords-pad')).toBeVisible();
	await expect(page.getByTestId('coords-target')).toHaveText('??');
	await visible(page, 'coords-pad').getByRole('button', { name: 'c', exact: true }).click();
	await expect(page.getByTestId('coords-target')).toHaveText('c?');
});

test('Springer-Weg und Serie starten', async ({ page }) => {
	await page.goto('/puzzles/knight');
	await visible(page, 'knight-start').click();
	await expect(page.getByTestId('knight-goal')).toBeVisible();
	await page.goto('/puzzles/streak');
	await visible(page, 'streak-start').click();
	await expect(page.getByTestId('streak-score')).toHaveText('0', { timeout: 15_000 });
});
