/**
 * Design pattern demo: Page Fragment / Component Object (Test Automation; Selenium "Page Components").
 * Copy of `tests/table-page-tests.ts` (the original stays in place).
 *
 * TablePage is composed of fragments: `tableData`, `tablePaging`, `tableFilter`. Each fragment owns
 * the locators of one reusable UI part, scoped to its root, and tests address only the part they use.
 * Fragments: `pages/table-page/fragments-and-models/*`.
 */
import test from '@test_automation-project/playwright-fixture-extention';
import { HeaderMenuNames } from '@test_automation-project/pages/_common-pages/fragments/header-menu-names-enum';
import { expect } from '@playwright/test';
import { RandomHelper } from '@framework/helpers/random-helpers';

test.describe.parallel('[Page Fragment] Table page', () => {
    const defaultDataCount = 5;

    test.beforeEach(async ({ page, baseURL, loginStrategy, HomePage, TablePage }) => {
        await loginStrategy.login(page, baseURL as string);
        await HomePage.header.clickNavigationMenuButton(HeaderMenuNames.table);
        await TablePage.verifyLoaded();
    });

    test('tableData fragment - Should return the default page of rows', async ({ TablePage }) => {
        //Act
        const rows = await TablePage.tableData.getAllTableData();

        //Assert
        expect.soft(rows.length).toBe(defaultDataCount);
        expect.soft(rows.map(row => Number.parseInt(row.ID))).toEqual([1, 2, 3, 4, 5]);
    });

    test('tablePaging fragment - Page size from drop-down - Should change rows count', async ({ TablePage }) => {
        //Arrange
        const pageSizeOptions = await TablePage.tablePaging.getPageSizeAvailableOptions();
        const randomPageSize = new RandomHelper().getRandomValueFromArray(pageSizeOptions) as string;

        //Act
        await TablePage.tablePaging.selectPageSizeFromDropDown(randomPageSize);
        const rows = await TablePage.tableData.getAllTableData();

        //Assert
        expect.soft(rows.length).toBe(Number.parseInt(randomPageSize));
    });

    test('tablePaging fragment - Next page - Should show the next range', async ({ TablePage }) => {
        //Act
        await TablePage.tablePaging.clickNavigateNextPageButton();

        //Assert
        expect.soft(await TablePage.tablePaging.getPageRangeLabel()).toBe('6 – 10 of 100');
        expect.soft((await TablePage.tableData.getAllTableData()).length).toBe(defaultDataCount);
        expect.soft(await TablePage.tablePaging.isPreviousPageButtonEnabled()).toBeTruthy();
    });

    test('tableFilter fragment - Filter by name - Only filtered records should stay', async ({ TablePage }) => {
        //Arrange
        const filterName = (await TablePage.tableData.getAllTableData())[0].Name;

        //Act
        await TablePage.tableFilter.typeTextToFilterField(filterName);
        const names = (await TablePage.tableData.getAllTableData()).map(row => row.Name);

        //Assert
        names.forEach(name => expect.soft(name).toBe(filterName));
    });
});
