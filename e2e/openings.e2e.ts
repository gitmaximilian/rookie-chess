import { expect, test, type Page } from '@playwright/test';
import { fen, playUci } from './helpers/board';

// Am Handy steht die Coach-Karte über dem Brett, am Desktop in der Seitenspalte:
// Tests suchen deshalb den sichtbaren Text, egal an welcher Stelle.
const visible = (page: Page, text: string | RegExp) =>
	page.getByText(text).locator('visible=true').first();

/** wartet, bis die Seite am Zug ist (Gegnerzug ist gespielt) */
async function turnIs(page: Page, side: 'w' | 'b') {
	await expect(page.locator('.cg-host').first()).toHaveAttribute(
		'data-fen',
		new RegExp(` ${side} `),
		{ timeout: 10_000 }
	);
}

/** Editor öffnen und warten, bis er bereit ist (Seite ist vorgerendert) */
async function openEditor(page: Page, side = '') {
	await page.goto(`/learn/openings/edit${side ? `?side=${side}` : ''}`);
	await expect(page.locator('.arena[data-ready]')).toBeVisible();
}

/** eigene Züge spielen; nach jedem auf die Antwort des Gegners warten */
async function playLine(page: Page, moves: string[], me: 'w' | 'b' = 'w') {
	for (const [i, uci] of moves.entries()) {
		await playUci(page, uci);
		if (i < moves.length - 1) {
			await turnIs(page, me === 'w' ? 'b' : 'w');
			await turnIs(page, me);
		}
	}
}

test('Lernen: vom Hub in einem Tipp zum ersten Zug, Fehler wird sofort korrigiert', async ({
	page
}) => {
	test.setTimeout(120_000);
	await page.goto('/learn/openings');
	const today = page.getByTestId('today');
	await expect(today).toContainText('Recommended: Italian Game');
	// genau eine Empfehlung auf der Seite
	await expect(page.getByText('Start here')).toHaveCount(1);
	await today.getByRole('link', { name: 'Start' }).click();

	// Zeigen: Pfeil und Begründung zugleich
	await expect(page).toHaveURL(/course\?id=italian/);
	await expect(visible(page, 'Watch')).toBeVisible();
	await expect(visible(page, /Take the centre/)).toBeVisible();
	for (let i = 0; i < 4; i++) await page.getByRole('button', { name: /^Next/ }).click();
	await page.getByRole('button', { name: /Play it myself/ }).click();

	// mit Hilfe: Startfeld markiert
	await expect(visible(page, /The piece to move is marked/)).toBeVisible();
	await playLine(page, ['e2e4', 'g1f3', 'f1c4', 'c2c3']);

	// Warum-Frage lässt sich überspringen
	await expect(visible(page, /^Why /)).toBeVisible();
	await page.getByRole('button', { name: 'Skip' }).click();

	// frei: falscher Zug → sofort der richtige Zug mit Kursnotiz, Brett bleibt stehen
	await expect(visible(page, /from memory/)).toBeVisible();
	await playUci(page, 'd2d4');
	await expect(visible(page, 'The right move')).toBeVisible();
	await expect(visible(page, /Take the centre/)).toBeVisible();
	expect(await fen(page)).toMatch(/^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR w/);
	await playLine(page, ['e2e4', 'g1f3', 'f1c4', 'c2c3']);

	// Bilanz
	await expect(visible(page, 'Part 1 done')).toBeVisible();
	await expect(visible(page, '3 of 4 without help.')).toBeVisible();
	await expect(visible(page, /comes once more at the end/)).toBeVisible();
	await page
		.getByRole('button', { name: /Course overview|Pause/ })
		.first()
		.click();

	// Kursseite: Fortschritt sichtbar, ein klarer nächster Schritt
	await expect(page.getByRole('heading', { name: 'Italian Game' })).toBeVisible();
	await expect(page.getByRole('button', { name: /Continue learning/ })).toBeVisible();
	// der verpatzte Zug macht die Variante ehrlich „wackelig“, bis er wiederholt ist
	await expect(page.locator('.stations')).toContainText(/Shaky|Learning/);
});

test('Wiederholung: eigener Zug aus dem Editor, Fehler kommt am Ende nochmal, Bilanz', async ({
	page
}) => {
	test.setTimeout(90_000);
	await openEditor(page, 'black');
	await expect(page.getByRole('button', { name: 'Black', pressed: true })).toBeVisible();
	await playUci(page, 'e2e4');
	await playUci(page, 'c7c5');
	await expect(page.locator('.opening')).toContainText('Sicilian');
	// gespeichert: steht im Variantenbaum
	await expect(page.locator('.tree')).toContainText('1.e4 c5');
	await page.getByRole('link', { name: /Opening trainer/ }).click();

	// Heute: fällige Wiederholung geht vor
	const today = page.getByTestId('today');
	await expect(today).toContainText('Review 1 move');
	await today.getByRole('button', { name: /Review now/ }).click();

	await expect(visible(page, 'Your move in this line?')).toBeVisible({ timeout: 10_000 });
	await expect(visible(page, /Sicilian/)).toBeVisible();
	await playUci(page, 'd7d5');
	await expect(visible(page, 'The right move')).toBeVisible();
	await playUci(page, 'c7c5');
	// dieselbe Karte nochmal am Ende
	await expect(visible(page, /Once more/)).toBeVisible({ timeout: 10_000 });
	await expect(page.locator('.rs[data-phase="await"]')).toBeVisible({ timeout: 10_000 });
	await playUci(page, 'c7c5');
	await expect(visible(page, 'Review done')).toBeVisible({ timeout: 10_000 });
	await expect(visible(page, /1 shaky/)).toBeVisible();
	await expect(visible(page, /Next review/)).toBeVisible();
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(page.getByTestId('today')).not.toContainText('Review 1 move');
});

test('Transfer: Abweichung aus einer importierten Partie üben', async ({ page }) => {
	test.setTimeout(120_000);
	await openEditor(page);
	await playUci(page, 'e2e4');
	await playUci(page, 'e7e5');
	await playUci(page, 'g1f3');
	await expect(page.locator('.tree')).toContainText('1.e4 e5 2.♘f3');

	// Partie, in der ich im zweiten Zug abweiche
	await page.goto('/analysis');
	await page.locator('textarea').fill(`[White "Ich"]
[Black "Gegner"]
[Result "1-0"]

1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`);
	await page.getByRole('button', { name: 'Analyse' }).click();
	await expect(page).toHaveURL(/analysis\?game=\d+/);
	const dev = page.getByTestId('deviation');
	await expect(dev).toContainText('You played 2.♗c4, your repertoire says 2.♘f3.');
	await dev.getByRole('button', { name: 'Practise spot' }).click();

	// genau diese Stelle, sofort fällig
	await expect(page).toHaveURL(/learn\/openings\?review=/);
	await expect(visible(page, '1 of 1')).toBeVisible();
	// erst den Kontext abspielen lassen, dann ziehen
	await expect(visible(page, 'Your move in this line?')).toBeVisible({ timeout: 10_000 });
	await playUci(page, 'g1f3');
	await expect(visible(page, 'Review done')).toBeVisible({ timeout: 10_000 });
	await expect(visible(page, '1 right')).toBeVisible();
	await page.getByRole('button', { name: 'Done' }).click();

	// Hub zeigt die Stelle unter „Aus deinen Partien“
	await expect(page.getByRole('heading', { name: 'From your games' })).toBeVisible();
	await expect(page.getByTestId('deviation').first()).toContainText('at move 2.');
});

test('Editor: Löschen lässt sich rückgängig machen', async ({ page }) => {
	await openEditor(page);
	await playUci(page, 'd2d4');
	await page.getByRole('button', { name: 'Back to start' }).click();
	await expect(page.locator('.node')).toHaveCount(1);
	await page.getByRole('button', { name: /Remove d4/ }).click();
	await expect(page.locator('.node')).toHaveCount(0);
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(page.locator('.node')).toHaveCount(1);
	await page.locator('.note').fill('Mein Lieblingszug');
	await page.locator('.note').blur();
	await page.reload();
	await expect(page.locator('.note')).toHaveValue('Mein Lieblingszug');
});
