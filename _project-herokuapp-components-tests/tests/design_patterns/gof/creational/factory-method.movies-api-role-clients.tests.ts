/**
 * Design pattern demo: Factory Method (GoF Creational 1994).
 * Copy of `tests/api_examples/genres-api-tests.ts` (the original stays in place).
 *
 * MoviesApiClient is the Creator; each role subclass (anonymous / regular / admin) decides how its
 * request context is created (`createContext()`), so tests never log in or pass tokens around.
 * Creators: `services-rest-api/clients/movies-api/movies-api-client.ts`, `movies-api-clients.ts`.
 *
 * Needs the Movies service, or runs against the stub in the "Movies API - stub backend" project.
 */
import { test, expect } from "../../../../fixture-extention";

test.describe.parallel("[Factory Method] Movies API role clients", () => {
  test.beforeEach(async ({ moviesApiFactory }) => {
    test.skip(!(await moviesApiFactory.isAvailable()), "Movies service is not available");
  });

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
