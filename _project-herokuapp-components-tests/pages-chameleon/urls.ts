import { Config } from "../config";
import PageDataConstants from "../pages/pages-constants";

const pages = new PageDataConstants(Config.BASE_URL);

export const urls = {
  login: () => pages.loginPage.getUrlPath(),
  checkboxes: () => pages.checkboxesPage.getUrlPath(),
  dropdown: () => pages.dropdownPage.getUrlPath(),
  dynamicControls: () => pages.dynamicControlsPage.getUrlPath(),
  dynamicLoading: (example: 1 | 2) => `${pages.dynamicLoadingPage.getUrlPath()}/${example}`,
};
