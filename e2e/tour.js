// e2e/tour.js — the first-run onboarding opens on a six-screen tour; specs
// that drive the setup form click "Skip tour" first. Idempotent: a profile
// that lands straight on the form, or a spec that already left onboarding,
// is unaffected. Waits for the lazy tour chunk (or the form) before probing.
import { expect } from '@playwright/test';

export async function skipTour(page) {
  const dialog = page.getByRole('dialog', { name: 'Onboarding' });
  const skip = dialog.getByRole('button', { name: 'Skip tour' });
  const next = dialog.getByRole('button', { name: 'Next', exact: true });
  await Promise.race([
    skip.or(next).first().waitFor({ state: 'visible', timeout: 15_000 }),
    dialog.waitFor({ state: 'hidden', timeout: 15_000 }),
  ]).catch(() => {});
  if (await skip.isVisible().catch(() => false)) {
    await skip.click();
    await expect(page.getByTestId('onboarding-tour')).toBeHidden({ timeout: 5_000 });
  }
}
