/**
 * Design pattern demo: Builder / Test Data Builder (GoF Creational 1994; Nat Pryce 2007).
 * Copy of `tests/api_examples/create-user-in-petstore-api.tests.ts` (the original stays in place).
 *
 * Every field has a valid Faker default; a test overrides only the fields it asserts on.
 * Builder: `services-rest-api/builders/petstore-user-builder.ts` (base: `framework/builders/base-builder.ts`).
 */
import { test, expect } from "../../../../fixture-extention";
import { PetstoreUserBuilder } from "@api/builders/petstore-user-builder";

const PETSTORE_USER_URL = "https://petstore.swagger.io/v2/user";
const JSON_HEADERS = { "Content-Type": "application/json", Accept: "application/json" };

test.describe.parallel("[Builder] Petstore user payloads", () => {
  test("POST /user with default payload - Should be OK and created", async ({ request }) => {
    //Arrange
    const payload = new PetstoreUserBuilder().build();

    //Act
    const response = await request.post(PETSTORE_USER_URL, { data: payload, headers: JSON_HEADERS });

    //Assert
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.code).toStrictEqual(200);
    expect(body.type).toStrictEqual("unknown");
  });

  test("POST /user with explicit username - Should be OK and retrievable by username", async ({ request }) => {
    //Arrange
    const payload = new PetstoreUserBuilder()
      .withUsername(`pw_user_${Date.now()}`)
      .withName("John", "Doe")
      .build();

    //Act
    const createResponse = await request.post(PETSTORE_USER_URL, { data: payload, headers: JSON_HEADERS });

    //Assert
    expect(createResponse.status()).toBe(200);
    await expect
      .poll(
        async () => {
          const getResponse = await request.get(`${PETSTORE_USER_URL}/${payload.username}`, {
            headers: { Accept: "application/json" },
          });
          return getResponse.ok() ? await getResponse.json() : null;
        },
        { timeout: 10_000 },
      )
      .toMatchObject({ username: payload.username, firstName: "John", lastName: "Doe", email: payload.email });
  });
});
