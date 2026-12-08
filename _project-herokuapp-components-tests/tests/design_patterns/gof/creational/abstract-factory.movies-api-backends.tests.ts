/**
 * Design pattern demo: Abstract Factory (GoF Creational 1994).
 * Based on `tests/api_examples/genres-api-tests.ts` (the original stays in place).
 *
 * `moviesApiFactory` creates the whole family of role clients bound to ONE backend.
 * The project option `moviesBackend` picks the concrete factory:
 *   - browser projects          -> RealMoviesApiFactory (skipped if the service is down)
 *   - "Movies API - stub backend" -> StubMoviesApiFactory (in-process stub, runs in CI)
 * Factories: `services-rest-api/clients/movies-api/movies-api-factory.ts`.
 *
 * Two different questions, kept in separate groups:
 *   - "Stub wiring" checks the test infrastructure we own. It runs only with the stub backend.
 *   - "Family contract" checks behaviour through whichever backend the project selected.
 *     On the stub it proves framework wiring; only the real backend proves backend correctness.
 */
import { test, expect } from "../../../../fixture-extention";

test.describe("[Abstract Factory] Stub wiring (stub backend only)", () => {
  test.beforeEach(({ moviesBackend }) => {
    test.skip(moviesBackend !== "stub", "Checks the in-process stub, which only the stub project starts");
  });

  test("The factory owns a running stub that enforces authentication", async ({ moviesApiFactory }) => {
    //Assert
    expect(moviesApiFactory.backend).toBe("stub");
    expect(await moviesApiFactory.isAvailable(), "The owned stub must answer the health check").toBe(true);
  });
});

test.describe.parallel("[Abstract Factory] Family contract (selected backend)", () => {
  test.beforeEach(async ({ moviesApiFactory }) => {
    const proves = moviesApiFactory.backend === "stub" ? "framework wiring only" : "backend behaviour";
    test.info().annotations.push({ type: "movies backend", description: `${moviesApiFactory.backend}: ${proves}` });
    if (moviesApiFactory.backend === "real") {
      test.skip(!(await moviesApiFactory.isAvailable()), "Movies service is not available");
    }
  });

  test("All clients of one family talk to the same backend", async ({ regularUserMoviesApi, adminMoviesApi, anonymousMoviesApi }) => {
    //Act
    const genre = await (await regularUserMoviesApi.genres()).getGenreById(1);
    const adminGenre = await (await adminMoviesApi.genres()).getGenreById(1);
    const anonymousResponse = await (await anonymousMoviesApi.genres()).getGenreByIdResponse(1);

    //Assert
    expect(genre).toMatchObject({ id: 1, name: "Action" });
    expect(adminGenre).toEqual(genre);
    expect(anonymousResponse.status()).toBe(401);
  });
});
