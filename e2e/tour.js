// e2e/tour.js — the first-run onboarding opens on a six-screen tour; specs
// that drive the setup form click "Skip tour" first. Idempotent: a profile
// that lands straight on the form (or a demo click) is unaffected.
import { expect } from '@playwright/test';

export async function skipTour(page) {
  const skip = page.getByRole('button', { name: 'Skip tour' });
  if (await skip.isVisible().catch(() => false)) {
    await skip.click();
    await expect(page.getByTestId('onboarding-tour')).toBeHidden({ timeout: 5_000 });
  }
}
