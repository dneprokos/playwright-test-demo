/**
 * Design pattern demo: Strategy (GoF Behavioral 1994).
 * Copy of the "Login strategies" block in `tests/home-page.tests.ts` (the original stays in place).
 *
 * LoginStrategy has two interchangeable implementations: 'session-storage' and 'ui-form'.
 * The algorithm is configuration, not code: `test.use({ loginMethod })` per describe, or
 * `use: { loginMethod }` per project. The test body is identical for both.
 * Strategies: `utils/login-strategies/login-strategy.ts`.
 */
import test from '@test_automation-project/playwright-fixture-extention';
import { expect } from '@playwright/test';

test.describe('[Strategy] Login methods', () => {
    for (const loginMethod of ['session-storage', 'ui-form'] as const) {
        test.describe(`login method: ${loginMethod}`, () => {
            test.use({ loginMethod });

            test('User lands on the home page after login', async ({ page, baseURL, loginStrategy, HomePage }) => {
                //Act
                await loginStrategy.login(page, baseURL as string);

                //Assert
                await expect(page).toHaveURL(/\/home$/);
                await HomePage.verifyLoaded();
            });
        });
    }
});
