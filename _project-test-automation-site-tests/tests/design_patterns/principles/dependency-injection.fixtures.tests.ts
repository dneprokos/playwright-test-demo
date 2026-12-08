/**
 * Design pattern demo: Dependency Injection via Playwright fixtures
 * (Principle: Fowler, IoC Containers and DI 2004; xUnit: Meszaros, Fixture 2007).
 * Copy of the "Home page content test" in `tests/home-page.tests.ts` (the original stays in place).
 *
 * The test never calls `new HomePage(page)` or creates a login helper: it asks for
 * `HomePage` and `loginStrategy` by name, and the fixtures in `playwright-fixture-extention.ts`
 * build them (setup before `use()`, teardown after).
 */
import test from '@test_automation-project/playwright-fixture-extention';
import { HeaderMenuNames } from '@test_automation-project/pages/_common-pages/fragments/header-menu-names-enum';
import { expect } from '@playwright/test';

test.describe.parallel('[Dependency Injection] Fixtures provide pages and services', () => {
    test.beforeEach(async ({ page, baseURL, loginStrategy }) => {
        await loginStrategy.login(page, baseURL as string);
    });

    test('Injected HomePage - navigate to Drop-downs', async ({ page, HomePage }) => {
        //Arrange
        await HomePage.verifyLoaded();

        //Act
        await HomePage.header.clickNavigationMenuButton(HeaderMenuNames.drop_downs);

        //Assert
        await expect(page).toHaveURL(/\/drop-down$/);
    });
});
