/**
 * Design pattern demo: Abstract Factory (GoF Creational 1994).
 * Based on `tests/api_examples/genres-api-tests.ts` (the original stays in place).
 *
 * `moviesApiFactory` creates the whole family of role clients bound to ONE backend.
 * The project option `moviesBackend` picks the concrete factory:
 *   - browser projects          -> RealMoviesApiFactory (skipped if the service is down)
 *   - "Movies API - stub backend" -> StubMoviesApiFactory (in-process stub, runs in CI)
 * The test body is identical for both; only the factory changes.
 * Factories: `services-rest-api/clients/movies-api/movies-api-factory.ts`.
 */
import { test, expect } from "../../../../fixture-extention";

test.describe.parallel("[Abstract Factory] Movies API backends", () => {
  test.beforeEach(async ({ moviesApiFactory }) => {
    test.info().annotations.push({ type: "movies backend", description: moviesApiFactory.backend });
    test.skip(!(await moviesApiFactory.isAvailable()), "Movies service is not available");
  });

  test("All clients of one family talk to the same backend", async ({ moviesApiFactory, regularUserMoviesApi, anonymousMoviesApi }) => {
    //Act
    const genre = await (await regularUserMoviesApi.genres()).getGenreById(1);
    const anonymousResponse = await (await anonymousMoviesApi.genres()).getGenreByIdResponse(1);

    //Assert
    expect(["real", "stub"]).toContain(moviesApiFactory.backend);
    expect(genre).toMatchObject({ id: 1, name: "Action" });
    expect(anonymousResponse.status()).toBe(401);
  });
});
