/**
 * Design pattern demo: Singleton per `.env` file (GoF Creational 1994; keyed variant = Multiton).
 * New demo test: the deck shows `framework/configuration/app-config.ts` and its usage in
 * `config.ts` / `playwright.config.ts`, but no test of its own.
 *
 * `loadConfig()` validates once (fail fast), returns a frozen object, and returns the SAME
 * instance for every later call with the same `.env` file and a compatible schema; a differing
 * schema throws. Scope: one instance per worker process.
 */
import * as path from "path";
import Joi from "joi";
import { test, expect } from "../../../../fixture-extention";
import { loadConfig } from "@framework/configuration/app-config";
import { Config } from "../../../../config";

const PROJECT_ENV = path.resolve(__dirname, "../../../../.env");

test.describe("[Singleton] Validated configuration", () => {
  test("Same .env file - Should return the same instance", async () => {
    //Act
    const again = loadConfig(PROJECT_ENV, { BASE_URL: Joi.string().uri().required() });

    //Assert
    expect(again).toBe(Config);
  });

  test("Same .env file with a different rule - Should throw instead of returning the cached instance", async () => {
    //Assert
    expect(() => loadConfig(PROJECT_ENV, { BASE_URL: Joi.number().required() })).toThrow(/different schema for "BASE_URL"/);
  });

  test("Same .env file with an extra key - Should throw because that key was never validated", async () => {
    //Assert
    expect(() => loadConfig(PROJECT_ENV, { NOT_VALIDATED: Joi.string().required() })).toThrow(/different schema for "NOT_VALIDATED"/);
  });

  test("Instance is frozen - Should not be changed by a test", async () => {
    //Assert
    expect(Object.isFrozen(Config)).toBe(true);
    expect(() => {
      (Config as { BASE_URL: string }).BASE_URL = "http://changed";
    }).toThrow(TypeError);
  });
});
