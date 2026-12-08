/**
 * Design pattern demo: Builder / Test Data Builder (GoF Creational 1994; Nat Pryce 2007).
 * Copy of `tests/api_examples/create-user-in-petstore-api.tests.ts` (the original stays in place).
 *
 * Every field has a valid default (Faker data + a UUID-suffixed username, so parallel runs never
 * collide); a test overrides only the fields it asserts on. Every user a test creates is
 * deleted afterwards by the `createdUsers` fixture.
 * Builder: `services-rest-api/builders/petstore-user-builder.ts` (base: `framework/builders/base-builder.ts`).
 */
import { test as base, expect } from "../../../../fixture-extention";
import { PetstoreUserBuilder, uniqueUsername } from "@api/builders/petstore-user-builder";

const PETSTORE_USER_URL = "https://petstore.swagger.io/v2/user";
const JSON_HEADERS = { "Content-Type": "application/json", Accept: "application/json" };

/** Usernames registered here are deleted after the test, even when it fails. */
const test = base.extend<{ createdUsers: string[] }>({
  createdUsers: async ({ request }, use) => {
    const usernames: string[] = [];
    await use(usernames);
    for (const username of usernames) {
      await test.step(`Cleanup: delete Petstore user ${username}`, async () => {
        // The public Petstore is eventually consistent: delete again until a read confirms the user is gone.
        await expect
          .poll(
            async () => {
              await request.delete(`${PETSTORE_USER_URL}/${username}`);
              return (await request.get(`${PETSTORE_USER_URL}/${username}`)).status();
            },
            { timeout: 15_000, message: `Petstore user ${username} was not deleted` },
          )
          .toBe(404);
      });
    }
  },
});

test.describe.parallel("[Builder] Petstore user payloads", () => {
  test("POST /user with default payload - Should be OK and created", async ({ request, createdUsers }) => {
    //Arrange
    const payload = new PetstoreUserBuilder().build();

    //Act
    const response = await request.post(PETSTORE_USER_URL, { data: payload, headers: JSON_HEADERS });
    createdUsers.push(payload.username);

    //Assert
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.code).toStrictEqual(200);
    expect(body.type).toStrictEqual("unknown");
  });

  test("POST /user with explicit username - Should be OK and retrievable by username", async ({ request, createdUsers }) => {
    //Arrange
    const payload = new PetstoreUserBuilder()
      .withUsername(uniqueUsername("pw_named"))
      .withName("John", "Doe")
      .build();

    //Act
    const createResponse = await request.post(PETSTORE_USER_URL, { data: payload, headers: JSON_HEADERS });
    createdUsers.push(payload.username);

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
