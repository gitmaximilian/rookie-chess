import { expect, test } from '@playwright/test';

const PGN = (r: string) => `[Event "Rated Blitz game"]
[White "me"]
[Black "opp"]
[Result "${r}"]
[WhiteRatingDiff "+4"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 ${r}`;

test('Statistik zeigt Ergebnisse, Wertungsverlauf und Eröffnungen', async ({ page }) => {
	const games = [
		['g1', '1-0', 1500, 1450, 1],
		['g2', '0-1', 1510, 1600, 2],
		['g3', '1/2-1/2', 1505, 1500, 3]
	].map(([id, r, me, opp, d]) =>
		JSON.stringify({
			id,
			variant: 'standard',
			speed: 'blitz',
			createdAt: 1_700_000_000_000 + (d as number) * 86_400_000,
			players: {
				white: { user: { name: 'me' }, rating: me },
				black: { user: { name: 'opp' }, rating: opp }
			},
			pgn: PGN(r as string)
		})
	);
	await page.route('https://lichess.org/api/games/user/**', (route) =>
		route.fulfill({
			status: 200,
			headers: { 'access-control-allow-origin': '*', 'content-type': 'application/x-ndjson' },
			body: games.join('\n') + '\n'
		})
	);
	await page.goto('/import');
	await page.getByLabel('Lichess Username').fill('me');
	await page.getByRole('button', { name: 'Link', exact: true }).first().click();
	await expect(page.getByText(/Last synced/)).toBeVisible();

	await page.goto('/coach');
	await page.getByRole('link', { name: 'Statistics', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Statistics', level: 1 })).toBeVisible();
	await expect(page.getByText('3 games').first()).toBeVisible();
	await expect(page.getByText('50% score').first()).toBeVisible();
	// Wertung nach der letzten Partie (Lichess: vorher + RatingDiff)
	await expect(page.locator('.rh .cur')).toHaveText('1509');
	await expect(page.getByText('Peak').first()).toBeVisible();
	await expect(page.getByText('Italian Game').first()).toBeVisible();

	const dl = page.waitForEvent('download');
	await page.getByRole('button', { name: /Games \(CSV\)/ }).click();
	expect((await dl).suggestedFilename()).toMatch(/^rookie-games-.*\.csv$/);
});

test('Skill-Penta: Ecke antippen zeigt Messung, Vergleich und Training', async ({ page }) => {
	test.setTimeout(90_000);
	// eine analysierte eigene Partie reicht nicht für Werte – die Ecken sagen, was fehlt
	await page.goto('/coach');
	const penta = page.getByTestId('skill-penta');
	await expect(penta).toBeVisible();
	await page.getByTestId('skill-endgame').dispatchEvent('click');
	const detail = page.getByTestId('skill-detail');
	await expect(detail.getByRole('heading', { name: 'Endgame' })).toBeVisible();
	await expect(detail).toContainText('Rookie shows this value');
	await expect(detail.getByRole('link', { name: 'Practise endgames' })).toBeVisible();
	// Vergleich mit Spielern je Stärke statt nackter Zahl
	await expect(detail.getByTestId('skill-ladder')).toContainText('Players at 1600');
	// was das Bild bedeutet, erst auf Wunsch
	const read = page.getByTestId('penta-read');
	await expect(read.getByText(/The ring is the goal/)).toBeHidden();
	await read.getByText('What does the picture mean?').click();
	await expect(read.getByText(/The ring is the goal/)).toBeVisible();
	// Erklärungen erst auf Wunsch (keine Textwand)
	// was die Ecke bedeutet, steht sichtbar; wie gerechnet wird, erst auf Wunsch
	await expect(detail).toContainText('only a few pieces are left');
	await expect(detail.getByText(/at most six pieces/)).toBeHidden();
	await detail.getByText('How it is calculated').click();
	await expect(detail.getByText(/at most six pieces/)).toBeVisible();
	// andere Ecke: andere Zahlen; noch einmal antippen schließt
	await page.getByTestId('skill-safety').dispatchEvent('click');
	await expect(detail.getByRole('heading', { name: 'Safety' })).toBeVisible();
	await expect(detail.getByRole('link', { name: 'Practise blunder check' })).toBeVisible();
	await page.getByTestId('skill-safety').dispatchEvent('click');
	await expect(detail).toHaveCount(0);
});
