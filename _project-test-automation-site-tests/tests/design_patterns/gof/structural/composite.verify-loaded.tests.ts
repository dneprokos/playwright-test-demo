/**
 * Design pattern demo: Composite (GoF Structural 1994).
 * Based on the setup of `tests/table-page-tests.ts` and `tests/home-page.tests.ts`
 * (the originals stay in place).
 *
 * Pages and fragments share the UiComponent base (`framework/page-base/ui-component.ts`).
 * Each component lists its own `readyLocators()`; `verifyLoaded()` recurses into its children:
 *   TablePage -> header, footer, tableData, tablePaging, tableFilter.
 * The caller does not care whether it holds a page (composite) or a fragment (leaf).
 */
import test from '@test_automation-project/playwright-fixture-extention';
import { HeaderMenuNames } from '@test_automation-project/pages/_common-pages/fragments/header-menu-names-enum';

test.describe.parallel('[Composite] verifyLoaded() on pages and fragments', () => {
    test.beforeEach(async ({ page, baseURL, loginStrategy }) => {
        await loginStrategy.login(page, baseURL as string);
    });

    test('Page (composite) - one call checks the page and every fragment', async ({ HomePage, TablePage }) => {
        //Act
        await HomePage.header.clickNavigationMenuButton(HeaderMenuNames.table);

        //Assert
        await TablePage.verifyLoaded();
    });

    test('Fragment (leaf) - same call checks only that part', async ({ HomePage, TablePage }) => {
        //Act
        await HomePage.header.clickNavigationMenuButton(HeaderMenuNames.table);

        //Assert
        await TablePage.tablePaging.verifyLoaded();
        await TablePage.header.verifyLoaded();
    });
});
