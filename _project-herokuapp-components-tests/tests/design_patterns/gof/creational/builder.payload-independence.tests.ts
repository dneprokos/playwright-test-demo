/** Local Builder checks; the Petstore integration example remains in builder.petstore-user.tests.ts. */
import { test, expect } from "../../../../fixture-extention";
import { PetstoreUserBuilder } from "@api/builders/petstore-user-builder";

test.describe("[Builder] Independent payloads", () => {
  test("Only fields relevant to the scenario need overrides", async () => {
    const payload = new PetstoreUserBuilder().withUsername("demo-user").withName("John", "Doe").build();
    expect(payload).toMatchObject({ username: "demo-user", firstName: "John", lastName: "Doe" });
    expect(payload.email).toContain("@");
    expect(payload.password.length).toBeGreaterThanOrEqual(12);
  });

  test("Changing one built payload leaves subsequent builds independent", async () => {
    const builder = new PetstoreUserBuilder().withUsername("demo-user");
    const first = builder.build();
    first.username = "changed";
    const second = builder.build();
    expect(second.username).toBe("demo-user");
    expect(second).not.toBe(first);
  });

  test("Default usernames are unique for every builder", async () => {
    const usernames = PetstoreUserBuilder.buildMany(50).map((user) => user.username);
    expect(new Set(usernames).size).toBe(usernames.length);
  });
});
