/**
 * Design pattern demo: Factory Method (GoF Creational 1994).
 * Copy of `tests/api_examples/genres-api-tests.ts` (the original stays in place).
 *
 * MoviesApiClient is the Creator; each role subclass (anonymous / regular / admin) decides how its
 * request context is created (`createContext()`), so tests never log in or pass tokens around.
 * Creators: `services-rest-api/clients/movies-api/movies-api-client.ts`, `movies-api-clients.ts`.
 *
 * Roles are distinguished by more than "authenticated or not": `POST /genres` is admin-only, so
 * the same request yields 401 (anonymous), 403 (regular user) and 400 (admin passes the role
 * check and reaches validation). The invalid body keeps the call read-only on a real backend.
 *
 * Needs the Movies service, or runs against the stub in the "Movies API - stub backend" project.
 */
import { test, expect } from "../../../../fixture-extention";

/** Too short for the API's `name` rule (min 3), so even an admin request never creates data. */
const INVALID_GENRE = { name: "x" };

test.describe.parallel("[Factory Method] Movies API role clients", () => {
  test.beforeEach(async ({ moviesApiFactory }) => {
    // Only the real service may be absent; a stub that fails to answer must fail the test instead.
    if (moviesApiFactory.backend === "real") {
      test.skip(!(await moviesApiFactory.isAvailable()), "Movies service is not available");
    }
  });

  test.describe("Read access: any authenticated role", () => {
    test("Regular user client - GET /genres/:id - Should be OK", async ({ regularUserMoviesApi }) => {
      //Act
      const genre = await (await regularUserMoviesApi.genres()).getGenreById(1);

      //Assert
      expect(genre).toMatchObject({ id: 1, name: "Action" });
    });

    test("Admin client - GET /genres/:id - Should be OK", async ({ adminMoviesApi }) => {
      //Act
      const genre = await (await adminMoviesApi.genres()).getGenreById(1);

      //Assert
      expect(genre).toMatchObject({ id: 1, name: "Action" });
    });

    test("Anonymous client - GET /genres/:id - Should be Unauthorized", async ({ anonymousMoviesApi }) => {
      //Act
      const response = await (await anonymousMoviesApi.genres()).getGenreByIdResponse(1);

      //Assert
      expect(response.status()).toBe(401);
    });
  });

  test.describe("Write access: admin only (POST /genres)", () => {
    test("Admin client - Should pass the role check and reach validation (400)", async ({ adminMoviesApi }) => {
      //Act
      const response = await (await adminMoviesApi.genres()).createGenreResponse(INVALID_GENRE);

      //Assert
      expect(response.status()).toBe(400);
    });

    test("Regular user client - Should be Forbidden (403)", async ({ regularUserMoviesApi }) => {
      //Act
      const response = await (await regularUserMoviesApi.genres()).createGenreResponse(INVALID_GENRE);

      //Assert
      expect(response.status()).toBe(403);
    });

    test("Anonymous client - Should be Unauthorized (401)", async ({ anonymousMoviesApi }) => {
      //Act
      const response = await (await anonymousMoviesApi.genres()).createGenreResponse(INVALID_GENRE);

      //Assert
      expect(response.status()).toBe(401);
    });
  });
});
